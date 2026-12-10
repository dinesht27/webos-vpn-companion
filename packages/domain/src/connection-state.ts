import type { ObservedState } from './model.js';

export interface Snapshot { state: ObservedState; revision: number }
export type Event =
  | { type: 'request'; action: 'connect' | 'disconnect'; revision: number }
  | { type: 'confirmed'; revision: number; connected: boolean; verified: boolean }
  | { type: 'degraded' }
  | { type: 'unknown' };

/** A verified event is supplied only after current tunnel, region and lease evidence is checked. */
export function transition(current: Snapshot, event: Event): Snapshot {
  if (event.type === 'unknown') return { ...current, state: 'error' };
  if (event.type === 'degraded') return { ...current, state: 'degraded' };
  if (event.type === 'request') {
    if (!Number.isSafeInteger(event.revision) || event.revision <= current.revision) return current;
    return { state: event.action === 'connect' ? 'connecting' : 'disconnecting', revision: event.revision };
  }
  if (event.revision !== current.revision) return current;
  if (!event.verified) return { ...current, state: 'error' };
  if (event.connected && current.state === 'connecting') return { ...current, state: 'connected' };
  if (!event.connected && current.state === 'disconnecting') return { ...current, state: 'disconnected' };
  return current;
}
