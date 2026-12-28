/**
 * For specs only: a fake clock with its timers, fake sockets, and the server's messages with defaults. Nothing
 * here waits for real time.
 */
import { After, SocketEvents, SocketFactory, SocketLike } from './socket';
import {
  BrowserMessage, EndedMsg, JoinedMsg, Point, QuestionMsg, RevealMsg, RosterEntry, RosterMsg, Snapshot, SwimMsg,
} from './wire';

interface Task { at: number; seq: number; fn: () => void; live: boolean }

/** Lets promise callbacks run. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

/** A clock that moves only when told, running each timer at its own time. */
export class FakeTime {
  t = 0;
  private tasks: Task[] = [];
  private seq = 0;

  readonly now = (): number => this.t;

  readonly after: After = (ms, fn) => {
    const task: Task = { at: this.t + Math.max(0, ms), seq: this.seq++, fn, live: true };
    this.tasks.push(task);
    return () => { task.live = false; };
  };

  /** Moves the clock `ms` on, running every timer due on the way, in order, with promise callbacks between. */
  async advance(ms: number): Promise<void> {
    const end = this.t + ms;
    await settle();
    for (let ran = 0; ; ran++) {
      // A timer that keeps setting itself again at once would spin here with no task for the browser: fail instead.
      if (ran > 100_000) throw new Error(`FakeTime.advance(${ms}) ran 100000 timers: one keeps setting itself again at once`);
      const due = this.tasks.filter(k => k.live && k.at <= end).sort((a, b) => a.at - b.at || a.seq - b.seq)[0];
      if (!due) break;
      due.live = false;
      this.t = due.at;
      due.fn();
      await settle();
    }
    this.tasks = this.tasks.filter(k => k.live);
    this.t = end;
  }
}

/** One frame the browser sent: when, on which socket, and what. */
export interface Sent { at: number; socket: number; m: BrowserMessage }

export class FakeSocket implements SocketLike {
  /** Set when the browser closed it. */
  clientClosed: number | null = null;
  /** Set when the server or the network closed it. */
  serverClosed: number | null = null;
  isOpen = false;

  constructor(readonly index: number, readonly url: string, private readonly on: SocketEvents, private readonly net: FakeNet) {}

  send(text: string): void {
    if (!this.isOpen || this.clientClosed !== null || this.serverClosed !== null) this.net.violations.push(`sent on socket ${this.index}, which is not open: ${text}`);
    this.net.frames.push({ at: this.net.time.t, socket: this.index, m: JSON.parse(text) as BrowserMessage });
  }

  /** As a browser's: the close event follows later, `FakeNet.closeEventMs` on, once. */
  close(code = 1000): void {
    if (this.clientClosed !== null || this.serverClosed !== null) return;
    this.clientClosed = code;
    this.isOpen = false;
    this.net.time.after(this.net.closeEventMs, () => this.fireClose(code, ''));
  }

  /** The server's side. */
  open(): void {
    this.isOpen = true;
    this.on.open();
  }

  say(message: object): void {
    this.on.message(JSON.stringify(message));
  }

  raw(data: unknown): void {
    this.on.message(data);
  }

  drop(code: number, reason = ''): void {
    this.serverClosed = code;
    this.isOpen = false;
    this.fireClose(code, reason);
  }

  private closeFired = false;

  private fireClose(code: number, reason: string): void {
    if (this.closeFired) return;
    this.closeFired = true;
    this.on.close(code, reason);
  }

  /** What the browser sent on this socket. */
  get sent(): BrowserMessage[] {
    return this.net.frames.filter(f => f.socket === this.index).map(f => f.m);
  }
}

/** Every socket the connection opened, and every frame it sent. */
export class FakeNet {
  readonly sockets: FakeSocket[] = [];
  readonly frames: Sent[] = [];
  /** When each socket was asked for. */
  readonly openedAt: number[] = [];
  /** What the connection must never do: a spec expects this empty. */
  readonly violations: string[] = [];
  /** How long after the browser's `close()` its close event arrives. */
  closeEventMs = 50;

  constructor(readonly time: FakeTime) {}

  readonly factory: SocketFactory = (url, on) => {
    const open = this.sockets.filter(s => s.clientClosed === null && s.serverClosed === null);
    if (open.length) this.violations.push(`two sockets at once at ${this.time.t}`);
    const s = new FakeSocket(this.sockets.length, url, on, this);
    this.sockets.push(s);
    this.openedAt.push(this.time.t);
    return s;
  };

  get last(): FakeSocket {
    const s = this.sockets[this.sockets.length - 1];
    if (!s) throw new Error('no socket yet');
    return s;
  }

  /** Answers every ping on `s` sent since the last call, as a server whose clock is ahead by `offset`. */
  pong(s: FakeSocket, offset: number): void {
    const pings = s.sent.filter(m => m.t === 'ping').length;
    for (let i = this.ponged.get(s.index) ?? 0; i < pings; i++) s.say({ t: 'pong', now: this.time.t + offset });
    this.ponged.set(s.index, pings);
  }

  private readonly ponged = new Map<number, number>();
}

// ---- The server's messages ----

export const HOOKS: Point[] = [{ x: 260, y: 330 }, { x: 620, y: 330 }, { x: 980, y: 330 }, { x: 1340, y: 330 }];
export const LOOKS = ['tangerine', 'clown', 'puffer', 'angel', 'tang', 'betta', 'koi', 'guppy'];

export function snapshot(part: Partial<Snapshot> = {}): Snapshot {
  return {
    phase: 'lobby', question: null, swims: [], answered: false, count: null, clock: null, reveal: null, until: null, players: [],
    ...part,
  };
}

export function joined(you: string, part: Partial<Snapshot> = {}, more: Partial<JoinedMsg> = {}): JoinedMsg {
  return {
    t: 'joined', you, host: 'usr_host', hostPlays: false, now: 1_000_000,
    sea: { width: 1600, height: 900, speed: 600, hooks: HOOKS }, looks: LOOKS, snapshot: snapshot(part), ...more,
  };
}

export function rosterRow(id: string, slot: number, look = 'tangerine', connected = true): RosterEntry {
  return { id, name: id.replace('usr_', ''), look, slot, connected };
}

export function roster(...players: RosterEntry[]): RosterMsg {
  return { t: 'roster', players };
}

export function question(n: number, part: Partial<QuestionMsg> = {}): QuestionMsg {
  return {
    t: 'question', n, of: 5, kind: 'choice', text: `Question ${n}`, options: ['a', 'b', 'c', 'd'], clockMs: 20_000,
    asker: (n - 1) % 4, opensAt: 1_005_000, rainbow: null, slimed: [], ...part,
  };
}

export function fill(n: number, part: Partial<QuestionMsg> = {}): QuestionMsg {
  const q = question(n, { kind: 'fill', asker: 3, ...part });
  delete q.options;
  return q;
}

export function swim(player: string, from: Point, to: Point, at: number): SwimMsg {
  return { t: 'swim', player, from, to, at };
}

export function reveal(n: number, part: Partial<RevealMsg> = {}): RevealMsg {
  return { t: 'reveal', n, right: 2, net: null, fastest: null, players: [], nextAt: 1_030_000, ...part };
}

export function ended(ranking: EndedMsg['ranking'], early = false): EndedMsg {
  return { t: 'ended', early, ranking };
}
