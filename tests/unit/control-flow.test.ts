import { describe, expect, it, vi } from 'vitest';
import { ControlFlow } from '../../apps/local-gateway/src/application/control-flow.js';

describe('local control flow', () => {
  function ports() {
    return { currentRevision: () => 1, block: vi.fn(async () => {}), connect: vi.fn(async () => true), disconnect: vi.fn(async () => true), confirmConnected: vi.fn(async () => true), confirmDisconnected: vi.fn(async () => true), allowTunnel: vi.fn(async () => true), restoreNormal: vi.fn(async () => true) };
  }
  it('does not open the tunnel policy on failed confirmation', async () => {
    const p = ports(); p.confirmConnected.mockResolvedValue(false);
    expect(await new ControlFlow(p).apply('connect', 1)).toBe(false);
    expect(p.block).toHaveBeenCalledTimes(3); expect(p.disconnect).toHaveBeenCalledOnce(); expect(p.allowTunnel).not.toHaveBeenCalled();
  });
  it('restores normal routing only after confirmed disconnect', async () => {
    const p = ports(); p.confirmDisconnected.mockResolvedValue(false);
    expect(await new ControlFlow(p).apply('disconnect', 1)).toBe(false);
    expect(p.restoreNormal).not.toHaveBeenCalled();
  });
  it('blocks if a newer revision appears during a route change', async () => {
    let revision = 1; const p = ports(); p.currentRevision = () => revision;
    p.allowTunnel.mockImplementation(async () => { revision = 2; return true; });
    expect(await new ControlFlow(p).apply('connect', 1)).toBe(false);
    expect(p.block).toHaveBeenCalledTimes(3);
    expect(p.disconnect).toHaveBeenCalledOnce();
  });
  it('reinstates blocked routing even when tunnel rollback fails', async () => {
    const p = ports();
    p.confirmConnected.mockResolvedValue(false);
    p.disconnect.mockRejectedValue(new Error('synthetic failure'));
    await expect(new ControlFlow(p).apply('connect', 1)).rejects.toThrow('synthetic failure');
    expect(p.block).toHaveBeenCalledTimes(3);
    expect(p.restoreNormal).not.toHaveBeenCalled();
  });

});
