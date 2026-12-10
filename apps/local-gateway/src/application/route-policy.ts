/** Backend operations must atomically install policy in the kernel; tunnel lease expiry must
 * persist independently of this process. A no-op or in-memory backend is never production-safe. */
export interface KernelRouteBackend {
  block(): Promise<void>;
  tunnelLease(ttlMs: number): Promise<void>;
  normal(): Promise<void>;
}
export interface RoutePolicyPort {
  start(): Promise<void>;
  block(): Promise<void>;
  allowTunnel(evidence: { revision: number; verified: boolean; ttlMs: number }): Promise<boolean>;
  restoreNormal(disconnectConfirmed: boolean): Promise<boolean>;
}
export class RoutePolicy {
  private started = false;
  private queue: Promise<void> = Promise.resolve();
  constructor(private readonly backend: KernelRouteBackend, private readonly currentRevision: () => number) {}
  private serialize<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }
  async start(): Promise<void> { await this.serialize(async () => { this.started = false; await this.backend.block(); this.started = true; }); }
  async block(): Promise<void> { await this.serialize(() => this.backend.block()); }
  async allowTunnel(evidence: { revision: number; verified: boolean; ttlMs: number }): Promise<boolean> {
    return this.serialize(async () => {
      if (!this.started || !evidence.verified || evidence.revision !== this.currentRevision() || !Number.isSafeInteger(evidence.ttlMs) || evidence.ttlMs <= 0 || evidence.ttlMs > 30_000) return false;
      try {
        await this.backend.tunnelLease(evidence.ttlMs);
        if (evidence.revision !== this.currentRevision()) { await this.backend.block(); return false; }
        return true;
      } catch { await this.backend.block(); return false; }
    });
  }
  async restoreNormal(disconnectConfirmed: boolean): Promise<boolean> {
    return this.serialize(async () => {
      if (!this.started || !disconnectConfirmed) return false;
      try { await this.backend.normal(); return true; } catch { await this.backend.block(); return false; }
    });
  }
}
