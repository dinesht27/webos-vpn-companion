import { createAgentRuntime } from './infrastructure/runtime.js';
function required(name: string): string { const value = process.env[name]; if (!value) throw new Error('Required agent configuration is missing'); return value; }
async function main() {
  const runtime = await createAgentRuntime({ databaseUrlFile: required('VPN_DATABASE_URL_FILE'), agentSocket: required('VPN_AGENT_SOCKET'), wireguardInterface: required('VPN_WG_INTERFACE') });
  await runtime.start();
  let closing = false;
  const shutdown = () => { if (!closing) { closing = true; void runtime.stop().catch(() => { process.exitCode = 1; }); } };
  process.once('SIGINT', shutdown); process.once('SIGTERM', shutdown);
}
void main().catch(() => { console.error('Gateway agent startup failed.'); process.exitCode = 1; });
