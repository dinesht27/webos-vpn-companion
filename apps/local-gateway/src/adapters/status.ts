import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
const statusSchema = z.object({ desiredRevision: z.number().int().nonnegative().safe().optional(), operationId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/).nullable().optional(), desiredState: z.enum(['connected', 'disconnected']), observedState: z.enum(['disconnected', 'connecting', 'connected', 'disconnecting', 'degraded', 'error']), region: z.literal('South India'), gatewayHealth: z.enum(['healthy', 'degraded', 'unavailable']), observedAt: z.iso.datetime().nullable(), confirmationAgeSeconds: z.number().nonnegative().nullable(), errorCode: z.string().nullable(), recovery: z.string().nullable() }).strict();
/** Register local TLS and admission hooks before exposing status. */
export function registerLocalStatus(app: FastifyInstance, read: () => Promise<unknown>, now: () => number = Date.now): void {
  app.get('/status', async (_request, reply) => {
    try {
      const parsed = statusSchema.safeParse(await read());
      if (!parsed.success) throw new Error('Invalid status');
      const status = parsed.data;
      const localAge = status.observedAt === null ? null : (now() - Date.parse(status.observedAt)) / 1000;
      if (status.observedState === 'connected' && (status.gatewayHealth !== 'healthy' || status.confirmationAgeSeconds === null || status.confirmationAgeSeconds >= 30 || localAge === null || localAge < 0 || localAge >= 30)) {
        return reply.send({ ...status, observedState: 'error', errorCode: 'unverified', recovery: 'Check gateway health and retry.' });
      }
      return reply.send({ ...status, confirmationAgeSeconds: localAge !== null && localAge >= 0 && status.confirmationAgeSeconds !== null ? Math.max(localAge, status.confirmationAgeSeconds) : status.confirmationAgeSeconds });
    } catch { return reply.code(503).send({ code: 'unavailable', message: 'Status unavailable; check the gateway.' }); }
  });
}
