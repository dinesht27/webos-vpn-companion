import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../../packages/config/src/logging.js';

describe('security of generated artifacts', () => {
  it('omits synthetic sensitive fields from structured log output', () => {
    let output = '';
    const stream = new Writable({ write(chunk, _encoding, done) { output += chunk.toString(); done(); } });
    const logger = createLogger(stream);
    logger.audit({ actorClass: 'gateway', eventType: 'connect', outcome: 'accepted', token: 'synthetic-sensitive-value' } as never);
    expect(output).not.toContain('synthetic-sensitive-value');
  });
  it('keeps credential and private-key material out of TV sources', async () => {
    for (const relative of ['apps/webos-tv/index.html', 'apps/webos-tv/src/index.ts', 'apps/webos-tv/src/screens/connection.ts', 'apps/webos-tv/src/screens/status.ts', 'apps/webos-tv/dist/index.js', 'apps/webos-tv/dist/screens/connection.js', 'apps/webos-tv/dist/screens/status.js']) {
      const content = await readFile(relative, 'utf8');
      expect(content).not.toMatch(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/);
      expect(content).not.toMatch(/VPN_(?:API_TOKEN|DATABASE_URL_FILE)|WIREGUARD_PRIVATE_KEY|MAXMIND_(?:LICENSE|ACCOUNT)/);
    }
  });

  it('scans generated log, screenshot, and client artifacts for synthetic secrets', async () => {
    const root = await mkdtemp(join(tmpdir(), 'vpn-artifact-scan-'));
    try {
      await writeFile(join(root, 'client.js'), 'const state = "disconnected";');
      await writeFile(join(root, 'run.log'), '{"event":"status","outcome":"ok"}');
      // Text SVG stands in for a generated screenshot and keeps the fixture reviewable.
      await writeFile(join(root, 'screen.svg'), '<svg><text>South India · disconnected</text></svg>');
      const scan = async (): Promise<string[]> => {
        const found: string[] = [];
        const visit = async (directory: string) => {
          for (const name of await readdir(directory, { withFileTypes: true })) {
            const path = join(directory, name.name);
            if (name.isDirectory()) await visit(path);
            else {
              const content = await readFile(path, 'utf8');
              if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|VPN_API_TOKEN\s*=|synthetic-secret-value/.test(content)) found.push(name.name);
            }
          }
        };
        await visit(root);
        return found;
      };
      expect(await scan()).toEqual([]);
      await writeFile(join(root, 'screen.svg'), '<svg>synthetic-secret-value</svg>');
      expect(await scan()).toContain('screen.svg');
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});
