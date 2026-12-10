import { migrate } from './infrastructure/migrate.js';
import { readServiceSecret } from './infrastructure/runtime.js';
import type { Pool } from './infrastructure/store.js';
async function main() {
  const path = process.env.VPN_DATABASE_URL_FILE;
  if (!path) throw new Error('Missing configuration');
  const moduleName = 'pg';
  const pg = await import(moduleName) as { default: { Pool: new (options: { connectionString: string }) => Pool & { end(): Promise<void> } } };
  const pool = new pg.default.Pool({ connectionString: await readServiceSecret(path) });
  try { await migrate(pool); } finally { await pool.end(); }
}
void main().catch(() => { console.error('Database migration failed.'); process.exitCode = 1; });
