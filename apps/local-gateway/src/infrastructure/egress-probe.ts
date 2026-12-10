import { spawn } from 'node:child_process';
import { isIP } from 'node:net';

export type ProbeRunner = (url: string, iface: string, signal: AbortSignal) => Promise<string>;
/** Endpoint must return only the public IP as text and be reachable over the tunnel. */
export async function probeEgress(url: string, iface: string, signal: AbortSignal, runner: ProbeRunner = curlProbe): Promise<string | null> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash || !/^[a-zA-Z0-9_=+.-]{1,15}$/.test(iface) || iface.startsWith('-')) return null;
    const value = (await runner(parsed.href, iface, signal)).trim();
    return isIP(value) ? value : null;
  } catch { return null; }
}
const curlProbe: ProbeRunner = (url, iface, signal) => new Promise((resolve, reject) => {
  const child = spawn('/usr/bin/curl', ['--silent', '--show-error', '--fail', '--max-time', '5', '--proto', '=https', '--interface', iface, '--', url], { shell: false, signal, stdio: ['ignore', 'pipe', 'ignore'] });
  let body = '';
  child.stdout.on('data', (data: Buffer) => { body += data.toString('utf8'); if (body.length > 128) child.kill('SIGKILL'); });
  child.on('error', () => reject(new Error('Probe unavailable')));
  child.on('close', (code) => code === 0 && body.length <= 128 ? resolve(body) : reject(new Error('Probe unavailable')));
});
