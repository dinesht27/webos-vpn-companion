import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { registerOperationRoutes } from '../../apps/control-api/src/adapters/operations.js';
import { registerLocalControlRoutes } from '../../apps/local-gateway/src/adapters/control.js';

describe('operation contracts', () => {
  it('validates input and forwards an accepted operation', async () => {
    const app = Fastify();
    const accept = vi.fn(async () => ({ operationId: 'op-one', revision: 1, status: 'pending' as const }));
    registerOperationRoutes(app, { accept, find: async () => null });
    const invalid = await app.inject({ method: 'POST', url: '/v1/operations', payload: { action: 'invalid', idempotencyKey: 'key' } });
    expect(invalid.statusCode).toBe(400);
    expect(accept).not.toHaveBeenCalled();
    const valid = await app.inject({ method: 'POST', url: '/v1/operations', payload: { action: 'connect', idempotencyKey: 'key' } });
    expect(valid.statusCode).toBe(202);
    expect(valid.json().operationId).toBe('op-one');
    expect((await app.inject({ method: 'GET', url: '/v1/operations/missing' })).statusCode).toBe(404);
    await app.close();
  });
  it('maps idempotency conflicts to a safe response', async () => {
    const app = Fastify();
    registerOperationRoutes(app, { accept: async () => { throw new Error('Idempotency conflict'); }, find: async () => null });
    const result = await app.inject({ method: 'POST', url: '/v1/operations', payload: { action: 'connect', idempotencyKey: 'key' } });
    expect(result.statusCode).toBe(409);
    expect(result.json().code).toBe('conflict');
    await app.close();
  });
  it('maps local control requests to the proxy without accepting secrets', async () => {
    const app = Fastify();
    const proxy = vi.fn(async () => ({ operationId: 'op-one', revision: 1, status: 'pending' as const }));
    registerLocalControlRoutes(app, proxy);
    expect((await app.inject({ method: 'POST', url: '/connect', payload: { idempotencyKey: 'key', token: 'unexpected' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/disconnect', payload: { idempotencyKey: 'key' } })).statusCode).toBe(202);
    expect(proxy).toHaveBeenCalledWith('disconnect', 'key');
    await app.close();
  });
});

describe('agent command contract', () => {
  it('rejects stale commands and reconciles applied commands', async () => {
    const { registerAgentRoutes } = await import('../../apps/gateway-agent/src/adapters/agent-server.js');
    const app = Fastify();
    const apply = vi.fn(async () => {});
    const reconcile = vi.fn(async (_action: 'connect' | 'disconnect') => ({ tunnelActive: true, observedAt: new Date().toISOString() }));
    registerAgentRoutes(app, { currentRevision: async () => 2, apply, reconcile });
    expect((await app.inject({ method: 'POST', url: '/internal/commands', payload: { operationId: 'old', revision: 1, action: 'connect' } })).statusCode).toBe(409);
    expect(apply).not.toHaveBeenCalled();
    expect((await app.inject('/health')).json().healthy).toBe(false);
    expect((await app.inject({ method: 'POST', url: '/internal/commands', payload: { operationId: 'new', revision: 2, action: 'connect' } })).statusCode).toBe(202);
    expect(reconcile).not.toHaveBeenCalled();
    expect((await app.inject({ method: 'POST', url: '/internal/confirm', payload: { operationId: 'new', revision: 2, action: 'connect' } })).statusCode).toBe(200);
    expect(reconcile).toHaveBeenCalledOnce();
    await app.close();
  });
});

describe('cloud control proxy', () => {
  it('requires HTTPS and returns only the expected operation fields', async () => {
    const { createCloudClient } = await import('../../apps/local-gateway/src/adapters/cloud-client.js');
    expect(() => createCloudClient('http://example.invalid', async () => 'synthetic')).toThrow();
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ operationId: 'one', revision: 1, status: 'pending' }), { status: 202, headers: { 'content-type': 'application/json' } }));
    const client = createCloudClient('https://control.example.invalid', async () => 'synthetic', fetcher as typeof fetch);
    expect(await client('connect', 'key')).toEqual({ operationId: 'one', revision: 1, status: 'pending' });
    expect(fetcher).toHaveBeenCalledOnce();
  });
});
