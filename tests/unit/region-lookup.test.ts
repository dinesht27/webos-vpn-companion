import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyGeoDatabase, lookupSouthIndia, openVerifiedCitySnapshot } from '../../apps/local-gateway/src/infrastructure/region-lookup.js';

describe('region lookup safety', () => {
  const data = Buffer.from('synthetic database');
  const digest = createHash('sha256').update(data).digest('hex');
  it('rejects stale, mismatched and future database metadata', () => {
    expect(verifyGeoDatabase(data, digest, 1000, 1001)).toBe(true);
    expect(verifyGeoDatabase(data, '0'.repeat(64), 1000, 1001)).toBe(false);
    expect(verifyGeoDatabase(data, digest, 1000, 1000 + 7 * 86400_000 + 1)).toBe(false);
    expect(verifyGeoDatabase(data, digest, 1002, 1001)).toBe(false);
  });
  it('accepts only a verified Indian South India subdivision', async () => {
    expect(await lookupSouthIndia(async () => ({ country: 'IN', subdivision: 'TG' }), '192.0.2.10')).toBe('South India');
    expect(await lookupSouthIndia(async () => ({ country: 'IN', subdivision: 'DL' }), '192.0.2.10')).toBeNull();
    expect(await lookupSouthIndia(async () => null, '192.0.2.10')).toBeNull();
  });
  it('uses verified snapshot bytes and expires lookups when the database ages out', async () => {
    let now = 1001;
    class Reader {
      metadata = { buildEpoch: new Date(1000), databaseType: 'GeoLite2-City' };
      constructor(_data: Buffer) {}
      get() { return { country: { iso_code: 'IN' }, subdivisions: [{ iso_code: 'TG' }] }; }
    }
    const lookup = await openVerifiedCitySnapshot(data, { sha256: digest, builtAtMs: 1000 }, () => now, async () => ({ Reader }));
    expect(await lookup('192.0.2.10')).toBe('South India');
    now = 1000 + 7 * 86400_000 + 1;
    expect(await lookup('192.0.2.10')).toBeNull();
  });

});
