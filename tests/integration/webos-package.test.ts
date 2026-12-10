import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { packageWebOsApp } from '../../scripts/package-webos.mjs';

function readAr(input: Buffer) {
  expect(input.subarray(0, 8).toString('ascii')).toBe('!<arch>\n');
  const members = new Map<string, Buffer>();
  for (let offset = 8; offset < input.length;) {
    const header = input.subarray(offset, offset + 60);
    const name = header.subarray(0, 16).toString('ascii').trim().replace(/\/$/, '');
    const size = Number(header.subarray(48, 58).toString('ascii').trim());
    members.set(name, input.subarray(offset + 60, offset + 60 + size));
    offset += 60 + size + size % 2;
  }
  return members;
}
function tarFiles(input: Buffer) {
  const archive = gunzipSync(input); const names: string[] = [];
  for (let offset = 0; offset + 512 <= archive.length;) {
    const header = archive.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const size = parseInt(header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim(), 8);
    names.push(name); offset += 512 + Math.ceil(size / 512) * 512;
  }
  return names;
}

describe('webOS IPK artifact', () => {
  it('contains deterministic metadata, launch document, and all runtime assets', async () => {
    const out = await mkdtemp(join(tmpdir(), 'webos-ipk-'));
    try {
      const artifact = await packageWebOsApp('apps/webos-tv', out);
      const members = readAr(await readFile(artifact));
      expect([...members.keys()]).toEqual(['debian-binary', 'control.tar.gz', 'data.tar.gz']);
      expect(members.get('debian-binary')?.toString()).toBe('2.0\n');
      const contents = tarFiles(members.get('data.tar.gz')!);
      for (const path of ['appinfo.json', 'index.html', 'dist/index.js', 'dist/screens/connection.js', 'dist/screens/status.js', 'src/screens/connection.css']) expect(contents).toContain(path);
    } finally { await rm(out, { recursive: true, force: true }); }
  });
});
