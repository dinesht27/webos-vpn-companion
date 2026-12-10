import { safeDisplayState, type DisplayState, type Status } from './connection.js';

export interface StatusResponse {
  observedState: DisplayState; region: string; gatewayHealth: string; observedAt: string | null;
  confirmationAgeSeconds: number | null; recovery: string | null; desiredRevision?: number; operationId?: string | null;
}
export function statusForDisplay(input: StatusResponse, now: number): Status {
  const observed = input.observedAt === null ? Number.NaN : Date.parse(input.observedAt);
  const age = (now - observed) / 1000;
  const confirmationAgeSeconds = Number.isFinite(age) && age >= 0 && input.confirmationAgeSeconds !== null ? Math.max(age, input.confirmationAgeSeconds) : null;
  return { state: input.observedState, region: input.region, health: input.gatewayHealth, confirmed: confirmationAgeSeconds !== null && confirmationAgeSeconds < 30, confirmationAgeSeconds, ...(input.recovery ? { recovery: input.recovery } : {}) };
}
export function mountStatus(root: HTMLElement, load: () => Promise<StatusResponse>, display: (input: StatusResponse, now: number) => Status = statusForDisplay): { refresh(): Promise<void>; destroy(): void } {
  const heading = document.createElement('h1'); heading.textContent = 'VPN status';
  const details = document.createElement('p'); details.setAttribute('role', 'status');
  const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Refresh status';
  let alive = true; let expiry: ReturnType<typeof setTimeout> | undefined; let generation = 0;
  const refresh = async () => {
    const current = ++generation;
    if (expiry !== undefined) clearTimeout(expiry);
    details.textContent = 'Checking status…';
    try {
      const status = display(await load(), Date.now());
      if (!alive || current !== generation) return;
      details.textContent = `${safeDisplayState(status)} · ${status.region} · ${status.health}${status.recovery ? ` · ${status.recovery}` : ''}`;
      if (safeDisplayState(status) === 'connected' && status.confirmationAgeSeconds !== null) {
        expiry = setTimeout(() => { details.textContent = 'error · Confirmation expired. Check the gateway.'; }, Math.max(0, (30 - status.confirmationAgeSeconds) * 1000));
      }
    } catch { if (alive && current === generation) details.textContent = 'error · Status unavailable. Check the gateway.'; }
  };
  retry.addEventListener('click', () => { void refresh(); });
  root.replaceChildren(heading, details, retry);
  return { refresh, destroy() { alive = false; generation++; if (expiry !== undefined) clearTimeout(expiry); root.replaceChildren(); } };
}

/** Holds an action pending until a current observation matches its accepted operation. */
export class PendingStatusGate {
  private generation = 0;
  private minimumRevision = -1;
  private latest: StatusResponse | null = null;
  private failureFence: number | null = null;
  private pending: { action: 'connect' | 'disconnect'; revision: number | null; operationId: string | null; startedAt: number } | null = null;
  begin(action: 'connect' | 'disconnect', now = Date.now()): number {
    this.pending = { action, revision: null, operationId: null, startedAt: now }; return ++this.generation;
  }
  accept(generation: number, result: { revision: number; operationId: string; status: string }): void {
    if (generation !== this.generation || !this.pending) return;
    if (!Number.isSafeInteger(result.revision) || result.revision < 0 || !result.operationId || !['pending', 'completed'].includes(result.status)) throw new Error('Control unavailable');
    this.pending.revision = result.revision; this.pending.operationId = result.operationId;
    this.minimumRevision = Math.max(this.minimumRevision, result.revision);
  }
  fail(generation: number, now = Date.now()): void { if (generation === this.generation) { this.pending = null; this.latest = null; this.failureFence = now; } }
  display(input: StatusResponse, now: number): Status {
    const status = statusForDisplay(input, now); const pending = this.pending;
    if (!pending) {
      if (this.failureFence !== null) {
        const observed = input.observedAt === null ? NaN : Date.parse(input.observedAt);
        if (!Number.isFinite(observed) || observed <= this.failureFence) return { ...status, state: 'error', confirmed: false, recovery: 'Check the gateway and retry.' };
        this.failureFence = null;
      }
      if (typeof input.desiredRevision !== 'number' || input.desiredRevision < this.minimumRevision) return this.latest ? statusForDisplay(this.latest, now) : { ...status, state: 'error', confirmed: false, recovery: 'Status is outdated. Check the gateway.' };
      this.minimumRevision = Math.max(this.minimumRevision, input.desiredRevision); this.latest = input; return status;
    }
    const target = pending.action === 'connect' ? 'connected' : 'disconnected';
    const matching = pending.revision !== null && input.desiredRevision === pending.revision && input.operationId === pending.operationId;
    if (matching && (input.observedState === 'degraded' || (input.observedState === 'error' && input.observedAt !== null))) {
      return { ...status, confirmed: false, recovery: status.recovery ?? 'Check the gateway and retry.' };
    }
    if (pending.revision !== null && input.desiredRevision === pending.revision && input.operationId === pending.operationId && status.state === target && safeDisplayState(status) === target) {
      this.pending = null; this.latest = input; this.failureFence = null; return status;
    }
    if (pending.revision !== null && typeof input.desiredRevision === 'number' && input.desiredRevision > pending.revision) { this.pending = null; return { ...status, state: 'error', confirmed: false, recovery: 'The request was superseded. Check status and retry.' }; }
    if (now - pending.startedAt >= 20_000 || now < pending.startedAt) return { ...status, state: 'error', confirmed: false, recovery: 'Confirmation timed out. Check the gateway and retry.' };
    return { ...status, state: pending.action === 'connect' ? 'connecting' : 'disconnecting', confirmed: false };
  }
}
