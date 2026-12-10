import { GenericContainer, Wait } from 'testcontainers';
import pg from 'pg';
import Fastify from 'fastify';
import { createObservationService } from '../../apps/control-api/src/adapters/observation-service.js';
import { migrate } from '../../apps/control-api/src/infrastructure/migrate.js';
import { createOperationService } from '../../apps/control-api/src/adapters/operation-service.js';
import { registerOperationRoutes } from '../../apps/control-api/src/adapters/operations.js';
import { createLocalCoordinator } from '../../apps/local-gateway/src/application/local-coordinator.js';
import { registerSecurity, registerSafeErrors } from '../../apps/control-api/src/adapters/security.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { acceptOperation, completeOperation, failOperation, getOperation, latestObservation, recordAudit, recordObservation, readCurrentSnapshot } from '../../apps/control-api/src/infrastructure/store.js';

// Synthetic test-only credentials; the database is ephemeral and bound by Testcontainers.
const database = { user: 'test_user', password: 'synthetic_test_password', database: 'test_vpn' };
let container: Awaited<ReturnType<GenericContainer['start']>>;
let pool: pg.Pool;

beforeAll(async () => {
  container = await new GenericContainer('postgres:17.4-alpine')
    .withEnvironment({ POSTGRES_USER: database.user, POSTGRES_PASSWORD: database.password, POSTGRES_DB: database.database })
    .withExposedPorts(5432)
    .withWaitStrategy(Wait.forLogMessage('database system is ready to accept connections', 2))
    .start();
  pool = new pg.Pool({ host: container.getHost(), port: container.getMappedPort(5432), ...database });
  await migrate(pool);
}, 120_000);

beforeEach(async () => {
  await pool.query('TRUNCATE audit_events, observations, operation_keys, operations RESTART IDENTITY CASCADE');
  await pool.query("UPDATE profiles SET desired_state = 'disconnected', revision = 0 WHERE id = 'single'");
});
afterAll(async () => { if (pool) await pool.end(); if (container) await container.stop(); });

