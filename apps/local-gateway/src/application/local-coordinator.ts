export type LocalAction = 'connect' | 'disconnect';
export interface Accepted { operationId: string; revision: number; status: 'pending' | 'completed' | 'error' }
export interface CoordinatorPorts {
  accept(action: LocalAction, key: string): Promise<Accepted>;
  apply(action: LocalAction, revision: number, operationId: string): Promise<boolean>;
  block(): Promise<void>;
}
/** Local actions remain blocked until the gateway's verified control flow enables a route. */
export function createLocalCoordinator(ports: CoordinatorPorts) {
  let revision = 0;
  let requested: LocalAction | null = null;
  let generation = 0;
  let accepting = 0;
  const acceptanceWaiters: Array<() => void> = [];
  const waitForStableAcceptance = () => accepting ? new Promise<void>((resolve) => acceptanceWaiters.push(resolve)) : Promise.resolve();
  const started = new Map<string, Promise<Accepted>>();
  return {
    currentRevision: () => accepting ? -1 : revision,
    generation: () => generation,
    async recover(action: LocalAction, operation: Accepted, expectedGeneration: number): Promise<boolean> {
      if (generation !== expectedGeneration || operation.revision < revision || operation.status === 'error') return false;
      revision = operation.revision; requested = action;
      const work = (async (): Promise<Accepted> => {
        let applied = false;
        try { applied = await ports.apply(action, operation.revision, operation.operationId); }
        catch { await ports.block(); }
        return { ...operation, status: applied && generation === expectedGeneration && revision === operation.revision ? 'completed' : 'error' };
      })();
      // Publish the in-flight recovery before awaiting it, so identical retries join it.
      started.set(operation.operationId, work);
      return (await work).status === 'completed';
    },
    async submit(action: LocalAction, key: string): Promise<Accepted> {
      const changed = requested !== action;
      if (changed) { generation++; accepting++; requested = action; }
      let operation: Accepted;
      try {
        // Only a changed intent invalidates the old revision while acceptance is pending.
        if (changed) await ports.block();
        operation = await ports.accept(action, key);
      } catch {
        if (changed) await ports.block();
        throw new Error('Control unavailable');
      } finally { if (changed && --accepting === 0) acceptanceWaiters.splice(0).forEach((resolve) => resolve()); }
      // A same-intent response may race ahead of the first accepted intent.
      await waitForStableAcceptance();
      if (!Number.isSafeInteger(operation.revision) || operation.revision < 0 || !operation.operationId) { await ports.block(); throw new Error('Invalid operation'); }
      if (operation.revision < revision) return { ...operation, status: 'error' };
      if (operation.revision > revision) revision = operation.revision;
      if (operation.status === 'error') { await ports.block(); return operation; }
      const existing = started.get(operation.operationId);
      if (existing) return existing;
      const work = (async (): Promise<Accepted> => {
        try {
          if (!await ports.apply(action, operation.revision, operation.operationId)) { await ports.block(); return { ...operation, status: 'error' }; }
        } catch { await ports.block(); return { ...operation, status: 'error' }; }
        return operation;
      })();
      started.set(operation.operationId, work);
      return work;
    },
  };
}
