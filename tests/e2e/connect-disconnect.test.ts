import { RoutePolicy as RuntimeRoutePolicy } from '../../apps/local-gateway/src/application/route-policy.js';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { registerLocalControlRoutes } from '../../apps/local-gateway/src/adapters/control.js';
import { registerOperationRoutes } from '../../apps/control-api/src/adapters/operations.js';
import { transition, type Snapshot } from '../../packages/domain/src/connection-state.js';

describe('simulated client control flow', () => {
  it('moves through pending and matching confirmed states, deduplicating retries', async () => {
    let state: Snapshot = { state: 'disconnected', revision: 0 };
    const operations = new Map<string, { operationId: string; revision: number; status: 'pending' }>();
    const cloud = Fastify();
    registerOperationRoutes(cloud, {
      async accept(action, key) {
        const existing = operations.get(key);
        if (existing) return existing;
        const revision = state.revision + 1;
        state = transition(state, { type: 'request', action, revision });
        const result = { operationId: `op-${revision}`, revision, status: 'pending' as const };
        operations.set(key, result);
        return result;
      },
      async find(id) { return [...operations.values()].find((item) => item.operationId === id) ?? null; },
    });
    const local = Fastify();
    registerLocalControlRoutes(local, async (action, key) => {
      const response = await cloud.inject({ method: 'POST', url: '/v1/operations', payload: { action, idempotencyKey: key } });
      if (response.statusCode !== 202) throw new Error('unavailable');
      return response.json();
    });
    expect((await local.inject({ method: 'POST', url: '/connect', payload: { idempotencyKey: 'key-1' } })).statusCode).toBe(202);
    expect(state.state).toBe('connecting');
    await local.inject({ method: 'POST', url: '/connect', payload: { idempotencyKey: 'key-1' } });
    expect(state.revision).toBe(1);
    state = transition(state, { type: 'confirmed', revision: 1, connected: true, verified: true });
    expect(state.state).toBe('connected');
    await local.inject({ method: 'POST', url: '/disconnect', payload: { idempotencyKey: 'key-2' } });
    expect(state.state).toBe('disconnecting');
    state = transition(state, { type: 'confirmed', revision: 2, connected: false, verified: true });
    expect(state.state).toBe('disconnected');
    await local.close(); await cloud.close();
  });
});

describe('simulated gateway reconciliation', () => {
  it('keeps routes blocked on failed verification and restores normal only after disconnect confirmation', async () => {
    const { ControlFlow } = await import('../../apps/local-gateway/src/application/control-flow.js');
    const { RoutePolicy } = await import('../../apps/local-gateway/src/infrastructure/route-policy.js');
    const { createTunnelConfirmation } = await import('../../apps/local-gateway/src/application/confirmation-monitor.js');
    let revision = 1;
    let tunnel = false;
    let region: 'South India' | null = null;
    let mode: 'blocked' | 'tunnel' | 'normal' = 'blocked';
    const policy = new RoutePolicy({ block: async () => { mode = 'blocked'; }, tunnelLease: async () => { mode = 'tunnel'; }, normal: async () => { mode = 'normal'; } }, () => revision);
    await policy.start();
    const monitor = createTunnelConfirmation({ currentRevision: () => revision, tunnelActive: async () => tunnel, egress: async () => '192.0.2.10', region: async () => region, regionLeaseLifetimeMs: () => 60_000, block: () => policy.block(), allowTunnel: (r, ttlMs) => policy.allowTunnel({ revision: r, verified: true, ttlMs }) });
    const flow = new ControlFlow({ currentRevision: () => revision, block: () => policy.block(), connect: async () => { tunnel = true; return true; }, disconnect: async () => { tunnel = false; return true; }, confirmConnected: async () => monitor.check(), confirmDisconnected: async () => !tunnel, allowTunnel: (r) => policy.allowTunnel({ revision: r, verified: true, ttlMs: 30000 }), restoreNormal: async () => policy.restoreNormal(true) });
    expect(await flow.apply('connect', 1)).toBe(false);
    expect(mode).toBe('blocked');
    region = 'South India'; revision = 2;
    expect(await flow.apply('connect', 2)).toBe(true);
    expect(mode).toBe('tunnel');
    revision = 3;
    expect(await flow.apply('disconnect', 3)).toBe(true);
    expect(mode).toBe('normal');
  });
});

