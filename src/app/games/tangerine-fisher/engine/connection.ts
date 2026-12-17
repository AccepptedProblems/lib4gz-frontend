import { ServerClock } from './clock';
import { NET } from './numbers';
import { OverWhy, RefusedOf, RoomEvent, RoomState, Status, canTap, initialRoom, phaseAt, reduce } from './room';
import { After, SocketFactory, SocketLike } from './socket';
import { BrowserMessage, CLOSE, Phase, TapTarget, frameOf, measureAnswer, parseServer, tapShape } from './wire';

/** A token ask's answer. `failed` is a passing failure (no network): the connection tries again later. */
export type TokenResult = { kind: 'token'; token: string } | { kind: 'signed-out' } | { kind: 'failed' };

/**
 * Gives a token to sign in with: one with at least `NET.renewWithinMs` left, renewed first when it has less, or
 * renewed whatever it has left when `force` (after a 4001). The host implements it (`bridge.calls.liveToken`).
 */
export type TokenSource = (force: boolean) => Promise<TokenResult>;

/** What became of my typed answer to the question held: see `LiveConnection.myAnswer`. */
export interface MyAnswer { state: 'sending' | 'taken' | 'not-taken'; text: string | null }

export interface LiveOptions {
  /** The room's `liveUrl`. */
  url: string;
  token: TokenSource;
  socket: SocketFactory;
  /** The browser's own monotonic clock in ms (`performance.now`). Never used for the game: see `serverNow`. */
  now: () => number;
  after: After;
  /**
   * After a 4003: whether the course still has an open room, read again from the server. A rejection, or no
   * answer within `NET.roomCheckMs`, counts as "maybe": the connection reconnects with back-off.
   */
  roomOpen: () => Promise<boolean>;
  /** True while the tab is hidden: reconnects then wait up to the back-off's ceiling. */
  hidden?: () => boolean;
  /** In [0, 1): the back-off's jitter. */
  random?: () => number;
  /** Told after every change of `state`. */
  onChange?: (state: RoomState) => void;
}

/**
 * Where the connection is. `token`: asking for a token; `opening`: a socket not open yet; `open`: `auth` sent (and
 * after `enter`, until `joined`); `choosing`: the server sent `choose` and waits for `enter`.
 */
type Stage = 'idle' | 'token' | 'opening' | 'open' | 'choosing' | 'joined' | 'waiting' | 'checking' | 'over';

/** The frames of a second kept for taps and looks, which their own gaps already hold to this many: 4 + 2. */
const RESERVED = Math.ceil(1000 / NET.tapGapMs) + Math.ceil(1000 / NET.lookGapMs);

type TimerName = 'step' | 'wake' | 'beat' | 'flush' | 'settle' | 'lookCheck' | 'modeCheck';

/**
 * Something sent on the current socket that the server has not read past and may refuse, in the order sent.
 * `afterPings`: pings sent before it on this socket.
 */
interface Awaited {
  kind: 'look' | 'mode' | 'start' | 'pause' | 'resume' | 'end' | 'answer';
  afterPings: number;
  look?: string;
  plays?: boolean;
  n?: number;
}

const AWAITED = new Set<string>(['look', 'mode', 'start', 'pause', 'resume', 'end', 'answer']);
/** What the server may take without a word: a look or mode it drops or already has, a Pause or Resume it holds. */
const SILENT = new Set<string>(['look', 'mode', 'start', 'pause', 'resume']);

/**
 * One visit to a room: signs in, stays alive, reconnects, keeps the server's clock, holds what it sends under the
 * server's limits, and turns what the server says into `state` through `reduce`. Screens read `state` and call the
 * commands; each command returns false when it was not taken. Nothing is sent before `auth`, and nothing but
 * pings before `joined`, except the one `enter` after `choose`.
 */
export class LiveConnection {
  state: RoomState = initialRoom();
  /** Frames from the server that were not understood and were dropped. */
  ignored = 0;
  /** Frames this browser did not send because the server would have closed the connection for them (4008). */
  unsendable = 0;

  private stage: Stage = 'idle';
  /** Bumped for every token ask, socket and room check; an answer for an older one is dropped. */
  private gen = 0;
  private sock: SocketLike | null = null;
  private readonly clock: ServerClock;
  private readonly timers = new Map<TimerName, () => void>();

