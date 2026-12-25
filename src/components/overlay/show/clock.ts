/** More than this, and a row is not one that was just written. */
const LATE_MS = 10_000;

/**
 * The server's time on this device, which every graphic goes by. The device's
 * own clock may be wrong, and may be set right while the page is open: an old
 * laptop does that some minutes after it was switched on.
 */
export class ServerClock {
  private offset: number | null = null;
  private heard = -Infinity;
  private late = 0;

  /** `serverNow`: the server's clock when it made the page. */
  constructor(private readonly serverNow?: number) {}

  now(): number {
    // Once: a later estimate would count the time since then.
    this.offset ??= this.serverNow === undefined ? 0 : this.serverNow - Date.now();
    return Date.now() + this.offset;
  }

  /** The server has written this time down: it is not earlier now. */
  notBefore(at: number): void {
    this.offset = Math.max(0, at - this.now()) + this.offset!;
  }

  /**
   * A row was written at this time and has just come (`heldMs`: held back so
   * long). Three old ones running: the clock is ahead, and goes back. True
   * then: what was timed by it is wrong.
   */
  hears(at: number, heldMs = 0): boolean {
    // The same one again, from a listener that came back, says nothing.
    if (at <= this.heard) return false;
    this.heard = at;
    this.notBefore(at);
    const late = this.now() - at - heldMs;
    this.late = late > LATE_MS ? this.late + 1 : 0;
    if (this.late < 3) return false;
    this.offset! -= late;
    this.late = 0;
    return true;
  }
}
