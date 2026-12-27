import { FisherRoom } from '../../shared/models';
import { TokenResult } from './engine/connection';
import { SocketFactory, SocketLike } from './engine/socket';
import { slotPoint } from './engine/swim';
import {
  BreakMsg, BrowserMessage, JoinedMsg, Point, QuestionMsg, RevealMsg, RevealRow, RosterEntry, ServerMessage, Snapshot, Standing, SwimMsg,
} from './engine/wire';
import { C } from './constants';
import { VisitDeps } from './visit';

/**
 * `?demo=rounds&moment=<name>`: a scripted game played through a fake socket in the page, so the round screens can be
 * looked at with no server at all. The host makes no call in this mode; the visit's socket is this script, which
 * answers `auth` with a `joined` whose snapshot lands in the moment, then sends what follows at set times, and marks
 * `document.documentElement.dataset['fisherDemo']` `ready` when the moment is worth a picture. For
 * `scripts/fisher-rounds.mjs`, and for nothing a person uses.
 */

export const DEMO_MOMENTS = [
  'hook-lead', 'hook-play', 'hook-host', 'hook-reveal', 'hook-next', 'net-play', 'net-torn', 'net-pulled', 'pause', 'ranking',
  // step 16: the host and the edges (the capture script presses buttons, turns the phone or asks for less motion)
  'host-plays', 'host-paused', 'host-pausing', 'end-confirm', 'reconnecting', 'other-tab', 'room-closed', 'refused',
  'not-understood', 'signed-out', 'unreachable', 'sideways', 'early-end', 'reduced-reveal',
  // step 15's review: an answer on its way and taken, the question over a keyboard, long answers at the end hooks
  'net-sending', 'net-sent', 'net-keyboard', 'hook-long', 'class-of-30',
  // round 8: the break after a reveal (the jellyfish letting their fish go, every fish swimming), fish swimming in a typed question,
  // and the menu the gear opens (the capture script presses the gear), for a host and a player, a class of 30 and of 3
  'break', 'net-swim', 'menu-host-30', 'menu-player-30', 'menu-host-3', 'menu-player-3',
  // a reconnect inside a break: the server's snapshot holds no question and no reveal
  'menu-break-rejoin',
  // the start countdown: big letters in the middle of the sea, each fish where it swam in the lobby
  'start-count',
  // two and three answers: the outer two anglers rest, or the last one; a resting angler may still ask
  'hook-two-lead', 'hook-two-play', 'hook-two-reveal', 'hook-three-play', 'hook-three-host', 'hook-three-reveal',
  // a newcomer of a running game: the fish screen (`choose`), then the round's line for one who is not a member of the open question
  'late-pick', 'late-watch',
  // the reader's fish has bitten: the tag locked, to set beside `hook-play`'s aimed one
  'hook-locked',
  // a class of 30 in which nobody answered: the jellyfish take everyone
  'hook-nobody',
] as const;
export type DemoMoment = typeof DEMO_MOMENTS[number];

/** The moment the address asks for, or null when it is not a demo. */
export function demoMoment(search: string): DemoMoment | null {
  const q = new URLSearchParams(search);
  if (q.get('demo') !== 'rounds') return null;
  const m = q.get('moment') ?? 'hook-play';
  return (DEMO_MOMENTS as readonly string[]).includes(m) ? (m as DemoMoment) : 'hook-play';
}

/**
 * Sets the ready mark `ms` from now and `C.ui.fadeMs` more: what came or went on the screen by `ms` has finished its
 * fade (`scenes/fade.ts`), so a picture shows every widget at full strength.
 */
function markReady(ms: number): void {
  setTimeout(() => { document.documentElement.dataset['fisherDemo'] = 'ready'; }, ms + C.ui.fadeMs);
}

const ME = 'usr_lan';
const HOST = 'usr_teacher';

export const DEMO_ROOM: FisherRoom = {
  id: 'fgm_demo', quizId: 'fqz_demo', quizTitle: 'Địa lý Việt Nam', hostId: HOST, hostName: 'Cô Mai', state: 'RUNNING', openedAt: 0, liveUrl: 'demo://rounds',
};

/** Whether the moment is seen by the host (watching, or playing in `host-plays`). */
export function demoIsHost(m: DemoMoment): boolean {
  return m === 'hook-host' || m === 'hook-three-host' || m === 'host-plays' || m === 'host-paused' || m === 'host-pausing' || m === 'end-confirm' || m === 'class-of-30'
    || m === 'menu-host-30' || m === 'menu-host-3';
}

