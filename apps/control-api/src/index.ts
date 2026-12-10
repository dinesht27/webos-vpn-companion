import Fastify, { type FastifyInstance } from 'fastify';
import { registerSecurity, registerSafeErrors, type SecurityOptions } from './adapters/security.js';
import { registerOperationRoutes, type OperationService } from './adapters/operations.js';
import { registerStatusRoutes, type StatusSnapshot } from './adapters/status.js';
import { registerObservationRoutes, type ObservationService } from './adapters/observations.js';

/** Build without listening; deployment supplies the HTTPS proxy and service dependencies. */
export function buildControlApi(security: SecurityOptions, operations: OperationService, status: () => Promise<StatusSnapshot>, observations: ObservationService, health: () => Promise<boolean> = async () => false): FastifyInstance {
  const app = Fastify({ logger: false, trustProxy: false });
  registerSafeErrors(app);
  registerSecurity(app, security);
  registerOperationRoutes(app, operations);
  registerStatusRoutes(app, status);
  registerObservationRoutes(app, observations);
  app.get('/health', async (_request, reply) => {
    try { if (await health()) return { healthy: true }; } catch { /* fail closed */ }
    return reply.code(503).send({ healthy: false });
  });
  return app;
}
