export interface ControlFlowPorts {
  currentRevision(): number;
  block(): Promise<void>;
  connect(): Promise<boolean>;
  disconnect(): Promise<boolean>;
  /** Includes active tunneled egress, verified database, and a correct South India result. */
  confirmConnected(revision: number): Promise<boolean>;
  confirmDisconnected(revision: number): Promise<boolean>;
  allowTunnel(revision: number): Promise<boolean>;
  restoreNormal(revision: number): Promise<boolean>;
}
/** Serialize local changes and block before any operation; callers must persist desired revisions. */
export class ControlFlow {
  private queue: Promise<void> = Promise.resolve();
  constructor(private readonly ports: ControlFlowPorts) {}
  apply(action: 'connect' | 'disconnect', revision: number): Promise<boolean> {
    const result = this.queue.then(async () => {
      await this.ports.block();
      if (revision !== this.ports.currentRevision()) return false;
      let success = false;
      let tunnelAttempted = false;
      try {
        if (action === 'connect') {
          tunnelAttempted = true;
          const tunnelStarted = await this.ports.connect();
          if (!tunnelStarted || revision !== this.ports.currentRevision() || !await this.ports.confirmConnected(revision) || revision !== this.ports.currentRevision()) return false;
          if (!await this.ports.allowTunnel(revision) || revision !== this.ports.currentRevision()) return false;
        } else {
          if (!await this.ports.disconnect() || revision !== this.ports.currentRevision() || !await this.ports.confirmDisconnected(revision) || revision !== this.ports.currentRevision()) return false;
          if (!await this.ports.restoreNormal(revision) || revision !== this.ports.currentRevision()) return false;
        }
        success = true;
        return true;
      } catch { return false; }
      finally {
        // If a revision changes mid-flight, the old operation cannot leave access enabled.
        if (!success || revision !== this.ports.currentRevision()) {
          await this.ports.block();
          if (action === 'connect' && tunnelAttempted) {
            try { await this.ports.disconnect(); } finally { await this.ports.block(); }
          }
        }
      }
    });
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }
}