  /** The first visit's wake window ends here, local time; null once a socket of this visit has opened. */
  private windowEnd: number | null = null;
  private attempt = 0;
  /** After a 4001: every token ask is forced until one renewal succeeds. */
  private forceNext = false;
  /** The token the last successful forced renewal gave, since the last `joined`: a 4001 for it signs out. */
  private renewedToken: string | null = null;
  /** The token the current socket signs in with. */
  private socketToken: string | null = null;
  /** When the current socket was asked for, and when it sent `auth` (null before). */
  private askedAt = 0;
  private authAt: number | null = null;
  /**
   * A Start the server read past, or that a drop left unanswered, may still be refused until then (local time): any
   * refusal before it is that Start's. Null once its outcome is known. Survives a drop.
   */
  private startLateUntil: number | null = null;
  private joinedAt: number | null = null;
  /** The first `joined` after a reconnect waits for its roster to say whether my look still needs sending. */
  private lookAfterJoin = false;
  private lastFrame = 0;
  /**
   * Pings not yet answered, oldest first: the server answers them in order. `sample`: sent after `joined`; a ping
   * sent before it waits behind the enrolment check, so its pong is no clock sample.
   */
  private pings: { at: number; sample: boolean }[] = [];
  /** Pings sent and pongs received on the current socket. */
  private pingsSent = 0;
  private pongsSeen = 0;
  /** What the server may still refuse, oldest first. */
  private awaiting: Awaited[] = [];

  // What is to be sent, and the frames sent in the last second.
  private sent: number[] = [];
  private queue: BrowserMessage[] = [];
  private tapWanted: TapTarget | null = null;
  private lastTapAt = -Infinity;
  private lastLookAt = -Infinity;
  private lookWanted: string | null = null;
  private lookReady = false;
  private lookResends = 0;
  private modeWanted: boolean | null = null;
  private modeReady = false;
  private modeResends = 0;
  /** The question my answer went out for on this socket; `joined` and the answer's own refusal clear it. */
  private answeredN: number | null = null;
  /** The text of my last answer and its question: kept through a refusal and a drop, for another try and to show it. */
  private myText: { n: number; opensAt: number; text: string } | null = null;
  /** The question whose clock `phaseNow` has seen running: its `n` and `opensAt`, the two that tell a question. */
  private openedQ: { n: number; opensAt: number } | null = null;
  /** A `choose` came on the current socket, and when (local time): a second one there is no new question. */
  private choseAt: number | null = null;
  /** The fish of `enter`, kept through a drop until `joined`, sent again at once if the next socket's server asks again. */
  private enterWanted: string | null = null;

  constructor(private readonly o: LiveOptions) {
    this.clock = new ServerClock(o.now);
  }

  /** The server's clock now: the only clock the game reads. */
  serverNow(): number {
    return this.clock.serverNow();
  }

  /** Starts the visit. A first visit waits up to `NET.wakeWindowMs` for the server to wake. */
  open(): void {
    if (this.stage !== 'idle') return;
    this.beginWindow();
  }

  /** After `unreachable`, starts a new wake window. */
  retry(): void {
    if (this.state.status.kind !== 'over' || this.state.status.why !== 'unreachable') return;
    this.attempt = 0;
    this.beginWindow();
  }

  /** The tab shows again: a reconnect waiting out its back-off goes now. */
  nudge(): void {
    if (this.stage === 'waiting') this.fetchToken(false);
  }

  /** The screen leaves. Never a reason to reconnect. */
  close(): void {
    if (this.stage !== 'over') this.finish('left', null);
  }

  // ---- Commands ----

  /** Coalesced: taps faster than `NET.tapGapMs` apart send only the latest, so the last of a burst always goes. */
  tap(target: TapTarget): boolean {
    if (this.stage !== 'joined' || !canTap(this.state, this.serverNow(), target)) return false;
    const clean = tapShape(target)!;
    this.tapWanted = clean;
    this.apply({ t: '#tap', target: clean });
    this.pump();
    return true;
  }

