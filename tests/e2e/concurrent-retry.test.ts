import { describe, expect, it, vi } from 'vitest';
import { createLocalRuntime } from '../../apps/local-gateway/src/application/runtime.js';
import { RoutePolicy } from '../../apps/local-gateway/src/application/route-policy.js';

describe('concurrent retries during confirmation', () => {
  it('allows the first connect to confirm while an identical retry awaits cloud acceptance', async () => {
    let releaseProbe!: () => void; let probeStarted!: () => void; let releaseRetry!: () => void; let retryStarted!: () => void;
    const probing = new Promise<void>((resolve) => { probeStarted = resolve; });
    const waiting = new Promise<void>((resolve) => { retryStarted = resolve; });
    let cloudCalls = 0; let mode = 'blocked'; let probes = 0;
    const connect = vi.fn(async () => true);
    const runtime = createLocalRuntime({
      createRoutePolicy: (revision) => new RoutePolicy({ block: async () => { mode = 'blocked'; }, tunnelLease: async () => { mode = 'tunnel'; }, normal: async () => {} }, revision),
      accept: async () => { if (++cloudCalls === 2) { retryStarted(); await new Promise<void>((resolve) => { releaseRetry = resolve; }); } return { operationId: 'one', revision: 1, status: 'pending' }; },
      connect, disconnect: async () => true, tunnelActive: async () => true, confirmDisconnected: async () => true,
      egress: async () => { if (++probes === 1) { probeStarted(); await new Promise<void>((resolve) => { releaseProbe = resolve; }); } return '192.0.2.1'; },
      region: async () => 'South India', regionLeaseLifetimeMs: () => 60_000, publish: async () => {},
    });
    try {
      await runtime.start();
      const first = runtime.submit('connect', 'first'); await probing;
      const retry = runtime.submit('connect', 'retry'); await waiting;
      expect(runtime.currentRevision()).toBe(1);
      releaseProbe(); expect((await first).status).toBe('pending'); expect(mode).toBe('tunnel');
      releaseRetry(); expect((await retry).status).toBe('pending'); expect(connect).toHaveBeenCalledOnce();
    } finally { await runtime.stop(); }
  });
});

it('blocks and supersedes a connect when disconnect arrives during confirmation', async () => {
  let releaseProbe!: () => void; let probingNow!: () => void; let releaseOpposite!: () => void; let oppositeNow!: () => void;
  const probing = new Promise<void>((resolve) => { probingNow = resolve; });
  const oppositeWaiting = new Promise<void>((resolve) => { oppositeNow = resolve; });
  let mode = 'blocked';
  const runtime = createLocalRuntime({
    createRoutePolicy: (revision) => new RoutePolicy({ block: async () => { mode = 'blocked'; }, tunnelLease: async () => { mode = 'tunnel'; }, normal: async () => { mode = 'normal'; } }, revision),
    accept: async (action) => { if (action === 'disconnect') { oppositeNow(); await new Promise<void>((resolve) => { releaseOpposite = resolve; }); } return { operationId: action, revision: action === 'connect' ? 1 : 2, status: 'pending' }; },
    connect: async () => true, disconnect: async () => true, tunnelActive: async () => true, confirmDisconnected: async () => true,
    egress: async () => { probingNow(); await new Promise<void>((resolve) => { releaseProbe = resolve; }); return '192.0.2.1'; },
    region: async () => 'South India', regionLeaseLifetimeMs: () => 60_000, publish: async () => {},
  });
  try {
    await runtime.start(); const first = runtime.submit('connect', 'one'); await probing;
    const opposite = runtime.submit('disconnect', 'two'); await oppositeWaiting;
    expect(runtime.currentRevision()).toBe(-1); expect(mode).toBe('blocked');
    releaseProbe(); expect((await first).status).toBe('error'); expect(mode).toBe('blocked');
    releaseOpposite(); expect((await opposite).status).toBe('pending'); expect(mode).toBe('normal');
  } finally { await runtime.stop(); }
});
