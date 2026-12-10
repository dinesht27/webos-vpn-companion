import { RoutePolicy as RuntimeRoutePolicy } from '../../apps/local-gateway/src/application/route-policy.js';
import { describe, expect, it } from 'vitest';
import { buildControlApi } from '../../apps/control-api/src/index.js';
import { createLocalRuntime } from '../../apps/local-gateway/src/application/runtime.js';
import type { ObservationInput } from '../../apps/control-api/src/adapters/observations.js';

describe('verified control pipeline', () => {
  it('keeps routes blocked and refuses a connected report when the gateway handshake is inactive', async () => {
    let mode = 'blocked';
    const observations: ObservationInput[] = [];
    const local = createLocalRuntime({
      createRoutePolicy: (revision) => new RuntimeRoutePolicy({ block: async () => { mode = 'blocked'; }, tunnelLease: async () => { mode = 'tunnel'; }, normal: async () => { mode = 'normal'; } }, revision),
      accept: async () => ({ operationId: 'inactive-peer', revision: 1, status: 'pending' }),
      connect: async () => true, disconnect: async () => true,
      tunnelActive: async () => false, confirmDisconnected: async () => true,
      egress: async () => null, region: async () => 'South India', regionLeaseLifetimeMs: () => 60_000,
      publish: async (_action, _revision, _operationId) => { observations.push({ revision: 1, state: 'connected', health: 'healthy', probeOk: true, region: 'South India', databaseVersion: 'synthetic', databaseUpdatedAt: new Date().toISOString(), observedAt: new Date().toISOString() }); },
    });
    await local.start();
    await local.submit('connect', 'inactive-peer');
    expect(mode).toBe('blocked');
    expect(observations).toHaveLength(0);
    await local.stop();
  });

  it('publishes a current verified connection and blocks on shutdown', async () => {
    let mode: 'blocked' | 'tunnel' | 'normal' = 'blocked';
    let last: ObservationInput | null = null;
    const cloud = buildControlApi(
      { tokenProvider: async () => 'synthetic', audit: async () => {} },
      { accept: async () => ({ operationId: 'one', revision: 1, status: 'pending' }), find: async () => null },
      async () => ({ desiredState: 'connected', observedState: last ? last.state : 'error', health: 'healthy', observedAt: last ? Date.parse(last.observedAt) : null, databaseUpdatedAt: last?.databaseUpdatedAt ? Date.parse(last.databaseUpdatedAt) : null, databaseVersion: last?.databaseVersion ?? null, probeOk: last?.probeOk ?? false, region: last?.region ?? null }),
      { record: async (input) => { last = input; return true; } },
    );
    const headers = { authorization: 'Bearer synthetic' };
    const local = createLocalRuntime({
      createRoutePolicy: (revision) => new RuntimeRoutePolicy({ block: async () => { mode = 'blocked'; }, tunnelLease: async () => { mode = 'tunnel'; }, normal: async () => { mode = 'normal'; } }, revision),
      accept: async (action, key) => (await cloud.inject({ method: 'POST', url: '/v1/operations', headers, payload: { action, idempotencyKey: key } })).json(),
      connect: async () => true, disconnect: async () => true, tunnelActive: async () => true, confirmDisconnected: async () => true,
      egress: async () => '192.0.2.10', region: async () => 'South India', regionLeaseLifetimeMs: () => 60_000,
      publish: async (action, revision, operationId) => {
        const now = new Date().toISOString();
        const response = await cloud.inject({ method: 'POST', url: '/v1/observations', headers, payload: { operationId, revision, state: action === 'connect' ? 'connected' : 'disconnected', health: 'healthy', probeOk: true, region: 'South India', databaseVersion: 'synthetic', databaseUpdatedAt: now, observedAt: now } });
        if (response.statusCode !== 202) throw new Error('Rejected');
      },
    });
    await local.start();
    expect((await local.submit('connect', 'one')).status).toBe('pending');
    expect(mode).toBe('tunnel');
    expect((await cloud.inject({ method: 'GET', url: '/v1/status', headers })).json().observedState).toBe('connected');
    await local.stop(); expect(mode).toBe('blocked');
    await cloud.close();
  });
});
