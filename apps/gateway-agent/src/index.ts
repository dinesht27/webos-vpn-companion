import Fastify, { type FastifyInstance } from 'fastify';
import { registerAgentRoutes, type AgentPorts } from './adapters/agent-server.js';
/** Listen only on a service-owned Unix socket; caller must configure its filesystem permissions. */
export function buildGatewayAgent(ports: AgentPorts): FastifyInstance {
  const app = Fastify({ logger: false, trustProxy: false });
  registerAgentRoutes(app, ports);
  return app;
}

/** Start only on a fresh socket inside a root/service-owned private directory. */
export async function listenOnPrivateSocket(app: FastifyInstance, socketPath: string): Promise<void> {
  const { lstat, chmod } = await import('node:fs/promises');
  const { dirname, isAbsolute } = await import('node:path');
  if (!isAbsolute(socketPath) || socketPath.includes('\0')) throw new Error('Invalid agent socket');
  const directory = await lstat(dirname(socketPath));
  const uid = process.getuid?.();
  if (!directory.isDirectory() || (directory.mode & 0o077) !== 0 || (directory.uid !== 0 && directory.uid !== uid)) throw new Error('Agent socket directory is not private');
  try { await lstat(socketPath); throw new Error('Agent socket already exists'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  // Start before other asynchronous work: umask is process-wide.
  const previous = process.umask(0o077);
  try { await app.listen({ path: socketPath }); await chmod(socketPath, 0o600); }
  catch { await app.close(); throw new Error('Agent socket unavailable'); }
  finally { process.umask(previous); }
}
