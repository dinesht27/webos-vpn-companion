export type PortError = { code: string; message: string };
export type Result<T> = { ok: true; value: T } | { ok: false; error: PortError };
export type Deadline = { timeoutMs: number };
export type Action = 'connect' | 'disconnect';
export interface TunnelObservation { active: boolean; observedAt: number }
export interface TunnelPort {
  connect(options: Deadline): Promise<Result<void>>;
  disconnect(options: Deadline): Promise<Result<void>>;
  observe(options: Deadline): Promise<Result<TunnelObservation>>;
}
export interface RoutePolicyPort {
  block(options: Deadline): Promise<Result<void>>;
  allowTunnel(options: Deadline): Promise<Result<void>>;
  restoreNormal(options: Deadline): Promise<Result<void>>;
}
export interface EgressProbePort { observe(options: Deadline): Promise<Result<{ publicIp: string }>> }
export interface RegionLookupPort { lookup(ip: string, options: Deadline): Promise<Result<{ region: string }>> }
export interface OperationStore {
  accept(action: Action, idempotencyKey: string): Promise<Result<{ operationId: string; revision: number }>>;
}
export interface ObservationStore { record(observation: TunnelObservation, revision: number): Promise<Result<void>> }
export interface AuditPort { record(event: { type: string; outcome: string }): Promise<Result<void>> }
