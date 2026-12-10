import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { createAdmissionService, registerAdmission } from '../../apps/local-gateway/src/adapters/admission.js';

describe('local TV admission', () => {
  it('rejects unapproved origins and revokes an old TV immediately', async () => {
    const service = createAdmissionService({ allowedHost: 'nuc.example.invalid', allowedOrigin: 'https://nuc.example.invalid', resolveMac: async () => '02:00:00:00:00:01' }, { ip: '127.0.0.1', mac: '02:00:00:00:00:01' });
    const app = Fastify();
    await registerAdmission(app, service);
    app.get('/status', async () => ({ status: 'disconnected' }));
    expect((await app.inject({ method: 'GET', url: '/status', headers: { host: 'nuc.example.invalid', origin: 'https://nuc.example.invalid' } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/status', headers: { host: 'nuc.example.invalid', origin: 'https://other.invalid' } })).statusCode).toBe(403);
    service.revoke();
    expect((await app.inject({ method: 'GET', url: '/status', headers: { host: 'nuc.example.invalid' } })).statusCode).toBe(403);
    await app.close();
  });
  it('limits admitted state-changing requests independently from status', async () => {
    const service = createAdmissionService({ allowedHost: 'nuc.example.invalid', allowedOrigin: 'https://nuc.example.invalid', resolveMac: async () => '02:00:00:00:00:01' }, { ip: '127.0.0.1', mac: '02:00:00:00:00:01' });
    const app = Fastify();
    await registerAdmission(app, service, () => 1000);
    app.post('/connect', async () => ({ ok: true }));
    app.get('/status', async () => ({ ok: true }));
    for (let i = 0; i < 10; i++) expect((await app.inject({ method: 'POST', url: '/connect', headers: { host: 'nuc.example.invalid' } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/connect', headers: { host: 'nuc.example.invalid' } })).statusCode).toBe(429);
    expect((await app.inject({ method: 'GET', url: '/status', headers: { host: 'nuc.example.invalid' } })).statusCode).toBe(200);
    await app.close();
  });

});
