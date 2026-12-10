import { describe, expect, it } from 'vitest';
import { FakeCommandRunner, FakeRoutePolicy, FakeTunnel } from '../../packages/application/src/testing/fake-gateway.js';

describe('fake gateway adapters', () => {
  it('models idempotent tunnel state and injectable failure', async () => {
    const tunnel = new FakeTunnel();
    await tunnel.connect({ timeoutMs: 100 }); await tunnel.connect({ timeoutMs: 100 });
    expect(await tunnel.observe({ timeoutMs: 100 })).toMatchObject({ ok: true, value: { active: true } });
    tunnel.shouldFail = true;
    expect(await tunnel.disconnect({ timeoutMs: 100 })).toMatchObject({ ok: false });
    expect(tunnel.active).toBe(true);
  });
  it('starts blocked and does not change policy on a failed allow', async () => {
    const route = new FakeRoutePolicy(); route.shouldFail = true;
    expect(await route.allowTunnel({ timeoutMs: 100 })).toMatchObject({ ok: false });
    expect(route.mode).toBe('blocked');
    const command = new FakeCommandRunner(); command.shouldFail = true;
    expect(await command.run('synthetic')).toMatchObject({ ok: false });
  });
});
