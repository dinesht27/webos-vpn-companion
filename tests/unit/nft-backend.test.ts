import { describe, expect, it, vi } from 'vitest';
import { NftRouteBackend } from '../../apps/local-gateway/src/infrastructure/nft-backend.js';

describe('nftables policy batch generation', () => {
  it('uses a bounded kernel lease and blocks unvalidated addresses', async () => {
    const run = vi.fn(async () => {});
    const backend = new NftRouteBackend('192.0.2.10', '02:00:00:00:00:10', run);
    await backend.tunnelLease(30_000);
    expect(run.mock.calls[0]?.[0]).toContain('timeout 30000ms');
    expect(run.mock.calls[0]?.[0]).toContain('tunnel_tv_mac { 02:00:00:00:00:10');
    await expect(backend.tunnelLease(30_001)).rejects.toThrow();
    expect(() => new NftRouteBackend('192.0.2.1;invalid', '02:00:00:00:00:10', run)).toThrow();
    expect(() => new NftRouteBackend('192.0.2.10', 'invalid', run)).toThrow();
  });
});
