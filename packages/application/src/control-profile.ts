export type Action = 'connect' | 'disconnect';
export interface AcceptedOperation { operationId: string; revision: number; created: boolean }
export interface ControlPorts {
  /** Must serialize intents and preserve the original operation for repeated requests. */
  accept(action: Action, key: string): Promise<AcceptedOperation>;
  dispatch(action: Action, revision: number, signal: AbortSignal): Promise<void>;
  fail(operationId: string, reason: string): Promise<void>;
}
/** Dispatch only newly accepted intents; a timeout is uncertain and requires reconciliation. */
export async function controlProfile(ports: ControlPorts, action: Action, key: string): Promise<AcceptedOperation> {
  const operation = await ports.accept(action, key);
  if (!operation.created) return operation;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      ports.dispatch(action, operation.revision, controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error('Operation timed out')); }, 20_000);
      }),
    ]);
    return operation;
  } catch (error) {
    await ports.fail(operation.operationId, controller.signal.aborted ? 'timeout' : 'dispatch_failed');
    throw error;
  } finally { if (timer !== undefined) clearTimeout(timer); }
}
