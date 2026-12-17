/**
 * The live connection's wire, both ways: a hand-kept copy of the backend's `fisher/live/LiveMessages.kt` and
 * `LiveProtocol.kt` and of the plan's Live messages tables. Every time is the server's clock in ms.
 */

export interface Point { x: number; y: number }

export type Phase = 'lobby' | 'lead-in' | 'question' | 'reveal' | 'break' | 'paused' | 'ended';

/** The sea's numbers, sent on join: the browser keeps no copy of them. */
export interface Sea { width: number; height: number; speed: number; hooks: Point[] }

export interface RosterEntry { id: string; name: string; look: string; slot: number; connected: boolean }

export interface JoinedMsg {
  t: 'joined';
  you: string;
  host: string;
  hostPlays: boolean;
  /** The server's clock as the message was sent. */
  now: number;
  sea: Sea;
  looks: string[];
  snapshot: Snapshot;
}

export interface RosterMsg { t: 'roster'; players: RosterEntry[] }

export interface QuestionMsg {
  t: 'question';
  n: number;
  of: number;
  kind: 'choice' | 'fill';
  text: string;
  /**
   * A choice only: four places in hook-spot order, an option at each spot the question uses and null at the others
   * (`usedHooks`). The guard lets through no other pattern.
   */
  options?: (string | null)[];
  clockMs: number;
  /** The angler who asks, 0 to 3. */
  asker: number;
  /** When the clock starts: the lead-in runs until then. */
  opensAt: number;
  rainbow: string | null;
  slimed: string[];
  /**
   * In the snapshot of `joined` only: `false` when the reader is a player who is not a member of this question (joined
   * after it opened, or was not connected then), absent otherwise. Not checked by the guard: only `false` counts.
   */
  member?: boolean;
}

export interface SwimMsg { t: 'swim'; player: string; from: Point; to: Point; at: number }

/** `hook` in a hook round only. */
export interface LockedMsg { t: 'locked'; hook?: number }

export interface RefusedMsg { t: 'refused'; reason: string }

export interface CountMsg { t: 'count'; answered: number; of: number }

export interface ClockMsg { t: 'clock'; deadline: number; safe: boolean }

export interface RevealRow {
  id: string;
  outcome: 'right' | 'wrong' | 'none';
  /** In a hook round the hook the fish bit, or null for no answer; null in a net round. Absent from an older server. */
  hook?: number | null;
  gained: number;
  points: number;
  streak: number;
  place: number;
}

export interface RevealMsg {
  t: 'reveal';
  n: number;
  /** The right hook's index in a hook round, the first accepted answer in a net round. */
  right: number | string;
  net: 'torn' | 'pulled' | null;
  fastest: string | null;
  players: RevealRow[];
  nextAt: number | null;
}

/**
 * The open sea between a reveal and the next question, sent to everyone when a reveal ends and another question
 * follows, and once at the start of a game (`first`). No fish is moved by it: one `swim` per player follows, saying
 * where each stands. `until` is when it ends; `rainbow` and `slimed` as the next question will carry them. What came
 * after a reveal before comes after it: `paused`, or the next `question`.
 */
export interface BreakMsg { t: 'break'; until: number; rainbow: string | null; slimed: string[]; first?: boolean }

/** `until` is null while no end is known: the wait for a player, and the wait after a restart. */
export interface PausedMsg { t: 'paused'; until: number | null }

export interface ResumedMsg { t: 'resumed' }

export interface RankRow { id: string; name: string; look: string; points: number; place: number }

export interface EndedMsg { t: 'ended'; early: boolean; ranking: RankRow[] }

export interface PongMsg { t: 'pong'; now: number }

/**
 * In place of `joined`, to a new person of a running game whose `auth` carried `choose: true`: pick a fish, then `enter`.
 * `look` is their remembered fish id. Nothing but `pong` follows until `enter`.
 */
export interface ChooseMsg { t: 'choose'; look: string }

export interface Standing { id: string; points: number; streak: number; place: number }

/** What a person needs on (re)joining, already filtered for them by the Hidden phase row. */
export interface Snapshot {
  phase: Phase;
  question: QuestionMsg | null;
  swims: SwimMsg[];
  answered: boolean;
  count: CountMsg | null;
  clock: ClockMsg | null;
  reveal: RevealMsg | null;
  until: number | null;
  players: Standing[];
  /** The break while one runs, else null. Absent from an older server. */
  break?: BreakMsg | null;
}

