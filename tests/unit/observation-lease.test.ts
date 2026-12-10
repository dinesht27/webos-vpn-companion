import { describe, expect, it, vi } from 'vitest';
import { ObservationLease } from '../../apps/local-gateway/src/application/observation-lease.js';

describe('observation lease', () => {
  it('starts blocked and expires independently after 30 seconds', async () => {
    vi.useFakeTimers();
    try {
      const block = vi.fn(async () => {});
      const lease = new ObservationLease(block);
      await lease.start();
      expect(block).toHaveBeenCalledTimes(1);
      await lease.renew(true);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(block).toHaveBeenCalledTimes(2);
      expect(lease.valid).toBe(false);
    } finally { vi.useRealTimers(); }
  });
  it('immediately blocks on failed verification', async () => {
    const block = vi.fn(async () => {});
    const lease = new ObservationLease(block);
    await lease.start();
    await lease.renew(false);
    expect(lease.valid).toBe(false);
    expect(block).toHaveBeenCalledTimes(2);
  });
});