  /** Sent once the choice has settled for `NET.lookSettleMs`, and again if the roster disagrees a second later. */
  look(id: string): boolean {
    if (typeof id !== 'string' || id === '' || !this.state.looks.includes(id)) return false;
    if (this.stage !== 'joined' || this.state.phase !== 'lobby') return false;
    this.lookWanted = id;
    this.lookReady = false;
    this.lookResends = NET.resends;
    this.cancel('lookCheck');
    this.timer('settle', NET.lookSettleMs, () => {
      this.lookReady = true;
      this.pump();
    });
    return true;
  }

  /** The host's Watch or Play, in the lobby. The latest wins; sent again if the roster disagrees a second later. */
  mode(plays: boolean): boolean {
    if (typeof plays !== 'boolean' || this.stage !== 'joined' || !this.isHost() || this.state.phase !== 'lobby') return false;
    this.modeWanted = plays;
    this.modeReady = true;
    this.modeResends = NET.resends;
    this.cancel('modeCheck');
    this.pump();
    return true;
  }

  /**
   * A net question's one answer, sent as `measureAnswer` gives it. One it finds blank or too long is not sent. Sent
   * again only after its own refusal.
   */
  answer(text: string): boolean {
    if (typeof text !== 'string') return false;
    const measured = measureAnswer(text);
    const q = this.state.question;
    if (this.stage !== 'joined' || measured.kind !== 'ok') return false;
    if (q === null || !this.canAnswer()) return false;
    this.answeredN = q.n;
    this.myText = { n: q.n, opensAt: q.opensAt, text: measured.text };
    this.queue.push({ t: 'answer', text: measured.text });
    this.pump();
    return true;
  }

  /**
   * Whether `answer` would send now: an open net question I am a member of, a player who has not answered, and no
   * answer of mine out for it (one goes out again only after its own refusal, or a drop).
   */
  canAnswer(): boolean {
    const q = this.state.question;
    if (this.stage !== 'joined' || q === null || q.kind !== 'fill' || this.state.watching || this.state.answered || this.answeredN === q.n) return false;
    // Not a member of this question (joined late, or away when it opened): the server refuses my answer.
    if (this.state.notMember === q.n) return false;
    return this.phaseNow() === 'question';
  }

  /**
   * The phase now, `phaseAt` at `serverNow()`, latched: once this page has seen a question's clock running, that question
   * never shows its lead-in again, though the estimate of the server's clock may step back after a `joined`.
   */
  phaseNow(): Phase | null {
    const phase = phaseAt(this.state, this.serverNow());
    const q = this.state.question;
    if (phase === 'question') this.openedQ = q && { n: q.n, opensAt: q.opensAt };
    else if (phase === 'lead-in' && q && this.openedQ?.n === q.n && this.openedQ.opensAt === q.opensAt) return 'question';
    return phase;
  }

  /**
   * My answer to the net question held, as far as the engine knows: `taken` once the server said so (`locked`, or a
   * snapshot's `answered`), `sending` while it is out with no word yet, `not-taken` when one went
   * out but its own refusal or a drop lost it (`canAnswer` may then be true again). Null with nothing sent for it, in
   * a hook question, or for a watching host. `text` is null for an answer taken that this page did not send.
   */
  myAnswer(): MyAnswer | null {
    const q = this.state.question;
    if (q === null || q.kind !== 'fill' || this.state.watching) return null;
    const text = this.myText?.n === q.n && this.myText.opensAt === q.opensAt ? this.myText.text : null;
    if (this.state.answered) return { state: 'taken', text };
    if (text === null) return null;
    // Through a drop it stays `sending`: only the next `joined`'s snapshot says whether the server had it.
    return { state: this.answeredN === q.n ? 'sending' : 'not-taken', text };
  }

  /**
   * The fish picked on the fish screen: sent once, only while the server asks (`choosing`); the status is then
   * `signing-in` until `joined`. The pick is kept through a drop until `joined`: the server asks again on the next
   * socket and gets it at once. `look` is any non-blank string: the server takes an id that is no fish as the remembered one.
   */
  enter(look: string): boolean {
    if (typeof look !== 'string' || look === '' || this.stage !== 'choosing') return false;
    this.enterWanted = look;
    this.sendEnter(look);
    return true;
  }

