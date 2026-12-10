import { describe, expect, it, vi } from 'vitest';
import { ConfirmationMonitor, createTunnelConfirmation } from '../../apps/local-gateway/src/application/confirmation-monitor.js';

describe('active confirmation', () => {
  it('only renews a verified current-revision result', async () => {
    const block = vi.fn(async () => {});
    const renew = vi.fn(async () => {});
    const monitor = new ConfirmationMonitor({ probe: async () => ({ active: true, region: 'South India', revision: 3, leaseMs: 30_000 }), block, renew }, () => 3);
    expect(await monitor.check()).toBe(true);
    expect(renew).toHaveBeenCalledTimes(1);
    const stale = new ConfirmationMonitor({ probe: async () => ({ active: true, region: 'South India', revision: 2, leaseMs: 30_000 }), block, renew }, () => 3);
    expect(await stale.check()).toBe(false);
    expect(block).toHaveBeenCalled();
  });
  it('blocks on wrong region and a probe timeout', async () => {
    vi.useFakeTimers();
    try {
      const block = vi.fn(async () => {});
      const monitor = new ConfirmationMonitor({ probe: () => new Promise(() => {}), block, renew: async () => {} }, () => 1);
      const result = monitor.check();
      await vi.advanceTimersByTimeAsync(5000);
      expect(await result).toBe(false);
      expect(block).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });
  it('runs initial and periodic probes and blocks on stop', async () => {
    vi.useFakeTimers();
    try {
      const probe = vi.fn(async () => ({ active: true, region: 'South India', revision: 1, leaseMs: 30_000 }));
      const block = vi.fn(async () => {});
      const monitor = new ConfirmationMonitor({ probe, block, renew: async () => {} }, () => 1);
      await monitor.start();
      expect(probe).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(probe).toHaveBeenCalledTimes(2);
      await monitor.stop();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(probe).toHaveBeenCalledTimes(2);
      expect(block).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
  });

  it('requires active tunnel and verified egress before granting a kernel lease', async () => {
    const allow = vi.fn(async () => true);
    const block = vi.fn(async () => {});
    const monitor = createTunnelConfirmation({ currentRevision: () => 1, tunnelActive: async () => true, egress: async () => '192.0.2.10', region: async () => 'South India', regionLeaseLifetimeMs: () => 60_000, block, allowTunnel: allow });
    expect(await monitor.check()).toBe(true);
    expect(allow).toHaveBeenCalledWith(1, 30_000);
    const unverified = createTunnelConfirmation({ currentRevision: () => 1, tunnelActive: async () => true, egress: async () => '192.0.2.10', region: async () => null, regionLeaseLifetimeMs: () => 60_000, block, allowTunnel: allow });
    expect(await unverified.check()).toBe(false);
    expect(allow).toHaveBeenCalledOnce();
    const expired = createTunnelConfirmation({ currentRevision: () => 1, tunnelActive: async () => true, egress: async () => '192.0.2.10', region: async () => 'South India', regionLeaseLifetimeMs: () => 0, block, allowTunnel: allow });
    expect(await expired.check()).toBe(false);
    expect(allow).toHaveBeenCalledOnce();
  });

});
