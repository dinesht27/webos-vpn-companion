import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { extractCityDatabase, GeoDatabaseManager, verifyArchive, fetchVerifiedCity } from '../../apps/local-gateway/src/infrastructure/geo-update.js';

function archive(name: string, value: string): Buffer {
  const header = Buffer.alloc(512);
  header.write(name, 0, 'utf8'); header.write(Buffer.byteLength(value).toString(8).padStart(11, '0') + '\0', 124, 'ascii'); header[156] = 48;
  const data = Buffer.alloc(512); data.write(value);
  return gzipSync(Buffer.concat([header, data, Buffer.alloc(1024)]));
}
describe('geographic update', () => {
  it('only reads the expected regular database entry without extracting files', () => {
    expect(extractCityDatabase(archive('GeoLite2-City_20261208/GeoLite2-City.mmdb', 'synthetic')).toString()).toBe('synthetic');
    expect(() => extractCityDatabase(archive('../../unsafe', 'synthetic'))).toThrow('missing');
  });
  it('rejects tampered archives and mismatched manifests', () => {
    const bytes = archive('GeoLite2-City_20261208/GeoLite2-City.mmdb', 'synthetic');
    const digest = createHash('sha256').update(bytes).digest('hex');
    expect(() => verifyArchive(bytes, `${digest}  GeoLite2-City_20261208.tar.gz`)).not.toThrow();
    expect(() => verifyArchive(bytes, `${'0'.repeat(64)}  GeoLite2-City_20261208.tar.gz`)).toThrow('verification');
  });
  it('never sends MaxMind credentials to the redirected download host', async () => {
    const bytes = archive('GeoLite2-City_20261208/GeoLite2-City.mmdb', 'synthetic');
    const digest = createHash('sha256').update(bytes).digest('hex');
    const redirectedHeaders: HeadersInit[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = new URL(String(input));
      if (url.hostname === 'download.maxmind.com') {
        return new Response(null, { status: 302, headers: { location: `https://mm-prod-geoip-databases.a2649acb697e2c09b632799562c076f2.r2.cloudflarestorage.com/${url.searchParams.get('suffix')}` } });
      }
      redirectedHeaders.push(init?.headers ?? {});
      if (url.pathname.endsWith('.sha256')) return new Response(`${digest}  GeoLite2-City_20261208.tar.gz`);
      return new Response(bytes);
    };
    await expect(fetchVerifiedCity('1234', 'synthetic-license', fetcher)).rejects.toThrow('Geographic update failed');
    expect(redirectedHeaders).toHaveLength(2);
    for (const header of redirectedHeaders) expect(new Headers(header).has('authorization')).toBe(false);
  });
  it('keeps only a fresh verified lookup after an update failure and expires it fail-closed', async () => {
    let fail = false;
    let now = Date.parse('2026-12-10T00:00:00.000Z');
    const manager = new GeoDatabaseManager(async () => { if (fail) throw new Error('unavailable'); return Object.assign(async () => 'South India' as const, { metadata: { databaseVersion: 'synthetic', databaseUpdatedAt: new Date(now - 7 * 86400_000 + 5_000).toISOString(), archiveSha256: 'a'.repeat(64) } }); }, () => now);
    expect(await manager.region('192.0.2.10')).toBeNull();
    expect(await manager.refresh()).toBe(true);
    expect(manager.leaseLifetimeMs()).toBe(5_000);
    expect(await manager.region('192.0.2.10')).toBe('South India');
    fail = true;
    expect(await manager.refresh()).toBe(true);
    expect(manager.isFresh()).toBe(true);
    expect(await manager.region('192.0.2.10')).toBe('South India');
    now += 5_000;
    expect(manager.leaseLifetimeMs()).toBe(0);
    expect(await manager.region('192.0.2.10')).toBeNull();
    expect(manager.metadata).toBeNull();
  });

  it('rejects missing or malformed checksum evidence before a region lookup can lease routes', async () => {
    const manager = new GeoDatabaseManager(async () => Object.assign(async () => 'South India' as const, { metadata: { databaseVersion: 'synthetic', databaseUpdatedAt: new Date().toISOString(), archiveSha256: 'not-a-checksum' } }));
    expect(await manager.refresh()).toBe(false);
    expect(manager.leaseLifetimeMs()).toBe(0);
    expect(await manager.region('192.0.2.10')).toBeNull();
  });
});
