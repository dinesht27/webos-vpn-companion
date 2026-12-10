import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

const southIndia = new Set(['AP', 'TG', 'TS', 'KA', 'KL', 'TN', 'PY', 'LD']);
const maxAgeMs = 7 * 24 * 60 * 60 * 1000;
/** The expected digest and build timestamp must come from authenticated upstream metadata. */
export function verifyGeoDatabase(data: Uint8Array, expectedSha256: string, builtAtMs: number, nowMs: number): boolean {
  if (!/^[a-f0-9]{64}$/i.test(expectedSha256) || !Number.isFinite(builtAtMs) || !Number.isFinite(nowMs) || builtAtMs > nowMs || nowMs - builtAtMs > maxAgeMs) return false;
  const actual = createHash('sha256').update(data).digest();
  return timingSafeEqual(actual, Buffer.from(expectedSha256, 'hex'));
}
export interface GeoRecord { country: string | null; subdivision: string | null }
/** Reader must be bound to the verified and fresh GeoLite2 City snapshot. */
export async function lookupSouthIndia(reader: (ip: string) => Promise<GeoRecord | null>, ip: string): Promise<'South India' | null> {
  if (!isIP(ip)) return null;
  try {
    const result = await reader(ip);
    return result?.country === 'IN' && result.subdivision !== null && southIndia.has(result.subdivision) ? 'South India' : null;
  } catch { return null; }
}

interface CityResponse { country?: { iso_code?: string }; subdivisions?: Array<{ iso_code?: string }> }
interface CityReader { get(ip: string): CityResponse | null; metadata: { buildEpoch: Date; databaseType: string } }
interface ReaderModule { Reader: new (data: Buffer) => CityReader }
/** Retain and query exactly the verified bytes, preventing a file-swap after verification. */
export async function openVerifiedCitySnapshot(
  data: Buffer,
  metadata: { sha256: string; builtAtMs: number },
  now: () => number = Date.now,
  load: () => Promise<ReaderModule> = async () => {
    const moduleName = 'maxmind';
    return await import(moduleName) as ReaderModule;
  },
): Promise<(ip: string) => Promise<'South India' | null>> {
  const snapshot = Buffer.from(data);
  if (!verifyGeoDatabase(snapshot, metadata.sha256, metadata.builtAtMs, now())) throw new Error('Unverified geographic database');
  let reader: CityReader;
  try { const module = await load(); reader = new module.Reader(snapshot); }
  catch { throw new Error('Geographic database unavailable'); }
  if (reader.metadata?.databaseType !== 'GeoLite2-City') throw new Error('Unexpected geographic database type');
  if (!(reader.metadata?.buildEpoch instanceof Date) || reader.metadata.buildEpoch.getTime() !== metadata.builtAtMs) throw new Error('Geographic database timestamp mismatch');
  return async (ip) => {
    if (!verifyGeoDatabase(snapshot, metadata.sha256, metadata.builtAtMs, now())) return null;
    return lookupSouthIndia(async (address) => {
      const record = reader.get(address);
      return record ? { country: record.country?.iso_code ?? null, subdivision: record.subdivisions?.[0]?.iso_code ?? null } : null;
    }, ip);
  };
}