  start(): boolean { return this.command('start'); }
  pause(): boolean { return this.command('pause'); }
  resume(): boolean { return this.command('resume'); }
  end(): boolean { return this.command('end'); }

  private command(t: 'start' | 'pause' | 'resume' | 'end'): boolean {
    if (this.stage !== 'joined' || !this.isHost()) return false;
    if (!this.queue.some(m => m.t === t)) this.queue.push({ t });
    this.pump();
    return true;
  }

  private isHost(): boolean {
    return this.state.me !== null && this.state.me === this.state.host;
  }

  // ---- Connecting ----

  private beginWindow(): void {
    this.windowEnd = this.o.now() + NET.wakeWindowMs;
    this.setStatus({ kind: 'connecting' });
    this.timer('wake', NET.wakeHintMs, () => {
      if (this.windowEnd !== null && this.stage !== 'over') this.setStatus({ kind: 'waking' });
    });
    this.fetchToken(false);
  }

  /** Asks for a token, then opens a socket with it. Forced while a renewal after a 4001 has not succeeded. */
  private fetchToken(force: boolean): void {
    this.cancel('step');
    this.stage = 'token';
    const gen = ++this.gen;
    const forced = force || this.forceNext;
    this.timer('step', NET.tokenTimeoutMs, () => this.failed());
    let asked: Promise<TokenResult>;
    try {
      asked = this.o.token(forced);
    } catch {
      asked = Promise.resolve({ kind: 'failed' });
    }
    asked.then(
      result => {
        if (gen !== this.gen || this.stage !== 'token') return;
        this.cancel('step');
        if (result.kind === 'token' && forced) {
          this.forceNext = false;
          this.renewedToken = result.token;
        }
        if (result.kind === 'token') this.openSocket(result.token);
        else if (result.kind === 'signed-out') this.finish('signed-out', null);
        else this.failed();
      },
      () => {
        if (gen !== this.gen || this.stage !== 'token') return;
        this.cancel('step');
        this.failed();
      },
    );
  }

  private openSocket(token: string): void {
    this.stage = 'opening';
    this.socketToken = token;
    this.askedAt = this.o.now();
    const gen = ++this.gen;
    const limit = this.windowEnd !== null ? Math.max(0, this.windowEnd - this.o.now()) : NET.openTimeoutMs;
    this.timer('step', limit, () => {
      this.drop();
      this.failed();
    });
    try {
      this.sock = this.o.socket(this.o.url, {
        open: () => { if (gen === this.gen) this.opened(token); },
        message: data => { if (gen === this.gen) this.received(data); },
        close: (code, reason) => { if (gen === this.gen) this.closed(code, reason); },
      });
    } catch {
      this.sock = null;
      this.cancel('step');
      this.failed();
    }
  }

  private opened(token: string): void {
    this.cancel('step');
    this.cancel('wake');
    this.windowEnd = null;
    this.stage = 'open';
    this.setStatus({ kind: 'signing-in' });
    this.lastFrame = this.o.now();
    this.authAt = this.lastFrame;
    this.write({ t: 'auth', token, choose: true });
    this.beat();
  }

  /** Pings, and finds a dead socket: no frame for longer than `NET.deadMs`. */
  private beat(): void {
    if (this.o.now() - this.lastFrame > NET.deadMs) {
      this.drop();
      this.reconnectLater();
      return;
    }
    this.ping();
    this.timer('beat', NET.pingMs, () => this.beat());
  }

  /** Queues a ping, unless one is queued already, and sends what the frame budget allows. */
  private ping(): void {
    if (!this.queue.some(m => m.t === 'ping')) this.queue.push({ t: 'ping' });
    this.pump();
  }

