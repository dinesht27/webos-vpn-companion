import { describe, expect, it } from 'vitest';
import { fetchVerifiedCity } from '../../apps/local-gateway/src/infrastructure/geo-update.js';
import { readSecretFile } from '../../apps/local-gateway/src/infrastructure/credentials.js';

// Explicit opt-in; values are paths to service-owned 0600 files, not credentials in the environment.
const enabled = process.env.VPN_GEO_LIVE_TEST === '1';
describe.skipIf(!enabled)('live GeoLite2 City update', () => {
  it('downloads and verifies a fresh City database without exposing credentials', async () => {
    const accountPath = process.env.VPN_MAXMIND_ACCOUNT_FILE;
    const licensePath = process.env.VPN_MAXMIND_LICENSE_FILE;
    if (!accountPath || !licensePath) throw new Error('MaxMind secret file paths are required');
    const [account, license] = await Promise.all([readSecretFile(accountPath), readSecretFile(licensePath)]);
    const lookup = await fetchVerifiedCity(account, license);
    expect(await lookup('not-an-ip')).toBeNull();
  }, 120_000);
});
