import { createLocalRuntime } from '../application/runtime.js';
import { createCloudClient, createCloudObservationClient, createCloudStatusClient } from '../adapters/cloud-client.js';
import { NftRouteBackend } from './nft-backend.js';
import { RoutePolicy } from '../application/route-policy.js';
import { WireGuardAdapter } from './wireguard.js';
import { probeEgress } from './egress-probe.js';
import { GeoDatabaseManager, fetchVerifiedCity } from './geo-update.js';
import { fileCredentialProvider, readSecretFile } from './credentials.js';

export interface LocalRuntimeConfig {
  tvIp: string; tvMac: string; wireguardInterface: string; egressProbeUrl: string; cloudBaseUrl: string;
  apiTokenFile: string; maxmindAccountFile: string; maxmindLicenseFile: string;
}
/** Caller must separately install reviewed boot-persistent nftables rules and TLS admission. */
export function createProductionLocalRuntime(config: LocalRuntimeConfig) {
  const tunnel = new WireGuardAdapter(config.wireguardInterface);
  const routeBackend = new NftRouteBackend(config.tvIp, config.tvMac);
  const credential = fileCredentialProvider(config.apiTokenFile);
  const cloud = createCloudClient(config.cloudBaseUrl, credential);
  const readStatus = createCloudStatusClient(config.cloudBaseUrl, credential);
  const publish = createCloudObservationClient(config.cloudBaseUrl, credential);
  const geo = new GeoDatabaseManager(async () => {
    const [account, key] = await Promise.all([readSecretFile(config.maxmindAccountFile), readSecretFile(config.maxmindLicenseFile)]);
    return fetchVerifiedCity(account, key);
  });
  const runtime = createLocalRuntime({
    createRoutePolicy: (revision) => new RoutePolicy(routeBackend, revision),
    accept: cloud,
    async readRecovery() {
      const value = await readStatus();
      if (!value || typeof value !== 'object') throw new Error('Status unavailable');
      const state = value as Record<string, unknown>;
      if ((state.desiredState !== 'connected' && state.desiredState !== 'disconnected') || !Number.isSafeInteger(state.desiredRevision) || Number(state.desiredRevision) < 0 || (state.operationId !== null && (typeof state.operationId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(state.operationId)))) throw new Error('Invalid status');
      return { desiredState: state.desiredState, desiredRevision: state.desiredRevision as number, operationId: state.operationId as string | null };
    },
    connect: async () => (await tunnel.connect({ timeoutMs: 5000 })).ok,
    disconnect: async () => (await tunnel.disconnect({ timeoutMs: 5000 })).ok,
    tunnelActive: async () => { const result = await tunnel.observe({ timeoutMs: 5000 }); return result.ok && result.value.active; },
    confirmDisconnected: async () => { const result = await tunnel.observe({ timeoutMs: 5000 }); return result.ok && !result.value.active; },
    egress: (signal) => probeEgress(config.egressProbeUrl, config.wireguardInterface, signal),
    region: (ip) => geo.region(ip),
    regionLeaseLifetimeMs: () => geo.leaseLifetimeMs(),
    async publish(action, revision, operationId) {
      const metadata = action === 'connect' ? geo.metadata : null;
      if (action === 'connect' && !metadata) throw new Error('Geographic metadata unavailable');
      await publish({ operationId, revision, state: action === 'connect' ? 'connected' : 'disconnected', health: 'healthy', probeOk: action === 'connect', region: action === 'connect' ? 'South India' : null, databaseVersion: metadata?.databaseVersion ?? null, databaseUpdatedAt: metadata?.databaseUpdatedAt ?? null, observedAt: new Date().toISOString() });
    },
  });
  return {
    async start() { await runtime.start(); await geo.start(); },
    async stop() { geo.stop(); await runtime.stop(); },
    submit: runtime.submit,
    currentRevision: runtime.currentRevision,
  };
}
