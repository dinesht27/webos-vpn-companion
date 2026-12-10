import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
const observation = z.object({
  operationId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  revision: z.number().int().nonnegative().safe(),
  state: z.enum(['disconnected', 'connecting', 'connected', 'disconnecting', 'degraded', 'error']),
  health: z.enum(['healthy', 'degraded', 'unavailable']),
  probeOk: z.boolean(), region: z.string().max(64).nullable(), databaseVersion: z.string().max(128).nullable(),
  databaseUpdatedAt: z.iso.datetime().nullable(), observedAt: z.iso.datetime(),
}).strict();
export type ObservationInput = z.infer<typeof observation>;
export interface ObservationService { record(input: ObservationInput): Promise<boolean> }
/** Requires the authenticated gateway security hook to be registered first. */
export function registerObservationRoutes(app: FastifyInstance, service: ObservationService, now: () => number = Date.now): void {
  app.post('/v1/observations', async (request, reply) => {
    const parsed = observation.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ code: 'invalid_request', message: 'Invalid observation.' });
    const value = parsed.data;
    const age = now() - Date.parse(value.observedAt);
    if (!Number.isFinite(age) || age < 0 || age >= 30_000) return reply.code(400).send({ code: 'stale_observation', message: 'Observation is not current.' });
    if (value.state === 'connected') {
      const built = value.databaseUpdatedAt ? Date.parse(value.databaseUpdatedAt) : NaN;
      if (value.health !== 'healthy' || !value.probeOk || value.region !== 'South India' || !value.databaseVersion || !Number.isFinite(built) || built > now() || now() - built > 7 * 86400_000) return reply.code(400).send({ code: 'unverified', message: 'Connection is not verified.' });
    }
    try {
      return await service.record(value) ? reply.code(202).send({ accepted: true }) : reply.code(409).send({ code: 'stale_revision', message: 'Observation is stale.' });
    } catch { return reply.code(503).send({ code: 'unavailable', message: 'Status unavailable.' }); }
  });
}
