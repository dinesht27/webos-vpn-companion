import { z } from 'zod';
const operation = z.object({ operationId: z.string().min(1), revision: z.number().int().nonnegative().safe(), status: z.enum(['pending', 'completed', 'error']) }).strict();
/** Gateway-only HTTPS client; credentials never pass through the TV-facing response. */
export function createCloudClient(baseUrl: string, credential: () => Promise<string>, fetcher: typeof fetch = fetch) {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) throw new Error('Invalid cloud URL');
  return async (action: 'connect' | 'disconnect', idempotencyKey: string) => {
    const token = await credential();
    if (!token || /[\r\n]/.test(token)) throw new Error('Credential unavailable');
    let response: Response;
    try {
      response = await fetcher(new URL('/v1/operations', base), {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ action, idempotencyKey }),
      });
    } catch { throw new Error('Control unavailable'); }
    if (!response.ok) throw new Error('Control unavailable');
    const payload: unknown = await response.json();
    const parsed = operation.safeParse(payload);
    if (!parsed.success) throw new Error('Invalid control response');
    return parsed.data;
  };
}

/** Fetch authenticated cloud status; local status validation is performed by its route adapter. */
export function createCloudStatusClient(baseUrl: string, credential: () => Promise<string>, fetcher: typeof fetch = fetch): () => Promise<unknown> {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) throw new Error('Invalid cloud URL');
  return async () => {
    const token = await credential();
    if (!token || /[\r\n]/.test(token)) throw new Error('Credential unavailable');
    try {
      const response = await fetcher(new URL('/v1/status', base), { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(5000), headers: { authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error('Status unavailable');
      return await response.json() as unknown;
    } catch { throw new Error('Status unavailable'); }
  };
}

export interface ObservationReport {
  operationId: string; revision: number; state: 'connected' | 'disconnected'; health: 'healthy';
  probeOk: boolean; region: 'South India' | null; databaseVersion: string | null;
  databaseUpdatedAt: string | null; observedAt: string;
}
export function createCloudObservationClient(baseUrl: string, credential: () => Promise<string>, fetcher: typeof fetch = fetch) {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) throw new Error('Invalid cloud URL');
  return async (observation: ObservationReport): Promise<void> => {
    const token = await credential();
    if (!token || /[\r\n]/.test(token)) throw new Error('Credential unavailable');
    try {
      const response = await fetcher(new URL('/v1/observations', base), { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000), headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(observation) });
      if (response.status !== 202) throw new Error('Observation rejected');
    } catch { throw new Error('Observation unavailable'); }
  };
}

/** Deduplicate TV display polling; safety confirmations use a separate uncached reader. */
export function cacheDisplayStatus(read: () => Promise<unknown>, now: () => number = Date.now) {
  let cached: { value: unknown; at: number } | undefined;
  let pending: Promise<unknown> | undefined;
  return async (): Promise<unknown> => {
    if (cached && now() >= cached.at && now() - cached.at < 9500) return cached.value;
    if (!pending) pending = read().then((value) => { cached = { value, at: now() }; return value; }).catch((error: unknown) => { cached = undefined; throw error; }).finally(() => { pending = undefined; });
    return pending;
  };
}