  private received(data: unknown): void {
    const now = this.o.now();
    this.lastFrame = now;
    const m = parseServer(data);
    if (m === null) {
      this.ignored++;
      return;
    }
    if (m.t === 'pong') {
      const ping = this.pings.shift();
      if (ping === undefined) return;
      this.pongsSeen++;
      if (ping.sample) this.clock.sample(ping.at, now, m.now);
      this.readPast(this.pongsSeen);
      // A clock that started again, on joined or after a pong proved it wrong, asks for its samples at once.
      if (ping.sample && !this.clock.settled) this.ping();
      return;
    }
    if (m.t === 'joined') {
      this.clock.seed(m.now, now, this.authAt ?? now);
      this.stage = 'joined';
      this.joinedAt = now;
      this.forceNext = false;
      this.renewedToken = null;
      this.answeredN = null;
      this.enterWanted = null;
      this.apply(m);
      // A choice made before a drop survives it, and is sent again only if the server does not have it.
      if (this.state.phase !== 'lobby') this.lookWanted = null;
      this.lookAfterJoin = this.lookWanted !== null;
      if (this.lookAfterJoin) this.lookReady = false;
      if (this.modeWanted !== null) {
        if (this.state.phase === 'lobby' && this.isHost() && this.state.hostPlays !== this.modeWanted) {
          this.modeReady = true;
          this.modeResends = NET.resends;
        } else {
          this.modeWanted = null;
        }
      }
      this.startedOrNot();
      this.ping();
      return;
    }
    if (m.t === 'choose') return this.chose(m.look, now);
    if (this.stage !== 'joined') return;
    if (m.t === 'refused') this.apply({ t: '#refused', reason: m.reason, of: this.refusedOne() });
    else this.apply(m);
    if (m.t === 'roster') this.rosterCame();
    else if (m.t === 'locked') this.settle(a => a.kind === 'answer', true);
    this.startedOrNot();
  }

  /**
   * The server asks this newcomer to pick a fish. Taken only once a socket, signed in and not joined: a `choose` after
   * `joined` or a second one on the same socket changes nothing. With a fish already picked (a drop after `enter`)
   * it is sent again at once and the fish screen does not show.
   */
  private chose(look: string, now: number): void {
    if (this.stage !== 'open' || this.choseAt !== null) return;
    this.choseAt = now;
    if (this.enterWanted !== null) return this.sendEnter(this.enterWanted);
    this.stage = 'choosing';
    this.setStatus({ kind: 'choosing', look });
  }

  private sendEnter(look: string): void {
    this.stage = 'open';
    this.setStatus({ kind: 'signing-in' });
    this.queue.push({ t: 'enter', look });
    this.pump();
  }

  /** Out of the lobby, a Start has its outcome: nothing is refused for it any more. */
  private startedOrNot(): void {
    if (this.state.phase === null || this.state.phase === 'lobby') return;
    this.startLateUntil = null;
    this.settle(a => a.kind === 'start', false);
  }

  /**
   * A `refused` answers a Start still awaiting its late outcome (`startLateUntil`) if there is one; otherwise the
   * oldest thing sent that the server has not read past. Matched to nothing, it changes nothing but the toast.
   */
  private refusedOne(): RefusedOf | null {
    const late = this.startLateUntil !== null && this.o.now() < this.startLateUntil;
    this.startLateUntil = null;
    if (late) return 'start';
    const a = this.awaiting.shift();
    if (a === undefined) return null;
    // A refused look or mode is not sent again; a refused answer may be sent again.
    if (a.kind === 'look' && this.lookWanted === a.look) {
      this.lookWanted = null;
      this.lookReady = false;
      this.cancel('lookCheck');
    } else if (a.kind === 'mode' && this.modeWanted === a.plays) {
      this.modeWanted = null;
      this.modeReady = false;
      this.cancel('modeCheck');
    } else if (a.kind === 'answer' && this.answeredN === a.n && !this.state.answered) {
      this.answeredN = null;
    }
    return a.kind;
  }

  /** The pong for ping `k` came: everything sent before that ping was read with no refusal, but a Start's may come. */
  private readPast(k: number): void {
    this.awaiting = this.awaiting.filter(a => {
      if (a.afterPings >= k) return true;
      if (a.kind === 'start') this.startLateUntil = this.o.now() + NET.startOutcomeMs;
      return false;
    });
  }

  /** Drops the awaited things `match` picks: the oldest one only when `oldest`. */
  private settle(match: (a: Awaited) => boolean, oldest: boolean): void {
    if (oldest) {
      const i = this.awaiting.findIndex(match);
      if (i >= 0) this.awaiting.splice(i, 1);
    } else {
      this.awaiting = this.awaiting.filter(a => !match(a));
    }
  }

