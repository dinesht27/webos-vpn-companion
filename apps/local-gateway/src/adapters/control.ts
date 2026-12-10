import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
const input = z.object({ idempotencyKey: z.string().min(1).max(128) }).strict();
type Action = 'connect' | 'disconnect';
type Proxy = (action: Action, key: string) => Promise<{ operationId: string; revision: number; status: 'pending' | 'completed' | 'error' }>;
/** Register admitted-TV and TLS protections before exposing these routes. */
export function registerLocalControlRoutes(app: FastifyInstance, proxy: Proxy): void {
  for (const action of ['connect', 'disconnect'] as const) {
    app.post(`/${action}`, async (request, reply) => {
      const parsed = input.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ code: 'invalid_request', message: 'Invalid request.' });
      try { return reply.code(202).send(await proxy(action, parsed.data.idempotencyKey)); }
      catch { return reply.code(503).send({ code: 'unavailable', message: 'Control unavailable; check the gateway.' }); }
    });
  }
}
