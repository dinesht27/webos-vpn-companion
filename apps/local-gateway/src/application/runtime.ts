import { createLocalCoordinator, type Accepted, type LocalAction } from './local-coordinator.js';
import { createTunnelConfirmation } from './confirmation-monitor.js';
import { ControlFlow } from './control-flow.js';
import type { RoutePolicyPort } from './route-policy.js';

export interface LocalRuntimeDependencies {
  createRoutePolicy(currentRevision: () => number): RoutePolicyPort;
  accept(action: LocalAction, key: string): Promise<Accepted>;
  readRecovery?(): Promise<{ desiredState: 'connected' | 'disconnected'; desiredRevision: number; operationId: string | null }>;
  connect(): Promise<boolean>;
  disconnect(): Promise<boolean>;
  tunnelActive(): Promise<boolean>;
  confirmDisconnected(): Promise<boolean>;
  egress(signal: AbortSignal): Promise<string | null>;
  region(ip: string): Promise<'South India' | null>;
  regionLeaseLifetimeMs(): number;
  publish(action: LocalAction, revision: number, operationId: string): Promise<void>;
}
/** Caller must install and verify boot-persistent nftables rules before starting this runtime. */
export function createLocalRuntime(deps: LocalRuntimeDependencies) {
  let started = false;
  let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
  let recovering = false;
  let currentOperation: string | null = null;
  async function publish(action: LocalAction, r: number) {
    if (!currentOperation || r !== revision()) throw new Error('Stale operation');
    await deps.publish(action, r, currentOperation);
    if (r !== revision()) throw new Error('Stale operation');
  }
  let normalTimer: ReturnType<typeof setTimeout> | undefined;
  let normalGeneration = 0;
  function cancelNormal() { normalGeneration++; if (normalTimer !== undefined) clearTimeout(normalTimer); normalTimer = undefined; }
  function renewNormal(r: number, generation: number) {
    normalTimer = setTimeout(() => {
      void (async () => {
        if (!started || generation !== normalGeneration || r !== revision()) return;
        try {
          if (!await verifyCloud(r, 'disconnect') || !await deps.confirmDisconnected() || !await verifyCloud(r, 'disconnect') || !started || generation !== normalGeneration || r !== revision()) { currentOperation = null; cancelNormal(); await route.block(); return; }
          await publish('disconnect', r);
          if (r !== revision() || !await route.restoreNormal(true)) { currentOperation = null; cancelNormal(); await route.block(); return; }
          if (generation !== normalGeneration || r !== revision()) { await route.block(); return; }
          renewNormal(r, generation);
        } catch { currentOperation = null; cancelNormal(); await route.block(); }
      })().catch(() => {});
    }, 10_000);
  }
  let coordinator: ReturnType<typeof createLocalCoordinator>;
  const revision = () => coordinator?.currentRevision() ?? 0;
  const route = deps.createRoutePolicy(revision);
  async function verifyCloud(r: number, action: LocalAction): Promise<boolean> {
    if (!deps.readRecovery) return r === revision();
    const state = await deps.readRecovery();
    return r === revision() && state.desiredRevision === r && state.operationId === currentOperation && state.desiredState === (action === 'connect' ? 'connected' : 'disconnected');
  }
  async function allowVerifiedTunnel(r: number, requestedTtlMs: number): Promise<boolean> {
    const remaining = Math.floor(deps.regionLeaseLifetimeMs()) - 250;
    const ttlMs = Math.min(requestedTtlMs, 30_000, remaining);
    if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0) return false;
    return route.allowTunnel({ revision: r, verified: true, ttlMs });
  }
  const confirmation = createTunnelConfirmation({
    currentRevision: revision, verifyRevision: (r) => verifyCloud(r, 'connect'), tunnelActive: deps.tunnelActive, egress: deps.egress, region: deps.region,
    regionLeaseLifetimeMs: deps.regionLeaseLifetimeMs,
    block: () => route.block(),
    async allowTunnel(r, ttlMs) {
      try { await publish('connect', r); } catch { await route.block(); return false; }
      return allowVerifiedTunnel(r, ttlMs);
    },
  });
  const flow = new ControlFlow({
    currentRevision: revision, block: () => route.block(), connect: deps.connect, disconnect: deps.disconnect,
    confirmConnected: async (r) => confirmation.check(r),
    confirmDisconnected: async (r) => await verifyCloud(r, 'disconnect') && await deps.confirmDisconnected() && await verifyCloud(r, 'disconnect'),
    allowTunnel: (r) => allowVerifiedTunnel(r, 30_000),
    restoreNormal: async (r) => {
      if (r !== revision()) return false;
      try { await publish('disconnect', r); } catch { await route.block(); return false; }
      return r === revision() && await route.restoreNormal(true);
    },
  });
  coordinator = createLocalCoordinator({
    accept: deps.accept, block: async () => { cancelNormal(); await confirmation.stop(); },
    async apply(action, r, operationId) {
      currentOperation = operationId;
      cancelNormal();
      await confirmation.stop();
      const applied = await flow.apply(action, r);
      if (!applied && currentOperation === operationId) currentOperation = null;
      if (applied && action === 'connect' && r === revision()) {
        await confirmation.start();
        if (!confirmation.isMonitoring()) { if (currentOperation === operationId) currentOperation = null; return false; }
      }
      if (applied && action === 'disconnect' && r === revision()) renewNormal(r, normalGeneration);
      return applied && r === revision();
    },
  });
  async function recover() {
    if (!started || recovering || !deps.readRecovery) return;
    if (currentOperation && (normalTimer !== undefined || confirmation.isMonitoring())) return;
    recovering = true;
    const generation = coordinator.generation();
    try {
      const state = await deps.readRecovery();
      if (!started || generation !== coordinator.generation()) return;
      if (!Number.isSafeInteger(state.desiredRevision) || state.desiredRevision < 0 || !state.operationId) { await route.block(); return; }
      await coordinator.recover(state.desiredState === 'connected' ? 'connect' : 'disconnect', { operationId: state.operationId, revision: state.desiredRevision, status: 'pending' }, generation);
    } catch { currentOperation = null; await confirmation.stop(); await route.block(); }
    finally { recovering = false; }
  }
  function scheduleRecovery() {
    recoveryTimer = setTimeout(() => { void recover().finally(() => { if (started) scheduleRecovery(); }); }, 10_000);
  }
  return {
    async start() { started = false; cancelNormal(); await route.start(); started = true; await recover(); if (started && deps.readRecovery) scheduleRecovery(); },
    async stop() { started = false; if (recoveryTimer !== undefined) clearTimeout(recoveryTimer); cancelNormal(); await confirmation.stop(); },
    async submit(action: LocalAction, key: string) {
      if (!started) throw new Error('Gateway is not ready');
      return coordinator.submit(action, key);
    },
    currentRevision: revision,
  };
}
