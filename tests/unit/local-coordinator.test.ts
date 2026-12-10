import { describe, expect, it, vi } from 'vitest';
import { createLocalCoordinator } from '../../apps/local-gateway/src/application/local-coordinator.js';

describe('local control coordinator', () => {
  it('only applies a repeated operation once', async () => {
    const apply = vi.fn(async () => true);
    const coordinator = createLocalCoordinator({ accept: async () => ({ operationId: 'one', revision: 1, status: 'pending' }), apply, block: async () => {} });
    await coordinator.submit('connect', 'key'); await coordinator.submit('connect', 'key');
    expect(apply).toHaveBeenCalledOnce();
  });
  it('blocks if cloud acceptance or local application fails', async () => {
    const block = vi.fn(async () => {});
    const coordinator = createLocalCoordinator({ accept: async () => ({ operationId: 'one', revision: 1, status: 'pending' }), apply: async () => false, block });
    expect((await coordinator.submit('connect', 'key')).status).toBe('error');
    expect(block).toHaveBeenCalledTimes(2);
  });
  it('blocks before sending a changed intent to the cloud', async () => {
    const order: string[] = [];
    const coordinator = createLocalCoordinator({ accept: async () => { order.push('accept'); return { operationId: 'one', revision: 1, status: 'pending' }; }, apply: async () => true, block: async () => { order.push('block'); } });
    await coordinator.submit('connect', 'key');
    expect(order.slice(0, 2)).toEqual(['block', 'accept']);
    await coordinator.submit('connect', 'key');
    expect(order.filter((item) => item === 'block')).toHaveLength(1);
  });

});

it('replaces an obsolete error after the same persisted operation recovers', async () => {
  let healthy = false;
  const apply = vi.fn(async () => healthy);
  const coordinator = createLocalCoordinator({ accept: async () => ({ operationId: 'one', revision: 1, status: 'pending' }), apply, block: async () => {} });
  expect((await coordinator.submit('connect', 'first')).status).toBe('error');
  healthy = true;
  expect(await coordinator.recover('connect', { operationId: 'one', revision: 1, status: 'pending' }, coordinator.generation())).toBe(true);
  expect((await coordinator.submit('connect', 'retry')).status).toBe('completed');
  expect(apply).toHaveBeenCalledTimes(2);
});

it('keeps the active revision during a concurrent same-action acceptance', async () => {
  let releaseAccept!: () => void; let acceptingRetry!: () => void;
  const retryPending = new Promise<void>((resolve) => { acceptingRetry = resolve; });
  let calls = 0;
  const coordinator = createLocalCoordinator({
    accept: async () => { if (++calls === 2) { acceptingRetry(); await new Promise<void>((resolve) => { releaseAccept = resolve; }); } return { operationId: 'one', revision: 1, status: 'pending' }; },
    apply: async () => true, block: async () => {},
  });
  await coordinator.submit('connect', 'first');
  const retry = coordinator.submit('connect', 'retry'); await retryPending;
  expect(coordinator.currentRevision()).toBe(1);
  releaseAccept(); expect((await retry).status).toBe('pending');
});

it('invalidates the active revision while an opposing intent awaits acceptance', async () => {
  let releaseAccept!: () => void; let acceptingOpposite!: () => void;
  const oppositePending = new Promise<void>((resolve) => { acceptingOpposite = resolve; });
  const coordinator = createLocalCoordinator({
    accept: async (action) => { if (action === 'disconnect') { acceptingOpposite(); await new Promise<void>((resolve) => { releaseAccept = resolve; }); } return { operationId: action, revision: action === 'connect' ? 1 : 2, status: 'pending' }; },
    apply: async () => true, block: async () => {},
  });
  await coordinator.submit('connect', 'first');
  const opposite = coordinator.submit('disconnect', 'next'); await oppositePending;
  expect(coordinator.currentRevision()).toBe(-1);
  releaseAccept(); await opposite; expect(coordinator.currentRevision()).toBe(2);
});

it('waits when an identical retry is accepted before the original intent', async () => {
  let releaseFirst!: () => void; let firstWaiting!: () => void;
  const waiting = new Promise<void>((resolve) => { firstWaiting = resolve; });
  let calls = 0;
  const apply = vi.fn(async () => true);
  const coordinator = createLocalCoordinator({
    accept: async () => { if (++calls === 1) { firstWaiting(); await new Promise<void>((resolve) => { releaseFirst = resolve; }); } return { operationId: 'one', revision: 1, status: 'pending' }; },
    apply, block: async () => {},
  });
  const first = coordinator.submit('connect', 'one'); await waiting;
  const retry = coordinator.submit('connect', 'two');
  await Promise.resolve(); await Promise.resolve();
  expect(apply).not.toHaveBeenCalled(); expect(coordinator.currentRevision()).toBe(-1);
  releaseFirst();
  expect((await first).status).toBe('pending'); expect((await retry).status).toBe('pending'); expect(apply).toHaveBeenCalledOnce();
});

it('joins the in-flight recovery of the same operation', async () => {
  let release!: () => void; let recoveryStarted!: () => void; let attempts = 0;
  const running = new Promise<void>((resolve) => { recoveryStarted = resolve; });
  const apply = vi.fn(async () => { if (++attempts === 1) return false; recoveryStarted(); await new Promise<void>((resolve) => { release = resolve; }); return true; });
  const coordinator = createLocalCoordinator({ accept: async () => ({ operationId: 'one', revision: 1, status: 'pending' }), apply, block: async () => {} });
  expect((await coordinator.submit('connect', 'first')).status).toBe('error');
  const recovery = coordinator.recover('connect', { operationId: 'one', revision: 1, status: 'pending' }, coordinator.generation());
  await running; const retry = coordinator.submit('connect', 'retry');
  release(); expect(await recovery).toBe(true); expect((await retry).status).toBe('completed'); expect(apply).toHaveBeenCalledTimes(2);
});

it('does not block a newer operation when a stale failed idempotency key is retried', async () => {
  const block = vi.fn(async () => {});
  const coordinator = createLocalCoordinator({
    accept: async (_action, key) => key === 'stale' ? { operationId: 'old', revision: 1, status: 'error' } : { operationId: 'current', revision: 2, status: 'completed' },
    apply: async () => true, block,
  });
  await coordinator.submit('connect', 'current');
  const before = block.mock.calls.length;
  expect((await coordinator.submit('connect', 'stale')).status).toBe('error');
  expect(coordinator.currentRevision()).toBe(2); expect(block).toHaveBeenCalledTimes(before);
});