/** What the demo's `liveToken` gives: `signed-out` for that moment, a token for the rest. */
export function demoToken(m: DemoMoment): TokenResult {
  if (m !== 'signed-out') return { kind: 'token', token: 'demo' };
  // no socket is ever made, so the mark is set here
  markReady(1200);
  return { kind: 'signed-out' };
}

/** What the demo's host writes to `data.room` when a visit asks it to read the room again: none once it was closed. */
export function demoRoomAfterCheck(m: DemoMoment): FisherRoom | null {
  return m === 'room-closed' ? null : DEMO_ROOM;
}

export function demoUser(m: DemoMoment): { id: string; name: string } {
  return demoIsHost(m) ? { id: HOST, name: 'Cô Mai' } : { id: ME, name: 'Lan' };
}

const NAMES = ['Minh', 'Ánh', 'Huy', 'Lan', 'Ngọc', 'Bảo', 'Thảo', 'Khoa', 'Vy', 'Tú', 'Phúc', 'An'];
const LOOKS = ['tangerine', 'clown', 'puffer', 'angel', 'tang', 'betta', 'koi', 'guppy'];
const SLOTS = [0, 1, 2, 13, 4, 5, 6, 7, 11, 12, 14, 16];
const STREAKS = [5, 2, 0, 3, 1, 0, 10, 0, 1, 0, 4, 0];
const POINTS = [2900, 1850, 640, 2150, 1200, 0, 3720, 410, 980, 0, 2480, 760];

function idOf(i: number): string {
  return `usr_${NAMES[i].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()}`;
}

const ROSTER: RosterEntry[] = NAMES.map((name, i) => ({ id: idOf(i), name, look: LOOKS[(i * 3) % 8], slot: SLOTS[i], connected: i !== 7 }));
/** The roster of `host-plays`: the teacher plays too. */
const WITH_HOST: RosterEntry[] = [...ROSTER, { id: HOST, name: 'Cô Mai', look: 'koi', slot: 9, connected: true }];
/** The menu's class of 30: the twelve, then eighteen more on the slots left; and a class of 3 with Lan in it. */
const MORE = ['Hà', 'Long', 'Mai', 'Nam', 'Quân', 'Sơn', 'Trang', 'Uyên', 'Việt', 'Xuân', 'Yến', 'Đức', 'Hải', 'Hương', 'Kiên', 'Linh', 'Nhi', 'Tâm'];
const FREE_SLOTS = Array.from({ length: 30 }, (_, i) => i).filter(i => !SLOTS.includes(i));
const CLASS_30: RosterEntry[] = [...ROSTER, ...MORE.map((name, k) => ({ id: `usr_more${k + 1}`, name, look: LOOKS[(k * 5 + 1) % 8], slot: FREE_SLOTS[k], connected: true }))];
const CLASS_3: RosterEntry[] = [ROSTER[0], ROSTER[3], ROSTER[6]];

/** The class's standings after four questions: Lan 17th of 30 (2nd of 3), and a tie for 3rd. */
function placed(people: RosterEntry[]): Standing[] {
  const lan = ROSTER[3].id;
  const order = people.filter(p => p.id !== lan);
  order.splice(Math.min(16, people.length - 2), 0, people.find(p => p.id === lan)!);
  return order.map((p, k) => {
    const tie = k === 3 && people.length > 4 ? 1 : 0;
    return { id: p.id, points: 4100 - (k - tie) * 120, streak: k % 4, place: k + 1 - tie };
  });
}

const HOOKS: Point[] = [{ x: 260, y: 330 }, { x: 620, y: 330 }, { x: 980, y: 330 }, { x: 1340, y: 330 }];

function standings(streaks = STREAKS, points = POINTS): Standing[] {
  const order = ROSTER.map((r, i) => ({ id: r.id, points: points[i], streak: streaks[i] })).sort((a, b) => b.points - a.points);
  return order.map((o, i) => ({ ...o, place: i + 1 }));
}

const HOOK_Q = (n: number, opensAt: number, part: Partial<QuestionMsg> = {}): QuestionMsg => ({
  t: 'question', n, of: 10, kind: 'choice',
  text: 'Sông nào dài nhất chảy qua lãnh thổ Việt Nam, bồi đắp nên vùng đồng bằng lớn nhất cả nước?',
  options: ['Sông Hồng', 'Sông Đà', 'Sông Mê Kông (Cửu Long)', 'Sông Đồng Nai'],
  clockMs: 20_000, asker: (n - 1) % 4, opensAt, rainbow: idOf(6), slimed: [idOf(2)], ...part,
});

