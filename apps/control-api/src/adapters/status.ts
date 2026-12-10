import type { FastifyInstance } from 'fastify';

export type ObservedState = 'disconnected' | 'connecting' | 'connected' | 'disconnecting' | 'degraded' | 'error';
export interface StatusSnapshot {
  desiredRevision?: number; operationId?: string | null;
  desiredState: 'connected' | 'disconnected'; observedState: ObservedState; health: 'healthy' | 'degraded' | 'unavailable';
  observedAt: number | null; databaseUpdatedAt: number | null; databaseVersion: string | null;
  probeOk: boolean; region: string | null;
}
export function renderStatus(input: StatusSnapshot, nowMs: number) {
  const age = input.observedAt === null ? null : (nowMs - input.observedAt) / 1000;
  const confirmed = age !== null && age >= 0 && age < 30 && input.observedState === 'connected' && input.health === 'healthy' && input.probeOk && input.region === 'South India' && !!input.databaseVersion && input.databaseUpdatedAt !== null && input.databaseUpdatedAt <= nowMs && nowMs - input.databaseUpdatedAt <= 7 * 86400_000;
  const fresh = age !== null && age >= 0 && age < 30;
  const observedState: ObservedState = (input.observedState === 'connected' && !confirmed) || (input.observedState === 'disconnected' && !fresh) ? 'error' : input.observedState;
  return { desiredState: input.desiredState, desiredRevision: input.desiredRevision ?? 0, operationId: input.operationId ?? null, observedState, region: 'South India' as const, gatewayHealth: input.health, observedAt: input.observedAt === null ? null : new Date(input.observedAt).toISOString(), confirmationAgeSeconds: age !== null && age >= 0 ? age : null, errorCode: observedState === 'error' ? 'unverified' : null, recovery: observedState === 'error' ? 'Check gateway health and retry.' : null };
}
export function registerStatusRoutes(app: FastifyInstance, read: () => Promise<StatusSnapshot>, now: () => number = Date.now): void {
  app.get('/v1/status', async (_request, reply) => {
    try { return reply.send(renderStatus(await read(), now())); }
    catch { return reply.code(503).send({ code: 'unavailable', message: 'Status unavailable.' }); }
  });
}

/** Map persisted current-revision observations; malformed or missing data fails closed. */
export function createStatusReader(readRow: () => Promise<Record<string, unknown> | null>): () => Promise<StatusSnapshot> {
  return async () => {
    const row = await readRow();
    if (!row || (row.desired_state !== 'connected' && row.desired_state !== 'disconnected')) throw new Error('Status unavailable');
    const revision = Number(row.desired_revision);
    if (!Number.isSafeInteger(revision) || revision < 0 || (row.operation_id !== null && (typeof row.operation_id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(row.operation_id)))) throw new Error('Status unavailable');
    const validStates: ObservedState[] = ['disconnected', 'connecting', 'connected', 'disconnecting', 'degraded', 'error'];
    const state = validStates.includes(row.state as ObservedState) ? row.state as ObservedState : 'error';
    const health = row.health === 'healthy' || row.health === 'degraded' ? row.health : 'unavailable';
    const time = (value: unknown) => value instanceof Date && Number.isFinite(value.getTime()) ? value.getTime() : null;
    return { desiredState: row.desired_state, desiredRevision: revision, operationId: row.operation_id as string | null, observedState: state, health, observedAt: time(row.observed_at), databaseUpdatedAt: time(row.database_updated_at), databaseVersion: typeof row.database_version === 'string' ? row.database_version : null, probeOk: row.probe_ok === true, region: typeof row.region === 'string' ? row.region : null };
  };
}
