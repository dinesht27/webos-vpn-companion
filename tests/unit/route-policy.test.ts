import { describe, expect, it, vi } from 'vitest';
import { RoutePolicy } from '../../apps/local-gateway/src/infrastructure/route-policy.js';

describe('routing policy', () => {
  it('starts blocked and permits tunnel access only with a fresh verified revision', async () => {
    const backend = { block: vi.fn(async () => {}), tunnelLease: vi.fn(async () => {}), normal: vi.fn(async () => {}) };
    const route = new RoutePolicy(backend, () => 1);
    expect(await route.allowTunnel({ revision: 1, verified: true, ttlMs: 30000 })).toBe(false);
    await route.start();
    expect(await route.allowTunnel({ revision: 0, verified: true, ttlMs: 30000 })).toBe(false);
    expect(await route.allowTunnel({ revision: 1, verified: true, ttlMs: 30000 })).toBe(true);
    expect(backend.tunnelLease).toHaveBeenCalledWith(30000);
  });
  it('blocks if tunnel policy cannot be installed and refuses unconfirmed normal routing', async () => {
    const backend = { block: vi.fn(async () => {}), tunnelLease: vi.fn(async () => { throw new Error('failure'); }), normal: vi.fn(async () => {}) };
    const route = new RoutePolicy(backend, () => 1);
    await route.start();
    expect(await route.allowTunnel({ revision: 1, verified: true, ttlMs: 30000 })).toBe(false);
    expect(backend.block).toHaveBeenCalledTimes(2);
    expect(await route.restoreNormal(false)).toBe(false);
    expect(backend.normal).not.toHaveBeenCalled();
  });
});
