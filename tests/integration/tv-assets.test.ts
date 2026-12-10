import Fastify from 'fastify';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { registerTvAssets } from '../../apps/local-gateway/src/adapters/tv-assets.js';

describe('TV asset routes', () => {
  it('serves only mapped paths and does not expose arbitrary files', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'tv-assets-'));
    const app = Fastify();
    try {
      await writeFile(join(directory, 'index.html'), '<main>TV</main>');
      await writeFile(join(directory, 'private.txt'), 'synthetic-sensitive');
      registerTvAssets(app, directory);
      expect((await app.inject('/')).statusCode).toBe(200);
      expect((await app.inject('/private.txt')).statusCode).toBe(404);
    } finally { await app.close(); await rm(directory, { recursive: true, force: true }); }
  });
});
