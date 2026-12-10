import { createHash, timingSafeEqual } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { Reader } from 'maxmind';
import { openVerifiedCitySnapshot } from './region-lookup.js';

const endpoint = 'https://download.maxmind.com/geoip/databases/GeoLite2-City/download';
const redirectHost = 'mm-prod-geoip-databases.a2649acb697e2c09b632799562c076f2.r2.cloudflarestorage.com';
const archiveLimit = 100 * 1024 * 1024;
const extractedLimit = 256 * 1024 * 1024;
/** Parse only the expected regular database entry; never extract archive paths to disk. */
export function extractCityDatabase(archive: Uint8Array): Buffer {
  const tar = gunzipSync(archive, { maxOutputLength: extractedLimit });
  let found: Buffer | undefined;
  for (let offset = 0; offset + 512 <= tar.length;) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const path = prefix ? `${prefix}/${name}` : name;
    const sizeText = header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim();
    if (!/^[0-7]+$/.test(sizeText)) throw new Error('Invalid geographic archive');
    const size = parseInt(sizeText, 8);
    const start = offset + 512;
    if (!Number.isSafeInteger(size) || size < 0 || start + size > tar.length) throw new Error('Invalid geographic archive');
    if (/^GeoLite2-City_\d{8}\/GeoLite2-City\.mmdb$/.test(path) && (header[156] === 0 || header[156] === 48)) {
      if (found) throw new Error('Duplicate geographic database');
      found = Buffer.from(tar.subarray(start, start + size));
    }
    offset = start + Math.ceil(size / 512) * 512;
  }
  if (!found?.length) throw new Error('Geographic database missing');
  return found;
}
export function verifyArchive(data: Uint8Array, manifest: string): void {
  const match = /^([a-fA-F0-9]{64})\s+\*?GeoLite2-City_\d{8}\.tar\.gz\s*$/.exec(manifest.trim());
  if (!match?.[1] || !timingSafeEqual(createHash('sha256').update(data).digest(), Buffer.from(match[1], 'hex'))) throw new Error('Geographic archive verification failed');
}
async function boundedBody(response: Response, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = []; let size = 0;
  if (!response.body) throw new Error('Geographic download unavailable');
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length; if (size > maxBytes) throw new Error('Geographic download too large');
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}
async function download(suffix: 'tar.gz' | 'tar.gz.sha256', auth: string, fetcher: typeof fetch): Promise<Response> {
  let url = new URL(endpoint); url.searchParams.set('suffix', suffix);
  for (let i = 0; i < 3; i++) {
    const response = await fetcher(url, { headers: url.hostname === 'download.maxmind.com' ? { authorization: auth } : {}, redirect: 'manual', signal: AbortSignal.timeout(30_000) });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location'); if (!location) throw new Error('Geographic download unavailable');
      url = new URL(location, url);
      if (url.protocol !== 'https:' || url.hostname !== redirectHost || url.username || url.password) throw new Error('Untrusted geographic download');
      continue;
    }
    if (!response.ok) throw new Error('Geographic download unavailable');
    return response;
  }
  throw new Error('Geographic download unavailable');
}
/** Caller schedules updates; an unsuccessful update must never activate partial or stale data. */
export type VerifiedCityLookup = ((ip: string) => Promise<'South India' | null>) & { metadata: { databaseVersion: string; databaseUpdatedAt: string; archiveSha256: string } };
export async function fetchVerifiedCity(accountId: string, licenseKey: string, fetcher: typeof fetch = fetch, now: () => number = Date.now): Promise<VerifiedCityLookup> {
  if (!/^\d+$/.test(accountId) || !licenseKey || /[\r\n:]/.test(licenseKey)) throw new Error('Invalid geographic credentials');
  const auth = `Basic ${Buffer.from(`${accountId}:${licenseKey}`).toString('base64')}`;
  let archive: Buffer; let manifest: string;
  try {
    const [archiveResponse, manifestResponse] = await Promise.all([download('tar.gz', auth, fetcher), download('tar.gz.sha256', auth, fetcher)]);
    [archive, manifest] = await Promise.all([boundedBody(archiveResponse, archiveLimit), boundedBody(manifestResponse, 4096).then((body) => body.toString('utf8'))]);
    verifyArchive(archive, manifest);
    const database = extractCityDatabase(archive);
    const reader = new Reader(database);
    const builtAtMs = reader.metadata.buildEpoch.getTime();
    const sha256 = createHash('sha256').update(database).digest('hex');
    const lookup = await openVerifiedCitySnapshot(database, { sha256, builtAtMs }, now);
    return Object.assign(lookup, { metadata: { databaseVersion: `GeoLite2-City-${Math.floor(builtAtMs / 1000)}`, databaseUpdatedAt: new Date(builtAtMs).toISOString(), archiveSha256: createHash('sha256').update(archive).digest('hex') } });
  } catch { throw new Error('Geographic update failed'); }
}

export class GeoDatabaseManager {
  private lookup?: VerifiedCityLookup;
  private timer?: ReturnType<typeof setTimeout>;
  private stopped = true;
  constructor(private readonly update: () => Promise<VerifiedCityLookup>, private readonly now: () => number = Date.now) {}
  /** Remaining lifetime is used to cap the kernel lease at the database's 7-day boundary. */
  leaseLifetimeMs(): number {
    if (!this.lookup || !/^[a-f0-9]{64}$/.test(this.lookup.metadata.archiveSha256)) return 0;
    const builtAt = Date.parse(this.lookup.metadata.databaseUpdatedAt);
    const age = this.now() - builtAt;
    return Number.isFinite(age) && age >= 0 && age < 7 * 86400_000 ? 7 * 86400_000 - age : 0;
  }
  isFresh(): boolean { return this.leaseLifetimeMs() > 0; }
  async refresh(): Promise<boolean> {
    try { const candidate = await this.update(); this.lookup = candidate; }
    catch { /* Continue using a still-fresh snapshot; never keep one past its verified lifetime. */ }
    if (!this.isFresh()) { this.lookup = undefined; return false; }
    return true;
  }
  async region(ip: string): Promise<'South India' | null> {
    if (!this.isFresh()) { this.lookup = undefined; return null; }
    const current = this.lookup;
    const result = await current?.(ip) ?? null;
    if (!this.isFresh()) { this.lookup = undefined; return null; }
    return result;
  }
  get metadata(): VerifiedCityLookup['metadata'] | null {
    if (!this.isFresh()) { this.lookup = undefined; return null; }
    return this.lookup?.metadata ?? null;
  }
  async start(): Promise<void> {
    this.stop(); this.stopped = false;
    await this.refresh();
    if (!this.stopped) this.schedule();
  }
  stop(): void { this.stopped = true; if (this.timer !== undefined) clearTimeout(this.timer); this.timer = undefined; }
  private schedule(): void {
    this.timer = setTimeout(() => { void this.refresh().finally(() => { if (!this.stopped) this.schedule(); }); }, 12 * 60 * 60 * 1000);
  }
}
