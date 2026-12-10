import { randomUUID } from 'node:crypto';
import { acceptOperation, failOperation, getOperation, type Pool } from '../infrastructure/store.js';
import type { OperationResult, OperationService } from './operations.js';

export type Dispatch = (operation: { operationId: string; revision: number; action: 'connect' | 'disconnect' }, signal: AbortSignal) => Promise<void>;
/** The dispatcher must reject or ignore commands whose revision is no longer current. */
export function createOperationService(pool: Pool, dispatch: Dispatch): OperationService {
  return {
    async accept(action, key): Promise<OperationResult> {
      const proposed = randomUUID();
      const accepted = await acceptOperation(pool, { id: proposed, key, action });
      if (accepted.id === proposed) {
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            dispatch({ operationId: accepted.id, revision: accepted.revision, action }, controller.signal),
            new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('timeout')); }, 20_000); }),
          ]);
        } catch {
          await failOperation(pool, accepted.id, controller.signal.aborted ? 'timeout' : 'dispatch_failed');
        } finally { if (timer !== undefined) clearTimeout(timer); }
      }
      const row = await getOperation(pool, accepted.id);
      if (!row || !['pending', 'completed', 'error'].includes(String(row.status))) throw new Error('Operation unavailable');
      return { operationId: accepted.id, revision: accepted.revision, status: row.status as OperationResult['status'] };
    },
    async find(id): Promise<OperationResult | null> {
      const row = await getOperation(pool, id);
      if (!row) return null;
      if (!['pending', 'completed', 'error'].includes(String(row.status))) throw new Error('Operation unavailable');
      const revision = Number(row.revision);
      if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('Operation unavailable');
      return { operationId: String(row.id), revision, status: row.status as OperationResult['status'] };
    },
  };
}