describe('local runtime wiring', () => {
  it('fails closed until egress verifies and blocks after stop', async () => {
    const { createLocalRuntime } = await import('../../apps/local-gateway/src/application/runtime.js');
    let mode: 'blocked' | 'tunnel' | 'normal' = 'blocked';
    let active = false; let revision = 0;
    const runtime = createLocalRuntime({
      createRoutePolicy: (revision) => new RuntimeRoutePolicy({ block: async () => { mode = 'blocked'; }, tunnelLease: async () => { mode = 'tunnel'; }, normal: async () => { mode = 'normal'; } }, revision),
      accept: async () => ({ operationId: `op-${++revision}`, revision, status: 'pending' }),
      connect: async () => { active = true; return true; }, disconnect: async () => { active = false; return true; },
      tunnelActive: async () => active, confirmDisconnected: async () => !active,
      egress: async () => '192.0.2.10', region: async () => 'South India', regionLeaseLifetimeMs: () => 60_000, publish: async () => {},
    });
    await expect(runtime.submit('connect', 'key')).rejects.toThrow('not ready');
    await runtime.start();
    expect((await runtime.submit('connect', 'key')).status).toBe('pending');
    expect(mode).toBe('tunnel');
    await runtime.stop();
    expect(mode).toBe('blocked');
  });
  it('renews confirmed normal routing and blocks if confirmation is lost', async () => {
    vi.useFakeTimers();
    try {
      const { createLocalRuntime } = await import('../../apps/local-gateway/src/application/runtime.js');
      let healthy = true; let normalCount = 0; let blocked = 0;
      const runtime = createLocalRuntime({
        createRoutePolicy: (revision) => new RuntimeRoutePolicy({ block: async () => { blocked++; }, tunnelLease: async () => {}, normal: async () => { normalCount++; } }, revision),
        accept: async () => ({ operationId: 'one', revision: 1, status: 'pending' }),
        connect: async () => true, disconnect: async () => true, tunnelActive: async () => false,
        confirmDisconnected: async () => healthy, egress: async () => null, region: async () => null, regionLeaseLifetimeMs: () => 60_000, publish: async () => {},
      });
      await runtime.start(); await runtime.submit('disconnect', 'key');
      expect(normalCount).toBe(1);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(normalCount).toBe(2);
      healthy = false;
      await vi.advanceTimersByTimeAsync(10_000);
      expect(blocked).toBeGreaterThan(1);
      expect(normalCount).toBe(2);
      await runtime.stop();
    } finally { vi.useRealTimers(); }
  });

  it('blocks if a verified observation cannot be published', async () => {
    const { createLocalRuntime } = await import('../../apps/local-gateway/src/application/runtime.js');
    let mode: 'blocked' | 'tunnel' | 'normal' = 'blocked';
    const runtime = createLocalRuntime({
      createRoutePolicy: (revision) => new RuntimeRoutePolicy({ block: async () => { mode = 'blocked'; }, tunnelLease: async () => { mode = 'tunnel'; }, normal: async () => { mode = 'normal'; } }, revision),
      accept: async () => ({ operationId: 'one', revision: 1, status: 'pending' }),
      connect: async () => true, disconnect: async () => true, tunnelActive: async () => true, confirmDisconnected: async () => false,
      egress: async () => '192.0.2.10', region: async () => 'South India', regionLeaseLifetimeMs: () => 60_000, publish: async () => { throw new Error('unavailable'); },
    });
    await runtime.start();
    expect((await runtime.submit('connect', 'key')).status).toBe('error');
    expect(mode).toBe('blocked');
    await runtime.stop();
  });

  it('never opens the route when GeoLite2 freshness expires before a lease can be granted', async () => {
    const { createLocalRuntime } = await import('../../apps/local-gateway/src/application/runtime.js');
    let mode: 'blocked' | 'tunnel' | 'normal' = 'blocked';
    let remainingGeoMs = 10_000;
    const runtime = createLocalRuntime({
      createRoutePolicy: (revision) => new RuntimeRoutePolicy({ block: async () => { mode = 'blocked'; }, tunnelLease: async () => { mode = 'tunnel'; }, normal: async () => { mode = 'normal'; } }, revision),
      accept: async () => ({ operationId: 'stale-geo-op', revision: 1, status: 'pending' }),
      connect: async () => true, disconnect: async () => true, tunnelActive: async () => true, confirmDisconnected: async () => false,
      egress: async () => '192.0.2.10', region: async () => 'South India',
      regionLeaseLifetimeMs: () => { remainingGeoMs = 0; return remainingGeoMs; }, publish: async () => {},
    });
    await runtime.start();
    expect((await runtime.submit('connect', 'stale-geo-key')).status).toBe('error');
    expect(mode).toBe('blocked');
    await runtime.stop();
  });

});