/** Two answers on the middle spots, as the server sends them: the outer anglers rest. */
const TWO = { text: 'Vịnh Hạ Long được UNESCO công nhận là Di sản Thiên nhiên Thế giới.', options: [null, 'Sai', 'Đúng', null] };
/** Three answers on the first three spots: the fourth angler rests. */
const THREE = { text: 'Việt Nam có bao nhiêu thành phố trực thuộc trung ương?', options: ['6', '4', '5', null] };

const NET_Q = (n: number, opensAt: number): QuestionMsg => ({
  t: 'question', n, of: 10, kind: 'fill', text: 'Thủ đô của Việt Nam là ____ .', clockMs: 20_000, asker: 3, opensAt,
  rainbow: idOf(6), slimed: [],
});

function swimTo(i: number, hook: number, at: number, k = 1): SwimMsg {
  const from = slotPoint(ROSTER[i].slot);
  const to = HOOKS[hook];
  return { t: 'swim', player: ROSTER[i].id, from, to: { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }, at };
}

/** Where the fish swam before a question: away from their slots, here and there; the server says these swims again at the break and the open. */
const AWAY = (t0: number): SwimMsg[] => ([
  [0, { x: 330, y: 520 }], [1, { x: 700, y: 640 }], [3, { x: 480, y: 780 }], [4, { x: 1180, y: 430 }], [6, { x: 960, y: 560 }], [8, { x: 1380, y: 720 }], [11, { x: 1500, y: 560 }],
] as [number, Point][]).map(([i, to]) => swimFrom(i, to, t0 - 6000));

/** Which hook each of the twelve bit: hook 2 is right; Lan (3) right; Huy (2) and Tú (9) no answer; the rest spread. */
const BIT4 = [2, 0, null, 2, 1, 3, 2, 0, 2, null, 2, 1];
/** The same with two answers on spots 1 and 2, and with three on spots 0 to 2. */
const BIT2 = [2, 1, null, 2, 1, 1, 2, 1, 2, null, 2, 1];
const BIT3 = [2, 0, null, 2, 1, 0, 2, 0, 2, null, 2, 1];

/**
 * Where the server puts each fish that bit, by player, for BIT4, BIT2 and BIT3: in rows of 3 under its hook, 76 apart, the
 * first row 70 under the hook's point and the next 58 lower, the longer streak first. Null for a fish that bit none.
 */
const P = (x: number, y: number): Point => ({ x, y });
const PLACE4 = [P(980, 400), P(222, 400), null, P(942, 458), P(582, 400), P(1340, 400), P(904, 400), P(298, 400), P(1018, 458), null, P(1056, 400), P(658, 400)];
const PLACE2 = [P(980, 400), P(544, 400), null, P(942, 458), P(620, 400), P(582, 458), P(904, 400), P(658, 458), P(1018, 458), null, P(1056, 400), P(696, 400)];
const PLACE3 = [P(980, 400), P(184, 400), null, P(942, 458), P(582, 400), P(260, 400), P(904, 400), P(336, 400), P(1018, 458), null, P(1056, 400), P(658, 400)];

/**
 * The swims the server sends to everyone right after a hook result at `at`, one per player: each fish that bit from its hook
 * to its place, the others standing still on their slots (none of them swam in these moments).
 */
function resultSwims(bit: (number | null)[], places: (Point | null)[], at: number): SwimMsg[] {
  return ROSTER.map((r, i) => {
    const hook = bit[i];
    const place = places[i];
    return hook !== null && place
      ? { t: 'swim', player: r.id, from: HOOKS[hook], to: place, at }
      : { t: 'swim', player: r.id, from: slotPoint(r.slot), to: slotPoint(r.slot), at };
  });
}

/** A hook round's reveal: who bit which hook, what they gained and where they stand. */
function hookReveal(n: number, nextAt: number | null, bit = BIT4): RevealMsg {
  const rows: RevealRow[] = ROSTER.map((r, i) => {
    const hook = bit[i];
    const outcome: RevealRow['outcome'] = hook === null ? 'none' : hook === 2 ? 'right' : 'wrong';
    const gained = outcome === 'right' ? [0, 0, 0, 870, 0, 0, 940, 0, 610, 0, 720, 0][i] : 0;
    return { id: r.id, outcome, hook, gained, points: POINTS[i] + gained, streak: outcome === 'right' ? STREAKS[i] + 1 : 0, place: 0 };
  });
  [...rows].sort((a, b) => b.points - a.points).forEach((r, k) => { r.place = k + 1; });
  return { t: 'reveal', n, right: 2, net: null, fastest: idOf(6), players: rows, nextAt };
}

