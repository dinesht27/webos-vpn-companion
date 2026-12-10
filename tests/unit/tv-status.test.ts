import { describe, expect, it } from 'vitest';
import { safeDisplayState } from '../../apps/webos-tv/src/screens/connection.js';

describe('TV connection status', () => {
  it('fails closed for missing, stale or wrong-region confirmation', () => {
    const status = { state: 'connected' as const, region: 'South India', health: 'healthy', confirmed: true, confirmationAgeSeconds: 2 };
    expect(safeDisplayState(status)).toBe('connected');
    expect(safeDisplayState({ ...status, confirmationAgeSeconds: 30 })).toBe('error');
    expect(safeDisplayState({ ...status, confirmed: false })).toBe('error');
    expect(safeDisplayState({ ...status, state: 'disconnected', confirmed: false })).toBe('error');
    expect(safeDisplayState({ ...status, health: 'degraded' })).toBe('error');
    expect(safeDisplayState({ ...status, region: 'Unknown' })).toBe('error');
  });
});

describe('TV gateway launcher', () => {
  it('accepts only HTTPS origins without credentials or extra paths', async () => {
    const { gatewayLaunchUrl } = await import('../../apps/webos-tv/src/index.js');
    expect(gatewayLaunchUrl('https://gateway.example.invalid:8443')).toBe('https://gateway.example.invalid:8443/');
    expect(() => gatewayLaunchUrl('http://gateway.example.invalid')).toThrow();
    expect(() => gatewayLaunchUrl('https://user:pass@gateway.example.invalid')).toThrow();
    expect(() => gatewayLaunchUrl('https://gateway.example.invalid/path')).toThrow();
  });
});

describe('pending TV operation', () => {
  it('rejects cached and late older observations until the matching revision is confirmed', async () => {
    const { PendingStatusGate } = await import('../../apps/webos-tv/src/screens/status.js');
    const gate = new PendingStatusGate(); const now = Date.now();
    const connected = { observedState: 'connected' as const, region: 'South India', gatewayHealth: 'healthy', observedAt: new Date(now).toISOString(), confirmationAgeSeconds: 0, recovery: null, desiredRevision: 3, operationId: 'old' };
    const action = gate.begin('disconnect', now);
    expect(gate.display(connected, now).state).toBe('disconnecting');
    gate.accept(action, { revision: 4, operationId: 'new', status: 'pending' });
    expect(gate.display(connected, now).state).toBe('disconnecting');
    const finished = { ...connected, observedState: 'disconnected' as const, desiredRevision: 4, operationId: 'new' };
    expect(gate.display(finished, now).state).toBe('disconnected');
    expect(gate.display(connected, now).state).toBe('disconnected');
  });
});

describe('pending operation failures', () => {
  it('displays a matching degraded or observed error with recovery guidance', async () => {
    const { PendingStatusGate } = await import('../../apps/webos-tv/src/screens/status.js');
    const now = Date.parse('2026-12-10T00:00:00Z');
    for (const observedState of ['degraded', 'error'] as const) {
      const gate = new PendingStatusGate(); const generation = gate.begin('connect');
      gate.accept(generation, { revision: 4, operationId: 'current', status: 'pending' });
      const status = gate.display({ observedState, desiredRevision: 4, operationId: 'current', region: 'South India', gatewayHealth: 'unavailable', observedAt: new Date(now).toISOString(), confirmationAgeSeconds: 0, recovery: null }, now);
      expect(status.state).toBe(observedState); expect(status.recovery).toContain('gateway');
    }
  });
  it('rejects cached observations after a failed request until a later observation arrives', async () => {
    const { PendingStatusGate } = await import('../../apps/webos-tv/src/screens/status.js');
    const gate = new PendingStatusGate(); const now = Date.parse('2026-12-10T00:00:00Z');
    const old = { observedState: 'connected' as const, desiredRevision: 4, operationId: 'old', region: 'South India', gatewayHealth: 'healthy', observedAt: new Date(now).toISOString(), confirmationAgeSeconds: 0, recovery: null };
    expect(gate.display(old, now).state).toBe('connected');
    const generation = gate.begin('disconnect'); gate.fail(generation, now + 1000);
    expect(gate.display(old, now + 1001).state).toBe('error');
    expect(gate.display({ ...old, observedAt: new Date(now + 2000).toISOString() }, now + 2000).state).toBe('connected');
  });
});

it('reports timeout when a pending operation has no usable observation', async () => {
  const { PendingStatusGate } = await import('../../apps/webos-tv/src/screens/status.js');
  const gate = new PendingStatusGate(); const start = 1_000;
  const generation = gate.begin('connect', start);
  gate.accept(generation, { revision: 1, operationId: 'one', status: 'pending' });
  const missing = { observedState: 'error' as const, desiredRevision: 1, operationId: 'one', region: 'South India', gatewayHealth: 'unavailable', observedAt: null, confirmationAgeSeconds: null, recovery: null };
  expect(gate.display(missing, start + 19_999).state).toBe('connecting');
  expect(gate.display(missing, start + 20_000)).toMatchObject({ state: 'error', recovery: expect.stringContaining('timed out') });
});
