import { createLocalApplication, type LocalApplicationConfig } from './infrastructure/application.js';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error('Required local gateway configuration is missing');
  return value;
}
function configuration(): LocalApplicationConfig {
  const listenPort = Number(required('VPN_LOCAL_PORT'));
  return {
    tvIp: required('VPN_TV_IP'), tvMac: required('VPN_TV_MAC'), lanInterface: required('VPN_LAN_INTERFACE'),
    listenAddress: required('VPN_LOCAL_ADDRESS'), listenPort,
    allowedHost: required('VPN_LOCAL_HOST'), allowedOrigin: required('VPN_LOCAL_ORIGIN'),
    wireguardInterface: required('VPN_WG_INTERFACE'), egressProbeUrl: required('VPN_EGRESS_PROBE_URL'),
    cloudBaseUrl: required('VPN_CLOUD_URL'), apiTokenFile: required('VPN_API_TOKEN_FILE'),
    maxmindAccountFile: required('VPN_MAXMIND_ACCOUNT_FILE'), maxmindLicenseFile: required('VPN_MAXMIND_LICENSE_FILE'),
    tlsKeyFile: required('VPN_TLS_KEY_FILE'), tlsCertificateFile: required('VPN_TLS_CERT_FILE'),
    tvAssetDirectory: required('VPN_TV_ASSET_DIRECTORY'),
  };
}
async function main(): Promise<void> {
  const application = await createLocalApplication(configuration());
  await application.start();
  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    void application.stop().then(() => { process.exitCode = 0; }).catch(() => { process.exitCode = 1; });
  };
  process.once('SIGINT', shutdown); process.once('SIGTERM', shutdown);
}
void main().catch(() => { console.error('Local gateway startup failed.'); process.exitCode = 1; });