function netReveal(n: number, net: 'torn' | 'pulled', nextAt: number): RevealMsg {
  const right = net === 'torn' ? [1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 0] : [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0];
  const rows: RevealRow[] = ROSTER.map((r, i) => {
    const ok = right[i] === 1;
    const gained = ok ? 600 + ((i * 97) % 380) : 0;
    const streak = net === 'pulled' ? 0 : ok ? STREAKS[i] + 1 : 0;
    return { id: r.id, outcome: ok ? 'right' : i % 4 === 2 ? 'none' : 'wrong', hook: null, gained, points: POINTS[i] + gained, streak, place: 0 };
  });
  [...rows].sort((a, b) => b.points - a.points).forEach((r, k) => { r.place = k + 1; });
  return { t: 'reveal', n, right: 'Hà Nội', net, fastest: idOf(6), players: rows, nextAt };
}

/** Player `i` swims from its slot to `to` from `at`. */
function swimFrom(i: number, to: Point, at: number): SwimMsg {
  return { t: 'swim', player: ROSTER[i].id, from: slotPoint(ROSTER[i].slot), to, at };
}

function afterReveal(r: RevealMsg): Standing[] {
  return r.players.map(p => ({ id: p.id, points: p.points, streak: p.streak, place: p.place }));
}

interface Script {
  you: string;
  hostPlays: boolean;
  snapshot: Snapshot;
  /** Messages after `joined` and the roster, at ms after the join. */
  later: { ms: number; m: ServerMessage | { close: number; reason?: string } }[];
  readyMs: number;
  roster?: RosterEntry[];
  /** The server closes the socket at `auth` instead of answering it. */
  refuse?: { code: number; reason: string };
  /** The server takes an answer (`locked`) a moment after it comes; otherwise an answer gets no word. */
  locks?: boolean;
  /** The server asks this newcomer to pick a fish (`choose` with this look) and joins them at their `enter`. */
  choose?: string;
}

