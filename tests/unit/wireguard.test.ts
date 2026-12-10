import { describe, expect, it, vi } from 'vitest';
import { WireGuardAdapter } from '../../apps/local-gateway/src/infrastructure/wireguard.js';

describe('WireGuard command boundary', () => {
  it('accepts only safe interface names and fixed commands', async () => {
    const run = vi.fn(async (command: string) => ({ success: true, stdout: command === '/usr/sbin/ip' ? '[]' : '' }));
    const adapter = new WireGuardAdapter('wg0', run);
    expect(await adapter.connect({ timeoutMs: 100 })).toEqual({ ok: true, value: undefined });
    expect(run).toHaveBeenCalledWith('/usr/bin/wg-quick', ['up', 'wg0'], 100);
    expect(() => new WireGuardAdapter('wg0;unsafe', run)).toThrow('Invalid interface');
  });
  it('reports safe error codes without command output', async () => {
    const adapter = new WireGuardAdapter('wg0', async () => ({ success: false, stdout: 'synthetic-sensitive-output' }));
    expect(JSON.stringify(await adapter.observe({ timeoutMs: 100 }))).not.toContain('synthetic-sensitive-output');
  });
  it('only treats a confirmed absent interface as a successful repeated disconnect', async () => {
    const absent = new WireGuardAdapter('wg0', async () => ({ success: true, stdout: '[]' }));
    expect(await absent.disconnect({ timeoutMs: 100 })).toEqual({ ok: true, value: undefined });
    const unknown = new WireGuardAdapter('wg0', async () => ({ success: false, stdout: '' }));
    expect((await unknown.disconnect({ timeoutMs: 100 })).ok).toBe(false);
  });

});
