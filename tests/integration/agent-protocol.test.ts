import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { registerAgentRoutes } from '../../apps/gateway-agent/src/adapters/agent-server.js';

describe('private agent command protocol', () => {
  it('prepares a peer and separately confirms a measured handshake', async () => {
    let revision = 4;
    const apply = vi.fn(async () => {});
    const reconcile = vi.fn(async (_action: 'connect' | 'disconnect') => ({ tunnelActive: true, observedAt: new Date().toISOString() }));
    const app = Fastify();
    registerAgentRoutes(app, { currentRevision: async () => revision, apply, reconcile });
    const command = { operationId: 'op-4', revision: 4, action: 'connect' };
    const accepted = await app.inject({ method: 'POST', url: '/internal/commands', payload: command });
    expect(accepted.statusCode).toBe(202);
    expect(accepted.json()).toMatchObject({ operationId: 'op-4', revision: 4, action: 'connect', prepared: true, tunnelActive: null });
    expect((await app.inject({ method: 'POST', url: '/internal/confirm', payload: command })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/internal/commands', payload: { ...command, operationId: 'stale', revision: 3 } })).statusCode).toBe(409);
    expect(apply).toHaveBeenCalledTimes(1);
    revision++;
    await app.close();
  });

  it('deduplicates operation retries and rejects operation identifier reuse', async () => {
    const apply = vi.fn(async () => {});
    const app = Fastify();
    registerAgentRoutes(app, { currentRevision: async () => 1, apply, reconcile: async () => ({ tunnelActive: true, observedAt: new Date().toISOString() }) });
    const command = { operationId: 'retry-op', revision: 1, action: 'connect' };
    expect((await app.inject({ method: 'POST', url: '/internal/commands', payload: command })).statusCode).toBe(202);
    expect((await app.inject({ method: 'POST', url: '/internal/commands', payload: command })).statusCode).toBe(202);
    expect((await app.inject({ method: 'POST', url: '/internal/commands', payload: { ...command, action: 'disconnect' } })).statusCode).toBe(409);
    expect(apply).toHaveBeenCalledTimes(1);
    await app.close();
  });

  it('prepares but refuses to confirm a connect while the handshake remains inactive', async () => {
    const app = Fastify();
    registerAgentRoutes(app, { currentRevision: async () => 5, apply: async () => {}, reconcile: async () => ({ tunnelActive: false, observedAt: new Date().toISOString() }) });
    const response = await app.inject({ method: 'POST', url: '/internal/commands', payload: { operationId: 'not-live', revision: 5, action: 'connect' } });
    expect(response.statusCode).toBe(202);
    expect(response.json()).toMatchObject({ prepared: true, tunnelActive: null });
    const confirmed = await app.inject({ method: 'POST', url: '/internal/confirm', payload: { operationId: 'not-live', revision: 5, action: 'connect' } });
    expect(confirmed.statusCode).toBe(503);
    expect(confirmed.json().code).toBe('tunnel_unconfirmed');
    await app.close();
  });
});
