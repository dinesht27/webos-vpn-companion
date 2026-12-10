export interface ProbeResult { active: boolean; region: string | null; revision: number; leaseMs: number }
export interface ConfirmationPorts {
  /** Must probe the egress path through the tunnel and perform a fresh trusted region lookup. */
  probe(signal: AbortSignal): Promise<ProbeResult>;
  /** Must be safe if repeated and remain effective independently of this process. */
  block(): Promise<void>;
  /** Must install a kernel-enforced expiring route lease, not merely a process timer. */
  renew(revision: number, leaseMs: number): Promise<void>;
}
export class ConfirmationMonitor {
  private running = false;
  private stopped = true;
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private readonly ports: ConfirmationPorts, private readonly currentRevision: () => number) {}
  isMonitoring(): boolean { return !this.stopped; }
  async start(): Promise<void> {
    this.stopped = true;
    this.generation++;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    await this.ports.block();
    this.stopped = false;
    await this.tick();
  }
  async stop(): Promise<void> {
    this.stopped = true;
    this.generation++;
    if (this.timer !== undefined) clearTimeout(this.timer);
    await this.ports.block();
  }
  private async tick(): Promise<void> {
    try { if (!await this.check()) this.stopped = true; }
    finally { if (!this.stopped) this.timer = setTimeout(() => { void this.tick().catch(() => { this.stopped = true; }); }, 10_000); }
  }
  async check(expectedRevision = this.currentRevision()): Promise<boolean> {
    if (this.running) { await this.ports.block(); return false; }
    this.running = true;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const revision = expectedRevision;
      const generation = this.generation;
      const observation = await Promise.race([
        this.ports.probe(controller.signal),
        new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('Probe timeout')); }, 5_000); }),
      ]);
      if (generation !== this.generation || !observation.active || observation.region !== 'South India' || !Number.isSafeInteger(observation.leaseMs) || observation.leaseMs <= 0 || observation.leaseMs > 30_000 || observation.revision !== revision || this.currentRevision() !== revision) {
        await this.ports.block(); return false;
      }
      await this.ports.renew(revision, observation.leaseMs);
      if (generation !== this.generation || this.currentRevision() !== revision) { await this.ports.block(); return false; }
      return true;
    } catch {
      await this.ports.block();
      return false;
    } finally { if (timer !== undefined) clearTimeout(timer); this.running = false; }
  }
}

export interface TunnelConfirmationDependencies {
  currentRevision(): number;
  verifyRevision?(expectedRevision: number): Promise<boolean>;
  tunnelActive(): Promise<boolean>;
  /** Probe must be bound to the tunnel interface. */
  egress(signal: AbortSignal): Promise<string | null>;
  /** Lookup must use the current verified, unexpired database snapshot. */
  region(ip: string): Promise<'South India' | null>;
  /** Remaining lifetime of the checksum-verified region database snapshot. */
  regionLeaseLifetimeMs(): number;
  block(): Promise<void>;
  allowTunnel(revision: number, ttlMs: number): Promise<boolean>;
}
/** Connect tunnel evidence, egress verification, and the kernel-enforced lease. */
export function createTunnelConfirmation(deps: TunnelConfirmationDependencies): ConfirmationMonitor {
  return new ConfirmationMonitor({
    async probe(signal) {
      const revision = deps.currentRevision();
      if ((deps.verifyRevision && !await deps.verifyRevision(revision)) || !await deps.tunnelActive() || signal.aborted) return { active: false, region: null, revision, leaseMs: 0 };
      const ip = await deps.egress(signal);
      if (!ip || signal.aborted) return { active: false, region: null, revision, leaseMs: 0 };
      const region = await deps.region(ip);
      if (deps.verifyRevision && !await deps.verifyRevision(revision)) return { active: false, region: null, revision, leaseMs: 0 };
      // Leave a small scheduling margin so kernel expiration precedes the database's age limit.
      const leaseMs = Math.min(30_000, Math.floor(deps.regionLeaseLifetimeMs()) - 250);
      return { active: !signal.aborted && leaseMs > 0, region, revision, leaseMs: Math.max(0, leaseMs) };
    },
    block: () => deps.block(),
    async renew(revision, leaseMs) {
      const currentLifetime = Math.floor(deps.regionLeaseLifetimeMs()) - 250;
      const boundedLease = Math.min(leaseMs, 30_000, currentLifetime);
      if (boundedLease <= 0 || !await deps.allowTunnel(revision, boundedLease)) throw new Error('Route lease unavailable');
    },
  }, deps.currentRevision);
}
