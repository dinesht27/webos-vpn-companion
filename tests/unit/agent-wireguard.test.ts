import { describe, expect, it, vi } from 'vitest';
import { hasRecentHandshake, WireGuardAdapter } from '../../apps/gateway-agent/src/infrastructure/wireguard.js';

describe('gateway WireGuard peer verification', () => {
  it('accepts only a recent nonzero handshake timestamp', () => {
    expect(hasRecentHandshake('peer-key\t940', 1000, 180)).toBe(true);
    expect(hasRecentHandshake('peer-key\t0', 1000, 180)).toBe(false);
    expect(hasRecentHandshake('peer-key\t1', 1000, 180)).toBe(false);
    expect(hasRecentHandshake('peer-key\t1001', 1000, 180)).toBe(false);
    expect(hasRecentHandshake('malformed output', 1000, 180)).toBe(false);
  });

  it('does not equate an existing interface with an active peer', async () => {
    const run = vi.fn(async (_command: string, args: string[]) => ({
      success: true,
      stdout: args[0] === '-j' ? '[{"ifname":"wg0"}]' : 'peer-key\t0\n',
    }));
    const adapter = new WireGuardAdapter('wg0', run);
    expect(await adapter.observe({ timeoutMs: 1000 })).toMatchObject({ ok: true, value: { active: false } });
    expect(run).toHaveBeenLastCalledWith('/usr/bin/wg', ['show', 'wg0', 'latest-handshakes'], 1000);
  });
});
