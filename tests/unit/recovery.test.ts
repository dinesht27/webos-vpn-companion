import { describe, expect, it, vi } from 'vitest';
import { createLocalCoordinator } from '../../apps/local-gateway/src/application/local-coordinator.js';
import { createStatusReader, renderStatus } from '../../apps/control-api/src/adapters/status.js';

describe('revision recovery', () => {
  it('returns the persisted revision and operation with the status snapshot', async () => {
    const read = createStatusReader(async () => ({ desired_state: 'connected', desired_revision: '7', operation_id: 'operation-seven' }));
    const status = renderStatus(await read(), Date.now());
    expect(status).toMatchObject({ desiredRevision: 7, operationId: 'operation-seven' });
  });
  it('rejects a stale recovery after a newer action starts', async () => {
    const apply = vi.fn(async () => true);
    let release!: () => void;
    const accept = vi.fn(() => new Promise<{operationId:string;revision:number;status:'pending'}>((resolve) => { release = () => resolve({ operationId: 'new', revision: 8, status: 'pending' }); }));
    const coordinator = createLocalCoordinator({ accept, apply, block: async () => {} });
    const generation = coordinator.generation();
    const newer = coordinator.submit('disconnect', 'new-key');
    await Promise.resolve();
    expect(await coordinator.recover('connect', { operationId: 'old', revision: 7, status: 'pending' }, generation)).toBe(false);
    release(); await newer;
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith('disconnect', 8, 'new');
  });
});

it('recovers a persisted disconnected operation only after confirming the tunnel is down', async () => {
  const { createLocalRuntime } = await import('../../apps/local-gateway/src/application/runtime.js');
  const { RoutePolicy } = await import('../../apps/local-gateway/src/application/route-policy.js');
  let mode = 'blocked';
  const runtime = createLocalRuntime({
    createRoutePolicy: (revision) => new RoutePolicy({ block: async () => { mode = 'blocked'; }, tunnelLease: async () => { mode = 'tunnel'; }, normal: async () => { mode = 'normal'; } }, revision),
    accept: async () => ({ operationId: 'other', revision: 3, status: 'pending' }),
    readRecovery: async () => ({ desiredState: 'disconnected', desiredRevision: 2, operationId: 'persisted' }),
    connect: async () => true, disconnect: async () => true, tunnelActive: async () => false, confirmDisconnected: async () => true,
    egress: async () => null, region: async () => null, regionLeaseLifetimeMs: () => 0, publish: async () => {},
  });
  await runtime.start(); expect(runtime.currentRevision()).toBe(2); expect(mode).toBe('normal'); await runtime.stop();
});

it('keeps traffic blocked when cloud disconnect supersedes connect during geographic confirmation', async () => {
  const { createLocalRuntime } = await import('../../apps/local-gateway/src/application/runtime.js');
  const { RoutePolicy } = await import('../../apps/local-gateway/src/application/route-policy.js');
  let mode = 'blocked'; let leases = 0;
  let cloud: { desiredState: 'connected' | 'disconnected'; desiredRevision: number; operationId: string } = { desiredState: 'connected', desiredRevision: 7, operationId: 'old' };
  const runtime = createLocalRuntime({
    createRoutePolicy: (revision) => new RoutePolicy({ block: async () => { mode = 'blocked'; }, tunnelLease: async () => { leases++; mode = 'tunnel'; }, normal: async () => { mode = 'normal'; } }, revision),
    accept: async () => ({ operationId: 'unused', revision: 8, status: 'pending' }),
    readRecovery: async () => ({ ...cloud }), connect: async () => true, disconnect: async () => true,
    tunnelActive: async () => true, confirmDisconnected: async () => true,
    egress: async () => '192.0.2.10', region: async () => { cloud = { desiredState: 'disconnected', desiredRevision: 8, operationId: 'new' }; return 'South India'; },
    regionLeaseLifetimeMs: () => 60000, publish: async () => {},
  });
  try { await runtime.start(); expect(mode).toBe('blocked'); expect(leases).toBe(0); }
  finally { await runtime.stop(); }
});

it('retries the same operation after a transient monitoring failure', async () => {
  vi.useFakeTimers();
  const { createLocalRuntime } = await import('../../apps/local-gateway/src/application/runtime.js');
  const { RoutePolicy } = await import('../../apps/local-gateway/src/application/route-policy.js');
  let healthy = true; let mode = 'blocked'; let probes = 0;
  const runtime = createLocalRuntime({
    createRoutePolicy: (revision) => new RoutePolicy({ block: async () => { mode = 'blocked'; }, tunnelLease: async () => { mode = 'tunnel'; }, normal: async () => {} }, revision),
    accept: async () => ({ operationId: 'same', revision: 7, status: 'pending' }),
    readRecovery: async () => ({ desiredState: 'connected', desiredRevision: 7, operationId: 'same' }),
    connect: async () => true, disconnect: async () => true, tunnelActive: async () => healthy, confirmDisconnected: async () => true,
    egress: async () => { probes++; return '192.0.2.1'; }, region: async () => 'South India', regionLeaseLifetimeMs: () => 60_000, publish: async () => {},
  });
  try {
    await runtime.start(); expect(mode).toBe('tunnel'); healthy = false;
    await vi.advanceTimersByTimeAsync(10_000); expect(mode).toBe('blocked');
    const previous = probes; healthy = true;
    await vi.advanceTimersByTimeAsync(20_000); expect(probes).toBeGreaterThan(previous); expect(mode).toBe('tunnel');
  } finally { await runtime.stop(); vi.useRealTimers(); }
});
