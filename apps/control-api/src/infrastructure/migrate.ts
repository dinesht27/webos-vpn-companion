import { readFile } from 'node:fs/promises';
import type { Pool } from './store.js';

/** The schema and migration record commit together while an advisory lock serializes runners. */
export async function migrate(pool: Pool): Promise<void> {
  const sql = await readFile(new URL('../../migrations/001_initial.sql', import.meta.url), 'utf8');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(768934521)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const existing = await client.query('SELECT version FROM schema_migrations WHERE version = $1', ['001_initial']);
    if (!existing.rows.length) {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', ['001_initial']);
    }
    await client.query('COMMIT');
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally { client.release(); }
}
