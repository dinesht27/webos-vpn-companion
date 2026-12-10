import { recordOperationObservation, type Pool } from '../infrastructure/store.js';
import type { ObservationInput, ObservationService } from './observations.js';

export function createObservationService(pool: Pool, confirm: (operationId: string, revision: number) => Promise<boolean> = async () => false): ObservationService {
  return {
    async record(input: ObservationInput): Promise<boolean> {
      if (input.state === 'connected' && !await confirm(input.operationId, input.revision)) return false;
      return await recordOperationObservation(pool, input.operationId, {
        revision: input.revision, state: input.state, health: input.health, probeOk: input.probeOk,
        region: input.region, databaseVersion: input.databaseVersion,
        databaseUpdatedAt: input.databaseUpdatedAt ? new Date(input.databaseUpdatedAt) : null,
        observedAt: new Date(input.observedAt),
      });
    },
  };
}
