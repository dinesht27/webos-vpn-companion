import { execFile } from 'node:child_process';
import { isIP } from 'node:net';

export type NeighbourRunner = (args: string[]) => Promise<string>;
const run: NeighbourRunner = (args) => new Promise((resolve, reject) => {
  execFile('/usr/sbin/ip', args, { timeout: 2000, maxBuffer: 16_384, encoding: 'utf8' }, (error, stdout) => error ? reject(new Error('Neighbour lookup failed')) : resolve(stdout));
});
/** The OS neighbour table is used as an allowlist input, not cryptographic device identity. */
export async function resolveNeighbourMac(peerIp: string, iface: string, runner: NeighbourRunner = run): Promise<string | null> {
  if (isIP(peerIp) !== 4 || !/^[a-zA-Z0-9_=+.-]{1,15}$/.test(iface) || iface.startsWith('-')) return null;
  try {
    const parsed: unknown = JSON.parse(await runner(['-j', 'neigh', 'show', 'to', peerIp, 'dev', iface]));
    if (!Array.isArray(parsed) || parsed.length !== 1) return null;
    const row: unknown = parsed[0];
    if (!row || typeof row !== 'object' || !('lladdr' in row) || !('dst' in row) || row.dst !== peerIp || typeof row.lladdr !== 'string' || !/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(row.lladdr)) return null;
    return row.lladdr.toLowerCase();
  } catch { return null; }
}
