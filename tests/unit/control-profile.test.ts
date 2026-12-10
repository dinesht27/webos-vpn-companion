import { describe, expect, it, vi } from 'vitest';
import { controlProfile } from '../../packages/application/src/control-profile.js';

describe('profile orchestration', () => {
  it('returns the existing operation without dispatching it twice', async () => {
    const dispatch = vi.fn();
    const result = await controlProfile({ accept: async () => ({ operationId: 'one', revision: 1, created: false }), dispatch, fail: vi.fn() }, 'connect', 'key');
    expect(result.operationId).toBe('one');
    expect(dispatch).not.toHaveBeenCalled();
  });
  it('marks a timed-out dispatch as uncertain rather than confirmed', async () => {
    vi.useFakeTimers();
    try {
      const fail = vi.fn(async () => {});
      const promise = controlProfile({ accept: async () => ({ operationId: 'one', revision: 1, created: true }), dispatch: () => new Promise(() => {}), fail }, 'connect', 'key');
      const rejection = expect(promise).rejects.toThrow('Operation timed out');
      await vi.advanceTimersByTimeAsync(20_000);
      await rejection;
      expect(fail).toHaveBeenCalledWith('one', 'timeout');
    } finally { vi.useRealTimers(); }
  });
  it('accepts idempotent opposite intents through the serialized revision port', async () => {
    let revision = 0;
    const calls: string[] = [];
    const ports = {
      async accept(action: 'connect' | 'disconnect', key: string) {
        calls.push(`${action}:${key}`);
        return { operationId: key, revision: ++revision, created: true };
      },
      async dispatch(action: 'connect' | 'disconnect', value: number) { calls.push(`dispatch:${action}:${value}`); },
      async fail() {},
    };
    const first = await controlProfile(ports, 'connect', 'same-key');
    const repeated = await controlProfile({ ...ports, accept: async () => ({ ...first, created: false }) }, 'connect', 'same-key');
    const next = await controlProfile(ports, 'disconnect', 'next-key');
    expect(repeated).toMatchObject({ operationId: first.operationId, revision: first.revision, created: false });
    expect(next.revision).toBeGreaterThan(first.revision);
    expect(calls.filter((call) => call.startsWith('dispatch:'))).toEqual(['dispatch:connect:1', 'dispatch:disconnect:2']);
  });
});
