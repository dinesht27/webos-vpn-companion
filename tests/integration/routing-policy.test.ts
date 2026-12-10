import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const enabled = process.env.VPN_RUN_PRIVILEGED_ROUTING === '1';
describe('kernel network namespace leak harness', () => {
  it.runIf(enabled)('blocks unknown, IPv6, DNS, and expired lease traffic', () => {
    const output = execFileSync('bash', ['tests/integration/routing-policy.sh'], { encoding: 'utf8', timeout: 60_000 });
    expect(output).toContain('PASS: unknown-state IPv4/IPv6/DNS blocked');
  }, 65_000);

  it.skipIf(!enabled)('requires explicit root opt-in; run validation/staging.md commands on Linux', () => {});
});
