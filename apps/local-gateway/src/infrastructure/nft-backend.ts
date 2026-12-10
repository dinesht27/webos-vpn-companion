import { spawn } from 'node:child_process';
import { isIP } from 'node:net';
import type { KernelRouteBackend } from './route-policy.js';

/** Operates only on preinstalled nftables sets with kernel expiry. No command uses a shell. */
export class NftRouteBackend implements KernelRouteBackend {
  constructor(private readonly tvIp: string, private readonly tvMac: string, private readonly run: (batch: string) => Promise<void> = runNftBatch) {
    if (isIP(tvIp) !== 4) throw new Error('TV IPv4 address required');
    if (!/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(tvMac)) throw new Error('TV MAC address required');
  }
  async block(): Promise<void> {
    await this.run('flush set inet lg_vpn tunnel_v4\nflush set inet lg_vpn normal_v4\nflush set inet lg_vpn tunnel_tv_mac\nflush set inet lg_vpn normal_tv_mac\n');
  }
  async tunnelLease(ttlMs: number): Promise<void> {
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 1 || ttlMs > 30_000) throw new Error('Invalid lease');
    await this.run(`flush set inet lg_vpn normal_v4\nflush set inet lg_vpn normal_tv_mac\nflush set inet lg_vpn tunnel_v4\nflush set inet lg_vpn tunnel_tv_mac\nadd element inet lg_vpn tunnel_v4 { ${this.tvIp} timeout ${ttlMs}ms }\nadd element inet lg_vpn tunnel_tv_mac { ${this.tvMac} timeout ${ttlMs}ms }\n`);
  }
  async normal(): Promise<void> {
    // Normal mode is leased too: an agent crash must not leave unprotected traffic enabled.
    await this.run(`flush set inet lg_vpn tunnel_v4\nflush set inet lg_vpn tunnel_tv_mac\nflush set inet lg_vpn normal_v4\nflush set inet lg_vpn normal_tv_mac\nadd element inet lg_vpn normal_v4 { ${this.tvIp} timeout 30000ms }\nadd element inet lg_vpn normal_tv_mac { ${this.tvMac} timeout 30000ms }\n`);
  }
}
function runNftBatch(batch: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('/usr/sbin/nft', ['-f', '-'], { shell: false, stdio: ['pipe', 'ignore', 'ignore'] });
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
    child.on('error', () => { clearTimeout(timer); reject(new Error('Firewall update failed')); });
    child.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error('Firewall update failed')); });
    child.stdin.on('error', () => {});
    child.stdin.end(batch);
  });
}
