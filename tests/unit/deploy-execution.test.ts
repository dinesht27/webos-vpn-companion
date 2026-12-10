import { mkdtemp, writeFile, chmod, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('executes candidate deployment and restores the snapshot before previous services on failure', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'deploy-execution-'));
  try {
    const docker = join(dir, 'docker'); const log = join(dir, 'log');
    await writeFile(docker, `#!/bin/sh\nprintf '%s\\n' "$*" >> "$TEST_LOG"\ncase "$*" in\n *'config --images'*) echo 'postgres@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';;\n *'config --format json'*) echo '{"services":{"postgres":{"image":"postgres@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}}}';;\n *pg_dump*) echo snapshot;;\n *pg_restore*) if [ "\${FAIL_RESTORE:-0}" = 1 ]; then exit 1; fi;;\n *candidate*' up -d --wait'*) exit 1;;\nesac\n`);
    await chmod(docker, 0o700);
    await writeFile(join(dir, 'sleep'), '#!/bin/sh\nexit 0\n'); await chmod(join(dir, 'sleep'), 0o700);
    for (const name of ['candidate', 'previous']) await writeFile(join(dir, name), 'config');
    const result = spawnSync('sh', [resolve('scripts/deploy-staging.sh'), join(dir, 'candidate'), join(dir, 'previous')], { encoding: 'utf8', env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TEST_LOG: log, VPN_ROLLBACK_DIRECTORY: join(dir, 'backup') } });
    expect(result.status, result.stderr).toBe(1);
    const calls = await readFile(log, 'utf8');
    expect(calls).toContain('config -q'); expect(calls).toContain('pg_dump'); expect(calls).toContain('pg_restore');
    expect(calls.indexOf('pg_dump')).toBeLessThan(calls.indexOf('candidate --profile staging up'));
    expect(calls.indexOf('pg_restore')).toBeLessThan(calls.indexOf('previous --profile staging up'));
    await writeFile(log, '');
    const failed = spawnSync('sh', [resolve('scripts/deploy-staging.sh'), join(dir, 'candidate'), join(dir, 'previous')], { encoding: 'utf8', env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TEST_LOG: log, FAIL_RESTORE: '1', VPN_ROLLBACK_DIRECTORY: join(dir, 'backup') } });
    expect(failed.status).toBe(1);
    expect(await readFile(log, 'utf8')).not.toContain('previous --profile staging up');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
