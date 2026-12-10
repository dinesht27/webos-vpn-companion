import { GenericContainer, Wait } from 'testcontainers';
import pg from 'pg';
import Fastify from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerSecurity } from '../../apps/control-api/src/adapters/security.js';
import { migrate } from '../../apps/control-api/src/infrastructure/migrate.js';
import { recordAudit } from '../../apps/control-api/src/infrastructure/store.js';

const config = { user: 'security_test', password: 'synthetic_security_password', database: 'security_test' };
let container: Awaited<ReturnType<GenericContainer['start']>>;
let pool: pg.Pool;

beforeAll(async () => {
  container = await new GenericContainer('postgres:17.4-alpine').withEnvironment({ POSTGRES_USER: config.user, POSTGRES_PASSWORD: config.password, POSTGRES_DB: config.database }).withExposedPorts(5432).withWaitStrategy(Wait.forLogMessage('database system is ready to accept connections', 2)).start();
  pool = new pg.Pool({ host: container.getHost(), port: container.getMappedPort(5432), ...config });
  await migrate(pool);
}, 120_000);
afterAll(async () => { if (pool) await pool.end(); if (container) await container.stop(); });

describe('credential rotation and audit persistence', () => {
  it('rejects expired credentials and records rejected authorization events', async () => {
    let active = 'synthetic-current-token';
    const app = Fastify();
    registerSecurity(app, { tokenProvider: async () => active, audit: (event) => recordAudit(pool, event) });
    app.get('/private', async () => ({ ok: true }));
    expect((await app.inject({ url: '/private', headers: { authorization: 'Bearer synthetic-old-token' } })).statusCode).toBe(401);
    expect((await app.inject({ url: '/private', headers: { authorization: 'Bearer synthetic-current-token' } })).statusCode).toBe(200);
    active = 'synthetic-rotated-token';
    expect((await app.inject({ url: '/private', headers: { authorization: 'Bearer synthetic-current-token' } })).statusCode).toBe(401);
    expect(Number((await pool.query("SELECT count(*) AS n FROM audit_events WHERE event_type='auth' AND outcome='rejected'")).rows[0]?.n)).toBe(2);
    await app.close();
  });

  it('rate limits mutations and persists a rejection audit event', async () => {
    const app = Fastify();
    registerSecurity(app, { tokenProvider: async () => 'synthetic-token', audit: (event) => recordAudit(pool, event), now: () => 10_000 });
    app.post('/mutate', async () => ({ ok: true }));
    const headers = { authorization: 'Bearer synthetic-token' };
    for (let i = 0; i < 10; i++) expect((await app.inject({ method: 'POST', url: '/mutate', headers })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/mutate', headers })).statusCode).toBe(429);
    expect(Number((await pool.query("SELECT count(*) AS n FROM audit_events WHERE event_type='rate_limit' AND outcome='rejected'")).rows[0]?.n)).toBe(1);
    await app.close();
  });
});
