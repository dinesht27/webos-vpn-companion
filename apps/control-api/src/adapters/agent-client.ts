import { request } from 'node:http';
import { isAbsolute } from 'node:path';

export interface AgentCommand { operationId: string; revision: number; action: 'connect' | 'disconnect' }
/** Unix socket access must be restricted to the service identities by filesystem permissions. */
export function createAgentDispatcher(socketPath: string) {
  if (!isAbsolute(socketPath) || socketPath.includes('\0')) throw new Error('Invalid agent socket');
  return async (command: AgentCommand, signal: AbortSignal): Promise<void> => {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(command.operationId) || !Number.isSafeInteger(command.revision) || command.revision < 0 || !['connect', 'disconnect'].includes(command.action)) throw new Error('Invalid agent command');
    const body = JSON.stringify(command);
    await new Promise<void>((resolve, reject) => {
      const outgoing = request({ socketPath, path: '/internal/commands', method: 'POST', signal, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, (response) => {
        let payload = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => { if (payload.length < 4096) payload += chunk.slice(0, 4096 - payload.length); });
        response.once('end', () => {
          if (response.statusCode !== 202) return reject(new Error('Agent request failed'));
          try {
            const result = JSON.parse(payload) as Record<string, unknown>;
            if (result.operationId !== command.operationId || result.revision !== command.revision || result.action !== command.action || result.prepared !== true || (command.action === 'disconnect' && result.tunnelActive !== false) || (command.action === 'connect' && result.tunnelActive !== null) || typeof result.observedAt !== 'string' || !Number.isFinite(Date.parse(result.observedAt))) throw new Error('Invalid agent observation');
            resolve();
          } catch { reject(new Error('Agent request failed')); }
        });
        response.once('error', () => reject(new Error('Agent request failed')));
      });
      outgoing.once('error', () => reject(new Error('Agent request failed')));
      outgoing.end(body);
    });
  };
}

/** Confirm the cloud peer's current handshake after the local tunnel has started. */
export function createAgentConfirmation(socketPath: string) {
  if (!isAbsolute(socketPath) || socketPath.includes('\0')) throw new Error('Invalid agent socket');
  return async (operationId: string, revision: number): Promise<boolean> => {
    const body = JSON.stringify({ operationId, revision, action: 'connect' });
    return await new Promise<boolean>((resolve) => {
      const outgoing = request({ socketPath, path: '/internal/confirm', method: 'POST', signal: AbortSignal.timeout(7000), headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, (response) => {
        let payload = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => { if (payload.length < 4096) payload += chunk.slice(0, 4096 - payload.length); });
        response.once('end', () => {
          try { const result = JSON.parse(payload) as Record<string, unknown>; const time = typeof result.observedAt === 'string' ? Date.parse(result.observedAt) : NaN; resolve(response.statusCode === 200 && result.operationId === operationId && result.revision === revision && result.tunnelActive === true && Number.isFinite(time) && Date.now() - time >= 0 && Date.now() - time < 30000); }
          catch { resolve(false); }
        });
        response.once('error', () => resolve(false));
      });
      outgoing.once('error', () => resolve(false)); outgoing.end(body);
    });
  };
}
