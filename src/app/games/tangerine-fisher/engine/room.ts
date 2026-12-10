import { Swim, slotPoint } from './swim';
import {
  BreakMsg, ClockMsg, CountMsg, Phase, Point, QuestionMsg, RankRow, RevealMsg, RosterEntry, Sea, ServerMessage, SwimMsg, TapTarget, spotUsed,
  tapShape,
} from './wire';

/** Why a visit to a room is over. Only `unreachable` offers a retry. */
export type OverWhy =
  | 'left'            // the screen closed the connection
  | 'signed-out'      // the token could not be renewed, or a second 4001 in a row
  | 'other-tab'       // 4002: a newer connection of the same person took over
  | 'refused'         // 4004 before the game ended: not enrolled, room full, game already started, no room
  | 'room-closed'     // 4003 and the course has no open room any more
  | 'not-understood'  // 4008
  | 'unreachable'     // the first socket did not open within the wake window
  | 'ended';          // the game ended: the ranking stays

export type Status =
  | { kind: 'idle' }
  | { kind: 'connecting' }
  /** The first socket of the visit has not opened yet: the live server is waking. */
  | { kind: 'waking' }
  /** A socket is open and `auth` sent; no `joined` yet. */
  | { kind: 'signing-in' }
  | { kind: 'in-room' }
  /** Waiting before reconnect `attempt`, or checking the room after a 4003. */
  | { kind: 'reconnecting'; attempt: number }
  /** `reason` is the server's close reason, worded for people, when it gave one. */
  | { kind: 'over'; why: OverWhy; reason: string | null };

export interface Score { points: number; streak: number; place: number | null }

export interface Player extends RosterEntry, Score {}

/** Everything a screen draws, and nothing it does not. */
export interface RoomState {
  status: Status;
  /** Who I am, who hosts, and whether the host plays. All null or false before the first `joined`. */
  me: string | null;
  host: string | null;
  hostPlays: boolean;
  /** I am the host and do not play: I see every fish all the time. Everyone else is a player. */
  watching: boolean;
  sea: Sea | null;
  looks: readonly string[];
  /** The roster as sent, in slot order, with each person's points, streak and place. */
  players: readonly Player[];
  /** Points, streak and place by id, roster or not: a reveal or a ranking may name someone the roster does not. */
  scores: Readonly<Record<string, Score>>;
  phase: Phase | null;
  /**
   * The current question as sent: options in hook-spot order with null at an unused spot, `opensAt` when its clock
   * starts. Stays through its reveal.
   */
  question: QuestionMsg | null;
  /** The latest swim of every fish I may see, by player id. A fish with none sits at its slot (`slotPoint`). */
  swims: Readonly<Record<string, Swim>>;
  /** My latest tap this question, as I asked for it: the server's `swim` says where the fish really goes. */
  myTap: TapTarget | null;
  /** My answer to the current question is locked; `lockedHook` is its hook in a hook round, else null. */
  answered: boolean;
  lockedHook: number | null;
  count: Omit<CountMsg, 't'> | null;
  /** The net's clock: `deadline` is the server time it ends, `safe` that more than half are right. */
  clock: Omit<ClockMsg, 't'> | null;
  reveal: RevealMsg | null;
  /** The break while the phase is `break`, else null: when it ends, and the rainbow and the slime the next question carries. */
  break: Omit<BreakMsg, 't'> | null;
  /** A pause or a wait in effect; `until` is null while no end is known. */
  pause: { until: number | null } | null;
  ended: { early: boolean; ranking: readonly RankRow[] } | null;
  /**
   * The last refusal, for a toast; `seq` grows with each one. `of` is what the connection matched it to (the oldest
   * thing sent that the server had not read past, or a Start awaiting its outcome), null when it matched nothing.
   */
  refusal: { reason: string; seq: number; of: RefusedOf | null } | null;
}

/** What a refusal can be the answer to. */
export type RefusedOf = 'look' | 'mode' | 'start' | 'pause' | 'resume' | 'end' | 'answer';

/** What the connection tells the reducer besides server messages. */
export type LocalEvent = { t: '#status'; status: Status } | { t: '#tap'; target: TapTarget } | { t: '#refused'; reason: string; of: RefusedOf | null };

export type RoomEvent = ServerMessage | LocalEvent;

