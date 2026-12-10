import { describe, expect, it } from 'vitest';
import { transition } from '../../packages/domain/src/connection-state.js';

describe('connection state transitions', () => {
  it('requires matching revision and verified evidence to report connected', () => {
    const pending = { state: 'connecting' as const, revision: 3 };
    expect(transition(pending, { type: 'confirmed', revision: 2, verified: true, connected: true })).toEqual(pending);
    expect(transition(pending, { type: 'confirmed', revision: 3, verified: false, connected: true }).state).toBe('error');
    expect(transition(pending, { type: 'confirmed', revision: 3, verified: true, connected: true }).state).toBe('connected');
  });
  it('fails closed on unknown state and only confirms disconnection', () => {
    expect(transition({ state: 'connected', revision: 3 }, { type: 'unknown' }).state).toBe('error');
    expect(transition({ state: 'disconnecting', revision: 4 }, { type: 'confirmed', revision: 4, verified: true, connected: false }).state).toBe('disconnected');
  });
  it('covers request, degraded, error, and stale request transitions', () => {
    const disconnected = { state: 'disconnected' as const, revision: 1 };
    const connecting = transition(disconnected, { type: 'request', action: 'connect', revision: 2 });
    expect(connecting.state).toBe('connecting');
    expect(transition(connecting, { type: 'request', action: 'connect', revision: 2 })).toEqual(connecting);
    expect(transition(connecting, { type: 'request', action: 'disconnect', revision: 3 }).state).toBe('disconnecting');
    expect(transition({ state: 'connected', revision: 2 }, { type: 'degraded' }).state).toBe('degraded');
    expect(transition({ state: 'degraded', revision: 2 }, { type: 'unknown' }).state).toBe('error');
  });

  it('keeps stale acknowledgements from overriding a newer opposite intent', () => {
    let state = transition({ state: 'disconnected', revision: 0 }, { type: 'request', action: 'connect', revision: 1 });
    state = transition(state, { type: 'request', action: 'disconnect', revision: 2 });
    const stale = transition(state, { type: 'confirmed', revision: 1, verified: true, connected: true });
    expect(stale).toEqual({ state: 'disconnecting', revision: 2 });
    expect(transition(stale, { type: 'confirmed', revision: 2, verified: true, connected: false }).state).toBe('disconnected');
  });
  it('maps uncertainty to error from every supported state', () => {
    for (const state of ['disconnected', 'connecting', 'connected', 'disconnecting', 'degraded', 'error'] as const) {
      expect(transition({ state, revision: 1 }, { type: 'unknown' }).state).toBe('error');
    }
  });

});
