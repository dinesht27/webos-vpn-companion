import { pino, type DestinationStream } from 'pino';

const auditToken = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
export interface AuditEvent { actorClass: string; eventType: string; outcome: string; operationId?: string }
/** Select fields explicitly; do not pass through arbitrary request data. */
export function sanitizeAuditEvent(event: AuditEvent): AuditEvent {
  const values = [event.actorClass, event.eventType, event.outcome, ...(event.operationId === undefined ? [] : [event.operationId])];
  if (!values.every((value) => auditToken.test(value))) throw new Error('Invalid audit event');
  return { actorClass: event.actorClass, eventType: event.eventType, outcome: event.outcome, ...(event.operationId === undefined ? {} : { operationId: event.operationId }) };
}
/** Only structured, allowlisted events can be logged; arbitrary messages are not exposed. */
export function createLogger(destination?: DestinationStream): { audit(event: AuditEvent): void } {
  const logger = destination ? pino({ base: undefined }, destination) : pino({ base: undefined });
  return { audit(event) { logger.info(sanitizeAuditEvent(event)); } };
}
