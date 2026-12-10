import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { packageWebOsApp } from '../../scripts/package-webos.mjs';

describe('webOS launch artifact', () => {
  it('builds an IPK whose launch document resolves every packaged entry asset', async () => {
    const output = await mkdtemp(join(tmpdir(), 'webos-launch-'));
    try {
      const artifact = await packageWebOsApp('apps/webos-tv', output);
      const bytes = await readFile(artifact);
      expect(bytes.subarray(0, 8).toString('ascii')).toBe('!<arch>\n');
      const html = await readFile('apps/webos-tv/index.html', 'utf8');
      expect(html).toContain('dist/index.js');
      expect(html).toContain('src/screens/connection.css');
      let offset = 8; let dataArchive: Buffer | undefined;
      while (offset < bytes.length) {
        const header = bytes.subarray(offset, offset + 60);
        const name = header.subarray(0, 16).toString('ascii').trim().replace(/\/$/, '');
        const size = Number(header.subarray(48, 58).toString('ascii').trim());
        if (name === 'data.tar.gz') dataArchive = bytes.subarray(offset + 60, offset + 60 + size);
        offset += 60 + size + size % 2;
      }
      expect(dataArchive).toBeDefined();
      const payload = gunzipSync(dataArchive!).toString('binary');
      for (const asset of ['index.html', 'dist/index.js', 'dist/screens/connection.js', 'dist/screens/status.js', 'src/screens/connection.css']) expect(payload).toContain(asset);
    } finally { await rm(output, { recursive: true, force: true }); }
  });
});
