import { GenericContainer, Wait } from 'testcontainers';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../../apps/control-api/src/infrastructure/migrate.js';

const database = { user: 'rollback_test', password: 'synthetic_rollback_password', database: 'vpn_rollback' };
let container: Awaited<ReturnType<GenericContainer['start']>>;
let pool: pg.Pool;

beforeAll(async () => {
  container = await new GenericContainer('postgres:17.4-alpine')
    .withEnvironment({ POSTGRES_USER: database.user, POSTGRES_PASSWORD: database.password, POSTGRES_DB: database.database })
    .withExposedPorts(5432).withWaitStrategy(Wait.forLogMessage('database system is ready to accept connections', 2)).start();
  pool = new pg.Pool({ host: container.getHost(), port: container.getMappedPort(5432), ...database });
  await migrate(pool);
}, 120_000);
afterAll(async () => { if (pool) await pool.end(); if (container) await container.stop(); });

describe('migration rollback database restore', () => {
  it('restores the pre-deploy schema and profile after a destructive candidate migration', async () => {
    await pool.query("UPDATE profiles SET desired_state='connected', revision=7 WHERE id='single'");
    await pool.end();
    const snapshot = await container.exec(['sh', '-lc', 'pg_dump -U rollback_test -d vpn_rollback --format=custom -f /tmp/predeploy.dump']);
    expect(snapshot.exitCode).toBe(0);
    const breakCandidate = await container.exec(['sh', '-lc', 'dropdb -U rollback_test vpn_rollback && createdb -U rollback_test vpn_rollback && psql -U rollback_test -d vpn_rollback -c "CREATE TABLE candidate_only (id integer)"']);
    expect(breakCandidate.exitCode).toBe(0);
    const restore = await container.exec(['sh', '-lc', 'dropdb -U rollback_test vpn_rollback && createdb -U rollback_test vpn_rollback && pg_restore --exit-on-error --no-owner -U rollback_test -d vpn_rollback /tmp/predeploy.dump']);
    expect(restore.exitCode).toBe(0);
    pool = new pg.Pool({ host: container.getHost(), port: container.getMappedPort(5432), ...database });
    const profile = await pool.query("SELECT desired_state, revision FROM profiles WHERE id='single'");
    expect(profile.rows[0]).toMatchObject({ desired_state: 'connected', revision: '7' });
    await expect(pool.query('SELECT * FROM candidate_only')).rejects.toThrow();
  }, 60_000);
});