  /** A roster: a look or mode it shows was taken; after a reconnect, it says whether my look needs sending again. */
  private rosterCame(): void {
    const me = this.state.players.find(p => p.id === this.state.me);
    const plays = me !== undefined;
    this.settle(a => (a.kind === 'look' && a.look === me?.look) || (a.kind === 'mode' && a.plays === plays), false);
    if (!this.lookAfterJoin) return;
    this.lookAfterJoin = false;
    if (this.lookWanted === null || this.state.phase !== 'lobby') return;
    if (!me || me.look === this.lookWanted) {
      this.lookWanted = null;
      return;
    }
    this.lookReady = true;
    this.lookResends = NET.resends;
    this.pump();
  }

  /** The current socket closed, by the server or by the network. */
  private closed(code: number, reason: string): void {
    const wasOpening = this.stage === 'opening';
    const now = this.o.now();
    // In the room, or asked to choose: a socket the server let that far.
    const upSince = this.joinedAt ?? this.choseAt;
    const stayedUp = upSince !== null && now - upSince >= NET.stableMs;
    // The server's 4001 for an `auth` that came after its 5 s: sent late, never sent, or answered that long after.
    const lateAuth = this.authAt === null || this.authAt - this.askedAt > NET.signInLateMs || now - this.authAt >= NET.signInLateMs;
    this.drop();
    if (stayedUp) this.attempt = 0;
    const why = reason || null;
    // After the end every close is the normal one, 4004 above all: the ranking stays.
    if (this.state.phase === 'ended') return this.finish('ended', null);
    switch (code) {
      case CLOSE.signInFailed:
        if (lateAuth) return wasOpening ? this.failed() : this.reconnectLater();
        // Only a token a renewal just gave counts: after a failed renewal the old token proves nothing.
        if (this.socketToken !== null && this.socketToken === this.renewedToken) return this.finish('signed-out', why);
        this.forceNext = true;
        this.setStatus({ kind: 'reconnecting', attempt: this.attempt });
        return this.fetchToken(true);
      case CLOSE.takenOver:
        return this.finish('other-tab', why);
      case CLOSE.roomClosed:
        return this.checkRoom(why);
      case CLOSE.refused:
        return this.finish('refused', why);
      case CLOSE.notUnderstood:
        return this.finish('not-understood', why);
      default:
        return wasOpening ? this.failed() : this.reconnectLater();
    }
  }

  /** A try that got no open socket: inside the first visit's wake window it is made again soon. */
  private failed(): void {
    this.drop();
    if (this.windowEnd === null) return this.reconnectLater();
    if (this.o.now() >= this.windowEnd) return this.finish('unreachable', null);
    this.stage = 'waiting';
    this.timer('step', NET.wakeRetryMs, () => this.fetchToken(false));
  }

  /** 4003: reconnect only if the course still has an open room. */
  private checkRoom(reason: string | null): void {
    this.stage = 'checking';
    this.setStatus({ kind: 'reconnecting', attempt: this.attempt });
    const gen = ++this.gen;
    this.timer('step', NET.roomCheckMs, () => this.reconnectLater());
    let asked: Promise<boolean>;
    try {
      asked = this.o.roomOpen();
    } catch {
      asked = Promise.reject();
    }
    asked.then(
      open => {
        if (gen !== this.gen || this.stage !== 'checking') return;
        if (open) this.reconnectLater();
        else this.finish('room-closed', reason);
      },
      () => {
        if (gen === this.gen && this.stage === 'checking') this.reconnectLater();
      },
    );
  }

  /** Waits the back-off, then tries again: a random time up to its cap, the ceiling while the tab is hidden. */
  private reconnectLater(): void {
    this.drop();
    this.stage = 'waiting';
    this.attempt++;
    const grown = Math.min(NET.backoffCeilingMs, NET.backoffBaseMs * 2 ** (this.attempt - 1));
    const delay = (this.o.hidden?.() ? NET.backoffCeilingMs : grown) * (this.o.random ?? Math.random)();
    this.setStatus({ kind: 'reconnecting', attempt: this.attempt });
    this.timer('step', delay, () => this.fetchToken(false));
  }