export type ServerMessage =
  | JoinedMsg | RosterMsg | QuestionMsg | SwimMsg | LockedMsg | RefusedMsg | CountMsg | ClockMsg
  | RevealMsg | BreakMsg | PausedMsg | ResumedMsg | EndedMsg | PongMsg | ChooseMsg;

export type TapTarget = { x: number; y: number } | { hook: number };

export type BrowserMessage =
  /**
   * `choose`: this page can show the fish screen, so a newcomer of a running game is sent `choose` first. `check`: not a
   * visit but the host's page, after its Close room, asking the course's room to read its row again (`checkRoom`).
   */
  | { t: 'auth'; token: string; choose?: boolean; check?: boolean }
  /** The fish picked on the fish screen, after `choose`. */
  | { t: 'enter'; look: string }
  | { t: 'look'; id: string }
  | { t: 'mode'; plays: boolean }
  | { t: 'start' } | { t: 'pause' } | { t: 'resume' } | { t: 'end' }
  | ({ t: 'tap' } & TapTarget)
  | { t: 'answer'; text: string }
  | { t: 'ping' };

/** The server's close codes (`LiveProtocol`). A browser sees a refused handshake as 1006. */
export const CLOSE = {
  signInFailed: 4001,
  takenOver: 4002,
  roomClosed: 4003,
  refused: 4004,
  notUnderstood: 4008,
  silent: 1001,
  serverError: 1011,
  tryLater: 1013,
  broken: 1006,
  /** A check socket's close (`checkRoom`), once the room has read its row; no visit ever gets it. */
  checked: 1000,
} as const;

/** The reason of a 4003 when the host closed the room (`LiveProtocol.HOST_CLOSED`); any other reason, or none, is not the host's. */
export const HOST_CLOSED = 'The host closed the room.';

/** The server's limits the browser keeps under (`LiveProtocol`, `application.fisher`). */
export const SERVER = {
  /** One more frame in a second closes the connection with 4008, pings included. */
  framesPerSecond: 30,
  /** Taps a room takes from one player in any second; the rest are dropped. */
  tapsPerSecond: 4,
  /** `look` and `mode` messages a room takes from one person in any second; the rest are dropped. */
  looksPerSecond: 2,
  /** The longest typed answer, counted after Matching. */
  maxAnswerLength: 200,
  /** A connection silent this long is dropped with 1001. */
  silentMs: 15_000,
  /** The largest frame, in UTF-8 bytes (`max-message-bytes`); one byte more closes the connection with 4008. */
  maxFrameBytes: 4096,
} as const;

// ---- Hook spots ----

/** The hook spots of the sea, 0 to 3: the backend's `hooks` setting holds four. */
export const HOOK_SPOTS = 4;

/**
 * The hook spots a hook question of `options` options uses, lowest first: all four for four, 0 to 2 for three, the
 * middle two for two; none for any other number. A copy of the backend's `Rules.usedHooks` (fisher/engine/Room.kt).
 */
export function usedHooks(options: number): readonly number[] {
  return options === 4 ? [0, 1, 2, 3] : options === 3 ? [0, 1, 2] : options === 2 ? [1, 2] : [];
}

/** Whether hook spot `hook` carries an answer in `q`: a choice with an option there. A resting angler's spot does not. */
export function spotUsed(q: QuestionMsg | null, hook: number): boolean {
  return q?.kind === 'choice' && typeof q.options?.[hook] === 'string';
}

// ---- The guard ----

type Check = (v: unknown) => boolean;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str: Check = v => typeof v === 'string';
const bool: Check = v => typeof v === 'boolean';
const num: Check = v => typeof v === 'number' && Number.isFinite(v);
const int: Check = v => Number.isSafeInteger(v);
const hookIndex: Check = v => int(v) && (v as number) >= 0 && (v as number) <= 3;
const nullOr = (c: Check): Check => v => v === null || c(v);
const arr = (c: Check): Check => v => Array.isArray(v) && v.every(c);
const oneOf = (...values: string[]): Check => v => typeof v === 'string' && values.includes(v);
/** An object with at least these fields; a field the server adds later is let through. */
const obj = (fields: Record<string, Check>): Check => v => isObject(v) && Object.entries(fields).every(([k, c]) => c(v[k]));
const tIs = (t: string): Check => v => v === t;