function script(m: DemoMoment, t0: number): Script {
  const base = { you: ME, hostPlays: false };
  const snap = (part: Partial<Snapshot>): Snapshot => ({
    phase: 'question', question: null, swims: [], answered: false, count: null, clock: null, reveal: null, until: null, players: standings(), ...part,
  });
  switch (m) {
    case 'hook-lead':
      // the break before it: each fish where it swam stays there into the lead-in, nobody lined up
      return {
        ...base,
        snapshot: snap({ phase: 'break', break: { t: 'break', until: t0 + 200, rainbow: idOf(6), slimed: [idOf(2)] }, swims: AWAY(t0) }),
        later: [{ ms: 100, m: HOOK_Q(2, t0 + 4500) }, { ms: 110, m: AWAY(t0).find(m => m.player === ME)! }],
        readyMs: 1600,
      };
    case 'hook-play': {
      const q = HOOK_Q(2, t0 - 4000, { slimed: [] });
      return {
        ...base,
        snapshot: snap({ phase: 'break', break: { t: 'break', until: t0 + 200, rainbow: idOf(6), slimed: [] }, swims: AWAY(t0) }),
        later: [
          { ms: 100, m: q }, { ms: 110, m: AWAY(t0).find(m => m.player === ME)! }, { ms: 150, m: { t: 'count', answered: 5, of: 12 } }, { ms: 900, m: swimTo(3, 0, t0 + 900) },
          { ms: 1000, m: { t: 'count', answered: 6, of: 12 } },
        ],
        readyMs: 1350,
      };
    }
    case 'hook-host': {
      const q = HOOK_Q(2, t0 - 6000, { slimed: [] });
      const plan: [number, number, number, number][] = [[0, 2, -2600, 1], [1, 0, -900, 1], [2, 1, -300, 0.6], [3, 2, -1500, 1], [4, 1, -700, 1], [6, 2, -3000, 1], [8, 3, -400, 0.7], [10, 2, -2000, 1], [11, 1, -600, 1]];
      return {
        you: HOST, hostPlays: false,
        snapshot: snap({ question: q, swims: plan.map(([i, h, at, k]) => swimTo(i, h, t0 + at, k)), count: { t: 'count', answered: 7, of: 12 } }),
        later: [], readyMs: 1200,
      };
    }
    case 'hook-reveal': {
      const q = HOOK_Q(2, t0 - 22_000);
      const r = hookReveal(2, t0 + 5000);
      return {
        ...base,
        snapshot: snap({ phase: 'reveal', question: q, reveal: r, answered: true, swims: resultSwims(BIT4, PLACE4, t0 - 2000), players: afterReveal(r) }),
        later: [], readyMs: 2900,
      };
    }
    case 'hook-next': {
      const r = hookReveal(2, t0 + 600);
      // The next lead-in: each fish where the result left it, the caught ones inked, the fastest in the rainbow; the
      // server says my swim again at the open.
      const q3 = HOOK_Q(3, t0 + 6000, { text: 'Đỉnh núi nào cao nhất Việt Nam?', options: ['Fansipan', 'Pu Si Lung', 'Bạch Mã', 'Langbiang'], rainbow: idOf(6), slimed: [idOf(2), idOf(9)] });
      const placed = resultSwims(BIT4, PLACE4, t0 - 4400);
      return {
        ...base,
        snapshot: snap({ phase: 'reveal', question: HOOK_Q(2, t0 - 22_000), reveal: r, answered: true, swims: placed, players: afterReveal(r) }),
        later: [{ ms: 600, m: q3 }, { ms: 610, m: placed[3] }], readyMs: 3200,
      };
    }
    case 'break': {
      // The question's clock runs out and its reveal comes, its jellyfish with it, and right after it the server's swims: each
      // fish that bit from its hook to its own place under it. Then the break: each jellyfish lets its fish go, the server
      // says every swim again as it stands, three swim away, and the ranking board slides from the old order to the new
      // (a hold, then the slide).
      const r = hookReveal(2, t0 + 2600);
      const brk: BreakMsg = { t: 'break', until: t0 + 2600 + 10_000, rainbow: idOf(6), slimed: [idOf(2), idOf(9)] };
      const placed = resultSwims(BIT4, PLACE4, t0 + 300);
      const swims: [number, Point, number][] = [[0, { x: 420, y: 330 }, 2700], [4, { x: 1180, y: 380 }, 2800], [11, { x: 1420, y: 640 }, 2850]];
      return {
        ...base,
        snapshot: snap({ question: HOOK_Q(2, t0 - 19_000), answered: true, swims: [swimTo(3, 2, t0 - 15_000)] }),
        later: [
          { ms: 300, m: r }, ...placed.map(m => ({ ms: 300, m })), { ms: 2600, m: brk }, ...placed.map(m => ({ ms: 2610, m })),
          ...swims.map(([i, to, ms]) => ({ ms, m: { ...swimFrom(i, to, t0 + ms), from: PLACE4[i]! } })),
        ],
        readyMs: 5000,
      };
    }
    case 'net-swim': {
      // a typed question with fish away from their slots, inside the net
      const s = script('net-play', t0);
      const swims: [number, Point, number][] = [[0, { x: 300, y: 520 }, -3000], [1, { x: 760, y: 820 }, -2500], [3, { x: 560, y: 640 }, -1500], [6, { x: 1100, y: 500 }, -2000], [10, { x: 1350, y: 800 }, -1200], [4, { x: 900, y: 300 }, -900]];
      return { ...s, snapshot: { ...s.snapshot, swims: swims.map(([i, to, ms]) => swimFrom(i, to, t0 + ms)) } };
    }
    case 'menu-host-30':
    case 'menu-player-30':
    case 'menu-host-3':
    case 'menu-player-3': {
      // the fifth question's clock running behind the menu
      const people = m.endsWith('-30') ? CLASS_30 : CLASS_3;
      const q = HOOK_Q(5, t0 - 6000, { slimed: [] });
      return {
        you: demoIsHost(m) ? HOST : ME, hostPlays: false, roster: people,
        snapshot: snap({ question: q, players: placed(people), count: { t: 'count', answered: Math.floor(people.length / 3), of: people.length } }),
        later: [], readyMs: 1200,
      };
    }
    case 'hook-nobody': {
      const players = placed(CLASS_30);
      const none = players.map(p => ({ id: p.id, outcome: 'none' as const, hook: null, gained: 0, points: p.points, streak: 0, place: p.place }));
      return {
        ...base, roster: CLASS_30,
        snapshot: snap({ phase: 'reveal', question: HOOK_Q(2, t0 - 22_000), reveal: { t: 'reveal', n: 2, right: 2, net: null, fastest: null, players: none, nextAt: t0 + 6000 }, players }),
        later: [], readyMs: 3600,
      };
    }
    case 'start-count': {
      // the game just started: the countdown's "3" over a sea where the fish stand as they swam in the lobby
      const brk: BreakMsg = { t: 'break', until: t0 + 4000, rainbow: null, slimed: [], first: true };
      return { ...base, snapshot: snap({ phase: 'break', question: null, break: brk, swims: AWAY(t0) }), later: [], readyMs: 700 };
    }
    case 'menu-break-rejoin': {
      const brk: BreakMsg = { t: 'break', until: t0 + 4000, rainbow: idOf(6), slimed: [idOf(2)] };
      return {
        ...base,
        snapshot: snap({ phase: 'break', question: null, break: brk, players: placed(ROSTER), swims: [swimFrom(1, { x: 760, y: 420 }, t0 - 1500), swimFrom(6, { x: 1000, y: 520 }, t0 - 1000)] }),
        later: [], readyMs: 900,
      };
    }
    case 'net-play': {
      const q = NET_Q(4, t0 - 7000);
      return {
        ...base,
        snapshot: snap({ question: q, count: { t: 'count', answered: 4, of: 12 }, clock: { t: 'clock', deadline: t0 + 14_000, safe: false } }),
        later: [{ ms: 700, m: { t: 'clock', deadline: t0 + 15_000, safe: false } }, { ms: 750, m: { t: 'count', answered: 5, of: 12 } }],
        readyMs: 1500,
      };
    }
    case 'net-torn':
    case 'net-pulled': {
      const q = NET_Q(4, t0 - 21_000);
      const r = netReveal(4, m === 'net-torn' ? 'torn' : 'pulled', t0 + 5000);
      return { ...base, snapshot: snap({ phase: 'reveal', question: q, reveal: r, answered: true, players: afterReveal(r), swims: AWAY(t0) }), later: [], readyMs: 2300 };
    }
    case 'pause': {
      const r = hookReveal(5, null);
      return { ...base, snapshot: snap({ phase: 'paused', question: HOOK_Q(5, t0 - 60_000), reveal: r, until: t0 + 272_000, swims: resultSwims(BIT4, PLACE4, t0 - 40_000), players: afterReveal(r) }), later: [], readyMs: 900 };
    }
    case 'host-plays': {
      const q = NET_Q(4, t0 - 7000);
      const players = [...standings(), { id: HOST, points: 1500, streak: 1, place: 7 }];
      return {
        you: HOST, hostPlays: true, roster: WITH_HOST,
        snapshot: snap({ question: q, players, count: { t: 'count', answered: 4, of: 13 }, clock: { t: 'clock', deadline: t0 + 14_000, safe: false } }),
        later: [], readyMs: 1500,
      };
    }
    case 'host-paused': {
      const r = hookReveal(5, null);
      return { you: HOST, hostPlays: false, snapshot: snap({ phase: 'paused', question: HOOK_Q(5, t0 - 60_000), reveal: r, until: t0 + 272_000, swims: resultSwims(BIT4, PLACE4, t0 - 40_000), players: afterReveal(r) }), later: [], readyMs: 900 };
    }
    case 'host-pausing':
    case 'end-confirm':
      return { ...script('hook-host', t0), readyMs: 1200 };
    case 'class-of-30': {
      // the widest count a room allows, on the host's narrowed strip
      const s = script('hook-host', t0);
      return { ...s, snapshot: { ...s.snapshot, count: { t: 'count', answered: 28, of: 30 } } };
    }
    case 'reconnecting':
      // the socket drops; every later one hangs (`demoSocket`), so the visit stays reconnecting
      return { ...script('hook-play', t0), later: [{ ms: 500, m: { close: 1006 } }], readyMs: 1500 };
    case 'other-tab':
      return { ...script('hook-play', t0), later: [{ ms: 500, m: { close: 4002 } }], readyMs: 1300 };
    case 'room-closed':
      // closed over REST from another tab: a 4003, then the host reads no room
      return { ...script('net-play', t0), later: [{ ms: 500, m: { close: 4003, reason: 'The host closed the room.' } }], readyMs: 1500 };
    case 'refused':
      return { ...script('hook-play', t0), refuse: { code: 4004, reason: 'The room is full: 30 players are in it.' }, readyMs: 1200 };
    case 'not-understood':
      return { ...script('hook-play', t0), refuse: { code: 4008, reason: '' }, readyMs: 1200 };
    case 'signed-out':
      return { ...script('hook-play', t0), readyMs: 1200 };
    case 'unreachable':
      // no socket ever opens: the lobby gives up after the wake window
      return { ...script('hook-play', t0), readyMs: 42_000 };
    case 'sideways':
      return script('hook-play', t0);
    case 'early-end': {
      const s = script('net-play', t0);
      const ranking = standings().map(row => {
        const r = ROSTER.find(x => x.id === row.id)!;
        return { id: row.id, name: r.name, look: r.look, points: row.points, place: row.place };
      });
      return { ...s, later: [{ ms: 700, m: { t: 'ended', early: true, ranking } }, { ms: 900, m: { close: 4004 } }], readyMs: 1700 };
    }
    case 'reduced-reveal':
      return script('hook-reveal', t0);
    case 'net-sending':
    case 'net-keyboard':
      return script('net-play', t0);
    case 'net-sent':
      return { ...script('net-play', t0), locks: true };
    case 'hook-two-lead':
      // the grandfather asks, though he rests in this question
      return { ...base, snapshot: snap({ phase: 'lead-in', question: HOOK_Q(6, t0 + 4500, { ...TWO, asker: 0 }) }), later: [], readyMs: 1600 };
    case 'hook-two-play': {
      const q = HOOK_Q(4, t0 - 4000, { ...TWO, slimed: [] });
      return {
        ...base,
        snapshot: snap({ question: q, count: { t: 'count', answered: 5, of: 12 } }),
        later: [{ ms: 900, m: swimTo(3, 1, t0 + 900) }, { ms: 1000, m: { t: 'count', answered: 6, of: 12 } }],
        readyMs: 1350,
      };
    }
    case 'hook-two-reveal': {
      const q = HOOK_Q(6, t0 - 22_000, TWO);
      const r = hookReveal(6, t0 + 5000, BIT2);
      return {
        ...base,
        snapshot: snap({ phase: 'reveal', question: q, reveal: r, answered: true, swims: resultSwims(BIT2, PLACE2, t0 - 2000), players: afterReveal(r) }),
        later: [], readyMs: 2900,
      };
    }
    case 'hook-three-play': {
      // the granddaughter rests and asks
      const q = HOOK_Q(4, t0 - 4000, { ...THREE, slimed: [] });
      return {
        ...base,
        snapshot: snap({ question: q, count: { t: 'count', answered: 5, of: 12 } }),
        later: [{ ms: 900, m: swimTo(3, 0, t0 + 900) }, { ms: 1000, m: { t: 'count', answered: 6, of: 12 } }],
        readyMs: 1350,
      };
    }
    case 'hook-three-host': {
      const q = HOOK_Q(4, t0 - 6000, { ...THREE, slimed: [] });
      const plan: [number, number, number, number][] = [[0, 2, -2600, 1], [1, 0, -900, 1], [2, 1, -300, 0.6], [3, 2, -1500, 1], [4, 1, -700, 1], [6, 2, -3000, 1], [8, 0, -400, 0.7], [10, 2, -2000, 1], [11, 1, -600, 1]];
      return {
        you: HOST, hostPlays: false,
        snapshot: snap({ question: q, swims: plan.map(([i, h, at, k]) => swimTo(i, h, t0 + at, k)), count: { t: 'count', answered: 7, of: 12 } }),
        later: [], readyMs: 1200,
      };
    }
    case 'hook-three-reveal': {
      const q = HOOK_Q(4, t0 - 22_000, THREE);
      const r = hookReveal(4, t0 + 5000, BIT3);
      return {
        ...base,
        snapshot: snap({ phase: 'reveal', question: q, reveal: r, answered: true, swims: resultSwims(BIT3, PLACE3, t0 - 2000), players: afterReveal(r) }),
        later: [], readyMs: 2900,
      };
    }
    case 'hook-locked': {
      const q = HOOK_Q(2, t0 - 4000, { slimed: [] });
      return { ...base, snapshot: snap({ question: q, answered: true, swims: [swimTo(3, 0, t0 - 3500)], count: { t: 'count', answered: 6, of: 12 } }), later: [], readyMs: 1350 };
    }
    case 'hook-long': {
      const long = 'Sông Mê Kông, còn gọi là sông Cửu Long, chảy qua sáu quốc gia từ cao nguyên Tây Tạng tới biển Đông và bồi đắp nên vùng đồng bằng rộng lớn nhất cả nước ta';
      const q = HOOK_Q(2, t0 - 4000, { slimed: [], options: [long, 'Sông Đà', 'Sông Hồng', 'W'.repeat(200)] });
      return { ...base, snapshot: snap({ question: q, count: { t: 'count', answered: 5, of: 12 } }), later: [], readyMs: 1350 };
    }
    case 'late-pick':
      return { ...script('late-watch', t0), choose: 'koi', readyMs: 900 };
    case 'late-watch': {
      // a newcomer in a hook question's clock: not a member of it, with no points yet
      const q: QuestionMsg = { ...HOOK_Q(2, t0 - 4000, { slimed: [] }), member: false };
      const players = standings().map(p => (p.id === ME ? { ...p, points: 0, streak: 0, place: standings().length } : p));
      return { ...base, snapshot: snap({ question: q, players, count: { t: 'count', answered: 5, of: 12 } }), later: [], readyMs: 1350 };
    }
    case 'ranking': {
      // a tie for first: the same points, both 1st, two golds
      const ranking = standings().map((s, k) => {
        const r = ROSTER.find(x => x.id === s.id)!;
        return { id: s.id, name: r.name, look: r.look, points: (k === 1 ? standings()[0].points : s.points) + 2000, place: k === 1 ? 1 : s.place };
      });
      return {
        ...base,
        snapshot: snap({ phase: 'reveal', question: HOOK_Q(10, t0 - 25_000), reveal: hookReveal(10, null) }),
        later: [{ ms: 300, m: { t: 'ended', early: false, ranking } }, { ms: 500, m: { close: 4004 } }],
        readyMs: 1400,
      };
    }
  }
}

