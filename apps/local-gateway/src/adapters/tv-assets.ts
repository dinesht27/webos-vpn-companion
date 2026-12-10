import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';

/** Fixed paths only; all routes inherit the gateway admission and TLS protections. */
export function registerTvAssets(app: FastifyInstance, directory: string): void {
  const files: Record<string, [string, string]> = {
    '/': ['index.html', 'text/html; charset=utf-8'],
    '/dist/index.js': ['dist/index.js', 'text/javascript; charset=utf-8'],
    '/dist/screens/connection.js': ['dist/screens/connection.js', 'text/javascript; charset=utf-8'],
    '/dist/screens/status.js': ['dist/screens/status.js', 'text/javascript; charset=utf-8'],
    '/src/screens/connection.css': ['src/screens/connection.css', 'text/css; charset=utf-8'],
  };
  for (const [url, [relative, contentType]] of Object.entries(files)) {
    app.get(url, async (_request, reply) => {
      try { return reply.header('cache-control', 'no-store').type(contentType).send(await readFile(join(directory, relative))); }
      catch { return reply.code(404).send({ code: 'not_found', message: 'Asset unavailable.' }); }
    });
  }
}
