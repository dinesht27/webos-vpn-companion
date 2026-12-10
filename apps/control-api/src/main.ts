import { createControlRuntime } from './infrastructure/runtime.js';
function required(name: string): string { const value = process.env[name]; if (!value) throw new Error('Required API configuration is missing'); return value; }
async function main() {
  const runtime = await createControlRuntime({ databaseUrlFile: required('VPN_DATABASE_URL_FILE'), apiTokenFile: required('VPN_API_TOKEN_FILE'), agentSocket: required('VPN_AGENT_SOCKET'), port: Number(required('VPN_API_PORT')) });
  await runtime.start();
  let closing = false;
  const shutdown = () => { if (!closing) { closing = true; void runtime.stop().catch(() => { process.exitCode = 1; }); } };
  process.once('SIGINT', shutdown); process.once('SIGTERM', shutdown);
}
void main().catch(() => { console.error('Control API startup failed.'); process.exitCode = 1; });
