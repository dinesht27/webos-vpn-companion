import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { registerAgentRoutes } from '../../apps/gateway-agent/src/adapters/agent-server.js';
import { createLocalRuntime } from '../../apps/local-gateway/src/application/runtime.js';
import { RoutePolicy } from '../../apps/local-gateway/src/application/route-policy.js';

describe('cold WireGuard connection', () => {
  it('prepares the cloud peer, starts the local peer, and confirms a handshake before leasing traffic', async () => {
    let prepared = false; let localUp = false; let confirmed = false; let route = 'blocked';
    const agent = Fastify();
    registerAgentRoutes(agent, {
      currentRevision: async () => 1,
      apply: async () => { prepared = true; },
      reconcile: async () => ({ tunnelActive: prepared && localUp, observedAt: new Date().toISOString() }),
    });
    const command = { operationId: 'cold-one', revision: 1, action: 'connect' };
    const local = createLocalRuntime({
      createRoutePolicy: (revision) => new RoutePolicy({ block: async () => { route = 'blocked'; }, tunnelLease: async () => { expect(confirmed).toBe(true); route = 'tunnel'; }, normal: async () => { route = 'normal'; } }, revision),
      accept: async () => {
        const result = await agent.inject({ method: 'POST', url: '/internal/commands', payload: command });
        expect(result.statusCode).toBe(202); expect(result.json().tunnelActive).toBeNull();
        expect(localUp).toBe(false); return { operationId: 'cold-one', revision: 1, status: 'pending' };
      },
      connect: async () => { expect(prepared).toBe(true); localUp = true; return true; },
      disconnect: async () => { localUp = false; return true; }, tunnelActive: async () => localUp,
      confirmDisconnected: async () => !localUp, egress: async () => '192.0.2.1', region: async () => 'South India', regionLeaseLifetimeMs: () => 60_000,
      publish: async () => { const result = await agent.inject({ method: 'POST', url: '/internal/confirm', payload: command }); confirmed = result.statusCode === 200; if (!confirmed) throw new Error('unconfirmed'); },
    });
    try { await local.start(); await local.submit('connect', 'cold-key'); expect(confirmed).toBe(true); expect(route).toBe('tunnel'); }
    finally { await local.stop(); await agent.close(); }
  });
});