  private finish(why: OverWhy, reason: string | null): void {
    this.drop();
    this.startLateUntil = null;
    this.stage = 'over';
    this.gen++;
    for (const cancel of this.timers.values()) cancel();
    this.timers.clear();
    this.setStatus({ kind: 'over', why, reason });
  }

  /** Forgets the current socket, closing it if it is still there, and everything tied to it. */
  private drop(): void {
    this.gen++;
    const sock = this.sock;
    this.sock = null;
    for (const name of ['step', 'beat', 'flush', 'lookCheck', 'modeCheck'] as const) this.cancel(name);
    // A Start the server may have read can still be refused on the next socket.
    if (this.awaiting.some(a => a.kind === 'start')) this.startLateUntil = this.o.now() + NET.startOutcomeMs;
    // What was pending on this socket goes with it: taps, commands, an answer. Only `lookWanted` and `modeWanted`
    // survive, checked against the server's word after the next `joined`.
    this.pings = [];
    this.pingsSent = 0;
    this.pongsSeen = 0;
    this.awaiting = [];
    this.sent = [];
    this.queue = [];
    this.tapWanted = null;
    this.lookReady = false;
    this.modeReady = false;
    this.lookAfterJoin = false;
    this.joinedAt = null;
    this.choseAt = null;
    this.authAt = null;
    if (sock) {
      try {
        sock.close(1000);
      } catch {
        // Already closing.
      }
    }
  }

  // ---- Sending, under the server's limits ----

  /**
   * Sends what is due while the frame budget lasts: the latest tap, a mode or a look, then the rest oldest first
   * (pings, commands, the answer), which may not use the frames `RESERVED` for taps and looks. Then waits for the
   * earliest moment more can go.
   */
  private pump(): void {
    if (this.stage !== 'open' && this.stage !== 'choosing' && this.stage !== 'joined') return;
    this.cancel('flush');
    const now = this.o.now();
    while (this.room(now) > 0) {
      if (this.stage === 'joined' && this.tapWanted && now >= this.lastTapAt + NET.tapGapMs) {
        this.write({ t: 'tap', ...this.tapWanted });
        this.tapWanted = null;
        this.lastTapAt = now;
      } else if (this.stage === 'joined' && now >= this.lastLookAt + NET.lookGapMs && (this.modeReady || this.lookReady)) {
        if (this.barrierDue()) this.write({ t: 'ping' });
        else this.sendLookOrMode(now);
      } else if (this.queue.length && this.room(now) > RESERVED) {
        if (AWAITED.has(this.queue[0].t) && this.barrierDue()) this.write({ t: 'ping' });
        else this.write(this.queue.shift()!);
      } else {
        break;
      }
    }
    const waits: number[] = [];
    if (this.queue.length > 0 && this.room(now) <= RESERVED) waits.push(this.sent[RESERVED - this.room(now)] + 1000 - now);
    if ((this.tapWanted !== null || this.modeReady || this.lookReady) && this.room(now) <= 0) waits.push(this.sent[0] + 1000 - now);
    if (this.stage === 'joined' && this.tapWanted) waits.push(this.lastTapAt + NET.tapGapMs - now);
    if (this.stage === 'joined' && (this.modeReady || this.lookReady)) waits.push(this.lastLookAt + NET.lookGapMs - now);
    const soonest = Math.min(...waits.filter(w => w > 0));
    if (soonest !== Infinity) this.timer('flush', soonest, () => this.pump());
  }

