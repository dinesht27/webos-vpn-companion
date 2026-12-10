import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { buildControlApi } from '../index.js';
import { createAgentDispatcher, createAgentConfirmation } from '../adapters/agent-client.js';
import { createOperationService } from '../adapters/operation-service.js';
import { createObservationService } from '../adapters/observation-service.js';
import { createStatusReader } from '../adapters/status.js';
import { readCurrentSnapshot, recordAudit, type Pool } from './store.js';

export async function readServiceSecret(path: string): Promise<string> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await file.stat();
    if (!info.isFile() || (info.mode & 0o7777) !== 0o600 || (info.uid !== 0 && info.uid !== process.getuid?.())) throw new Error('Invalid secret file');
    const value = (await file.readFile('utf8')).trim();
    if (!value) throw new Error('Missing secret');
    return value;
  } finally { await file.close(); }
}
export interface RuntimeConfig { databaseUrlFile: string; apiTokenFile: string; agentSocket: string; port: number }
export async function createControlRuntime(config: RuntimeConfig) {
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) throw new Error('Invalid API port');
  const moduleName = 'pg';
  const pg = await import(moduleName) as { default: { Pool: new (options: { connectionString: string }) => Pool & { end(): Promise<void> } } };
  const pool = new pg.default.Pool({ connectionString: await readServiceSecret(config.databaseUrlFile) });
  const operations = createOperationService(pool, createAgentDispatcher(config.agentSocket));
  const app = buildControlApi({ tokenProvider: () => readServiceSecret(config.apiTokenFile), audit: (event) => recordAudit(pool, event) }, operations, createStatusReader(() => readCurrentSnapshot(pool)), createObservationService(pool, createAgentConfirmation(config.agentSocket)), async () => { const client = await pool.connect(); try { await client.query('SELECT 1'); return true; } finally { client.release(); } });
  return {
    async start() { try { await app.listen({ host: '127.0.0.1', port: config.port }); } catch { await pool.end(); throw new Error('Control API unavailable'); } },
    async stop() { try { await app.close(); } finally { await pool.end(); } },
  };
}
