import { describe, expect, it } from 'vitest';
import { migrate } from '../../apps/control-api/src/infrastructure/migrate.js';

describe('migration runner', () => {
  it('uses a transaction and skips an already-applied migration', async () => {
    const calls: string[] = []; let released = false;
    await migrate({ connect: async () => ({ query: async (sql: string) => { calls.push(sql); return { rows: sql.startsWith('SELECT version') ? [{ version: '001_initial' }] : [] }; }, release: () => { released = true; } }) });
    expect(calls[0]).toBe('BEGIN');
    expect(calls.some((sql) => sql.includes('pg_advisory_xact_lock'))).toBe(true);
    expect(calls.some((sql) => sql.includes('CREATE TABLE profiles'))).toBe(false);
    expect(calls.at(-1)).toBe('COMMIT');
    expect(released).toBe(true);
  });
  it('rolls back and releases the connection when migration SQL fails', async () => {
    const calls: string[] = []; let released = false;
    const operation = migrate({ connect: async () => ({ query: async (sql: string) => { calls.push(sql); if (sql.includes('CREATE TABLE profiles')) throw new Error('synthetic failure'); return { rows: [] }; }, release: () => { released = true; } }) });
    await expect(operation).rejects.toThrow('synthetic failure');
    expect(calls.at(-1)).toBe('ROLLBACK');
    expect(released).toBe(true);
  });
});
