import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { registerStatusRoutes, type StatusSnapshot } from '../../apps/control-api/src/adapters/status.js';
import { registerLocalStatus } from '../../apps/local-gateway/src/adapters/status.js';
import { buildControlApi } from '../../apps/control-api/src/index.js';

describe('status contracts', () => {
  it('rejects stale connected observations and forwards safe recovery details', async () => {
    const snapshot: StatusSnapshot = { desiredState: 'connected', observedState: 'connected', health: 'healthy', observedAt: 1000, databaseUpdatedAt: 1000, databaseVersion: 'v1', probeOk: true, region: 'South India' };
    const cloud = Fastify(); registerStatusRoutes(cloud, async () => snapshot, () => 31_000);
    const local = Fastify(); registerLocalStatus(local, async () => (await cloud.inject('/v1/status')).json());
    const response = await local.inject('/status');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ observedState: 'error', errorCode: 'unverified' });
    await cloud.close(); await local.close();
  });
  it('returns an actionable unavailable response when the source fails', async () => {
    const app = Fastify(); registerLocalStatus(app, async () => { throw new Error('synthetic sensitive text'); });
    const response = await app.inject('/status');
    expect(response.statusCode).toBe(503); expect(response.body).not.toContain('synthetic sensitive text');
    await app.close();
  });
  it('only reports connected for fresh, healthy, region-verified observations', async () => {
    const snapshot: StatusSnapshot = { desiredState: 'connected', observedState: 'connected', health: 'healthy', observedAt: 1000, databaseUpdatedAt: 1000, databaseVersion: 'v1', probeOk: true, region: 'South India' };
    const app = Fastify(); registerStatusRoutes(app, async () => snapshot, () => 2000);
    expect((await app.inject('/v1/status')).json().observedState).toBe('connected');
    snapshot.region = 'Unknown';
    expect((await app.inject('/v1/status')).json().observedState).toBe('error');
    snapshot.region = 'South India'; snapshot.health = 'degraded';
    expect((await app.inject('/v1/status')).json().observedState).toBe('error');
    await app.close();
  });

});

describe('observation acceptance', () => {
  it('rejects stale and unverified connected reports before persistence', async () => {
    const { registerObservationRoutes } = await import('../../apps/control-api/src/adapters/observations.js');
    const app = Fastify(); let calls = 0;
    registerObservationRoutes(app, { record: async () => { calls++; return true; } }, () => 1_000_000);
    const report = { operationId: 'one', revision: 1, state: 'connected', health: 'healthy', probeOk: true, region: 'South India', databaseVersion: 'v1', databaseUpdatedAt: new Date(900_000).toISOString(), observedAt: new Date(999_000).toISOString() };
    expect((await app.inject({ method: 'POST', url: '/v1/observations', payload: { ...report, region: 'Unknown' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/v1/observations', payload: { ...report, observedAt: new Date(900_000).toISOString() } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/v1/observations', payload: report })).statusCode).toBe(202);
    expect(calls).toBe(1);
    await app.close();
  });
});

describe('component health contracts', () => {
  it('reports API health independently from desired tunnel state and fails closed on dependency loss', async () => {
    let healthy = true;
    const app = buildControlApi(
      { tokenProvider: async () => 'synthetic-token', audit: async () => {} },
      { accept: async () => ({ operationId: 'op', revision: 1, status: 'pending' }), find: async () => null },
      async () => { throw new Error('not used'); },
      { record: async () => false },
      async () => healthy,
    );
    const auth = { authorization: 'Bearer synthetic-token' };
    expect((await app.inject({ url: '/health', headers: auth })).json()).toEqual({ healthy: true });
    healthy = false;
    expect((await app.inject({ url: '/health', headers: auth })).statusCode).toBe(503);
    await app.close();
  });
});