export function initialRoom(): RoomState {
  return {
    status: { kind: 'idle' }, me: null, host: null, hostPlays: false, watching: false, sea: null, looks: [],
    players: [], scores: {}, phase: null, question: null, swims: {}, myTap: null, answered: false, lockedHook: null,
    count: null, clock: null, reveal: null, break: null, pause: null, ended: null, refusal: null,
  };
}

/**
 * The room's next state after `event`, `now` being the server's time as the event is taken. Pure. Room messages
 * count only between a `joined` and the next status change: one that arrives before `joined` is ignored.
 */
export function reduce(s: RoomState, event: RoomEvent, now: number): RoomState {
  switch (event.t) {
    case '#status':
      return { ...s, status: event.status };
    case '#tap':
      return { ...s, myTap: event.target };
    case 'joined':
      return joined(s, event);
    case 'pong':
      return s;
  }
  if (s.status.kind !== 'in-room' || s.me === null) return s;
  switch (event.t) {
    case 'roster': {
      const hostPlays = event.players.some(p => p.id === s.host);
      return withPlayers({ ...s, hostPlays, watching: s.me === s.host && !hostPlays }, event.players);
    }
    case 'question':
      return question(s, event, now);
    case 'swim':
      if (hidden(s, event.player)) return s;
      return { ...s, swims: { ...s.swims, [event.player]: swimOf(event) } };
    case 'locked':
      return { ...s, answered: true, lockedHook: event.hook ?? null };
    case 'refused':
    case '#refused':
      return { ...s, refusal: { reason: event.reason, seq: (s.refusal?.seq ?? 0) + 1, of: event.t === '#refused' ? event.of : null } };
    case 'count':
      return { ...s, count: { answered: event.answered, of: event.of } };
    case 'clock':
      return { ...s, clock: { deadline: event.deadline, safe: event.safe } };
    case 'reveal': {
      if (s.question !== null && event.n < s.question.n) return s;
      const scores = { ...s.scores };
      for (const p of event.players) scores[p.id] = { points: p.points, streak: p.streak, place: p.place };
      return withPlayers({ ...s, phase: 'reveal', reveal: event, scores }, null);
    }
    case 'break':
      return breakOf(s, event, now);
    case 'paused':
      return { ...s, phase: 'paused', pause: { until: event.until }, break: null };
    case 'resumed':
      // What follows (a question, or a wait) sets the phase.
      return { ...s, pause: null };
    case 'ended': {
      const scores = { ...s.scores };
      for (const r of event.ranking) scores[r.id] = { points: r.points, streak: scores[r.id]?.streak ?? 0, place: r.place };
      return withPlayers({ ...s, phase: 'ended', pause: null, break: null, ended: { early: event.early, ranking: event.ranking }, scores }, null);
    }
  }
}

/** A `joined` replaces the room wholesale, at any phase. The roster follows it at once. */
function joined(s: RoomState, m: Extract<ServerMessage, { t: 'joined' }>): RoomState {
  const snap = m.snapshot;
  const watching = m.you === m.host && !m.hostPlays;
  const scores: Record<string, Score> = {};
  for (const p of snap.players) scores[p.id] = { points: p.points, streak: p.streak, place: p.place };
  const base: RoomState = {
    ...initialRoom(),
    status: { kind: 'in-room' },
    me: m.you,
    host: m.host,
    hostPlays: m.hostPlays,
    watching,
    sea: m.sea,
    looks: m.looks,
    scores,
    phase: snap.phase,
    question: snap.question,
    count: snap.count && { answered: snap.count.answered, of: snap.count.of },
    clock: snap.clock && { deadline: snap.clock.deadline, safe: snap.clock.safe },
    reveal: snap.reveal,
    break: snap.phase === 'break' && snap.break ? breakPart(snap.break) : null,
    pause: snap.phase === 'paused' ? { until: snap.until } : null,
    answered: snap.answered,
    // Kept, so a toast already shown is not shown again.
    refusal: s.refusal,
  };
  const swims: Record<string, Swim> = {};
  for (const w of snap.swims) if (!hidden(base, w.player)) swims[w.player] = swimOf(w);
  const mine = swims[m.you];
  const lockedHook = snap.answered && snap.question?.kind === 'choice' && mine ? hookAt(m.sea.hooks, mine.to) : null;
  return { ...base, swims, lockedHook };
}

