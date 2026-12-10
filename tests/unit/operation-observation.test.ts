import { describe, expect, it } from 'vitest';
import { recordOperationObservation, type Pool, type ObservationInput } from '../../apps/control-api/src/infrastructure/store.js';

function memoryStore() {
  const state = { revision: 3, desired: 'connected', status: 'error', errorCode: 'dispatch_failed', observations: 0 };
  const pool: Pool = { connect: async () => ({ release() {}, async query(sql) {
    if (sql.startsWith('SELECT revision, desired_state')) return { rows: [{ revision: state.revision, desired_state: state.desired }] };
    if (sql.startsWith('SELECT id, action, revision')) return { rows: [{ id: 'one', action: 'connect', revision: 3 }] };
    if (sql.startsWith('INSERT INTO observations')) { state.observations++; return { rows: [] }; }
    if (sql.startsWith('UPDATE operations')) { state.status = 'completed'; state.errorCode = ''; return { rows: [] }; }
    return { rows: [] };
  } }) };
  return { pool, state };
}
function observation(): ObservationInput {
  const now = new Date(); return { revision: 3, state: 'connected', health: 'healthy', probeOk: true, region: 'South India', databaseVersion: 'synthetic', databaseUpdatedAt: now, observedAt: now };
}

describe('operation observation transaction', () => {
  it('only clears a dispatch failure after verified matching current evidence', async () => {
    const { pool, state } = memoryStore(); const valid = observation();
    expect(await recordOperationObservation(pool, 'one', { ...valid, probeOk: false })).toBe(false);
    expect(state.status).toBe('error'); expect(state.observations).toBe(0);
    expect(await recordOperationObservation(pool, 'one', valid)).toBe(true);
    expect(state.status).toBe('completed'); expect(state.errorCode).toBe(''); expect(state.observations).toBe(1);
    state.revision = 4;
    expect(await recordOperationObservation(pool, 'one', valid)).toBe(false);
    expect(state.observations).toBe(1);
  });
});
