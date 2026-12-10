export interface AdmissionOptions {
  allowedIp: string;
  allowedMac: string;
  allowedHost: string;
  allowedOrigin: string;
  /** Derived from the trusted OS/network interface, never from a client-supplied header. */
  resolveMac: (peerIp: string) => Promise<string | null>;
}
export interface AdmissionRequest { ip: string; host?: string; origin?: string; method: string }
const macFormat = /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i;
export async function admitTv(request: AdmissionRequest, options: AdmissionOptions): Promise<boolean> {
  if (!macFormat.test(options.allowedMac) || request.ip !== options.allowedIp || request.host !== options.allowedHost ||
    (request.origin !== undefined && request.origin !== options.allowedOrigin) || !['GET', 'POST'].includes(request.method)) return false;
  const mac = await options.resolveMac(request.ip);
  return mac !== null && mac.toLowerCase() === options.allowedMac.toLowerCase();
}

export interface TvIdentity { ip: string; mac: string }
/** Configuration changes take effect immediately; callers persist approved identity separately. */
export function createAdmissionService(options: Omit<AdmissionOptions, 'allowedIp' | 'allowedMac'>, initial: TvIdentity | null) {
  let current = initial;
  return {
    revoke(): void { current = null; },
    approve(identity: TvIdentity): void {
      if (!identity.ip || !macFormat.test(identity.mac)) throw new Error('Invalid TV identity');
      current = { ...identity };
    },
    async admit(request: AdmissionRequest): Promise<boolean> {
      const identity = current;
      if (!identity) return false;
      const accepted = await admitTv(request, { ...options, allowedIp: identity.ip, allowedMac: identity.mac });
      return accepted && current === identity;
    },
  };
}

/** Admission must be registered before local control routes. */
export async function registerAdmission(app: import('fastify').FastifyInstance, service: ReturnType<typeof createAdmissionService>, now: () => number = Date.now): Promise<void> {
  const buckets = new Map<string, { started: number; count: number }>();
  app.addHook('onRequest', async (request, reply) => {
    const allowed = await service.admit({ ip: request.ip, host: request.headers.host, origin: request.headers.origin, method: request.method });
    if (!allowed) return reply.code(403).send({ code: 'forbidden', message: 'Device not admitted.' });
    const kind = request.method === 'GET' ? 'read' : 'write';
    const key = `${request.ip}:${kind}`;
    const time = now();
    let bucket = buckets.get(key);
    if (!bucket || time < bucket.started || time - bucket.started >= 60_000) bucket = { started: time, count: 0 };
    bucket.count++;
    buckets.set(key, bucket);
    if (bucket.count > (kind === 'read' ? 30 : 10)) return reply.code(429).send({ code: 'rate_limited', message: 'Try again later.' });
  });
}
