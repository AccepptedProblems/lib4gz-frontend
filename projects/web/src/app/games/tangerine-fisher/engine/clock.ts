import { NET } from './numbers';

interface Sample { offset: number; rtt: number }
type Span = [number, number];

/** `v` held to [lo, hi]. */
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The middle of what every span allows, or null when they share nothing. */
function middle(spans: Span[]): number | null {
  const lo = Math.max(...spans.map(s => s[0]));
  const hi = Math.min(...spans.map(s => s[1]));
  return lo <= hi ? (lo + hi) / 2 : null;
}

/**
 * The server's clock, as this browser can know it. The game never reads its own clock: every countdown and swim
 * runs on `serverNow()`. Offsets are server time minus local time.
 *
 * Every message carrying the server's `now` bounds the true offset while the local clock runs: a pong's lies within
 * half its round trip of the midpoint of its ping's send and its own receipt; `joined`'s lies between its `now` minus
 * its receipt and its `now` minus the moment `auth` was sent. The local clock may stand still while the device sleeps,
 * which moves the true offset by the time slept. So an estimate outside `joined`'s bounds, or more than
 * `NET.clockJumpMs` outside a pong's, is proven wrong: every sample is dropped, and the estimate starts again from the
 * nearest point those bounds allow, never past the truth. Otherwise pongs refine it: a pong more than
 * `NET.clockJumpMs` away from most of the others (the seed counting as one) is left out, and the estimate is the
 * middle of what the rest allow (or, when they share nothing, the average of the shortest round trips). Until
 * `NET.clockSettled` samples are in, the latest bounds take part too; after that they are left out, since the true
 * offset moves (drift, a short sleep) and old bounds would hold the estimate where it was. When no pong is in the
 * majority, the seed stands until `NET.clockSamples` samples are in; after that, the newest pong and those near it
 * decide (the split most likely means the true offset moved). On a first visit and
 * after a pong proved the estimate wrong, the offset in use follows the
 * estimate at once until `NET.clockSettled` samples are in. Otherwise it settles toward a new estimate rather than
 * jumping, so a countdown never jerks, unless the two are more than `NET.clockJumpMs` apart.
 */
export class ServerClock {
  private samples: Sample[] = [];
  /** The estimate the samples started from, which votes like one of them. */
  private seeded: number | null = null;
  /** The latest hard bounds: `joined`'s, or those of the pong the estimate last started again from. Used until settled. */
  private bounds: Span | null = null;
  private applied: number | null = null;
  private lastRead = 0;
  /** The offset in use follows the estimate at once. */
  private loose = true;

  /** `now` is the browser's own monotonic clock in ms. */
  constructor(private readonly now: () => number) {}

  /** True once anything is known of the server's clock. */
  get ready(): boolean {
    return this.target() !== null;
  }

  /** True once `NET.clockSettled` pongs came since the estimate last started again: until then a ping is worth sending at once. */
  get settled(): boolean {
    return this.samples.length >= NET.clockSettled;
  }

  /**
   * `joined.now`, received at local `receivedAt` on a socket that sent `auth` at local `authAt`. An estimate within
   * the bounds it gives is kept with its samples; any other starts again from the nearest bound.
   */
  seed(serverNow: number, receivedAt: number, authAt: number): void {
    const lo = serverNow - receivedAt;
    const hi = Math.max(lo, serverNow - authAt);
    const current = this.target();
    this.bounds = [lo, hi];
    if (current !== null && current >= lo && current <= hi) return;
    this.seeded = current === null ? lo : clamp(current, lo, hi);
    this.samples = [];
  }

  /**
   * A pong carrying `serverNow`, answering a ping sent at local `sentAt` and received at `receivedAt`. True when it
   * proved the estimate wrong and the estimate started again.
   */
  sample(sentAt: number, receivedAt: number, serverNow: number): boolean {
    const rtt = receivedAt - sentAt;
    if (!(rtt >= 0)) return false;
    const offset = serverNow - (sentAt + receivedAt) / 2;
    const current = this.target();
    if (current !== null && Math.abs(offset - current) > rtt / 2 + NET.clockJumpMs) {
      this.bounds = [offset - rtt / 2, offset + rtt / 2];
      this.seeded = clamp(current, ...this.bounds);
      this.samples = [];
      this.loose = true;
      return true;
    }
    this.samples.push({ offset, rtt });
    if (this.samples.length > NET.clockSamples) this.samples.shift();
    if (this.settled) this.loose = false;
    return false;
  }

  /** The best estimate of server time minus local time, or null when nothing is known. */
  target(): number | null {
    if (this.samples.length === 0) return this.seeded;
    const votes = this.samples.map(s => s.offset);
    if (this.seeded !== null) votes.push(this.seeded);
    const agreed = this.samples.filter(s => 2 * votes.filter(v => Math.abs(v - s.offset) <= NET.clockJumpMs).length > votes.length);
    if (agreed.length === 0 && this.seeded !== null && this.samples.length < NET.clockSamples) return this.seeded;
    const newest = this.samples[this.samples.length - 1].offset;
    const pool = agreed.length ? agreed : this.samples.filter(s => Math.abs(s.offset - newest) <= NET.clockJumpMs);
    const spans = pool.map((s): Span => [s.offset - s.rtt / 2, s.offset + s.rtt / 2]);
    const best = [...pool].sort((a, b) => a.rtt - b.rtt).slice(0, NET.clockBest);
    return (this.bounds && !this.settled ? middle([...spans, this.bounds]) : null) ?? middle(spans)
      ?? best.reduce((sum, s) => sum + s.offset, 0) / best.length;
  }

  /** The server's clock now; the local clock while nothing is known (check `ready`). */
  serverNow(): number {
    const t = this.now();
    const target = this.target();
    if (target === null) return t;
    if (this.applied === null || this.loose || Math.abs(target - this.applied) > NET.clockJumpMs) {
      this.applied = target;
    } else {
      const most = NET.clockSlew * Math.max(0, t - this.lastRead);
      this.applied += Math.min(most, Math.max(-most, target - this.applied));
    }
    this.lastRead = t;
    return t + this.applied;
  }
}
