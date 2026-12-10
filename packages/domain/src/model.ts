export type DesiredState = 'connected' | 'disconnected';
export type ObservedState = DesiredState | 'connecting' | 'disconnecting' | 'degraded' | 'error';
export type Action = 'connect' | 'disconnect';
export type OperationStatus = 'pending' | 'completed' | 'error';
export interface Profile { id: string; region: 'South India'; desiredState: DesiredState; revision: number }
export interface Observation {
  profileId: string; revision: number; state: ObservedState;
  gatewayHealth: 'healthy' | 'degraded' | 'unavailable'; tunnelProbeSucceeded: boolean;
  configuredRegion: 'South India'; geolocationRegion: string | null;
  databaseVersion: string | null; databaseUpdatedAt: number | null; observedAt: number;
}
export interface ControlOperation { action: Action; idempotencyKey: string; status: OperationStatus; revision: number }

export function createProfile(input: { id: string; region: string; desiredState: DesiredState; revision: number }): Profile {
  if (!input.id || input.region !== 'South India' || !Number.isSafeInteger(input.revision) || input.revision < 0 || !['connected', 'disconnected'].includes(input.desiredState)) throw new Error('Invalid profile');
  return { ...input, region: 'South India' };
}
export function validateObservation(observation: Observation, desiredRevision: number): boolean {
  if (!observation.profileId || !Number.isSafeInteger(observation.revision) || observation.revision < 0 || observation.revision !== desiredRevision ||
    !['disconnected', 'connecting', 'connected', 'disconnecting', 'degraded', 'error'].includes(observation.state) ||
    !['healthy', 'degraded', 'unavailable'].includes(observation.gatewayHealth) || observation.configuredRegion !== 'South India' ||
    !Number.isFinite(observation.observedAt)) return false;
  if (observation.state === 'connected') {
    return observation.gatewayHealth === 'healthy' && observation.tunnelProbeSucceeded && observation.geolocationRegion === 'South India' &&
      !!observation.databaseVersion && observation.databaseUpdatedAt !== null && Number.isFinite(observation.databaseUpdatedAt) &&
      observation.databaseUpdatedAt <= observation.observedAt && observation.observedAt - observation.databaseUpdatedAt <= 7 * 86400_000;
  }
  return true;
}
export function createControlOperation(input: ControlOperation): ControlOperation {
  if (!['connect', 'disconnect'].includes(input.action) || !input.idempotencyKey || input.idempotencyKey.length > 128 ||
    !['pending', 'completed', 'error'].includes(input.status) || !Number.isSafeInteger(input.revision) || input.revision < 0) throw new Error('Invalid operation');
  return { ...input };
}
