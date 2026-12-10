import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateWebOsApp } from '../../scripts/package-webos.mjs';

describe('webOS package validation', () => {
  it('requires valid launch metadata and every referenced runtime asset', async () => {
    const root = await mkdtemp(join(tmpdir(), 'webos-validation-'));
    try {
      await writeFile(join(root, 'appinfo.json'), JSON.stringify({ id: 'org.example.vpn', version: '1.2.3', type: 'web', main: 'index.html' }));
      await writeFile(join(root, 'index.html'), '<main id="app"></main><script src="dist/index.js"></script><link href="src/screens/connection.css">');
      for (const file of ['src/screens/connection.css', 'dist/index.js', 'dist/screens/connection.js', 'dist/screens/status.js']) {
        const path = join(root, file); await mkdir(join(path, '..'), { recursive: true }); await writeFile(path, 'asset');
      }
      await expect(validateWebOsApp(root)).resolves.toMatchObject({ id: 'org.example.vpn' });
      await rm(join(root, 'dist/screens/status.js'));
      await expect(validateWebOsApp(root)).rejects.toThrow();
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});
