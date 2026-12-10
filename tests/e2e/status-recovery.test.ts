import { describe, expect, it } from 'vitest';
import { safeDisplayState } from '../../apps/webos-tv/src/screens/connection.js';
import { createTunnelConfirmation } from '../../apps/local-gateway/src/application/confirmation-monitor.js';

describe('status recovery scenarios', () => {
  it('blocks on network loss, incorrect region, or probe failure', async () => {
    for (const scenario of ['network', 'region', 'probe'] as const) {
      let blocked = false;
      const monitor = createTunnelConfirmation({
        currentRevision: () => 1,
        tunnelActive: async () => scenario !== 'network',
        egress: async () => scenario === 'probe' ? null : '192.0.2.10',
        region: async () => scenario === 'region' ? null : 'South India',
        regionLeaseLifetimeMs: () => 60_000,
        block: async () => { blocked = true; }, allowTunnel: async () => true,
      });
      expect(await monitor.check()).toBe(false); expect(blocked).toBe(true);
    }
  });
  it('blocks if a required component is unavailable', async () => {
    let blocked = false;
    const monitor = createTunnelConfirmation({ currentRevision: () => 1, tunnelActive: async () => { throw new Error('unavailable'); }, egress: async () => null, region: async () => null, regionLeaseLifetimeMs: () => 60_000, block: async () => { blocked = true; }, allowTunnel: async () => true });
    expect(await monitor.check()).toBe(false);
    expect(blocked).toBe(true);
  });
  it('does not present stale or missing confirmation as connected', () => {
    const confirmed = { state: 'connected' as const, region: 'South India', health: 'healthy', confirmed: true, confirmationAgeSeconds: 1 };
    expect(safeDisplayState(confirmed)).toBe('connected');
    expect(safeDisplayState({ ...confirmed, confirmationAgeSeconds: 30 })).toBe('error');
    expect(safeDisplayState({ ...confirmed, confirmed: false })).toBe('error');
    expect(safeDisplayState({ ...confirmed, state: 'degraded' })).toBe('degraded');
  });
});
