import { checkRoom, LiveConnection, LiveOptions, TokenResult } from './connection';
import { FakeNet, FakeSocket, FakeTime, ended, fill, joined, question, reveal, roster, rosterRow, settle } from './fakes';
import { NET } from './numbers';
import { Snapshot, SERVER, JoinedMsg, BrowserMessage, CLOSE } from './wire';

const CLOSE_BROKEN = CLOSE.broken;

/** One connection on a fake clock and fake sockets. The token is `tok`, or `renewed` when forced. */
function harness(more: Partial<LiveOptions> = {}) {
  const time = new FakeTime();
  const net = new FakeNet(time);
  const asks: boolean[] = [];
  const conn = new LiveConnection({
    url: 'wss://live.test/api/v1/courses/crs_1/games/tangerine-fisher/live',
    token: force => {
      asks.push(force);
      return Promise.resolve({ kind: 'token', token: force ? 'renewed' : 'tok' });
    },
    socket: net.factory,
    now: time.now,
    after: time.after,
    roomOpen: () => Promise.resolve(true),
    // Every back-off is half its cap.
    random: () => 0.5,
    ...more,
  });
  return { time, net, conn, asks };
}

type H = ReturnType<typeof harness>;

/** Opens the visit and joins as `you` with `part` of a snapshot, then sends the roster. */
async function enter(h: H, you = 'usr_me', part: Partial<Snapshot> = {}, more: Partial<JoinedMsg> = {}): Promise<FakeSocket> {
  if (h.conn.state.status.kind === 'idle') h.conn.open();
  await h.time.advance(0);
  const s = h.net.last;
  s.open();
  s.say(joined(you, part, more));
  s.say(roster(rosterRow('usr_me', 0), rosterRow('usr_a', 1)));
  return s;
}

/** Moves the clock on in steps of `step`, answering every ping, so the socket stays alive. */
async function stayUp(h: H, ms: number, step = 1000): Promise<void> {
  for (let t = 0; t < ms; t += step) {
    await h.time.advance(Math.min(step, ms - t));
    if (h.net.sockets.length && h.net.last.isOpen) h.net.pong(h.net.last, 0);
  }
}

function status(h: H) {
  return h.conn.state.status;
}

function sentOf(h: H, t: BrowserMessage['t']) {
  return h.net.frames.filter(f => f.m.t === t);
}

/**
 * Moves the clock on `ms` in frames of 16 ms, a server whose clock is `offset` ahead answering every ping at once,
 * and calls `frame` with each reading of `serverNow()` and the one before it.
 */
async function frames(h: H, ms: number, offset: number, frame: (now: number, before: number) => void = () => {}): Promise<void> {
  let before = h.conn.serverNow();
  for (let t = 0; t < ms; t += 16) {
    await h.time.advance(16);
    const s = h.net.sockets[h.net.sockets.length - 1];
    if (s && s.isOpen) h.net.pong(s, offset);
    const now = h.conn.serverNow();
    frame(now, before);
    before = now;
  }
}

/**
 * A server with exact delivery times: its clock reads `clock(t)` at local time t (a device asleep is a jump in it),
 * and it answers every ping of the latest open socket. Ping i, counted from the last `net(…)`, reaches it `out(i)` ms
 * after it left, and its pong comes `back(i)` ms after that, never before an earlier pong: one stream.
 */
class Server {
  private readonly served = new Map<number, number>();
  private readonly lastAt = new Map<number, number>();
  private i = 0;
  private out: (i: number) => number = () => 20;
  private back: (i: number) => number = () => 20;

  constructor(private readonly h: H, public clock: (t: number) => number) {}

  net(out: (i: number) => number, back: (i: number) => number): void {
    this.out = out;
    this.back = back;
    this.i = 0;
  }

  /** The server's clock now. */
  get now(): number {
    return this.clock(this.h.time.t);
  }

  /** Schedules the pong of every ping sent since the last call. */
  answer(): void {
    const s = this.h.net.sockets[this.h.net.sockets.length - 1];
    if (!s || !s.isOpen) return;
    const pings = this.h.net.frames.filter(f => f.socket === s.index && f.m.t === 'ping');
    for (let k = this.served.get(s.index) ?? 0; k < pings.length; k++) {
      const i = this.i++;
      const read = pings[k].at + this.out(i);
      const at = Math.max(read + this.back(i), this.lastAt.get(s.index) ?? 0);
      this.lastAt.set(s.index, at);
      const now = Math.round(this.clock(read));
      this.h.time.after(at - this.h.time.t, () => { if (s.isOpen) s.say({ t: 'pong', now }); });
    }
    this.served.set(s.index, pings.length);
  }

  /**
   * Opens the visit's latest socket and sends `joined`, read `late` ms before it arrives, `2 × late` (plus the
   * server's `processing`) after `auth`.
   */
  async join(late = 20, processing = 0): Promise<FakeSocket> {
    if (this.h.conn.state.status.kind === 'idle') this.h.conn.open();
    await this.h.time.advance(0);
    const s = this.h.net.last;
    s.open();
    this.answer();
    await play(this.h, this, 2 * late + processing);
    s.say(joined('usr_me', {}, { now: Math.round(this.clock(this.h.time.t - late)) }));
    s.say(roster(rosterRow('usr_me', 0), rosterRow('usr_a', 1)));
    return s;
  }
}

/** A pseudo-random in [0, 1), the same sequence on every run. */
function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

/**
 * Moves the clock on `ms` in frames of 16 ms, `server` answering, and calls `frame` with each reading of
 * `serverNow()`, the one before it and how far the reading is from the server's true clock.
 */
async function play(h: H, server: Server, ms: number, frame: (now: number, before: number, error: number) => void = () => {}): Promise<void> {
  let before = h.conn.serverNow();
  for (let t = 0; t < ms; t += 16) {
    await h.time.advance(Math.min(16, ms - t));
    server.answer();
    const now = h.conn.serverNow();
    frame(now, before, Math.abs(now - server.now));
    before = now;
  }
}

