import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

const input = z.object({ action: z.enum(['connect', 'disconnect']), idempotencyKey: z.string().min(1).max(128) }).strict();
type Action = z.infer<typeof input>['action'];
export interface OperationResult { operationId: string; revision: number; status: 'pending' | 'completed' | 'error' }
export interface OperationService {
  accept(action: Action, key: string): Promise<OperationResult>;
  find(id: string): Promise<OperationResult | null>;
}
/** Register security and authorization before these routes. */
export function registerOperationRoutes(app: FastifyInstance, service: OperationService): void {
  app.post('/v1/operations', async (request, reply) => {
    const parsed = input.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ code: 'invalid_request', message: 'Invalid request.' });
    try { return reply.code(202).send(await service.accept(parsed.data.action, parsed.data.idempotencyKey)); }
    catch (error) {
      if (error instanceof Error && error.message === 'Idempotency conflict') return reply.code(409).send({ code: 'conflict', message: 'Request conflicts with a previous operation.' });
      return reply.code(503).send({ code: 'unavailable', message: 'Control unavailable.' });
    }
  });
  app.get<{ Params: { id: string } }>('/v1/operations/:id', async (request, reply) => {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(request.params.id)) return reply.code(400).send({ code: 'invalid_request', message: 'Invalid request.' });
    try {
      const result = await service.find(request.params.id);
      return result ? reply.send(result) : reply.code(404).send({ code: 'not_found', message: 'Operation not found.' });
    } catch { return reply.code(503).send({ code: 'unavailable', message: 'Control unavailable.' }); }
  });
}
