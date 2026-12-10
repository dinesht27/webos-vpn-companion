import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
const command = z.object({ operationId: z.string().min(1).max(128), revision: z.number().int().nonnegative().safe(), action: z.enum(['connect', 'disconnect']) }).strict();
export interface AgentPorts {
  currentRevision(): Promise<number>;
  healthy?(): Promise<boolean>;
  apply(action: 'connect' | 'disconnect'): Promise<void>;
  /** Return measured state after reconciling; an interface alone is not confirmation. */
  reconcile(action: 'connect' | 'disconnect'): Promise<{ tunnelActive: boolean; observedAt: string }>;
}
/** Register a private authenticated transport before these routes. */
export function registerAgentRoutes(app: FastifyInstance, ports: AgentPorts): void {
  let queue = Promise.resolve();
  const completed = new Map<string, { revision: number; action: 'connect' | 'disconnect'; prepared: boolean; tunnelActive: boolean | null; observedAt: string }>();
  app.get('/health', async (_request, reply) => {
    try { return { healthy: ports.healthy ? await ports.healthy() : false }; }
    catch { return reply.code(503).send({ healthy: false }); }
  });
  app.post('/internal/confirm', async (request, reply) => {
    const parsed = command.safeParse(request.body);
    if (!parsed.success || parsed.data.action !== 'connect') return reply.code(400).send({ code: 'invalid_request' });
    try {
      if (await ports.currentRevision() !== parsed.data.revision) return reply.code(409).send({ code: 'stale_revision' });
      const observation = await ports.reconcile('connect');
      if (!observation.tunnelActive || !Number.isFinite(Date.parse(observation.observedAt)) || await ports.currentRevision() !== parsed.data.revision) return reply.code(503).send({ code: 'tunnel_unconfirmed' });
      return reply.send({ operationId: parsed.data.operationId, revision: parsed.data.revision, tunnelActive: true, observedAt: observation.observedAt });
    } catch { return reply.code(503).send({ code: 'agent_unavailable' }); }
  });
  app.post('/internal/commands', async (request, reply) => {
    const parsed = command.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ code: 'invalid_request', message: 'Invalid command.' });
    const item = parsed.data;
    const run = queue.then(async () => {
      const prior = completed.get(item.operationId);
      if (prior) return prior.revision === item.revision && prior.action === item.action ? { status: 'accepted' as const, ...prior } : { status: 'conflict' as const };
      if (await ports.currentRevision() !== item.revision) return 'stale' as const;
      try { await ports.apply(item.action); }
      catch (error) { try { await ports.reconcile(item.action); } catch { /* Preserve failure; caller remains pending/blocked. */ } throw error; }
      const observation = item.action === 'connect' ? { tunnelActive: null, observedAt: new Date().toISOString() } : await ports.reconcile(item.action);
      if (item.action === 'disconnect' && observation.tunnelActive !== false) return 'unconfirmed' as const;
      if (!Number.isFinite(Date.parse(observation.observedAt)) || await ports.currentRevision() !== item.revision) return 'stale' as const;
      const result = { revision: item.revision, action: item.action, prepared: true, ...observation };
      completed.set(item.operationId, result);
      if (completed.size > 256) completed.delete(completed.keys().next().value as string);
      return { status: 'accepted' as const, ...result };
    });
    queue = run.then(() => undefined, () => undefined);
    try {
      const status = await run;
      if (status === 'stale') return reply.code(409).send({ code: 'stale_revision', message: 'Command is stale.' });
      if (status === 'unconfirmed') return reply.code(503).send({ code: 'tunnel_unconfirmed', message: 'Gateway tunnel state is not confirmed.' });
      if (typeof status === 'object' && status.status === 'conflict') return reply.code(409).send({ code: 'operation_conflict', message: 'Operation identifier conflicts.' });
      return reply.code(202).send({ operationId: item.operationId, ...status });
    } catch { return reply.code(503).send({ code: 'agent_unavailable', message: 'Gateway operation failed.' }); }
  });
}
