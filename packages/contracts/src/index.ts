import { z } from 'zod';

export const connectionStateSchema = z.enum([
  'disconnected', 'connecting', 'connected', 'disconnecting', 'degraded', 'error',
]);
export const desiredStateSchema = z.enum(['connected', 'disconnected']);
export const actionSchema = z.enum(['connect', 'disconnect']);
export const operationRequestSchema = z.object({
  action: actionSchema,
  idempotencyKey: z.string().min(1).max(128),
}).strict();
export const operationResponseSchema = z.object({
  operationId: z.string().min(1),
  revision: z.number().int().nonnegative(),
  status: z.enum(['pending', 'completed', 'error']),
  errorCode: z.string().optional(),
}).strict();
export const statusResponseSchema = z.object({
  desiredState: desiredStateSchema,
  observedState: connectionStateSchema,
  region: z.literal('South India'),
  gatewayHealth: z.enum(['healthy', 'degraded', 'unavailable']),
  observedAt: z.iso.datetime().nullable(),
  confirmationAgeSeconds: z.number().nonnegative().nullable(),
  errorCode: z.string().nullable(),
  recovery: z.string().nullable(),
}).strict();
export const localOperationRequestSchema = z.object({ idempotencyKey: z.string().min(1).max(128) }).strict();
export const agentCommandSchema = z.object({ operationId: z.string().min(1), revision: z.number().int().nonnegative(), action: actionSchema }).strict();
export const healthResponseSchema = z.object({ healthy: z.boolean() }).strict();
export const errorResponseSchema = z.object({ code: z.string(), message: z.string() }).strict();
export type ConnectionState = z.infer<typeof connectionStateSchema>;
export type DesiredState = z.infer<typeof desiredStateSchema>;
export type Action = z.infer<typeof actionSchema>;
