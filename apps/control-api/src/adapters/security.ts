import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

export interface SecurityOptions {
  tokenProvider: () => Promise<string>;
  audit: (event: { actorClass: string; eventType: string; outcome: string }) => Promise<void>;
  now?: () => number;
}
function equalCredential(actual: string, expected: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(actual), hash(expected));
}
/** Register before protected routes. The gateway is the only authenticated principal. */
export function registerSecurity(app: FastifyInstance, options: SecurityOptions): void {
  const buckets = new Map<string, { start: number; count: number }>();
  const now = options.now ?? Date.now;
  app.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    const header = request.headers.authorization;
    let expected: string;
    try { expected = await options.tokenProvider(); } catch {
      await options.audit({ actorClass: 'gateway', eventType: 'auth', outcome: 'unavailable' });
      return reply.code(503).send({ code: 'auth_unavailable', message: 'Authentication unavailable.' });
    }
    if (!expected || !header?.startsWith('Bearer ') || !equalCredential(header.slice(7), expected)) {
      await options.audit({ actorClass: 'gateway', eventType: 'auth', outcome: 'rejected' });
      return reply.code(401).send({ code: 'unauthorized', message: 'Authentication required.' });
    }
    const read = request.method === 'GET' || request.method === 'HEAD';
    const key = read ? 'status' : 'mutation';
    const time = now();
    let bucket = buckets.get(key);
    if (!bucket || time < bucket.start || time - bucket.start >= 60_000) bucket = { start: time, count: 0 };
    bucket.count += 1;
    buckets.set(key, bucket);
    if (bucket.count > (read ? 30 : 10)) {
      await options.audit({ actorClass: 'gateway', eventType: 'rate_limit', outcome: 'rejected' });
      return reply.code(429).send({ code: 'rate_limited', message: 'Try again later.' });
    }
  });
}

/** Fail closed without returning exception details or request content. */
export function registerSafeErrors(app: FastifyInstance): void {
  app.setErrorHandler((error, _request, reply) => {
    const status = typeof error === 'object' && error !== null && 'validation' in error ? 400 : 500;
    void reply.code(status).send({ code: status === 400 ? 'invalid_request' : 'internal_error', message: status === 400 ? 'Invalid request.' : 'Request could not be completed.' });
  });
}

/** Route handlers supply a strict schema; never include rejected values in errors. */
export function parseRequest<T>(schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } }, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new InvalidRequestError();
  return result.data;
}
export class InvalidRequestError extends Error {
  readonly validation = true;
  constructor() { super('Invalid request'); }
}