/** The server's clock in the demo: the page's own, moved far off so nothing can mistake it for the real one. */
const serverNow = (): number => Math.round(performance.now()) + 7_000_000;

/** A visit's browser parts for the demo: its socket is the script. */
export function demoVisitDeps(m: DemoMoment): VisitDeps {
  return {
    socket: demoSocket(m),
    now: () => performance.now(),
    after: (ms, fn) => {
      const id = setTimeout(fn, ms);
      return () => clearTimeout(id);
    },
    hidden: () => false,
    onVisible: () => () => undefined,
  };
}

function demoSocket(m: DemoMoment): SocketFactory {
  let made = 0;
  return (_url, on) => {
    made++;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let open = true;
    // Sockets that never open: every one of `unreachable`, every one after the drop of `reconnecting`.
    const hangs = m === 'unreachable' || (m === 'reconnecting' && made > 1);
    if (m === 'unreachable' && made === 1) markReady(script(m, 0).readyMs);
    const later = (ms: number, fn: () => void): void => { timers.push(setTimeout(() => { if (open) fn(); }, ms)); };
    const say = (msg: object): void => on.message(JSON.stringify(msg));
    const socket: SocketLike = {
      send(text) {
        const msg = JSON.parse(text) as BrowserMessage;
        if (msg.t === 'ping') later(5, () => say({ t: 'pong', now: serverNow() }));
        if (msg.t === 'answer' && script(m, serverNow()).locks) later(300, () => say({ t: 'locked' }));
        if (msg.t === 'auth' && script(m, 0).choose !== undefined) {
          later(5, () => say({ t: 'choose', look: script(m, 0).choose }));
          markReady(script(m, 0).readyMs);
          return;
        }
        if (msg.t === 'auth' || msg.t === 'enter') {
          const t0 = serverNow();
          const s = script(m, t0);
          if (s.refuse) {
            const { code, reason } = s.refuse;
            later(5, () => {
              open = false;
              on.close(code, reason);
            });
            markReady(s.readyMs);
            return;
          }
          const joined: JoinedMsg = {
            t: 'joined', you: s.you, host: HOST, hostPlays: s.hostPlays, now: t0,
            sea: { width: 1600, height: 900, speed: 600, hooks: HOOKS }, looks: LOOKS, snapshot: s.snapshot,
          };
          later(5, () => {
            say(joined);
            say({ t: 'roster', players: s.roster ?? ROSTER });
            for (const step of s.later) {
              later(step.ms, () => {
                if ('close' in step.m) {
                  open = false;
                  on.close(step.m.close, step.m.reason ?? '');
                } else say(step.m);
              });
            }
            // not held by the socket: the ranking's moment is ready after the server has closed it
            markReady(s.readyMs);
          });
        }
      },
      close(code = 1000) {
        if (!open) return;
        open = false;
        timers.forEach(clearTimeout);
        setTimeout(() => on.close(code, ''), 0);
      },
    };
    if (!hangs) setTimeout(() => { if (open) on.open(); }, 10);
    return socket;
  };
}
