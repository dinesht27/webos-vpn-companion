import { describe, expect, it, vi } from 'vitest';
import { probeEgress } from '../../apps/local-gateway/src/infrastructure/egress-probe.js';

describe('tunnel-bound egress probe', () => {
  it('accepts a valid IP only from a configured HTTPS endpoint and safe interface', async () => {
    const run = vi.fn(async () => '192.0.2.10\n');
    expect(await probeEgress('https://probe.example.invalid/', 'wg0', new AbortController().signal, run)).toBe('192.0.2.10');
    expect(await probeEgress('http://probe.example.invalid/', 'wg0', new AbortController().signal, run)).toBeNull();
    expect(await probeEgress('https://probe.example.invalid/', 'wg0;unsafe', new AbortController().signal, run)).toBeNull();
  });
  it('fails closed for malformed data or transport errors', async () => {
    expect(await probeEgress('https://probe.example.invalid/', 'wg0', new AbortController().signal, async () => 'not-an-ip')).toBeNull();
    expect(await probeEgress('https://probe.example.invalid/', 'wg0', new AbortController().signal, async () => { throw new Error('failure'); })).toBeNull();
  });
});
