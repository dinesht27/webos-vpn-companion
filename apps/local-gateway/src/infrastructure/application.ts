import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { buildLocalGateway } from '../index.js';
import { registerTvAssets } from '../adapters/tv-assets.js';
import { createAdmissionService } from '../adapters/admission.js';
import { createCloudStatusClient, cacheDisplayStatus } from '../adapters/cloud-client.js';
import { fileCredentialProvider, readSecretFile } from './credentials.js';
import { resolveNeighbourMac } from './neighbour.js';
import { createProductionLocalRuntime, type LocalRuntimeConfig } from './runtime-factory.js';

export interface LocalApplicationConfig extends LocalRuntimeConfig {
  lanInterface: string; listenAddress: string; listenPort: number;
  tvMac: string; allowedHost: string; allowedOrigin: string;
  tlsKeyFile: string; tlsCertificateFile: string; tvAssetDirectory: string;
}
/** Caller must install and review the boot-persistent firewall before starting. */
export async function createLocalApplication(config: LocalApplicationConfig) {
  if (isIP(config.listenAddress) !== 4 || !Number.isInteger(config.listenPort) || config.listenPort < 1 || config.listenPort > 65535) throw new Error('Invalid local listener');
  const origin = new URL(config.allowedOrigin);
  if (origin.protocol !== 'https:' || origin.host !== config.allowedHost || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) throw new Error('Invalid local origin');
  const admission = createAdmissionService({
    allowedHost: config.allowedHost, allowedOrigin: config.allowedOrigin,
    resolveMac: (ip) => resolveNeighbourMac(ip, config.lanInterface),
  }, null);
  admission.approve({ ip: config.tvIp, mac: config.tvMac });
  const runtime = createProductionLocalRuntime(config);
  const status = cacheDisplayStatus(createCloudStatusClient(config.cloudBaseUrl, fileCredentialProvider(config.apiTokenFile)));
  const [key, cert] = await Promise.all([readSecretFile(config.tlsKeyFile), readFile(config.tlsCertificateFile)]);
  const app = await buildLocalGateway({ key: Buffer.from(key), cert }, admission, runtime.submit, status);
  registerTvAssets(app, config.tvAssetDirectory);
  return {
    admission,
    async start() {
      await runtime.start();
      try { await app.listen({ host: config.listenAddress, port: config.listenPort }); }
      catch { await runtime.stop(); throw new Error('Local gateway listener unavailable'); }
    },
    async stop() { try { await app.close(); } finally { await runtime.stop(); } },
  };
}
