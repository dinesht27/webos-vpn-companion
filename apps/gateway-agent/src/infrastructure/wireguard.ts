import { spawn } from 'node:child_process';

type Result<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string } };
type Run = (command: string, args: string[], timeoutMs: number) => Promise<{ success: boolean; stdout: string }>;
const error = <T>(): Result<T> => ({ ok: false, error: { code: 'wireguard_failure', message: 'Gateway operation failed.' } });
/** WireGuard's interface can exist without a usable peer; require a recent handshake. */
export function hasRecentHandshake(output: string, nowSeconds = Math.floor(Date.now() / 1000), maxAgeSeconds = 180): boolean {
  if (!Number.isSafeInteger(nowSeconds) || !Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds <= 0) return false;
  return output.split(/\r?\n/).some((line) => {
    const fields = line.trim().split(/\s+/);
    if (fields.length !== 2 || !fields[0] || !/^\d+$/.test(fields[1] ?? '')) return false;
    const timestamp = Number(fields[1]);
    const age = nowSeconds - timestamp;
    return Number.isSafeInteger(timestamp) && timestamp > 0 && age >= 0 && age <= maxAgeSeconds;
  });
}
/** Executes fixed executables without a shell, with a bounded lifetime and discarded stderr. */
export const runCommand: Run = async (command, args, timeoutMs) => new Promise((resolve) => {
  const child = spawn(command, args, { shell: false, stdio: ['ignore', 'pipe', 'ignore'] });
  let output = '';
  let finished = false;
  const finish = (success: boolean) => { if (!finished) { finished = true; clearTimeout(timer); resolve({ success, stdout: success ? output : '' }); } };
  const timer = setTimeout(() => { child.kill('SIGKILL'); finish(false); }, timeoutMs);
  child.stdout.on('data', (chunk: Buffer) => { if (output.length < 4096) output += chunk.toString('utf8').slice(0, 4096 - output.length); });
  child.on('error', () => finish(false));
  child.on('close', (code) => finish(code === 0));
});
export class WireGuardAdapter {
  constructor(private readonly iface: string, private readonly run: Run = runCommand) {
    if (!/^[a-zA-Z0-9_=+.-]{1,15}$/.test(iface) || iface.startsWith('-')) throw new Error('Invalid interface');
  }
  private async invoke(command: string, args: string[], timeoutMs: number): Promise<boolean> {
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 30_000) return false;
    try { return (await this.run(command, args, timeoutMs)).success; } catch { return false; }
  }
  private async exists(timeoutMs: number): Promise<boolean | null> {
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 30_000) return null;
    try {
      const result = await this.run('/usr/sbin/ip', ['-j', 'link', 'show'], timeoutMs);
      if (!result.success) return null;
      const rows: unknown = JSON.parse(result.stdout);
      if (!Array.isArray(rows) || rows.some((row) => !row || typeof row !== 'object' || typeof row.ifname !== 'string')) return null;
      return rows.some((row) => row.ifname === this.iface);
    } catch { return null; }
  }
  async connect({ timeoutMs }: { timeoutMs: number }): Promise<Result<void>> {
    const present = await this.exists(timeoutMs);
    if (present === null) return error();
    if (present) return await this.invoke('/usr/bin/wg', ['show', this.iface], timeoutMs) ? { ok: true, value: undefined } : error();
    if (await this.invoke('/usr/bin/wg-quick', ['up', this.iface], timeoutMs)) return { ok: true, value: undefined };
    // Another request may have completed the same action concurrently.
    return await this.invoke('/usr/bin/wg', ['show', this.iface], timeoutMs) ? { ok: true, value: undefined } : error();
  }
  async disconnect({ timeoutMs }: { timeoutMs: number }): Promise<Result<void>> {
    const present = await this.exists(timeoutMs);
    if (present === null) return error();
    if (!present) return { ok: true, value: undefined };
    await this.invoke('/usr/bin/wg-quick', ['down', this.iface], timeoutMs);
    return await this.exists(timeoutMs) === false ? { ok: true, value: undefined } : error();
  }
  /** Interface presence is not connection confirmation; active probes and region checks remain mandatory. */
  async observe({ timeoutMs }: { timeoutMs: number }): Promise<Result<{ active: boolean; observedAt: number }>> {
    const present = await this.exists(timeoutMs);
    if (present === null) return error();
    if (!present) return { ok: true, value: { active: false, observedAt: Date.now() } };
    try {
      const result = await this.run('/usr/bin/wg', ['show', this.iface, 'latest-handshakes'], timeoutMs);
      if (!result.success) return error();
      return { ok: true, value: { active: hasRecentHandshake(result.stdout), observedAt: Date.now() } };
    } catch { return error(); }
  }
}