/**
 * A new question ends the reveal and every trace of the last question. A `question` no newer than the one held
 * is a copy of one already taken (a snapshot followed by the same live message) and changes nothing. A hook
 * question puts every fish I may see back on its slot; a player sees only their own fish until it ends.
 */
function question(s: RoomState, m: QuestionMsg, now: number): RoomState {
  if (s.question !== null && m.n <= s.question.n) return s;
  const next: RoomState = {
    ...s, question: m, phase: now < m.opensAt ? 'lead-in' : 'question', reveal: null, count: null, clock: null,
    answered: false, lockedHook: null, myTap: null, pause: null, break: null,
  };
  if (m.kind !== 'choice') return next;
  const swims: Record<string, Swim> = {};
  for (const p of s.players) {
    if (hidden(next, p.id)) continue;
    const at = slotPoint(p.slot);
    swims[p.id] = { from: at, to: at, at: now };
  }
  return { ...next, swims };
}

/**
 * A break: open sea with every fish seen, each put back on its slot as it starts. A copy of the break held (a snapshot
 * followed by the same live message) changes nothing, so a swim made since stays.
 */
function breakOf(s: RoomState, m: BreakMsg, now: number): RoomState {
  if (s.phase === 'break' && s.break?.until === m.until) return s;
  const swims: Record<string, Swim> = {};
  for (const p of s.players) {
    const at = slotPoint(p.slot);
    swims[p.id] = { from: at, to: at, at: now };
  }
  return { ...s, phase: 'break', break: breakPart(m), swims, myTap: null, pause: null };
}

function breakPart(m: BreakMsg): Omit<BreakMsg, 't'> {
  return { until: m.until, rainbow: m.rainbow, slimed: m.slimed };
}

/** While a hook question is open, lead-in included, a player may see no fish but their own. */
function hidden(s: RoomState, player: string): boolean {
  return !s.watching && player !== s.me && hookQuestionOpen(s);
}

export function hookQuestionOpen(s: RoomState): boolean {
  return s.question?.kind === 'choice' && (s.phase === 'lead-in' || s.phase === 'question');
}

/**
 * The phase at server time `now`: a question's lead-in becomes the question once its clock starts, with no
 * message to say so. A break stays a break past its `until` until the message after it (`paused`, or the question).
 */
export function phaseAt(s: RoomState, now: number): Phase | null {
  if (s.phase === 'lead-in' && s.question !== null && now >= s.question.opensAt) return 'question';
  return s.phase;
}

/**
 * Whether the server would take a tap from me at server time `now`: a well-formed target (`tapShape`, a hook within
 * the sea's hooks). A point in the lobby, a break, a lead-in and an open question of either kind; a hook only in an
 * open hook question, and only at a spot it uses (the server drops the rest). A hook question is open from its
 * clock's start until its time is up or my answer is locked, for a point too: a fish that bit stays on its hook.
 * Nothing in a reveal or a pause.
 */
export function canTap(s: RoomState, now: number, target: TapTarget): boolean {
  if (s.status.kind !== 'in-room' || s.watching || s.me === null) return false;
  const shape = tapShape(target, s.sea?.hooks.length ?? 0);
  if (shape === null) return false;
  const hook = 'hook' in shape;
  const phase = phaseAt(s, now);
  if (phase === 'lobby' || phase === 'break' || phase === 'lead-in') return !hook;
  const q = s.question;
  if (q === null || phase !== 'question') return false;
  if (q.kind === 'fill') return !hook;
  if ('hook' in shape && !spotUsed(q, shape.hook)) return false;
  return !s.answered && now >= q.opensAt && now < q.opensAt + q.clockMs;
}

function withPlayers(s: RoomState, roster: readonly RosterEntry[] | null): RoomState {
  const rows: readonly RosterEntry[] = roster ?? s.players;
  const players = rows.map(r => ({
    id: r.id, name: r.name, look: r.look, slot: r.slot, connected: r.connected,
    ...(s.scores[r.id] ?? { points: 0, streak: 0, place: null }),
  }));
  return { ...s, players };
}

function swimOf(m: SwimMsg): Swim {
  return { from: m.from, to: m.to, at: m.at };
}

function hookAt(hooks: readonly Point[], p: Point): number | null {
  const i = hooks.findIndex(h => h.x === p.x && h.y === p.y);
  return i < 0 ? null : i;
}