describe('LiveConnection', () => {
  describe('signing in', () => {
    it('asks for the token before the socket opens, then sends auth first and a ping after it', async () => {
      let answer!: (r: TokenResult) => void;
      const h = harness({ token: () => new Promise(r => { answer = r; }) });
      h.conn.open();
      await settle();
      expect(h.net.sockets.length).toBe(0);
      answer({ kind: 'token', token: 'fresh' });
      await settle();
      expect(h.net.sockets.length).toBe(1);
      expect(h.net.last.url).toBe('wss://live.test/api/v1/courses/crs_1/games/tangerine-fisher/live');
      h.net.last.open();
      expect(h.net.last.sent).toEqual([{ t: 'auth', token: 'fresh', choose: true }, { t: 'ping' }]);
      expect(status(h)).toEqual({ kind: 'signing-in' });
      h.net.last.say(joined('usr_me'));
      expect(status(h)).toEqual({ kind: 'in-room' });
      expect(h.net.violations).toEqual([]);
    });

    it('ends in signed-out, with no socket and no retry, when the token cannot be renewed', async () => {
      const h = harness({ token: () => Promise.resolve({ kind: 'signed-out' }) });
      h.conn.open();
      await h.time.advance(60_000);
      expect(h.net.sockets.length).toBe(0);
      expect(status(h)).toEqual({ kind: 'over', why: 'signed-out', reason: null });
    });

    it('reconnects with an expired token by renewing it before the new socket opens', async () => {
      // The host's rule (tangerine-fisher.component.ts): under NET.renewWithinMs left, or forced, it renews.
      let now = () => 0;
      let expiry = 6 * 60_000;
      let renewals = 0;
      const h = harness({
        token: force => {
          if (force || expiry - now() < NET.renewWithinMs) {
            renewals++;
            expiry = now() + 3_600_000;
          }
          return Promise.resolve({ kind: 'token', token: `tok${renewals}` });
        },
      });
      now = h.time.now;
      await enter(h);
      expect(h.net.sockets[0].sent[0]).toEqual({ t: 'auth', token: 'tok0', choose: true });
      await stayUp(h, 7 * 60_000, 3000);
      expect(h.time.t).toBeGreaterThan(expiry);
      expect(h.net.sockets.length).toBe(1);
      h.net.last.drop(1006);
      await h.time.advance(NET.backoffBaseMs);
      expect(renewals).toBe(1);
      expect(h.net.sockets.length).toBe(2);
      h.net.last.open();
      expect(h.net.last.sent[0]).toEqual({ t: 'auth', token: 'tok1', choose: true });
    });
  });

  describe('a sleeping server', () => {
    it('shows waking up and waits 40 s for the first socket to open before it reports a failure', async () => {
      const h = harness();
      h.conn.open();
      await h.time.advance(0);
      expect(status(h)).toEqual({ kind: 'connecting' });
      await h.time.advance(NET.wakeHintMs);
      expect(status(h)).toEqual({ kind: 'waking' });
      await h.time.advance(NET.wakeWindowMs - NET.wakeHintMs - 1);
      expect(status(h)).toEqual({ kind: 'waking' });
      expect(h.net.sockets[0].clientClosed).toBeNull();
      await h.time.advance(1);
      expect(h.net.sockets[0].clientClosed).toBe(1000);
      expect(status(h)).toEqual({ kind: 'over', why: 'unreachable', reason: null });
      await h.time.advance(120_000);
      expect(h.net.sockets.length).toBe(1);
    });

    it('retries a refused or broken handshake inside the window and gets in when the server wakes at 18 s', async () => {
      const h = harness();
      h.conn.open();
      await h.time.advance(0);
      while (h.time.t < 18_000) {
        h.net.last.drop(1006);
        await h.time.advance(NET.wakeRetryMs);
      }
      expect(h.net.sockets.length).toBe(19);
      expect(status(h)).toEqual({ kind: 'waking' });
      h.net.last.open();
      h.net.last.say(joined('usr_me'));
      await stayUp(h, 60_000);
      expect(status(h)).toEqual({ kind: 'in-room' });
      expect(h.net.violations).toEqual([]);
    });

    it('reports unreachable when every try inside the window fails, and retry() opens a new window', async () => {
      const h = harness();
      h.conn.open();
      await h.time.advance(0);
      while (status(h).kind !== 'over') {
        h.net.last.drop(1006);
        await h.time.advance(NET.wakeRetryMs);
      }
      expect(status(h)).toEqual({ kind: 'over', why: 'unreachable', reason: null });
      expect(h.time.t).toBeGreaterThanOrEqual(NET.wakeWindowMs);
      expect(h.time.t).toBeLessThanOrEqual(NET.wakeWindowMs + NET.wakeRetryMs);
      const tries = h.net.sockets.length;
      await h.time.advance(60_000);
      expect(h.net.sockets.length).toBe(tries);
      h.conn.retry();
      await h.time.advance(0);
      expect(h.net.sockets.length).toBe(tries + 1);
      expect(status(h)).toEqual({ kind: 'connecting' });
    });
  });

  describe('each close code', () => {
    it('4001 renews the token once and reconnects; a second 4001 in a row signs out', async () => {
      const h = harness();
      await enter(h);
      h.net.last.drop(4001, 'Sign-in failed. Sign in again.');
      await h.time.advance(0);
      expect(h.asks).toEqual([false, true]);
      expect(h.net.sockets.length).toBe(2);
      h.net.last.open();
      expect(h.net.last.sent[0]).toEqual({ t: 'auth', token: 'renewed', choose: true });
      h.net.last.drop(4001, 'Sign-in failed. Sign in again.');
      await h.time.advance(60_000);
      expect(h.net.sockets.length).toBe(2);
      expect(status(h)).toEqual({ kind: 'over', why: 'signed-out', reason: 'Sign-in failed. Sign in again.' });
    });

    it('4001 counts again from zero after a joined', async () => {
      const h = harness();
      await enter(h);
      h.net.last.drop(4001);
      await h.time.advance(0);
      await enter(h);
      h.net.last.drop(4001);
      await h.time.advance(0);
      expect(h.net.sockets.length).toBe(3);
      expect(status(h).kind).toBe('reconnecting');
    });

    it('4002 does not reconnect: another tab took over', async () => {
      const h = harness();
      await enter(h);
      h.net.last.drop(4002, 'You opened the game somewhere else. Play there.');
      await h.time.advance(120_000);
      expect(h.net.sockets.length).toBe(1);
      expect(status(h)).toEqual({ kind: 'over', why: 'other-tab', reason: 'You opened the game somewhere else. Play there.' });
    });

    it('4003 reads the open room again and reconnects while a room is still there', async () => {
      const asked: number[] = [];
      const h = harness({ roomOpen: () => { asked.push(1); return Promise.resolve(true); } });
      await enter(h);
      h.net.last.drop(4003, 'The room closed.');
      await h.time.advance(0);
      expect(asked.length).toBe(1);
      expect(status(h).kind).toBe('reconnecting');
      await h.time.advance(NET.backoffBaseMs);
      expect(h.net.sockets.length).toBe(2);
    });

    it('4003 ends the visit when the course has no open room any more', async () => {
      const h = harness({ roomOpen: () => Promise.resolve(false) });
      await enter(h);
      h.net.last.drop(4003, 'The room closed.');
      await h.time.advance(120_000);
      expect(h.net.sockets.length).toBe(1);
      expect(status(h)).toEqual({ kind: 'over', why: 'room-closed', reason: 'The room closed.' });
    });

    it('4003 reconnects with back-off when the room cannot be read', async () => {
      const h = harness({ roomOpen: () => Promise.reject(new Error('offline')) });
      await enter(h);
      h.net.last.drop(4003);
      await h.time.advance(NET.backoffBaseMs);
      expect(h.net.sockets.length).toBe(2);
    });

    it('4004 does not reconnect and shows the reason', async () => {
      const h = harness();
      h.conn.open();
      await h.time.advance(0);
      h.net.last.open();
      h.net.last.drop(4004, 'You are not enrolled in this course.');
      await h.time.advance(120_000);
      expect(h.net.sockets.length).toBe(1);
      expect(status(h)).toEqual({ kind: 'over', why: 'refused', reason: 'You are not enrolled in this course.' });
    });

    it('4004 right after ended is the normal end: the ranking stays', async () => {
      const h = harness();
      await enter(h, 'usr_me', { phase: 'reveal' });
      const ranking = [{ id: 'usr_me', name: 'me', look: 'koi', points: 1800, place: 1 }];
      h.net.last.say(ended(ranking));
      h.net.last.drop(4004, 'This game has ended.');
      await h.time.advance(120_000);
      expect(h.net.sockets.length).toBe(1);
      expect(status(h)).toEqual({ kind: 'over', why: 'ended', reason: null });
      expect(h.conn.state.ended?.ranking).toEqual(ranking);
      expect(h.conn.state.phase).toBe('ended');
    });

    it('4008 does not reconnect', async () => {
      const h = harness();
      await enter(h);
      h.net.last.drop(4008, 'Too many messages arrived at once.');
      await h.time.advance(120_000);
      expect(h.net.sockets.length).toBe(1);
      expect(status(h)).toEqual({ kind: 'over', why: 'not-understood', reason: 'Too many messages arrived at once.' });
    });

    for (const code of [1001, 1011, 1013, 1006, 4999]) {
      it(`${code} reconnects with back-off`, async () => {
        const h = harness();
        await enter(h);
        h.net.last.drop(code);
        await h.time.advance(0);
        expect(status(h)).toEqual({ kind: 'reconnecting', attempt: 1 });
        await h.time.advance(NET.backoffBaseMs / 2 - 1);
        expect(h.net.sockets.length).toBe(1);
        await h.time.advance(1);
        expect(h.net.sockets.length).toBe(2);
        expect(h.asks).toEqual([false, false]);
      });
    }
  });

  describe('reconnecting', () => {
    it('grows the cap of its delays to the ceiling', async () => {
      const h = harness();
      await enter(h);
      const delays: number[] = [];
      for (let i = 0; i < 6; i++) {
        const before = h.net.sockets.length;
        const droppedAt = h.time.t;
        h.net.last.drop(1006);
        await h.time.advance(NET.backoffCeilingMs);
        delays.push(h.net.openedAt[before] - droppedAt);
      }
      expect(delays).toEqual([500, 1000, 2000, 4000, 7500, 7500]);
      expect(h.net.violations).toEqual([]);
    });

    it('waits a random time up to the cap, the first try included, so a class does not come back at once', async () => {
      const draws = [0.1, 0.9, 0.3, 0];
      const h = harness({ random: () => draws.shift()! });
      await enter(h);
      const delays: number[] = [];
      for (let i = 0; i < 4; i++) {
        const before = h.net.sockets.length;
        const droppedAt = h.time.t;
        h.net.last.drop(1006);
        await h.time.advance(NET.backoffCeilingMs);
        delays.push(h.net.openedAt[before] - droppedAt);
      }
      expect(delays.map(d => Math.round(d))).toEqual([100, 1800, 1200, 0]);
    });

    it('starts the delays again after a connection that stayed up, and not after a short one', async () => {
      const h = harness();
      await enter(h);
      h.net.last.drop(1006);
      await h.time.advance(1000);
      h.net.last.drop(1006);
      await h.time.advance(2000);
      // In again; up for 2 s only: the next delay keeps growing.
      await enter(h);
      await stayUp(h, 2000);
      let before = h.time.t;
      h.net.last.drop(1006);
      await h.time.advance(4000);
      expect(h.net.openedAt[h.net.openedAt.length - 1] - before).toBe(2000);
      // In again and up for NET.stableMs: the next delay is the first one again.
      await enter(h);
      await stayUp(h, NET.stableMs);
      before = h.time.t;
      h.net.last.drop(1006);
      await h.time.advance(1000);
      expect(h.net.openedAt[h.net.openedAt.length - 1] - before).toBe(500);
    });

    it('waits a random time up to the ceiling while the tab is hidden, and goes at once when nudged', async () => {
      let hidden = true;
      const h = harness({ hidden: () => hidden, random: () => 0.4 });
      await enter(h);
      h.net.last.drop(1006);
      await h.time.advance(0.4 * NET.backoffCeilingMs - 1);
      expect(h.net.sockets.length).toBe(1);
      await h.time.advance(1);
      expect(h.net.sockets.length).toBe(2);
      h.net.last.drop(1006);
      await h.time.advance(5000);
      expect(h.net.sockets.length).toBe(2);
      hidden = false;
      h.conn.nudge();
      await h.time.advance(0);
      expect(h.net.sockets.length).toBe(3);
    });

    it('keeps an open socket while the tab is hidden', async () => {
      const h = harness({ hidden: () => true });
      await enter(h);
      await stayUp(h, 60_000);
      expect(h.net.sockets.length).toBe(1);
      expect(status(h)).toEqual({ kind: 'in-room' });
    });

    it('does not reconnect after close(), whatever is pending', async () => {
      const h = harness();
      const s = await enter(h);
      h.conn.close();
      expect(s.clientClosed).toBe(1000);
      expect(status(h)).toEqual({ kind: 'over', why: 'left', reason: null });
      await h.time.advance(120_000);
      expect(h.net.sockets.length).toBe(1);

      // Closed while a reconnect waits, and while a token is out.
      const g = harness();
      await enter(g);
      g.net.last.drop(1006);
      g.conn.close();
      await g.time.advance(120_000);
      expect(g.net.sockets.length).toBe(1);
      let answer!: (r: TokenResult) => void;
      const k = harness({ token: () => new Promise(r => { answer = r; }) });
      k.conn.open();
      k.conn.close();
      answer({ kind: 'token', token: 'late' });
      await k.time.advance(120_000);
      expect(k.net.sockets.length).toBe(0);
    });
  });

  describe('staying alive', () => {
    it('closes a socket that has heard nothing for longer than the deadline, then reconnects', async () => {
      const h = harness();
      const s = await enter(h);
      await h.time.advance(NET.deadMs);
      expect(s.clientClosed).toBeNull();
      await h.time.advance(NET.pingMs);
      expect(s.clientClosed).toBe(1000);
      expect(status(h).kind).toBe('reconnecting');
      await h.time.advance(NET.backoffBaseMs);
      expect(h.net.sockets.length).toBe(2);
    });

    it('pings every few seconds and keeps a socket that answers', async () => {
      const h = harness();
      const s = await enter(h, 'usr_me', {}, { now: 0 });
      await stayUp(h, 60_000);
      expect(s.clientClosed).toBeNull();
      const pings = s.sent.filter(m => m.t === 'ping').length;
      // Every NET.pingMs from auth on; and from joined on, one at once after each pong until the clock settles.
      expect(pings).toBe(60_000 / NET.pingMs + 1 + NET.clockSettled);
      expect(NET.pingMs * 3).toBeLessThan(SERVER.silentMs);
    });
  });

  describe('the server clock', () => {
    it('takes the offset from several pongs, the shortest round trips first, so one slow pong does not move it', async () => {
      const h = harness();
      const server = new Server(h, t => t + 5_000);
      await server.join(80);
      // [round trip, when the server read its clock after the ping left]; then 20 ms each way.
      const trips: [number, number][] = [[40, 20], [60, 30], [50, 25], [40, 20], [2000, 1900]];
      server.net(i => trips[i]?.[1] ?? 20, i => (trips[i] ? trips[i][0] - trips[i][1] : 20));
      await play(h, server, 20_000);
      expect(Math.abs(h.conn.serverNow() - server.now)).toBeLessThan(1);
    });

    it('is within 50 ms inside 2 s of a first joined that came 800 ms late', async () => {
      const h = harness();
      const server = new Server(h, t => t + 5_000);
      server.net(() => 800, () => 800);
      await server.join(800);
      const at = h.time.t;
      const errors: [number, number][] = [];
      await play(h, server, 10_000, (_now, _before, error) => errors.push([h.time.t - at, error]));
      for (const [after, error] of errors) if (after >= 2_000) expect(error).withContext(`${after} ms after joined`).toBeLessThanOrEqual(50);
    });

    for (const slept of [5_000, 10_000, 14_000]) {
      it(`is wrong for one ping period at most after a ${slept / 1000} s sleep that kept the socket, never running backward`, async () => {
        let jump = 0;
        const h = harness();
        const server = new Server(h, t => t + 5_000 + jump);
        await server.join();
        await play(h, server, 30_000);
        // Asleep: the local clock stood still while the server ran on; the socket survives (under 15 s).
        jump = slept;
        const at = h.time.t;
        await play(h, server, 20_000, (now, before, error) => {
          expect(now).withContext(`at ${h.time.t}`).toBeGreaterThan(before);
          if (h.time.t - at > NET.pingMs + 100) expect(error).withContext(`at ${h.time.t - at} ms after waking`).toBeLessThanOrEqual(20);
        });
        expect(h.net.sockets.length).toBe(1);
        expect(status(h)).toEqual({ kind: 'in-room' });
      });
    }

    for (const late of [1, 2, 5]) {
      it(`keeps its offset when sample ${late} comes 5 s late among honest ones`, async () => {
        const h = harness();
        const server = new Server(h, t => t + 5_000);
        await server.join();
        server.net(() => 20, i => (i === late - 1 ? 5_020 : 20));
        await play(h, server, 40_000, (now, before, error) => {
          expect(now).withContext(`at ${h.time.t}`).toBeGreaterThan(before);
          expect(error).withContext(`at ${h.time.t}`).toBeLessThanOrEqual(20);
        });
      });
    }

    it('takes no sample from the ping sent with auth, which waited behind the enrolment check', async () => {
      const h = harness();
      const OFFSET = 7_000;
      h.conn.open();
      await h.time.advance(0);
      const s = h.net.last;
      s.open();
      expect(s.sent.map(m => m.t)).toEqual(['auth', 'ping']);
      // A 1.9 s check; the room had the game loaded, so joined goes first and the held ping's pong right after.
      await h.time.advance(1_900);
      s.say(joined('usr_me', {}, { now: h.time.t + OFFSET }));
      s.say({ t: 'pong', now: h.time.t + OFFSET });
      expect(status(h)).toEqual({ kind: 'in-room' });
      for (let i = 0; i < 160; i++) {
        await h.time.advance(16);
        expect(h.conn.serverNow() - h.time.t).withContext(`at ${h.time.t}`).toBe(OFFSET);
      }
    });

    for (const ppm of [100, -100]) {
      it(`stays within 50 ms through 2 h of a local clock drifting ${ppm} ppm on a slow network`, async () => {
        const h = harness();
        const server = new Server(h, t => 5_000 + t * (1 + ppm * 1e-6));
        const random = seededRandom(7);
        const leg = () => 1_100 + Math.floor(random() * 200);
        server.net(leg, leg);
        await server.join(1_200);
        // Steps of 500 ms: every ping is seen by the server before it reads it (each leg is over 1 s).
        for (let t = 0; t < 2 * 3_600_000; t += 500) {
          await h.time.advance(500);
          server.answer();
        }
        expect(status(h)).toEqual({ kind: 'in-room' });
        expect(Math.abs(h.conn.serverNow() - server.now)).toBeLessThan(50);
      }, 120_000);
    }

    it('is back within 100 ms in 20 s of a 2 s sleep that left the true offset outside joined\'s bounds', async () => {
      let jump = 0;
      const h = harness();
      const server = new Server(h, t => t + 5_000 + jump);
      // joined read 1.5 s after auth came: its bounds are 1.5 s wide, the truth near their lower end.
      await server.join(20, 1_500);
      await play(h, server, 30_000);
      server.net(() => 1_200, () => 1_200);
      await play(h, server, 30_000);
      // Asleep 2 s with the socket open: within half a round trip plus a second, so no pong starts the estimate again.
      jump = 2_000;
      await play(h, server, 20_000);
      await play(h, server, 10_000, (_now, _before, error) => expect(error).withContext(`at ${h.time.t}`).toBeLessThanOrEqual(100));
    });

    it('follows the newest pongs when a sleep splits them four and four, never stepping back to joined\'s seed', async () => {
      let jump = 0;
      const h = harness();
      const server = new Server(h, t => t + 5_000 + jump);
      server.net(() => 1_200, () => 1_200);
      // joined came 1.2 s late: its seed, its lower bound, is 1.2 s behind the truth and agrees with no pong.
      await server.join(1_200);
      await play(h, server, 30_000);
      jump = 2_000;
      const at = h.time.t;
      await play(h, server, 30_000, (now, before, error) => {
        expect(now).withContext(`${h.time.t - at} ms after waking`).toBeGreaterThan(before);
        if (h.time.t - at > 20_000) expect(error).withContext(`${h.time.t - at} ms after waking`).toBeLessThanOrEqual(20);
      });
    });
  });

  describe('what it sends', () => {
    it('sends nothing but auth and pings before joined', async () => {
      const h = harness();
      h.conn.open();
      await h.time.advance(0);
      h.net.last.open();
      expect(h.conn.tap({ x: 10, y: 300 })).toBeFalse();
      expect(h.conn.look('koi')).toBeFalse();
      expect(h.conn.mode(true)).toBeFalse();
      expect(h.conn.start()).toBeFalse();
      expect(h.conn.answer('x')).toBeFalse();
      await h.time.advance(5000);
      expect(h.net.frames.map(f => f.m.t)).toEqual(['auth', 'ping', 'ping']);
    });

    it('coalesces ten taps in a second into at most four, and the last one is sent', async () => {
      const h = harness();
      await enter(h);
      for (let i = 1; i <= 10; i++) {
        expect(h.conn.tap({ x: 100 * i, y: 500 })).toBeTrue();
        await h.time.advance(i % 2 ? 50 : 150);
      }
      await h.time.advance(NET.tapGapMs);
      const taps = sentOf(h, 'tap');
      expect(taps.filter(f => f.at < 1000).length).toBeLessThanOrEqual(SERVER.tapsPerSecond);
      expect(Math.max(...taps.map(f => taps.filter(g => g.at > f.at - 1000 && g.at <= f.at).length))).toBeLessThanOrEqual(SERVER.tapsPerSecond);
      expect(taps[taps.length - 1].m).toEqual({ t: 'tap', x: 1000, y: 500 });
      expect(h.conn.state.myTap).toEqual({ x: 1000, y: 500 });
    });

    it('sends a look once the choice has settled, and again if the roster still disagrees a second later', async () => {
      const h = harness();
      const s = await enter(h);
      h.conn.look('clown');
      await h.time.advance(100);
      h.conn.look('puffer');
      await h.time.advance(200);
      h.conn.look('koi');
      await h.time.advance(NET.lookSettleMs - 1);
      expect(sentOf(h, 'look').length).toBe(0);
      await h.time.advance(1);
      expect(sentOf(h, 'look').map(f => f.m)).toEqual([{ t: 'look', id: 'koi' }]);
      // The server dropped it: the roster still shows tangerine a second later.
      await h.time.advance(NET.recheckMs);
      expect(sentOf(h, 'look').length).toBe(2);
      s.say(roster(rosterRow('usr_me', 0, 'koi'), rosterRow('usr_a', 1)));
      await h.time.advance(5 * NET.recheckMs);
      expect(sentOf(h, 'look').length).toBe(2);
      expect(h.net.violations).toEqual([]);
    });

    it('does not send a refused look again, and gives up after its resends', async () => {
      const h = harness();
      const s = await enter(h);
      h.conn.look('koi');
      await h.time.advance(NET.lookSettleMs);
      s.say({ t: 'refused', reason: 'That fish is taken.' });
      await stayUp(h, 10_000);
      expect(sentOf(h, 'look').length).toBe(1);
      h.conn.look('clown');
      await stayUp(h, 30_000);
      expect(sentOf(h, 'look').length).toBe(2 + NET.resends);
    });

    it('sends one answer per question, trimmed, and none blank or too long', async () => {
      const h = harness();
      const s = await enter(h, 'usr_me', { phase: 'question', question: fill(1, { opensAt: 1_000_000 }) });
      expect(h.conn.answer('   ')).toBeFalse();
      expect(h.conn.answer('a'.repeat(SERVER.maxAnswerLength + 1))).toBeFalse();
      expect(h.conn.answer('  Hà Nội ')).toBeTrue();
      expect(h.conn.answer('Huế')).toBeFalse();
      await h.time.advance(0);
      expect(sentOf(h, 'answer').map(f => f.m)).toEqual([{ t: 'answer', text: 'Hà Nội' }]);
      // A refused answer is not used up.
      s.say({ t: 'refused', reason: 'Too late.' });
      expect(h.conn.answer('Huế')).toBeTrue();
      s.say({ t: 'locked' });
      expect(h.conn.answer('Đà Nẵng')).toBeFalse();
    });

    it('never goes over the frame budget, the tap limit or the look limit under a burst of everything at once', async () => {
      const h = harness();
      await enter(h, 'usr_host', {}, { hostPlays: true });
      h.net.last.say(roster(rosterRow('usr_host', 0), rosterRow('usr_a', 1)));
      for (let i = 0; i < 300; i++) {
        h.conn.tap({ x: 20 + i, y: 500 });
        h.conn.look(i % 2 ? 'koi' : 'clown');
        h.conn.mode(i % 2 === 0);
        h.conn.start();
        h.conn.pause();
        h.conn.resume();
        h.conn.end();
        h.conn.answer('x');
        await h.time.advance(10);
        h.net.pong(h.net.last, 0);
      }
      await h.time.advance(3000);
      const frames = h.net.frames;
      const most = (pick: (t: string) => boolean) => Math.max(...frames.map(f => frames.filter(g => pick(g.m.t) && g.at > f.at - 1000 && g.at <= f.at).length));
      expect(most(() => true)).toBeLessThanOrEqual(NET.framesPerSecond);
      expect(NET.framesPerSecond).toBeLessThanOrEqual(SERVER.framesPerSecond);
      expect(most(t => t === 'tap')).toBeLessThanOrEqual(SERVER.tapsPerSecond);
      expect(most(t => t === 'look' || t === 'mode')).toBeLessThanOrEqual(SERVER.looksPerSecond);
      expect(sentOf(h, 'tap').length).toBeGreaterThan(5);
      // Every command still goes; each costs a ping too, so the server's word on it can be told apart.
      for (const t of ['start', 'pause', 'resume', 'end', 'mode', 'look'] as const) expect(sentOf(h, t).length).withContext(t).toBeGreaterThanOrEqual(2);
      expect(h.net.sockets.length).toBe(1);
      expect(h.net.violations).toEqual([]);
    });
  });

  describe('the server clock across a reconnect', () => {
    const OFFSET = 5_000;

    it('starts again from joined.now after a sleep that stopped the local clock, right within one pong', async () => {
      const h = harness();
      await enter(h, 'usr_me', {}, { now: OFFSET });
      await frames(h, 30_000, OFFSET);
      expect(Math.abs(h.conn.serverNow() - (h.time.t + OFFSET))).toBeLessThan(10);
      // The lid closes through a reveal: the local clock stands still while the server runs on ten minutes. On
      // waking the socket is gone.
      const SLEPT = 600_000;
      h.net.last.drop(1006);
      await h.time.advance(NET.backoffBaseMs);
      h.net.last.open();
      h.net.last.say(joined('usr_me', {}, { now: h.time.t + OFFSET + SLEPT }));
      expect(Math.abs(h.conn.serverNow() - (h.time.t + OFFSET + SLEPT))).toBeLessThan(10);
      await frames(h, 10_000, OFFSET + SLEPT, now => {
        expect(Math.abs(now - (h.time.t + OFFSET + SLEPT))).withContext(`at ${h.time.t}`).toBeLessThan(10);
      });
    });

    it('moves nothing backward on a reconnect whose joined crossed a slow network, 1200 ms one way', async () => {
      const h = harness();
      const server = new Server(h, t => t + OFFSET);
      await server.join();
      await play(h, server, 30_000);
      h.net.last.drop(1006);
      server.net(() => 1_200, () => 1_200);
      await play(h, server, NET.backoffBaseMs / 2);
      h.net.last.open();
      server.answer();
      // auth takes 1200 ms, joined 1200 ms back.
      await play(h, server, 2_400);
      h.net.last.say(joined('usr_me', {}, { now: server.now - 1_200 }));
      await play(h, server, 15_000, (now, before, error) => {
        expect(now).withContext(`at ${h.time.t}`).toBeGreaterThan(before);
        expect(error).withContext(`at ${h.time.t}`).toBeLessThanOrEqual(20);
      });
    });

    for (const [label, codes] of [
      ['an ordinary reconnect, nothing asleep', [1006]],
      ['a server restart whose clock is the same', [1011, 1006, 1006]],
    ] as const) {
      it(`does not jump on ${label}`, async () => {
        const h = harness();
        await enter(h, 'usr_me', {}, { now: OFFSET });
        await frames(h, 30_000, OFFSET);
        const smooth = (now: number, before: number) =>
          expect(Math.abs(now - before - 16)).withContext(`at ${h.time.t}`).toBeLessThanOrEqual(16 * NET.clockSlew + 1e-6);
        for (const code of codes) {
          h.net.last.drop(code);
          await frames(h, 2_000, OFFSET, smooth);
        }
        expect(h.net.sockets.length).toBe(codes.length + 1);
        h.net.last.open();
        // joined.now is read as the message is sent: it reaches the browser 30 ms later.
        h.net.last.say(joined('usr_me', {}, { now: h.time.t + OFFSET - 30 }));
        await frames(h, 10_000, OFFSET, smooth);
        expect(Math.abs(h.conn.serverNow() - (h.time.t + OFFSET))).toBeLessThan(10);
        expect(status(h)).toEqual({ kind: 'in-room' });
      });
    }
  });

  describe('never sends a frame the server would close for', () => {
    it('refuses a tap that is not a finite point or a hook of the sea, and sends only its own fields', async () => {
      const h = harness();
      await enter(h, 'usr_me', { phase: 'question', question: question(1, { opensAt: 1_000_000 }) });
      const bad: unknown[] = [
        { x: NaN, y: 400 }, { x: 10, y: Infinity }, { x: '10', y: 400 }, { x: 10 }, { hook: 1.5 }, { hook: 4 }, { hook: -1 },
        { hook: '1' }, { hook: NaN }, { x: 10, y: 400, hook: 1 }, null, 7,
      ];
      for (const b of bad) expect(h.conn.tap(b as never)).withContext(JSON.stringify(b) ?? String(b)).toBeFalse();
      await h.time.advance(1000);
      expect(sentOf(h, 'tap')).toEqual([]);
      expect(h.conn.tap({ hook: 2, pointer: { id: 1 } } as never)).toBeTrue();
      await h.time.advance(0);
      expect(sentOf(h, 'tap').map(f => f.m)).toEqual([{ t: 'tap', hook: 2 }]);
      expect(h.conn.state.myTap).toEqual({ hook: 2 });
    });

    it('refuses a look not listed, a mode not a boolean and an answer not a string', async () => {
      const h = harness();
      await enter(h, 'usr_host', {}, { hostPlays: true });
      for (const id of ['', 'shark', 42, null]) expect(h.conn.look(id as never)).withContext(String(id)).toBeFalse();
      for (const plays of ['yes', 1, null]) expect(h.conn.mode(plays as never)).withContext(String(plays)).toBeFalse();
      await h.time.advance(5000);
      expect(h.net.frames.map(f => f.m.t).filter(t => t !== 'ping')).toEqual(['auth']);

      const g = harness();
      await enter(g, 'usr_me', { phase: 'question', question: fill(1, { opensAt: 1_000_000 }) });
      for (const text of [5, null, undefined, { text: 'x' }]) expect(g.conn.answer(text as never)).toBeFalse();
      expect(sentOf(g, 'answer')).toEqual([]);
    });

    it('as a last guard sends nothing over the server\'s frame limit, whatever the kind', async () => {
      const h = harness();
      const huge = 'k'.repeat(SERVER.maxFrameBytes);
      await enter(h, 'usr_me', {}, { looks: ['koi', huge] });
      expect(h.conn.look(huge)).toBeTrue();
      await h.time.advance(5000);
      expect(sentOf(h, 'look')).toEqual([]);
      expect(h.conn.unsendable).toBeGreaterThan(0);
      expect(h.net.sockets.length).toBe(1);
      for (const f of h.net.frames) expect(new TextEncoder().encode(JSON.stringify(f.m)).length).toBeLessThanOrEqual(SERVER.maxFrameBytes);
    });

    it('sends the answer it measured: spaces made one, trimmed, within the length', async () => {
      const h = harness();
      await enter(h, 'usr_me', { phase: 'question', question: fill(1, { opensAt: 1_000_000 }) });
      expect(h.conn.answer('Ha' + ' '.repeat(5000) + 'Noi')).toBeTrue();
      await h.time.advance(0);
      expect(sentOf(h, 'answer').map(f => f.m)).toEqual([{ t: 'answer', text: 'Ha Noi' }]);
      const g = harness();
      await enter(g, 'usr_me', { phase: 'question', question: fill(1, { opensAt: 1_000_000 }) });
      expect(g.conn.answer(' \t' + 'a '.repeat(100) + 'b')).toBeFalse();
      // What the server would refuse politely is not sent either: two hundred units once lower-cased, or blank.
      expect(g.conn.answer('İ'.repeat(SERVER.maxAnswerLength / 2 + 1))).toBeFalse();
      expect(g.conn.answer('\u200B\uFEFF')).toBeFalse();
      expect(g.conn.answer(' \t' + 'a '.repeat(99) + '\n bc')).toBeTrue();
      await g.time.advance(0);
      expect((sentOf(g, 'answer')[0].m as { text: string }).text.length).toBe(SERVER.maxAnswerLength);
    });
  });

  describe('a refusal answers the oldest thing sent the server has not read past', () => {
    it('a refused Start does not cancel the fish picked just before it', async () => {
      const h = harness();
      const s = await enter(h, 'usr_host', {}, { hostPlays: true });
      s.say(roster(rosterRow('usr_host', 0), rosterRow('usr_a', 1)));
      h.conn.look('koi');
      await h.time.advance(NET.lookSettleMs);
      expect(sentOf(h, 'look').length).toBe(1);
      expect(h.conn.start()).toBeTrue();
      await h.time.advance(0);
      expect(s.sent.map(m => m.t).slice(-3)).toEqual(['look', 'ping', 'start']);
      // The server read the look and dropped it unanswered (two looks in its second); the pong after it says so.
      h.net.pong(s, 0);
      s.say({ t: 'refused', reason: 'Nobody is connected yet.' });
      expect(h.conn.state.refusal?.reason).toBe('Nobody is connected yet.');
      await h.time.advance(NET.recheckMs);
      expect(sentOf(h, 'look').map(f => f.m)).toEqual([{ t: 'look', id: 'koi' }, { t: 'look', id: 'koi' }]);
      expect(h.net.violations).toEqual([]);
    });

    it('a late refusal of a Start goes to it, not to a fish picked after it was read past', async () => {
      const h = harness();
      const s = await enter(h, 'usr_host', {}, { hostPlays: true });
      s.say(roster(rosterRow('usr_host', 0), rosterRow('usr_a', 1)));
      expect(h.conn.start()).toBeTrue();
      await h.time.advance(0);
      h.conn.look('koi');
      await h.time.advance(NET.lookSettleMs);
      expect(s.sent.map(m => m.t).slice(-3)).toEqual(['start', 'ping', 'look']);
      // The pong for the ping between them: the server read past the Start and is reading the quiz.
      h.net.pong(s, 1_000_000);
      // Then, before anything says the look was read: the Start's refusal.
      s.say({ t: 'refused', reason: 'The game could not start. Try again.' });
      expect(h.conn.state.refusal?.reason).toBe('The game could not start. Try again.');
      // The look was not refused: the roster still disagrees a second later, so it goes again.
      await h.time.advance(NET.recheckMs);
      expect(sentOf(h, 'look').map(f => f.m)).toEqual([{ t: 'look', id: 'koi' }, { t: 'look', id: 'koi' }]);
      // Its own refusal after that does stop it.
      s.say({ t: 'refused', reason: 'That can be changed in the lobby only.' });
      await stayUp(h, 5 * NET.recheckMs);
      expect(sentOf(h, 'look').length).toBe(2);
    });

    it('a late refusal of a Start goes to it across a reconnect, not to the Watch or Play sent on the new socket', async () => {
      const h = harness();
      let s = await enter(h, 'usr_host', {}, { hostPlays: false });
      s.say(roster(rosterRow('usr_a', 1)));
      expect(h.conn.start()).toBeTrue();
      await h.time.advance(0);
      s.drop(1006);
      await h.time.advance(NET.backoffBaseMs);
      s = h.net.last;
      s.open();
      s.say(joined('usr_host', {}, { hostPlays: false }));
      s.say(roster(rosterRow('usr_a', 1)));
      expect(h.conn.mode(true)).toBeTrue();
      await h.time.advance(0);
      expect(s.sent.filter(m => m.t === 'mode')).toEqual([{ t: 'mode', plays: true }]);
      s.say({ t: 'refused', reason: 'The game could not start. Try again.' });
      await h.time.advance(NET.recheckMs);
      expect(s.sent.filter(m => m.t === 'mode').length).toBe(2);
      expect(h.net.violations).toEqual([]);
    });

    it('a refusal goes in order again once the game has started', async () => {
      const h = harness();
      const s = await enter(h, 'usr_host', {}, { hostPlays: true });
      s.say(roster(rosterRow('usr_host', 0), rosterRow('usr_a', 1)));
      h.conn.start();
      await h.time.advance(NET.pingMs);
      h.net.pong(s, 1_000_000);
      s.say(fill(1, { opensAt: 1_000_000 }));
      expect(h.conn.answer('Huế')).toBeTrue();
      await h.time.advance(0);
      s.say({ t: 'refused', reason: 'You joined after this question opened. You can answer the next one.' });
      expect(h.conn.answer('Huế')).toBeTrue();
    });

    it('a refusal goes in order again once a Start read past has had its time', async () => {
      const h = harness();
      const s = await enter(h, 'usr_host', {}, { hostPlays: true });
      s.say(roster(rosterRow('usr_host', 0), rosterRow('usr_a', 1)));
      h.conn.start();
      await stayUp(h, NET.startOutcomeMs + NET.pingMs);
      h.conn.look('koi');
      await h.time.advance(NET.lookSettleMs);
      s.say({ t: 'refused', reason: 'That can be changed in the lobby only.' });
      await h.time.advance(5 * NET.recheckMs);
      expect(sentOf(h, 'look').length).toBe(1);
    });

    it('a refused Pause does not free an answer still on its way, which is never sent twice', async () => {
      const h = harness();
      const s = await enter(h, 'usr_host', { phase: 'question', question: fill(1, { opensAt: 1_000_000 }) }, { hostPlays: true });
      s.say(roster(rosterRow('usr_host', 0), rosterRow('usr_a', 1)));
      expect(h.conn.pause()).toBeTrue();
      expect(h.conn.answer('Huế')).toBeTrue();
      await h.time.advance(0);
      s.say({ t: 'refused', reason: 'The game will pause before the next question.' });
      expect(h.conn.answer('Hà Nội')).toBeFalse();
      s.say({ t: 'locked' });
      expect(h.conn.answer('Hà Nội')).toBeFalse();
      await h.time.advance(1000);
      expect(sentOf(h, 'answer').map(f => f.m)).toEqual([{ t: 'answer', text: 'Huế' }]);
    });

    it('says what each refusal was for, and canAnswer follows an answer out, its own refusal and its lock', async () => {
      const h = harness();
      const s = await enter(h, 'usr_host', { phase: 'question', question: fill(1, { opensAt: 1_000_000 }) }, { hostPlays: true });
      s.say(roster(rosterRow('usr_host', 0), rosterRow('usr_a', 1)));
      expect(h.conn.canAnswer()).toBeTrue();
      h.conn.answer('Huế');
      expect(h.conn.canAnswer()).toBeFalse();
      await h.time.advance(0);
      h.conn.pause();
      await h.time.advance(1000);
      // The answer's refusal comes first: it is the oldest the server has not read past.
      s.say({ t: 'refused', reason: 'Too late.' });
      expect(h.conn.state.refusal).toEqual({ reason: 'Too late.', seq: 1, of: 'answer' });
      expect(h.conn.canAnswer()).toBeTrue();
      s.say({ t: 'refused', reason: 'Only the host can pause.' });
      expect(h.conn.state.refusal?.of).toBe('pause');
      s.say({ t: 'refused', reason: 'Nothing left.' });
      expect(h.conn.state.refusal?.of).toBeNull();
      h.conn.answer('Hà Nội');
      s.say({ t: 'locked' });
      expect(h.conn.canAnswer()).toBeFalse();
    });

    it('myAnswer says sending until locked, not-taken after its refusal or a drop the snapshot did not see, taken after', async () => {
      const h = harness();
      const s = await enter(h, 'usr_me', { phase: 'question', question: fill(1, { opensAt: 1_000_000 }) });
      expect(h.conn.myAnswer()).toBeNull();
      h.conn.answer('  Huế ');
      expect(h.conn.myAnswer()).toEqual({ state: 'sending', text: 'Huế' });
      await h.time.advance(0);
      s.say({ t: 'refused', reason: 'Too late.' });
      expect(h.conn.myAnswer()).toEqual({ state: 'not-taken', text: 'Huế' });
      expect(h.conn.canAnswer()).toBeTrue();
      h.conn.answer('Hà Nội');
      await h.time.advance(0);
      // A drop keeps it out: only the next snapshot says whether the server had it.
      s.drop(1006);
      expect(h.conn.myAnswer()).toEqual({ state: 'sending', text: 'Hà Nội' });
      expect(h.conn.canAnswer()).toBeFalse();
      await h.time.advance(NET.backoffCeilingMs);
      h.net.last.open();
      h.net.last.say(joined('usr_me', { phase: 'question', question: fill(1, { opensAt: 1_000_000 }), answered: false }));
      expect(h.conn.myAnswer()).toEqual({ state: 'not-taken', text: 'Hà Nội' });
      expect(h.conn.canAnswer()).toBeTrue();
      h.conn.answer('Hà Nội');
      h.net.last.say({ t: 'locked' });
      expect(h.conn.myAnswer()).toEqual({ state: 'taken', text: 'Hà Nội' });
      // The next question: nothing sent for it yet.
      h.net.last.say(fill(2, { opensAt: 1_000_000 }));
      expect(h.conn.myAnswer()).toBeNull();
      // A snapshot that has it taken, from another tab: no text this page sent.
      h.net.last.drop(1006);
      await h.time.advance(NET.backoffCeilingMs);
      h.net.last.open();
      h.net.last.say(joined('usr_me', { phase: 'question', question: fill(2, { opensAt: 1_000_000 }), answered: true }));
      expect(h.conn.myAnswer()).toEqual({ state: 'taken', text: null });
    });

    it('canAnswer is false in a lead-in, a hook question and for a watching host', async () => {
      const h = harness();
      const s = await enter(h, 'usr_me', { phase: 'lead-in', question: fill(1, { opensAt: 1_000_000 + 60_000 }) });
      expect(h.conn.canAnswer()).toBeFalse();
      s.say(question(2, { opensAt: 900_000 }));
      expect(h.conn.canAnswer()).toBeFalse();
      const w = harness();
      await enter(w, 'usr_host', { phase: 'question', question: fill(1, { opensAt: 900_000 }) }, { host: 'usr_host', hostPlays: false });
      expect(w.conn.canAnswer()).toBeFalse();
    });

    it('an answer\'s own refusal frees it, even behind a Pause the server took without a word', async () => {
      const h = harness();
      const s = await enter(h, 'usr_host', { phase: 'question', question: fill(1, { opensAt: 1_000_000 }) }, { hostPlays: true });
      s.say(roster(rosterRow('usr_host', 0), rosterRow('usr_a', 1)));
      h.conn.pause();
      h.conn.answer('Huế');
      await h.time.advance(0);
      expect(s.sent.map(m => m.t).slice(-3)).toEqual(['pause', 'ping', 'answer']);
      h.net.pong(s, 0);
      s.say({ t: 'refused', reason: 'The question has not started yet.' });
      expect(h.conn.answer('Huế')).toBeTrue();
    });
  });

  describe('signing in again after a 4001', () => {
    it('forces the renewal again after a failed one, and does not sign out on the old token', async () => {
      const results: TokenResult[] = [
        { kind: 'token', token: 'old' }, { kind: 'failed' }, { kind: 'token', token: 'renewed' },
      ];
      const asks: boolean[] = [];
      const h = harness({ token: force => { asks.push(force); return Promise.resolve(results.shift() ?? { kind: 'token', token: 'old' }); } });
      await enter(h);
      h.net.last.drop(4001);
      await h.time.advance(NET.backoffCeilingMs);
      expect(asks).toEqual([false, true, true]);
      expect(h.net.sockets.length).toBe(2);
      h.net.last.open();
      expect(h.net.last.sent[0]).toEqual({ t: 'auth', token: 'renewed', choose: true });
      h.net.last.say(joined('usr_me'));
      expect(status(h)).toEqual({ kind: 'in-room' });
    });

    it('signs out on a 4001 for the token a renewal just gave, even after a broken socket between', async () => {
      // The host's store: an ask that is not forced gives what is stored, which a renewal replaced.
      let stored = 'tok';
      const h = harness({ token: force => { h.asks.push(force); if (force) stored = 'renewed'; return Promise.resolve({ kind: 'token', token: stored }); } });
      await enter(h);
      h.net.last.drop(4001);
      await h.time.advance(0);
      h.net.last.drop(1006);
      await h.time.advance(NET.backoffBaseMs);
      expect(h.asks).toEqual([false, true, false]);
      h.net.last.open();
      h.net.last.drop(4001, 'Sign-in failed. Sign in again.');
      await h.time.advance(60_000);
      expect(status(h)).toEqual({ kind: 'over', why: 'signed-out', reason: 'Sign-in failed. Sign in again.' });
    });

    it('renews once more before signing out when the refused token is one another tab renewed meanwhile', async () => {
      let stored = 'tok';
      let renewals = 0;
      const h = harness({ token: force => { h.asks.push(force); if (force) stored = `mine${++renewals}`; return Promise.resolve({ kind: 'token', token: stored }); } });
      await enter(h);
      h.net.last.drop(4001);
      await h.time.advance(0);
      h.net.last.open();
      expect(h.net.last.sent[0]).toEqual({ t: 'auth', token: 'mine1', choose: true });
      h.net.last.drop(1006);
      stored = 'other-tab';
      await h.time.advance(NET.backoffBaseMs);
      h.net.last.open();
      expect(h.net.last.sent[0]).toEqual({ t: 'auth', token: 'other-tab', choose: true });
      h.net.last.drop(4001);
      await h.time.advance(0);
      expect(status(h).kind).toBe('reconnecting');
      expect(h.asks).toEqual([false, true, false, true]);
      h.net.last.open();
      expect(h.net.last.sent[0]).toEqual({ t: 'auth', token: 'mine2', choose: true });
      h.net.last.drop(4001, 'Sign-in failed. Sign in again.');
      await h.time.advance(60_000);
      expect(status(h)).toEqual({ kind: 'over', why: 'signed-out', reason: 'Sign-in failed. Sign in again.' });
    });
  });


  describe('a 4001 for an auth the server got after its 5 s', () => {
    it('is retried with back-off, not counted toward signing out, when it comes 4 s or more after auth', async () => {
      const h = harness();
      h.conn.open();
      await h.time.advance(0);
      for (let i = 0; i < 3; i++) {
        h.net.last.open();
        await h.time.advance(5_000);
        h.net.last.drop(4001, 'Sign-in came too late.');
        await h.time.advance(0);
        expect(status(h).kind).withContext(`close ${i + 1}`).toBe('reconnecting');
        await h.time.advance(NET.backoffCeilingMs);
      }
      expect(h.asks).toEqual([false, false, false, false]);
      expect(h.net.sockets.length).toBe(4);
      expect(h.net.violations).toEqual([]);
    });

    it('is retried as well when auth itself went more than 4 s after the socket was asked for', async () => {
      const h = harness();
      await enter(h);
      h.net.last.drop(1006);
      await h.time.advance(NET.backoffBaseMs / 2);
      expect(h.net.sockets.length).toBe(2);
      // The handshake took 5 s.
      await h.time.advance(5_000);
      h.net.last.open();
      h.net.last.drop(4001);
      await h.time.advance(0);
      expect(status(h).kind).toBe('reconnecting');
      expect(h.asks).toEqual([false, false]);
    });

    it('counts when auth went in time: renewed, then signed out', async () => {
      const h = harness();
      h.conn.open();
      await h.time.advance(0);
      h.net.last.open();
      await h.time.advance(3_900);
      h.net.last.drop(4001);
      await h.time.advance(0);
      expect(h.asks).toEqual([false, true]);
      h.net.last.open();
      await h.time.advance(300);
      h.net.last.drop(4001, 'Sign-in failed. Sign in again.');
      await h.time.advance(0);
      expect(status(h)).toEqual({ kind: 'over', why: 'signed-out', reason: 'Sign-in failed. Sign in again.' });
    });
  });

  describe('old sockets and what a drop discards', () => {
    it('opens no second socket when nudged while one is still opening', async () => {
      const h = harness();
      await enter(h);
      h.net.last.drop(1006);
      await h.time.advance(NET.backoffBaseMs);
      expect(h.net.sockets.length).toBe(2);
      h.conn.nudge();
      await h.time.advance(0);
      h.conn.nudge();
      await h.time.advance(1000);
      expect(h.net.sockets.length).toBe(2);
      expect(h.net.violations).toEqual([]);
    });

    it('does not replay a tap after a reconnect: what was pending at the drop goes with it', async () => {
      const h = harness();
      const q = question(1, { opensAt: 1_000_000 });
      await enter(h, 'usr_host', { phase: 'question', question: q }, { hostPlays: true });
      h.net.last.say(roster(rosterRow('usr_host', 0), rosterRow('usr_a', 1)));
      expect(h.conn.tap({ hook: 1 })).toBeTrue();
      expect(h.conn.tap({ hook: 2 })).toBeTrue();
      expect(sentOf(h, 'tap').length).toBe(1);
      h.net.last.drop(1006);
      expect(h.conn.tap({ hook: 3 })).toBeFalse();
      await h.time.advance(NET.backoffBaseMs);
      await enter(h, 'usr_host', { phase: 'question', question: q }, { hostPlays: true });
      await h.time.advance(2000);
      expect(h.net.last.sent.filter(m => m.t !== 'ping')).toEqual([{ t: 'auth', token: 'tok', choose: true }]);
    });

    it('sends a look again after a reconnect only when the roster still shows another', async () => {
      // Shown another, it goes at once and then up to NET.resends times more while the roster still disagrees.
      for (const [shown, again] of [['koi', 0], ['tangerine', 1 + NET.resends]] as const) {
        const h = harness();
        await enter(h);
        h.conn.look('koi');
        await h.time.advance(NET.lookSettleMs);
        h.net.last.drop(1006);
        await h.time.advance(NET.backoffBaseMs);
        h.net.last.open();
        h.net.last.say(joined('usr_me'));
        h.net.last.say(roster(rosterRow('usr_me', 0, shown), rosterRow('usr_a', 1)));
        await h.time.advance(5000);
        expect(h.net.last.sent.filter(m => m.t === 'look').length).withContext(shown).toBe(again);
      }
    });

    it('takes nothing from a socket it abandoned, after a newer one is in use', async () => {
      const h = harness();
      const old = await enter(h);
      await h.time.advance(NET.deadMs + NET.pingMs);
      expect(old.clientClosed).toBe(1000);
      await h.time.advance(NET.backoffBaseMs);
      await enter(h);
      const before = h.conn.state;
      old.say(question(5, { opensAt: 1_000_000 }));
      old.say({ t: 'refused', reason: 'Too late.' });
      old.say({ t: 'mystery' });
      expect(h.conn.state).toBe(before);
      expect(h.conn.ignored).toBe(0);
    });

    it('ignores a close event that comes late from a socket it abandoned', async () => {
      const h = harness();
      h.net.closeEventMs = 5_000;
      const old = await enter(h);
      await h.time.advance(NET.deadMs + NET.pingMs);
      expect(old.clientClosed).toBe(1000);
      await h.time.advance(NET.backoffBaseMs);
      await enter(h);
      await stayUp(h, 10_000);
      expect(h.net.sockets.length).toBe(2);
      expect(status(h)).toEqual({ kind: 'in-room' });
      expect(h.net.violations).toEqual([]);
    });
  });

  describe('joining late: choose, the fish screen, enter', () => {
    const S = 1_000_000;
    /** Opens the visit; the server asks this newcomer of a running game to pick a fish, in place of joined. */
    async function asked(h: H, look = 'koi'): Promise<FakeSocket> {
      if (h.conn.state.status.kind === 'idle') h.conn.open();
      await h.time.advance(0);
      const s = h.net.last;
      s.open();
      s.say({ t: 'choose', look });
      return s;
    }
    const lateHook = (opensAt: number) => ({ ...question(3, { opensAt }), member: false });

    it('asks with choose: true, and a choose shows the fish screen; nothing but auth and pings goes, pings keep the socket alive', async () => {
      const h = harness();
      const s = await asked(h);
      expect(s.sent[0]).toEqual({ t: 'auth', token: 'tok', choose: true });
      expect(status(h)).toEqual({ kind: 'choosing', look: 'koi' });
      expect(h.conn.tap({ x: 10, y: 300 })).toBeFalse();
      expect(h.conn.look('clown')).toBeFalse();
      expect(h.conn.mode(true)).toBeFalse();
      expect(h.conn.start()).toBeFalse();
      expect(h.conn.pause()).toBeFalse();
      expect(h.conn.resume()).toBeFalse();
      expect(h.conn.end()).toBeFalse();
      expect(h.conn.answer('x')).toBeFalse();
      await stayUp(h, 60_000, 700);
      expect(h.net.sockets.length).toBe(1);
      expect(s.clientClosed).toBeNull();
      expect(status(h)).toEqual({ kind: 'choosing', look: 'koi' });
      expect([...new Set(s.sent.map(m => m.t))]).toEqual(['auth', 'ping']);
      // the server closes a connection silent for 15 s: no gap that long
      const at = h.net.frames.map(f => f.at);
      const gaps = at.slice(1).map((t, i) => t - at[i]);
      expect(Math.max(...gaps)).toBeLessThanOrEqual(NET.pingMs);
      expect(h.time.t - at[at.length - 1]).toBeLessThan(SERVER.silentMs);
    });

    it('sends enter once, whatever is pressed after, then signs in until joined, which lands in the running game', async () => {
      const h = harness();
      const s = await asked(h);
      expect(h.conn.enter('clown')).toBeTrue();
      expect(h.conn.enter('clown')).toBeFalse();
      expect(h.conn.enter('koi')).toBeFalse();
      await h.time.advance(0);
      expect(sentOf(h, 'enter').map(f => f.m)).toEqual([{ t: 'enter', look: 'clown' }]);
      expect(status(h)).toEqual({ kind: 'signing-in' });
      await stayUp(h, 5000);
      expect(sentOf(h, 'enter').length).toBe(1);
      s.say(joined('usr_me', { phase: 'question', question: lateHook(S - 2000) }));
      s.say(roster(rosterRow('usr_a', 0), rosterRow('usr_me', 1, 'clown')));
      expect(status(h)).toEqual({ kind: 'in-room' });
      expect(h.conn.state.notMember).toBe(3);
      expect(h.conn.enter('koi')).toBeFalse();
      await stayUp(h, 5000);
      expect(sentOf(h, 'enter').length).toBe(1);
      expect(h.net.violations).toEqual([]);
    });

    const phases: [string, Partial<Snapshot>, { point: boolean; answer: boolean }][] = [
      ['a hook question\'s lead-in', { phase: 'lead-in', question: lateHook(S + 4000) }, { point: true, answer: false }],
      ['a hook question\'s clock', { phase: 'question', question: lateHook(S - 2000), count: { t: 'count', answered: 1, of: 2 } }, { point: false, answer: false }],
      ['a net question', { phase: 'question', question: { ...fill(3, { opensAt: S - 2000 }), member: false }, clock: { t: 'clock', deadline: S + 18_000, safe: false } }, { point: true, answer: false }],
      ['a reveal', { phase: 'reveal', question: lateHook(S - 30_000), reveal: reveal(3) }, { point: false, answer: false }],
      ['a break', { phase: 'break', question: question(3, { opensAt: S - 40_000 }), break: { t: 'break', until: S + 8000, rainbow: null, slimed: [] } }, { point: true, answer: false }],
      ['a pause', { phase: 'paused', question: question(3, { opensAt: S - 40_000 }), until: S + 60_000 }, { point: false, answer: false }],
      ['the start countdown', { phase: 'break', break: { t: 'break', until: S + 3000, rainbow: null, slimed: [], first: true } }, { point: true, answer: false }],
    ];
    for (const [where, part, can] of phases) {
      it(`enters into ${where}: sends only the taps the server takes from a newcomer, never a hook, never an answer`, async () => {
        const h = harness();
        const s = await asked(h);
        h.conn.enter('clown');
        await h.time.advance(100);
        s.say(joined('usr_me', part));
        s.say(roster(rosterRow('usr_a', 0), rosterRow('usr_me', 1, 'clown')));
        expect(status(h)).toEqual({ kind: 'in-room' });
        expect(h.conn.tap({ hook: 1 })).toBeFalse();
        await h.time.advance(NET.tapGapMs + 10);
        expect(h.conn.tap({ x: 10, y: 300 })).toBe(can.point);
        expect(h.conn.canAnswer()).toBe(can.answer);
        expect(h.conn.answer('Hà Nội')).toBe(can.answer);
        await h.time.advance(NET.tapGapMs + 10);
        expect(sentOf(h, 'tap').map(f => f.m)).toEqual(can.point ? [{ t: 'tap', x: 10, y: 300 }] : []);
        expect(sentOf(h, 'answer')).toEqual([]);
      });
    }

    it('reconnects after a drop while choosing as after any drop, and the server asks again, with the look it says now', async () => {
      const h = harness();
      await asked(h, 'koi');
      h.net.last.drop(CLOSE_BROKEN);
      await h.time.advance(0);
      expect(status(h)).toEqual({ kind: 'reconnecting', attempt: 1 });
      await h.time.advance(NET.backoffBaseMs);
      expect(h.net.sockets.length).toBe(2);
      const s2 = h.net.last;
      s2.open();
      expect(status(h)).toEqual({ kind: 'signing-in' });
      expect(s2.sent[0]).toEqual({ t: 'auth', token: 'tok', choose: true });
      s2.say({ t: 'choose', look: 'puffer' });
      expect(status(h)).toEqual({ kind: 'choosing', look: 'puffer' });
      await stayUp(h, 3000);
      expect(sentOf(h, 'enter')).toEqual([]);
    });

    it('after a drop between enter and joined: takes the joined the server sends at once, sending nothing more', async () => {
      const h = harness();
      const s = await asked(h);
      h.conn.enter('clown');
      await h.time.advance(0);
      s.drop(CLOSE_BROKEN);
      await h.time.advance(NET.backoffBaseMs);
      const s2 = h.net.last;
      s2.open();
      s2.say(joined('usr_me', { phase: 'question', question: lateHook(S - 2000) }));
      expect(status(h)).toEqual({ kind: 'in-room' });
      await stayUp(h, 3000);
      expect(s2.sent.filter(m => m.t === 'enter')).toEqual([]);
    });

    it('after a drop between enter and joined: answers the server asking again with the fish already picked, once, never the fish screen', async () => {
      const seen: string[] = [];
      const h = harness({ onChange: st => seen.push(st.status.kind) });
      const s = await asked(h);
      h.conn.enter('clown');
      await h.time.advance(0);
      s.drop(CLOSE_BROKEN);
      await h.time.advance(NET.backoffBaseMs);
      const s2 = h.net.last;
      s2.open();
      seen.length = 0;
      s2.say({ t: 'choose', look: 'koi' });
      expect(status(h)).toEqual({ kind: 'signing-in' });
      expect(seen).not.toContain('choosing');
      expect(h.conn.enter('koi')).toBeFalse();
      await stayUp(h, 3000);
      expect(s2.sent.filter(m => m.t === 'enter')).toEqual([{ t: 'enter', look: 'clown' }]);
      s2.say(joined('usr_me', { phase: 'question', question: lateHook(S - 2000) }));
      expect(status(h)).toEqual({ kind: 'in-room' });
      // once joined the pick is spent: a later choose (a server that forgot) shows the fish screen again
      s2.drop(CLOSE_BROKEN);
      await h.time.advance(NET.backoffCeilingMs);
      h.net.last.open();
      h.net.last.say({ t: 'choose', look: 'koi' });
      expect(status(h)).toEqual({ kind: 'choosing', look: 'koi' });
      expect(h.net.last.sent.filter(m => m.t === 'enter')).toEqual([]);
    });

    it('starts the back-off again after a choosing connection that stayed up', async () => {
      const h = harness();
      await asked(h);
      h.net.last.drop(CLOSE_BROKEN);
      await h.time.advance(1000);
      await asked(h);
      h.net.last.drop(CLOSE_BROKEN);
      await h.time.advance(2000);
      await asked(h);
      await stayUp(h, NET.stableMs + 500);
      const before = h.time.t;
      h.net.last.drop(CLOSE_BROKEN);
      await h.time.advance(1000);
      expect(h.net.openedAt[h.net.openedAt.length - 1] - before).toBe(500);
    });

    const finals: [string, number, string, { kind: 'over'; why: string; reason: string | null }][] = [
      ['another tab', 4002, 'You opened the game somewhere else. Play there.', { kind: 'over', why: 'other-tab', reason: 'You opened the game somewhere else. Play there.' }],
      ['the game ending', 4004, 'This game has ended.', { kind: 'over', why: 'refused', reason: 'This game has ended.' }],
      ['a full room', 4004, 'The room is full.', { kind: 'over', why: 'refused', reason: 'The room is full.' }],
      ['a Start in flight', 4004, 'The game is starting.', { kind: 'over', why: 'refused', reason: 'The game is starting.' }],
      ['a bad message', 4008, 'Not understood.', { kind: 'over', why: 'not-understood', reason: 'Not understood.' }],
    ];
    for (const [what, code, reason, end] of finals) {
      for (const when of ['while choosing', 'after enter']) {
        it(`ends on ${what} (${code}) ${when}, as it does today, with no reconnect`, async () => {
          const h = harness();
          const s = await asked(h);
          if (when === 'after enter') {
            h.conn.enter('clown');
            await h.time.advance(0);
          }
          await stayUp(h, 2000);
          s.drop(code, reason);
          await h.time.advance(120_000);
          expect(h.net.sockets.length).toBe(1);
          expect(status(h)).toEqual(end as never);
          expect(h.conn.state.ended).toBeNull();
        });
      }
    }

    it('reads the room on a 4003 while choosing: gone ends the visit, still there reconnects and is asked again', async () => {
      const g = harness({ roomOpen: () => Promise.resolve(false) });
      await asked(g);
      g.net.last.drop(4003, 'The room closed.');
      await g.time.advance(120_000);
      expect(g.net.sockets.length).toBe(1);
      expect(g.conn.state.status).toEqual({ kind: 'over', why: 'room-closed', reason: 'The room closed.' });

      const h = harness();
      const s = await asked(h);
      h.conn.enter('clown');
      await h.time.advance(0);
      s.drop(4003, 'The room closed.');
      await h.time.advance(NET.backoffBaseMs);
      expect(h.net.sockets.length).toBe(2);
      h.net.last.open();
      h.net.last.say({ t: 'choose', look: 'koi' });
      await h.time.advance(0);
      expect(h.net.last.sent.filter(m => m.t === 'enter')).toEqual([{ t: 'enter', look: 'clown' }]);
    });

    it('reconnects on a server error or a broken socket while choosing, with back-off', async () => {
      for (const code of [1011, 1006, 1001]) {
        const h = harness();
        await asked(h);
        h.net.last.drop(code);
        await h.time.advance(0);
        expect(status(h)).toEqual({ kind: 'reconnecting', attempt: 1 });
        // the first delay is random * backoffBaseMs, 0.5 in the harness: just before it, and just after
        await h.time.advance(NET.backoffBaseMs / 2 - 10);
        expect(h.net.sockets.length).withContext(`${code} before`).toBe(1);
        await h.time.advance(20);
        expect(h.net.sockets.length).withContext(`${code} after`).toBe(2);
      }
    });

    it('takes a 4001 while choosing as today: soon after auth it renews the token, later it retries; a refused renewal signs out', async () => {
      // soon after auth: a forced renewal, then the renewed token refused signs out
      const h = harness();
      await asked(h);
      await h.time.advance(1000);
      h.net.last.drop(4001, 'Sign-in failed. Sign in again.');
      await h.time.advance(0);
      expect(h.asks).toEqual([false, true]);
      h.net.last.open();
      expect(h.net.last.sent[0]).toEqual({ t: 'auth', token: 'renewed', choose: true });
      h.net.last.drop(4001, 'Sign-in failed. Sign in again.');
      await h.time.advance(60_000);
      expect(status(h)).toEqual({ kind: 'over', why: 'signed-out', reason: 'Sign-in failed. Sign in again.' });

      // long after auth: not the token's fault, retried with back-off
      const g = harness();
      await asked(g);
      await stayUp(g, 30_000);
      g.net.last.drop(4001);
      await g.time.advance(NET.backoffBaseMs);
      expect(g.asks).toEqual([false, false]);
      expect(g.net.sockets.length).toBe(2);

      // the token cannot be renewed when the dropped visit comes back
      let calls = 0;
      const k = harness({ token: () => Promise.resolve(calls++ === 0 ? { kind: 'token', token: 'tok' } : { kind: 'signed-out' }) });
      await asked(k);
      k.net.last.drop(CLOSE_BROKEN);
      await k.time.advance(60_000);
      expect(k.net.sockets.length).toBe(1);
      expect(k.conn.state.status).toEqual({ kind: 'over', why: 'signed-out', reason: null });
    });

    it('does nothing on nudge while choosing, and keeps the socket while the tab is hidden', async () => {
      const h = harness({ hidden: () => true });
      await asked(h);
      await stayUp(h, 30_000);
      h.conn.nudge();
      await h.time.advance(0);
      expect(h.net.sockets.length).toBe(1);
      expect(status(h)).toEqual({ kind: 'choosing', look: 'koi' });
    });

    it('does no harm with a choose that makes no sense: once joined, a second on one socket, one after enter', async () => {
      const h = harness();
      const s = await enter(h);
      const before = h.conn.state;
      s.say({ t: 'choose', look: 'koi' });
      expect(h.conn.state).toBe(before);
      expect(h.conn.enter('koi')).toBeFalse();

      const g = harness();
      const t = await asked(g, 'koi');
      t.say({ t: 'choose', look: 'puffer' });
      expect(g.conn.state.status).toEqual({ kind: 'choosing', look: 'koi' });
      g.conn.enter('clown');
      t.say({ t: 'choose', look: 'puffer' });
      await g.time.advance(0);
      expect(g.conn.state.status).toEqual({ kind: 'signing-in' });
      expect(t.sent.filter(m => m.t === 'enter')).toEqual([{ t: 'enter', look: 'clown' }]);
      expect(g.net.violations).toEqual([]);
    });

    it('drops a choose whose look is not a string and stays signing in; takes any string, and enter takes no blank or non-string fish', async () => {
      const h = harness();
      h.conn.open();
      await h.time.advance(0);
      const s = h.net.last;
      s.open();
      s.say({ t: 'choose', look: 5 });
      s.say({ t: 'choose' });
      expect(h.conn.ignored).toBe(2);
      expect(status(h)).toEqual({ kind: 'signing-in' });
      s.say({ t: 'choose', look: 'shark' });
      expect(status(h)).toEqual({ kind: 'choosing', look: 'shark' });
      expect(h.conn.enter('')).toBeFalse();
      expect(h.conn.enter(5 as never)).toBeFalse();
      expect(h.conn.enter(null as never)).toBeFalse();
      expect(status(h)).toEqual({ kind: 'choosing', look: 'shark' });
      await h.time.advance(0);
      expect(sentOf(h, 'enter')).toEqual([]);
      expect(h.conn.unsendable).toBe(0);
    });

    it('with a server that never sends choose: joined at once as today, and enter is never taken', async () => {
      const h = harness();
      h.conn.open();
      await h.time.advance(0);
      h.net.last.open();
      expect(h.conn.enter('koi')).toBeFalse();
      h.net.last.say(joined('usr_me', { phase: 'question', question: question(3, { opensAt: S - 2000 }) }));
      expect(status(h)).toEqual({ kind: 'in-room' });
      expect(h.conn.state.notMember).toBeNull();
      expect(h.conn.enter('koi')).toBeFalse();
      expect(h.conn.tap({ hook: 1 })).toBeTrue();
      await stayUp(h, 2000);
      expect(sentOf(h, 'enter')).toEqual([]);
    });

    it('leaves the visit on close() while choosing and after enter: no reconnect, no frame after it', async () => {
      for (const entered of [false, true]) {
        const h = harness();
        const s = await asked(h);
        if (entered) h.conn.enter('clown');
        h.conn.close();
        expect(s.clientClosed).toBe(1000);
        expect(status(h)).toEqual({ kind: 'over', why: 'left', reason: null });
        const frames = h.net.frames.length;
        await h.time.advance(120_000);
        expect(h.net.sockets.length).toBe(1);
        expect(h.net.frames.length).toBe(frames);
        expect(h.net.violations).toEqual([]);
      }
    });
  });

  it('drops and counts a frame it does not understand, and carries on', async () => {
    const h = harness();
    const s = await enter(h);
    const before = h.conn.state;
    s.raw('not json');
    s.raw(42);
    s.say({ t: 'mystery', x: 1 });
    s.say({ t: 'swim', player: 'usr_a', from: { x: 1 }, to: { x: 2, y: 2 }, at: 5 });
    s.say({ t: 'question', n: 2 });
    expect(h.conn.ignored).toBe(5);
    expect(h.conn.state).toBe(before);
    s.say(question(1, { opensAt: 1_000_000 }));
    expect(h.conn.state.question?.n).toBe(1);
  });
});

