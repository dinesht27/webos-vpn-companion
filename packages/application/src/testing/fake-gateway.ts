import type { Deadline, Result, RoutePolicyPort, TunnelObservation, TunnelPort } from '../ports.js';

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const failure = <T>(): Result<T> => ({ ok: false, error: { code: 'simulated_failure', message: 'Simulated failure' } });
export class FakeCommandRunner {
  readonly calls: string[] = [];
  shouldFail = false;
  async run(command: string): Promise<Result<void>> { this.calls.push(command); return this.shouldFail ? failure() : ok(undefined); }
}
export class FakeTunnel implements TunnelPort {
  active = false;
  shouldFail = false;
  async connect(_options: Deadline): Promise<Result<void>> { if (this.shouldFail) return failure(); this.active = true; return ok(undefined); }
  async disconnect(_options: Deadline): Promise<Result<void>> { if (this.shouldFail) return failure(); this.active = false; return ok(undefined); }
  async observe(_options: Deadline): Promise<Result<TunnelObservation>> { return this.shouldFail ? failure() : ok({ active: this.active, observedAt: Date.now() }); }
}
export class FakeRoutePolicy implements RoutePolicyPort {
  mode: 'blocked' | 'tunnel' | 'normal' = 'blocked';
  shouldFail = false;
  async block(_options: Deadline): Promise<Result<void>> { this.mode = 'blocked'; return this.shouldFail ? failure() : ok(undefined); }
  async allowTunnel(_options: Deadline): Promise<Result<void>> { if (this.shouldFail) return failure(); this.mode = 'tunnel'; return ok(undefined); }
  async restoreNormal(_options: Deadline): Promise<Result<void>> { if (this.shouldFail) return failure(); this.mode = 'normal'; return ok(undefined); }
}
