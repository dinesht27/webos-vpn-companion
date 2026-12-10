/** This lease enforces expiry only; the routing adapter must enforce fail-closed independently. */
export class ObservationLease {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private generation = 0;
  valid = false;
  constructor(private readonly block: () => Promise<void>) {}
  async start(): Promise<void> { await this.invalidate(); }
  async invalidate(): Promise<void> {
    this.generation++;
    this.valid = false;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    await this.block();
  }
  async renew(verified: boolean): Promise<void> {
    if (!verified) return this.invalidate();
    this.generation++;
    const generation = this.generation;
    this.valid = true;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (generation === this.generation) {
        this.valid = false;
        // Blocking failures must be handled by the fail-closed routing adapter/watchdog.
        void this.invalidate().catch(() => {});
      }
    }, 30_000);
  }
}