  private sendLookOrMode(now: number): void {
    this.lastLookAt = now;
    if (this.modeReady && this.modeWanted !== null) {
      this.modeReady = false;
      const plays = this.modeWanted;
      this.write({ t: 'mode', plays });
      this.timer('modeCheck', NET.recheckMs, () => {
        this.cancel('modeCheck');
        const agrees = this.state.players.some(p => p.id === this.state.me) === plays;
        if (agrees || this.modeWanted !== plays || this.state.phase !== 'lobby' || this.modeResends <= 0) return;
        this.modeResends--;
        this.modeReady = true;
        this.pump();
      });
      return;
    }
    this.modeReady = false;
    if (!this.lookReady || this.lookWanted === null) return;
    this.lookReady = false;
    const id = this.lookWanted;
    this.write({ t: 'look', id });
    this.timer('lookCheck', NET.recheckMs, () => {
      this.cancel('lookCheck');
      const row = this.state.players.find(p => p.id === this.state.me);
      if (!row || row.look === id) {
        if (this.lookWanted === id) this.lookWanted = null;
        return;
      }
      if (this.lookWanted !== id || this.state.phase !== 'lobby' || this.lookResends <= 0) return;
      this.lookResends--;
      this.lookReady = true;
      this.pump();
    });
  }

  /**
   * True when the last thing sent may be taken without a word and no ping has gone since: one goes before the next
   * thing the server may refuse, so its pong says the server read past the first and a refusal after it is not that
   * one's.
   */
  private barrierDue(): boolean {
    const last = this.awaiting[this.awaiting.length - 1];
    return last !== undefined && SILENT.has(last.kind) && last.afterPings === this.pingsSent;
  }

  /** Frames that may still go in the second ending now. */
  private room(now: number): number {
    while (this.sent.length && this.sent[0] <= now - 1000) this.sent.shift();
    return NET.framesPerSecond - this.sent.length;
  }

  /** Sends `m`, unless the server would close the connection for it (`frameOf`): then counts it and sends nothing. */
  private write(m: BrowserMessage): void {
    const text = frameOf(m);
    if (text === null) {
      this.unsendable++;
      return;
    }
    const now = this.o.now();
    this.sent.push(now);
    if (m.t === 'ping') {
      this.pings.push({ at: now, sample: this.stage === 'joined' });
      this.pingsSent++;
    } else if (AWAITED.has(m.t)) {
      this.awaiting.push({
        kind: m.t as Awaited['kind'], afterPings: this.pingsSent,
        look: m.t === 'look' ? m.id : undefined, plays: m.t === 'mode' ? m.plays : undefined,
        n: m.t === 'answer' ? this.answeredN ?? undefined : undefined,
      });
    }
    try {
      this.sock?.send(text);
    } catch {
      // A socket closing under us: its close event follows.
    }
  }

  // ---- State and timers ----

  private apply(event: RoomEvent): void {
    this.state = reduce(this.state, event, this.serverNow());
    this.o.onChange?.(this.state);
  }

  private setStatus(status: Status): void {
    this.apply({ t: '#status', status });
  }

  private timer(name: TimerName, ms: number, fn: () => void): void {
    this.cancel(name);
    const cancel = this.o.after(ms, () => {
      if (this.timers.get(name) !== cancel) return;
      this.timers.delete(name);
      fn();
    });
    this.timers.set(name, cancel);
  }

  private cancel(name: TimerName): void {
    const cancel = this.timers.get(name);
    if (cancel) {
      this.timers.delete(name);
      cancel();
    }
  }
}

/** What `checkRoom` takes: the room's live address, the token source and the browser's socket and timers. */
export interface CheckOptions {
  url: string;
  token: TokenSource;
  socket: SocketFactory;
  after: After;
}

/**
 * After the host's Close room over REST: one short socket to the room's live address that only asks the live room to
 * read its game row again, so a game still running there learns of the close at once and sends everyone away with the
 * host's words. Signs in with `check: true` and sends nothing more; the server joins nothing for it and closes it once
 * the room has looked (`CLOSE.checked`), else it is closed here after `NET.checkMs`. No token, no socket. Never tries
 * again and never throws: a check that fails leaves the room to learn of the close at its next save, as before.
 */
export function checkRoom(o: CheckOptions): void {
  void o.token(false).then(answer => {
    if (answer.kind !== 'token') return;
    let done = false;
    let cancel: () => void = () => undefined;
    const sock: SocketLike = o.socket(o.url, {
      open: () => { if (!done) sock.send(frameOf({ t: 'auth', token: answer.token, check: true })!); },
      message: () => undefined,
      close: () => { done = true; cancel(); },
    });
    cancel = o.after(NET.checkMs, () => {
      if (done) return;
      done = true;
      sock.close();
    });
  }).catch(() => undefined);
}