const point = obj({ x: num, y: num });

/** A choice's options: four places, a string at exactly the spots `usedHooks` gives for their number, null at the rest. */
const choiceOptions: Check = v => {
  if (!Array.isArray(v) || v.length !== HOOK_SPOTS || !v.every(nullOr(str))) return false;
  const at = v.flatMap((o, i) => (o === null ? [] : [i]));
  const used = usedHooks(at.length);
  return used.length > 0 && at.every((spot, k) => spot === used[k]);
};

const question: Check = v => isObject(v)
  && obj({ t: tIs('question'), n: int, of: int, kind: oneOf('choice', 'fill'), text: str, clockMs: int, asker: hookIndex, opensAt: int, rainbow: nullOr(str), slimed: arr(str) })(v)
  && (v['kind'] === 'choice' ? choiceOptions(v['options']) : v['options'] === undefined || arr(str)(v['options']));

const swim = obj({ t: tIs('swim'), player: str, from: point, to: point, at: int });
const count = obj({ t: tIs('count'), answered: int, of: int });
const clock = obj({ t: tIs('clock'), deadline: int, safe: bool });
const revealRow = obj({
  id: str, outcome: oneOf('right', 'wrong', 'none'), hook: v => v === undefined || nullOr(hookIndex)(v), gained: int, points: int,
  streak: int, place: int,
});
const reveal = obj({
  t: tIs('reveal'), n: int, right: v => hookIndex(v) || str(v), net: nullOr(oneOf('torn', 'pulled')),
  fastest: nullOr(str), players: arr(revealRow), nextAt: nullOr(int),
});
const brk = obj({ t: tIs('break'), until: int, rainbow: nullOr(str), slimed: arr(str), first: v => v === undefined || bool(v) });
const standing = obj({ id: str, points: int, streak: int, place: int });
/** A snapshot in a break carries the break; any other may leave it out. */
const snapshot: Check = v => obj({
  phase: oneOf('lobby', 'lead-in', 'question', 'reveal', 'break', 'paused', 'ended'), question: nullOr(question), swims: arr(swim),
  answered: bool, count: nullOr(count), clock: nullOr(clock), reveal: nullOr(reveal), until: nullOr(int), players: arr(standing),
})(v) && (isObject(v) && v['phase'] === 'break' ? brk(v['break']) : isObject(v) && (v['break'] === undefined || nullOr(brk)(v['break'])));

const CHECKS: Record<ServerMessage['t'], Check> = {
  joined: obj({
    t: tIs('joined'), you: str, host: str, hostPlays: bool, now: int,
    sea: obj({ width: num, height: num, speed: v => num(v) && (v as number) > 0, hooks: arr(point) }), looks: arr(str), snapshot,
  }),
  roster: obj({ t: tIs('roster'), players: arr(obj({ id: str, name: str, look: str, slot: int, connected: bool })) }),
  question,
  swim,
  locked: v => isObject(v) && v['t'] === 'locked' && (v['hook'] === undefined || hookIndex(v['hook'])),
  refused: obj({ t: tIs('refused'), reason: str }),
  count,
  clock,
  reveal,
  break: brk,
  paused: obj({ t: tIs('paused'), until: nullOr(int) }),
  resumed: obj({ t: tIs('resumed') }),
  ended: obj({ t: tIs('ended'), early: bool, ranking: arr(obj({ id: str, name: str, look: str, points: int, place: int })) }),
  pong: obj({ t: tIs('pong'), now: int }),
  choose: obj({ t: tIs('choose'), look: str }),
};

/**
 * The server message in a text frame, or null: not text, not JSON, an unknown `t` or a wrong shape. Never throws:
 * the server may gain a message before the browser does.
 */
export function parseServer(data: unknown): ServerMessage | null {
  if (typeof data !== 'string') return null;
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return null;
  }
  if (!isObject(value) || typeof value['t'] !== 'string' || !Object.prototype.hasOwnProperty.call(CHECKS, value['t'])) return null;
  return CHECKS[value['t'] as ServerMessage['t']](value) ? (value as unknown as ServerMessage) : null;
}

// ---- What the browser sends ----