describe('checkRoom', () => {
  const URL = 'wss://live.test/api/v1/courses/crs_1/games/tangerine-fisher/live';

  function check(token: () => Promise<TokenResult>) {
    const time = new FakeTime();
    const net = new FakeNet(time);
    const asks: number[] = [];
    checkRoom({ url: URL, token: force => { asks.push(force ? 1 : 0); return token(); }, socket: net.factory, after: time.after });
    return { time, net, asks };
  }

  it('opens one socket to the room\'s live address, sends auth with check: true and the token, nothing else, and lets the server close it', async () => {
    const c = check(() => Promise.resolve({ kind: 'token', token: 'tok' }));
    await c.time.advance(0);
    expect(c.asks).toEqual([0]);
    expect(c.net.sockets.length).toBe(1);
    expect(c.net.last.url).toBe(URL);
    c.net.last.open();
    expect(c.net.last.sent).toEqual([{ t: 'auth', token: 'tok', check: true }]);
    await c.time.advance(5000);
    expect(c.net.last.sent.length).withContext('no ping, nothing more').toBe(1);
    c.net.last.drop(CLOSE.checked);
    await c.time.advance(NET.checkMs);
    expect(c.net.sockets.length).withContext('never tried again').toBe(1);
    expect(c.net.last.clientClosed).toBeNull();
    expect(c.net.violations).toEqual([]);
  });

  it('closes the socket itself after NET.checkMs when the server has not, also one that never opened, and tries nothing again', async () => {
    const c = check(() => Promise.resolve({ kind: 'token', token: 'tok' }));
    await c.time.advance(0);
    c.net.last.open();
    await c.time.advance(NET.checkMs - 1);
    expect(c.net.last.clientClosed).toBeNull();
    await c.time.advance(1);
    expect(c.net.last.clientClosed).not.toBeNull();

    const never = check(() => Promise.resolve({ kind: 'token', token: 'tok' }));
    await never.time.advance(NET.checkMs);
    expect(never.net.last.clientClosed).not.toBeNull();
    never.net.last.open();
    expect(never.net.last.sent).withContext('a late open sends nothing').toEqual([]);
    await never.time.advance(60_000);
    expect(never.net.sockets.length).toBe(1);
  });

  it('opens no socket without a token: signed out, a passing failure or a rejected ask', async () => {
    for (const answer of [
      () => Promise.resolve<TokenResult>({ kind: 'signed-out' }),
      () => Promise.resolve<TokenResult>({ kind: 'failed' }),
      () => Promise.reject(new Error('no')),
    ]) {
      const c = check(answer);
      await c.time.advance(NET.checkMs);
      expect(c.net.sockets.length).toBe(0);
    }
  });
});
