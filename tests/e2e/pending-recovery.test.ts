import { describe, expect, it, vi } from 'vitest';
import { PendingStatusGate } from '../../apps/webos-tv/src/screens/status.js';
import { cacheDisplayStatus } from '../../apps/local-gateway/src/adapters/cloud-client.js';
import { createLocalRuntime } from '../../apps/local-gateway/src/application/runtime.js';
import { RoutePolicy } from '../../apps/local-gateway/src/application/route-policy.js';

describe('pending status and recovery', () => {
  it('keeps disconnecting across a cached pre-action observation and accepts the matching result', async () => {
    let now = Date.parse('2026-12-10T00:00:00Z');
    let cloud = { observedState: 'connected' as 'connected' | 'disconnected', region: 'South India', gatewayHealth: 'healthy', observedAt: new Date(now).toISOString(), confirmationAgeSeconds: 0, recovery: null, desiredRevision: 1, operationId: 'old' };
    const cached = cacheDisplayStatus(async () => ({ ...cloud }), () => now);
    const gate = new PendingStatusGate();
    expect(gate.display(await cached() as typeof cloud, now).state).toBe('connected');
    const generation = gate.begin('disconnect', now);
    cloud = { ...cloud, observedState: 'disconnected', desiredRevision: 2, operationId: 'new' };
    gate.accept(generation, { revision: 2, operationId: 'new', status: 'pending' });
    expect(gate.display(await cached() as typeof cloud, now).state).toBe('disconnecting');
    now += 10_000;
    expect(gate.display(await cached() as typeof cloud, now).state).toBe('disconnected');
  });

  it('blocks on lost confirmation and recovers the same desired operation after connectivity returns', async () => {
    vi.useFakeTimers();
    let reachable = true; let mode = 'blocked'; let confirmations = 0;
    const runtime = createLocalRuntime({
      createRoutePolicy: (revision) => new RoutePolicy({ block: async () => { mode = 'blocked'; }, tunnelLease: async () => { mode = 'tunnel'; }, normal: async () => {} }, revision),
      accept: async () => ({ operationId: 'persisted', revision: 2, status: 'pending' }),
      readRecovery: async () => ({ desiredState: 'connected', desiredRevision: 2, operationId: 'persisted' }),
      connect: async () => true, disconnect: async () => true, tunnelActive: async () => reachable,
      confirmDisconnected: async () => true, egress: async () => '192.0.2.10', region: async () => { confirmations++; return 'South India'; },
      regionLeaseLifetimeMs: () => 60_000, publish: async () => {},
    });
    try {
      await runtime.start(); expect(mode).toBe('tunnel'); reachable = false;
      await vi.advanceTimersByTimeAsync(10_000); expect(mode).toBe('blocked');
      const previous = confirmations; reachable = true;
      await vi.advanceTimersByTimeAsync(20_000); expect(confirmations).toBeGreaterThan(previous); expect(mode).toBe('tunnel');
    } finally { await runtime.stop(); vi.useRealTimers(); }
  });
});

it('keeps stale connected status suppressed after a disconnect request fails', async () => {
  const gate = new PendingStatusGate();
  const now = Date.parse('2026-12-10T00:00:00Z');
  const previous = { observedState: 'connected' as const, region: 'South India', gatewayHealth: 'healthy', observedAt: new Date(now).toISOString(), confirmationAgeSeconds: 0, recovery: null, desiredRevision: 3, operationId: 'old' };
  const cached = cacheDisplayStatus(async () => previous, () => now);
  expect(gate.display(await cached() as typeof previous, now).state).toBe('connected');
  const attempt = gate.begin('disconnect');
  gate.fail(attempt, now + 1);
  const displayed = gate.display(await cached() as typeof previous, now + 2);
  expect(displayed.state).toBe('error'); expect(displayed.recovery).toContain('gateway');
});

it('retries a recovered operation without returning its prior transient failure', async () => {
  const { createLocalCoordinator } = await import('../../apps/local-gateway/src/application/local-coordinator.js');
  let healthy = false; let applies = 0;
  const coordinator = createLocalCoordinator({
    accept: async () => ({ operationId: 'persisted', revision: 3, status: 'pending' }),
    apply: async () => { applies++; return healthy; }, block: async () => {},
  });
  expect((await coordinator.submit('connect', 'first')).status).toBe('error');
  healthy = true;
  expect(await coordinator.recover('connect', { operationId: 'persisted', revision: 3, status: 'pending' }, coordinator.generation())).toBe(true);
  expect((await coordinator.submit('connect', 'retry')).status).toBe('completed');
  expect(applies).toBe(2);
});
