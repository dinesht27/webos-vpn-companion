import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { createAdmissionService, registerAdmission } from '../../apps/local-gateway/src/adapters/admission.js';
import { registerLocalControlRoutes } from '../../apps/local-gateway/src/adapters/control.js';

describe('local HTTPS admission boundary', () => {
  it('accepts only the approved peer, HTTPS origin, host, and methods before control', async () => {
    const proxy = vi.fn(async () => ({ operationId: 'synthetic-op', revision: 1, status: 'pending' as const }));
    const service = createAdmissionService({ allowedHost: 'vpn-home.example.invalid', allowedOrigin: 'https://vpn-home.example.invalid', resolveMac: async () => '02:00:00:00:00:21' }, { ip: '127.0.0.1', mac: '02:00:00:00:00:21' });
    const app = Fastify();
    await registerAdmission(app, service);
    registerLocalControlRoutes(app, proxy);
    const headers = { host: 'vpn-home.example.invalid', origin: 'https://vpn-home.example.invalid' };
    expect((await app.inject({ method: 'POST', url: '/connect', headers, payload: { idempotencyKey: 'key-1' } })).statusCode).toBe(202);
    expect((await app.inject({ method: 'POST', url: '/connect', headers: { ...headers, origin: 'http://vpn-home.example.invalid' }, payload: { idempotencyKey: 'key-2' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/connect', headers: { ...headers, host: 'attacker.example.invalid' }, payload: { idempotencyKey: 'key-3' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/connect', headers, payload: { idempotencyKey: 'key-4', token: 'unexpected' } })).statusCode).toBe(400);
    expect(proxy).toHaveBeenCalledTimes(1);
    await app.close();
  });

  it('rejects clients after TV removal and denies unexpected client methods', async () => {
    let resolvedMac = '02:00:00:00:00:21';
    const service = createAdmissionService({ allowedHost: 'vpn-home.example.invalid', allowedOrigin: 'https://vpn-home.example.invalid', resolveMac: async () => resolvedMac }, { ip: '127.0.0.1', mac: '02:00:00:00:00:21' });
    const app = Fastify();
    await registerAdmission(app, service);
    app.get('/status', async () => ({ state: 'disconnected' }));
    const headers = { host: 'vpn-home.example.invalid' };
    expect((await app.inject({ method: 'GET', url: '/status', headers })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/status', headers, remoteAddress: '192.0.2.77' })).statusCode).toBe(403);
    resolvedMac = '02:00:00:00:00:99';
    expect((await app.inject({ method: 'GET', url: '/status', headers })).statusCode).toBe(403);
    resolvedMac = '02:00:00:00:00:21';
    service.revoke();
    expect((await app.inject({ method: 'GET', url: '/status', headers })).statusCode).toBe(403);
    await app.close();
  });
});