describe('PostgreSQL store', () => {
  it('applies migrations transactionally and is safe to repeat', async () => {
    await migrate(pool);
    expect((await pool.query('SELECT count(*)::int AS count FROM schema_migrations')).rows[0].count).toBe(1);
  });
  it('enforces the singleton profile', async () => {
    await expect(pool.query("INSERT INTO profiles (id, region, desired_state) VALUES ('other', 'South India', 'disconnected')")).rejects.toThrow();
  });
  it('persists and deduplicates repeated intents and rejects conflicting keys', async () => {
    const first = await acceptOperation(pool, { id: 'op-one', key: 'key-one', action: 'connect' });
    expect(first).toEqual({ id: 'op-one', revision: 1 });
    expect(await acceptOperation(pool, { id: 'ignored', key: 'key-one', action: 'connect' })).toEqual(first);
    expect(await acceptOperation(pool, { id: 'ignored-two', key: 'key-two', action: 'connect' })).toEqual(first);
    await expect(acceptOperation(pool, { id: 'conflict', key: 'key-one', action: 'disconnect' })).rejects.toThrow('Idempotency conflict');
    expect((await pool.query('SELECT count(*)::int AS count FROM operations')).rows[0].count).toBe(1);
    expect((await getOperation(pool, 'op-one'))?.status).toBe('pending');
  });
  it('serializes competing actions and preserves consecutive revisions', async () => {
    const results = await Promise.all([
      acceptOperation(pool, { id: 'op-a', key: 'key-a', action: 'connect' }),
      acceptOperation(pool, { id: 'op-b', key: 'key-b', action: 'disconnect' }),
    ]);
    expect(results.map((result) => result.revision).sort()).toEqual([1, 2]);
    const profile = (await pool.query("SELECT revision, desired_state FROM profiles WHERE id='single'")).rows[0];
    const latest = results.find((result) => result.revision === 2);
    expect(Number(profile.revision)).toBe(2);
    expect(profile.desired_state).toBe(latest?.id === 'op-a' ? 'connected' : 'disconnected');
  });
  it('rolls back a failed insert without advancing the desired revision', async () => {
    await acceptOperation(pool, { id: 'existing', key: 'first', action: 'connect' });
    await expect(acceptOperation(pool, { id: 'existing', key: 'second', action: 'disconnect' })).rejects.toThrow();
    const row = (await pool.query("SELECT revision, desired_state FROM profiles WHERE id='single'")).rows[0];
    expect(Number(row.revision)).toBe(1);
    expect(row.desired_state).toBe('connected');
  });
  it('requires a current matching observation before operation completion', async () => {
    await acceptOperation(pool, { id: 'op-one', key: 'key-one', action: 'connect' });
    expect(await completeOperation(pool, 'op-one')).toBe(false);
    await recordObservation(pool, { revision: 1, state: 'connected', health: 'healthy', probeOk: true, region: 'South India', databaseVersion: 'synthetic', databaseUpdatedAt: new Date(), observedAt: new Date() });
    expect(await completeOperation(pool, 'op-one')).toBe(true);
    expect((await getOperation(pool, 'op-one'))?.status).toBe('completed');
    await acceptOperation(pool, { id: 'op-two', key: 'key-two', action: 'disconnect' });
    expect(await failOperation(pool, 'op-two', 'gateway_unavailable')).toBe(true);
    expect((await getOperation(pool, 'op-two'))?.error_code).toBe('gateway_unavailable');
  });
  it('ignores stale observations and persists current observations and audit events', async () => {
    await acceptOperation(pool, { id: 'op-one', key: 'key-one', action: 'connect' });
    const observation = { revision: 1, state: 'connecting' as const, health: 'healthy' as const, probeOk: false, region: null, databaseVersion: null, databaseUpdatedAt: null, observedAt: new Date('2026-01-01T00:00:00Z') };
    expect(await recordObservation(pool, { ...observation, revision: 0 })).toBe(false);
    expect(await latestObservation(pool)).toBeNull();
    expect(await recordObservation(pool, observation)).toBe(true);
    expect((await latestObservation(pool))?.state).toBe('connecting');
    await recordAudit(pool, { operationId: 'op-one', actorClass: 'gateway', eventType: 'connect', outcome: 'accepted' });
    await expect(recordAudit(pool, { actorClass: 'bad value', eventType: 'connect', outcome: 'accepted' })).rejects.toThrow('Invalid audit event');
    expect((await pool.query('SELECT count(*)::int AS count FROM audit_events')).rows[0].count).toBe(1);
    await acceptOperation(pool, { id: 'op-two', key: 'key-two', action: 'disconnect' });
    expect(await latestObservation(pool)).toBeNull();
  });
  it('rejects unauthorized and rate-limited actions without mutating state and records audit events', async () => {
    const app = Fastify();
    registerSecurity(app, {
      tokenProvider: async () => 'synthetic-token', now: () => 1000,
      audit: async (event) => recordAudit(pool, event),
    });
    registerSafeErrors(app);
    app.post('/operation', async () => {
      await pool.query("UPDATE profiles SET revision = revision + 1 WHERE id = 'single'");
      return { ok: true };
    });
    expect((await app.inject({ method: 'POST', url: '/operation' })).statusCode).toBe(401);
    for (let i = 0; i < 10; i++) expect((await app.inject({ method: 'POST', url: '/operation', headers: { authorization: 'Bearer synthetic-token' } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/operation', headers: { authorization: 'Bearer synthetic-token' } })).statusCode).toBe(429);
    const profile = (await pool.query("SELECT revision FROM profiles WHERE id = 'single'")).rows[0];
    expect(Number(profile.revision)).toBe(10);
    expect((await pool.query("SELECT count(*)::int AS count FROM audit_events WHERE outcome = 'rejected'")).rows[0].count).toBe(2);
    await app.close();
  });

  it('dispatches only newly accepted operations through the database-backed service', async () => {
    const dispatched: number[] = [];
    const service = createOperationService(pool, async (operation) => { dispatched.push(operation.revision); });
    const first = await service.accept('connect', 'service-key-one');
    const repeated = await service.accept('connect', 'service-key-two');
    expect(repeated).toEqual(first);
    expect(dispatched).toEqual([1]);
    expect(await service.find(first.operationId)).toEqual(first);
  });

  it('reads only observations for the latest desired revision', async () => {
    await acceptOperation(pool, { id: 'snapshot-op', key: 'snapshot-key', action: 'connect' });
    await recordObservation(pool, { revision: 1, state: 'connecting', health: 'healthy', probeOk: false, region: null, databaseVersion: null, databaseUpdatedAt: null, observedAt: new Date() });
    expect((await readCurrentSnapshot(pool))?.state).toBe('connecting');
    await acceptOperation(pool, { id: 'snapshot-next', key: 'snapshot-next-key', action: 'disconnect' });
    expect((await readCurrentSnapshot(pool))?.state).toBeNull();
  });

  it('rejects rotated credentials and accepts the current gateway credential', async () => {
    let credential = 'synthetic-old';
    const app = Fastify();
    registerSecurity(app, { tokenProvider: async () => credential, audit: async (event) => recordAudit(pool, event) });
    app.get('/status', async () => ({ ok: true }));
    expect((await app.inject({ method: 'GET', url: '/status', headers: { authorization: 'Bearer synthetic-old' } })).statusCode).toBe(200);
    credential = 'synthetic-new';
    expect((await app.inject({ method: 'GET', url: '/status', headers: { authorization: 'Bearer synthetic-old' } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/status', headers: { authorization: 'Bearer synthetic-expired' } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/status', headers: { authorization: 'Bearer synthetic-new' } })).statusCode).toBe(200);
    expect((await pool.query("SELECT count(*)::int AS count FROM audit_events WHERE event_type = 'auth' AND outcome = 'rejected'")).rows[0].count).toBe(2);
    await app.close();
  });

  it('stores a verified current observation and completes its operation', async () => {
    await acceptOperation(pool, { id: 'observed-op', key: 'observed-key', action: 'connect' });
    const service = createObservationService(pool, async () => true);
    const now = new Date().toISOString();
    expect(await service.record({ operationId: 'observed-op', revision: 1, state: 'connected', health: 'healthy', probeOk: true, region: 'South India', databaseVersion: 'synthetic', databaseUpdatedAt: now, observedAt: now })).toBe(true);
    expect((await getOperation(pool, 'observed-op'))?.status).toBe('completed');
  });

  it('recovers a failed dispatch only after a matching current verified observation and preserves its idempotency key', async () => {
    const operations = createOperationService(pool, async () => { throw new Error('synthetic agent outage'); });
    const service = createObservationService(pool, async () => true);
    let evidence: Parameters<typeof service.record>[0] | undefined;
    let blocks = 0;
    const app = Fastify();
    registerSecurity(app, { tokenProvider: async () => 'synthetic', audit: async () => {} });
    registerOperationRoutes(app, operations);
    const coordinator = createLocalCoordinator({
      accept: async (action, idempotencyKey) => {
        const response = await app.inject({ method: 'POST', url: '/v1/operations', headers: { authorization: 'Bearer synthetic' }, payload: { action, idempotencyKey } });
        expect(response.statusCode).toBe(202); return response.json();
      },
      block: async () => { blocks++; }, apply: async () => evidence ? service.record(evidence) : false,
    });
    const first = await coordinator.submit('connect', 'recovery-original-key');
    expect(first.status).toBe('error');
    const now = new Date().toISOString();
    const observation = { operationId: first.operationId, revision: first.revision, state: 'connected' as const, health: 'healthy' as const, probeOk: true, region: 'South India', databaseVersion: 'synthetic', databaseUpdatedAt: now, observedAt: now };
    expect(await service.record({ ...observation, operationId: 'wrong-operation' })).toBe(false);
    expect(await service.record({ ...observation, revision: first.revision + 1 })).toBe(false);
    expect(await service.record({ ...observation, probeOk: false })).toBe(false);
    expect((await operations.find(first.operationId))?.status).toBe('error');
    evidence = observation;
    expect(await coordinator.recover('connect', { ...first, status: 'pending' }, coordinator.generation())).toBe(true);
    const blockedBeforeRetry = blocks;
    expect(await coordinator.submit('connect', 'recovery-original-key')).toEqual({ ...first, status: 'completed' });
    expect(blocks).toBe(blockedBeforeRetry);
    expect(await operations.accept('connect', 'recovery-original-key')).toEqual({ ...first, status: 'completed' });
    expect((await pool.query("SELECT revision FROM profiles WHERE id='single'")).rows[0].revision).toBe(String(first.revision));
    expect((await getOperation(pool, first.operationId))?.error_code).toBeNull();
    await operations.accept('disconnect', 'recovery-opposite');
    expect(await service.record(observation)).toBe(false);
    await app.close();
  });

  it('returns a confirmed outcome when dispatch reports failure after confirmation committed', async () => {
    const service = createObservationService(pool, async () => true);
    const operations = createOperationService(pool, async (command) => {
      const now = new Date().toISOString();
      expect(await service.record({ operationId: command.operationId, revision: command.revision, state: 'connected', health: 'healthy', probeOk: true, region: 'South India', databaseVersion: 'synthetic', databaseUpdatedAt: now, observedAt: now })).toBe(true);
      throw new Error('synthetic late dispatch failure');
    });
    const result = await operations.accept('connect', 'late-failure-key');
    expect(result.status).toBe('completed');
    expect((await operations.find(result.operationId))?.status).toBe('completed');
  });

});
