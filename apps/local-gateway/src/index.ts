import Fastify, { type FastifyInstance } from 'fastify';
import { registerAdmission, type createAdmissionService } from './adapters/admission.js';
import { registerLocalControlRoutes } from './adapters/control.js';
import { registerLocalStatus } from './adapters/status.js';

type AdmissionService = ReturnType<typeof createAdmissionService>;
type Action = 'connect' | 'disconnect';
type ControlProxy = (action: Action, key: string) => Promise<{ operationId: string; revision: number; status: 'pending' | 'completed' | 'error' }>;
/** TLS material is supplied by the local secret store and never forwarded to the TV. */
export async function buildLocalGateway(tls: { key: Buffer; cert: Buffer }, admission: AdmissionService, control: ControlProxy, status: () => Promise<unknown>): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, trustProxy: false, https: tls });
  await registerAdmission(app, admission);
  registerLocalControlRoutes(app, control);
  registerLocalStatus(app, status);
  return app;
}
