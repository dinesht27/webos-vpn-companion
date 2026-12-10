import { mkdtemp, chmod, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createLogger } from '../../packages/config/src/logging.js';
import { readSecretFile, provisionSecretFile } from '../../apps/local-gateway/src/infrastructure/credentials.js';
import { admitTv, createAdmissionService } from '../../apps/local-gateway/src/adapters/admission.js';
import { registerSecurity, parseRequest, registerSafeErrors } from '../../apps/control-api/src/adapters/security.js';

describe('security boundaries', () => {
  it('only logs selected structured fields', () => {
    let output = '';
    const stream = new Writable({ write(chunk, _encoding, callback) { output += chunk.toString(); callback(); } });
    const logger = createLogger(stream);
    logger.audit({ actorClass: 'gateway', eventType: 'connect', outcome: 'accepted', extra: 'sensitive value' } as never);
    expect(output).toContain('connect');
    expect(output).not.toContain('sensitive value');
  });
  it('enforces mode 0600 and reads rotated files', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vpn-test-'));
    const path = join(dir, 'token');
    try {
      await provisionSecretFile(path, 'synthetic-one');
      expect(await readSecretFile(path)).toBe('synthetic-one');
      await provisionSecretFile(path, 'synthetic-two');
      expect(await readSecretFile(path)).toBe('synthetic-two');
      await chmod(path, 0o644);
      await expect(readSecretFile(path)).rejects.toThrow('permissions');
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('rejects unknown devices and origins without trusting client MAC headers', async () => {
    const options = { allowedIp: '192.0.2.10', allowedMac: '02:00:00:00:00:01', allowedHost: 'nuc.example.invalid', allowedOrigin: 'https://nuc.example.invalid', resolveMac: async () => '02:00:00:00:00:01' };
    const request = { ip: '192.0.2.10', host: 'nuc.example.invalid', origin: 'https://nuc.example.invalid', method: 'POST' };
    expect(await admitTv(request, options)).toBe(true);
    expect(await admitTv({ ...request, ip: '192.0.2.11' }, options)).toBe(false);
    expect(await admitTv({ ...request, origin: 'https://other.invalid' }, options)).toBe(false);
    expect(await admitTv(request, { ...options, resolveMac: async () => null })).toBe(false);
  });
  it('immediately revokes the old TV before approving a replacement', async () => {
    const service = createAdmissionService({ allowedHost: 'nuc.example.invalid', allowedOrigin: 'https://nuc.example.invalid', resolveMac: async () => '02:00:00:00:00:01' }, { ip: '192.0.2.10', mac: '02:00:00:00:00:01' });
    const old = { ip: '192.0.2.10', host: 'nuc.example.invalid', method: 'GET' };
    expect(await service.admit(old)).toBe(true);
    service.revoke();
    service.approve({ ip: '192.0.2.20', mac: '02:00:00:00:00:02' });
    expect(await service.admit(old)).toBe(false);
  });
  it('validates input without exposing rejected values', async () => {
    const app = Fastify();
    registerSafeErrors(app);
    app.post('/validated', async (request) => parseRequest(z.object({ action: z.literal('connect') }).strict(), request.body));
    const response = await app.inject({ method: 'POST', url: '/validated', payload: { action: 'sensitive-input' } });
    expect(response.statusCode).toBe(400);
    expect(response.body).not.toContain('sensitive-input');
    await app.close();
  });
  it('authenticates before limiting writes and status independently', async () => {
    const app = Fastify();
    const events: string[] = [];
    registerSecurity(app, { tokenProvider: async () => 'synthetic-token', audit: async (e) => { events.push(e.outcome); }, now: () => 1000 });
    app.post('/operation', async () => ({ ok: true }));
    app.get('/status', async () => ({ ok: true }));
    expect((await app.inject({ method: 'POST', url: '/operation' })).statusCode).toBe(401);
    for (let i = 0; i < 10; i++) expect((await app.inject({ method: 'POST', url: '/operation', headers: { authorization: 'Bearer synthetic-token' } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/operation', headers: { authorization: 'Bearer synthetic-token' } })).statusCode).toBe(429);
    expect((await app.inject({ method: 'GET', url: '/status', headers: { authorization: 'Bearer synthetic-token' } })).statusCode).toBe(200);
    expect(events).toContain('rejected');
    await app.close();
  });
});

describe('trusted neighbour lookup', () => {
  it('uses only the OS result for the specified peer and interface', async () => {
    const { resolveNeighbourMac } = await import('../../apps/local-gateway/src/infrastructure/neighbour.js');
    const runner = vi.fn(async () => JSON.stringify([{ dst: '192.0.2.10', lladdr: '02:00:00:00:00:01' }]));
    expect(await resolveNeighbourMac('192.0.2.10', 'tv0', runner)).toBe('02:00:00:00:00:01');
    expect(await resolveNeighbourMac('192.0.2.10;unsafe', 'tv0', runner)).toBeNull();
    expect(await resolveNeighbourMac('192.0.2.11', 'tv0', runner)).toBeNull();
  });
});
