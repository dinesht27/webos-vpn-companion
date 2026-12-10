import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { buildGatewayAgent, listenOnPrivateSocket } from '../index.js';
import { WireGuardAdapter } from './wireguard.js';

interface DbClient { query(sql: string): Promise<{ rows: Record<string, unknown>[] }>; release(): void }
interface DbPool { connect(): Promise<DbClient>; end(): Promise<void> }
async function readDatabaseUrl(path: string): Promise<string> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await file.stat();
    if (!info.isFile() || (info.mode & 0o7777) !== 0o600 || (info.uid !== 0 && info.uid !== process.getuid?.())) throw new Error('Invalid secret file');
    const value = (await file.readFile('utf8')).trim();
    if (!value) throw new Error('Missing secret');
    return value;
  } finally { await file.close(); }
}
export async function createAgentRuntime(config: { databaseUrlFile: string; agentSocket: string; wireguardInterface: string }) {
  const moduleName = 'pg';
  const pg = await import(moduleName) as { default: { Pool: new (options: { connectionString: string }) => DbPool } };
  const pool = new pg.default.Pool({ connectionString: await readDatabaseUrl(config.databaseUrlFile) });
  const tunnel = new WireGuardAdapter(config.wireguardInterface);
  const app = buildGatewayAgent({
    async currentRevision() {
      const client = await pool.connect();
      try {
        const result = await client.query("SELECT revision FROM profiles WHERE id = 'single'");
        const revision = Number(result.rows[0]?.revision);
        if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('Invalid revision');
        return revision;
      } finally { client.release(); }
    },
    async apply(action) {
      const result = action === 'connect' ? await tunnel.connect({ timeoutMs: 5000 }) : await tunnel.disconnect({ timeoutMs: 5000 });
      if (!result.ok) throw new Error('Gateway operation failed');
    },
    async reconcile(action) {
      const expected = action === 'connect';
      const deadline = Date.now() + 5000;
      do {
        const observation = await tunnel.observe({ timeoutMs: 5000 });
        if (!observation.ok) throw new Error('Gateway observation unavailable');
        if (observation.value.active === expected) return { tunnelActive: observation.value.active, observedAt: new Date().toISOString() };
        if (Date.now() >= deadline) break;
        await new Promise((resolve) => setTimeout(resolve, 250));
      } while (Date.now() < deadline);
      return { tunnelActive: !expected, observedAt: new Date().toISOString() };
    },
    async healthy() { return (await tunnel.observe({ timeoutMs: 5000 })).ok; },
  });
  return {
    async start() { try { await listenOnPrivateSocket(app, config.agentSocket); } catch { await pool.end(); throw new Error('Gateway agent unavailable'); } },
    async stop() { try { await app.close(); } finally { await pool.end(); } },
  };
}
