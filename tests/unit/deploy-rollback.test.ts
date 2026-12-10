import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

describe('staging rollback safety gates', () => {
  it('snapshots before rollout and restores PostgreSQL before restarting the previous services', async () => {
    const script = await readFile('scripts/deploy-staging.sh', 'utf8');
    const snapshot = script.indexOf('pg_dump -U vpn_service -d vpn_service --format=custom');
    const candidate = script.indexOf('compose "$candidate" up -d --wait');
    const restore = script.indexOf('pg_restore --exit-on-error --no-owner');
    const previous = script.indexOf('compose "$previous" up -d --wait');
    const invokeRollback = script.lastIndexOf('rollback || exit 1');
    expect(snapshot).toBeGreaterThan(-1);
    expect(restore).toBeGreaterThan(snapshot);
    expect(previous).toBeGreaterThan(restore);
    expect(candidate).toBeGreaterThan(snapshot);
    expect(invokeRollback).toBeGreaterThan(candidate);
    expect(script).toContain('chmod 700 "$rollback_dir"');
    expect(script).toContain('chmod 600 "$backup"');
    expect(script).toContain('sleep 31');
    expect(script).toContain('Database restore failed; keep gateway traffic blocked');
  });

  it('requires identical pinned PostgreSQL images for snapshot restore compatibility', async () => {
    const script = await readFile('scripts/deploy-staging.sh', 'utf8');
    expect(script).toContain('candidate_db=$(compose "$candidate" config --format json');
    expect(script).toContain('previous_db=$(compose "$previous" config --format json');
    expect(script).toContain('[ "$candidate_db" != "$previous_db" ]');
  });
});
