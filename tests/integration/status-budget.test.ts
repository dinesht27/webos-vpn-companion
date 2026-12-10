import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { registerSecurity } from '../../apps/control-api/src/adapters/security.js';
import { cacheDisplayStatus } from '../../apps/local-gateway/src/adapters/cloud-client.js';

describe('normal cloud status request budget', () => {
  it('serves confirmation and duplicate TV polls within 30 reads per minute', async () => {
    let now = 1000; let requests = 0;
    const app = Fastify();
    registerSecurity(app, { tokenProvider: async () => 'synthetic', audit: async () => {}, now: () => now });
    app.get('/v1/status', async () => ({ desiredState: 'connected', desiredRevision: 1 }));
    app.get('/health', async () => ({ healthy: true }));
    const read = async () => {
      const response = await app.inject({ method: 'GET', url: '/v1/status', headers: { authorization: 'Bearer synthetic' } });
      requests++; expect(response.statusCode).toBe(200); return response.json();
    };
    const display = cacheDisplayStatus(read, () => now);
    try {
      for (let cycle = 0; cycle < 12; cycle++) {
        await read(); await read();
        const health = await app.inject({ method: 'GET', url: '/health', headers: { authorization: 'Bearer synthetic' } });
        expect(health.statusCode).toBe(200);
        await Promise.all([display(), display()]);
        now += 10_000;
      }
      expect(requests).toBe(36);
    } finally { await app.close(); }
  });
});