/** A run of Kotlin's `Char.isWhitespace` on the JVM: `Character.isWhitespace` or `Character.isSpaceChar`. */
const KOTLIN_SPACES = /[\p{Zs}\p{Zl}\p{Zp}\t\n\v\f\r\x1C-\x1F]+/u;
/** The backend's `isBlankAnswer`: nothing but those spaces and Unicode format characters (category Cf). */
const BLANK = /^[\p{Zs}\p{Zl}\p{Zp}\t\n\v\f\r\x1C-\x1F\p{Cf}]*$/u;

/** What the server will make of a typed answer: `text` is what to send, `length` what the server counts. */
export interface MeasuredAnswer { kind: 'blank' | 'too-long' | 'ok'; text: string; length: number }

/**
 * A typed answer measured as the backend's `matchText` and `isBlankAnswer` (fisher/engine/NetRound.kt) do: NFC, every
 * run of Kotlin whitespace made one space, none at either end; then lower case in the root locale (`İ` becomes two
 * units) and counted in UTF-16 units against `SERVER.maxAnswerLength`. Blank when only spaces and format characters
 * are left. `text` keeps the case: the server lowers it itself.
 */
export function measureAnswer(typed: string): MeasuredAnswer {
  const text = typed.normalize('NFC').split(KOTLIN_SPACES).filter(part => part !== '').join(' ');
  const length = text.toLowerCase().length;
  const kind = BLANK.test(text) ? 'blank' : length > SERVER.maxAnswerLength ? 'too-long' : 'ok';
  return { kind, text, length };
}

/** The largest `hook` the server reads as an integer (Jackson's `canConvertToInt`). */
const MAX_INT = 2 ** 31 - 1;

/**
 * The text of `m` as one frame, or null when the server would close the connection for it (4008): the shape checks
 * of the backend's `LiveRooms.command`, a frame of at most `SERVER.maxFrameBytes` in UTF-8. Only the fields the
 * server reads go out. Stricter than the server in two places: a `look` id (and an `enter`'s `look`) is never blank, and a
 * tap never carries both a hook and a point.
 */
export function frameOf(m: BrowserMessage): string | null {
  const f = m as unknown as Record<string, unknown>;
  let clean: Record<string, unknown>;
  switch (m.t) {
    case 'auth':
      if (typeof f['token'] !== 'string') return null;
      if ((f['choose'] !== undefined && typeof f['choose'] !== 'boolean') || (f['check'] !== undefined && typeof f['check'] !== 'boolean')) return null;
      clean = { t: m.t, token: f['token'] };
      if (f['choose'] !== undefined) clean['choose'] = f['choose'];
      if (f['check'] !== undefined) clean['check'] = f['check'];
      break;
    case 'enter':
      if (typeof f['look'] !== 'string' || f['look'] === '') return null;
      clean = { t: m.t, look: f['look'] };
      break;
    case 'look':
      if (typeof f['id'] !== 'string' || f['id'] === '') return null;
      clean = { t: m.t, id: f['id'] };
      break;
    case 'mode':
      if (typeof f['plays'] !== 'boolean') return null;
      clean = { t: m.t, plays: f['plays'] };
      break;
    case 'answer':
      if (typeof f['text'] !== 'string') return null;
      clean = { t: m.t, text: f['text'] };
      break;
    case 'tap': {
      const target = tapShape(f);
      if (target === null) return null;
      clean = { t: m.t, ...target };
      break;
    }
    case 'start': case 'pause': case 'resume': case 'end': case 'ping':
      clean = { t: m.t };
      break;
    default:
      return null;
  }
  const text = JSON.stringify(clean);
  return new TextEncoder().encode(text).length <= SERVER.maxFrameBytes ? text : null;
}

/**
 * A tap target as the server takes it, rebuilt from its own fields only, or null: a hook alone, an integer; or a
 * point alone, `x` and `y` finite numbers. `hooks`, when given, also bounds the hook to the sea's hooks.
 */
export function tapShape(v: unknown, hooks?: number): TapTarget | null {
  if (typeof v !== 'object' || v === null) return null;
  const f = v as Record<string, unknown>;
  const { hook, x, y } = f;
  if (hook !== undefined) {
    if (x !== undefined || y !== undefined || typeof hook !== 'number' || !Number.isInteger(hook)) return null;
    if (hook < 0 || hook > MAX_INT || (hooks !== undefined && hook >= hooks)) return null;
    return { hook };
  }
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}
