import { expect, it, vi } from 'vitest';
import { createObservationService } from '../../apps/control-api/src/adapters/observation-service.js';

it('rejects a connected observation without an active cloud handshake before touching storage', async () => {
  const connect = vi.fn(async () => { throw new Error('unexpected database access'); });
  const confirm = vi.fn(async () => false);
  const service = createObservationService({ connect }, confirm);
  const now = new Date().toISOString();
  expect(await service.record({ operationId: 'synthetic-op', revision: 1, state: 'connected', health: 'healthy', probeOk: true, region: 'South India', databaseVersion: 'synthetic', databaseUpdatedAt: now, observedAt: now })).toBe(false);
  expect(confirm).toHaveBeenCalledWith('synthetic-op', 1);
  expect(connect).not.toHaveBeenCalled();
});
