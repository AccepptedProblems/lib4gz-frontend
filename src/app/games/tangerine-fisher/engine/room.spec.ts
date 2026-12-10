import { HOOKS, ended, fill, joined, question, reveal, roster, rosterRow, swim } from './fakes';
import { RoomEvent, RoomState, canTap, initialRoom, phaseAt, reduce } from './room';
import { slotPoint } from './swim';
import { BreakMsg, JoinedMsg, Point, Snapshot } from './wire';

const NOW = 1_000_000;

function run(events: RoomEvent[], start: RoomState = initialRoom(), now = NOW): RoomState {
  return events.reduce((s, e) => reduce(s, e, now), start);
}

const ME = rosterRow('usr_me', 0);
const A = rosterRow('usr_a', 1);
const B = rosterRow('usr_b', 2);
const p = (x: number, y: number): Point => ({ x, y });

/** In the lobby as `you` (a player unless told otherwise), with three fish that have all swum somewhere. */
function lobby(you = 'usr_me', more: Partial<JoinedMsg> = {}, part: Partial<Snapshot> = {}): RoomState {
  return run([
    joined(you, part, more),
    roster(ME, A, B),
    swim('usr_me', slotPoint(0), p(400, 400), NOW - 900),
    swim('usr_a', slotPoint(1), p(700, 400), NOW - 800),
    swim('usr_b', slotPoint(2), p(900, 700), NOW - 700),
  ]);
}

describe('reduce', () => {
  describe('a joined snapshot replaces the room wholesale', () => {
    it('in the lobby: who I am, who hosts, the sea, the looks and every fish it holds', () => {
      const s = run([joined('usr_me', { swims: [swim('usr_a', slotPoint(1), p(500, 500), 10)] })]);
      expect(s.status).toEqual({ kind: 'in-room' });
      expect([s.me, s.host, s.hostPlays, s.watching]).toEqual(['usr_me', 'usr_host', false, false]);
      expect(s.sea?.hooks).toEqual(HOOKS);
      expect(s.looks.length).toBe(8);
      expect(s.phase).toBe('lobby');
      expect(Object.keys(s.swims)).toEqual(['usr_a']);
      expect(s.players).toEqual([]);
    });

    it('mid-question, on a reconnect: the old lobby, its fish and an old ranking are gone', () => {
      const before = run([ended([{ id: 'usr_me', name: 'me', look: 'koi', points: 1, place: 1 }])], lobby());
      const q = question(3, { opensAt: NOW + 2000 });
      const s = run([joined('usr_me', {
        phase: 'lead-in', question: q, swims: [swim('usr_me', slotPoint(0), slotPoint(0), NOW - 3000)],
        count: { t: 'count', answered: 0, of: 3 }, players: [{ id: 'usr_me', points: 900, streak: 2, place: 1 }],
      })], before);
      expect(s.phase).toBe('lead-in');
      expect(s.question).toEqual(q);
      expect(Object.keys(s.swims)).toEqual(['usr_me']);
      expect(s.count).toEqual({ answered: 0, of: 3 });
      expect(s.ended).toBeNull();
      expect(s.scores['usr_me']).toEqual({ points: 900, streak: 2, place: 1 });
    });

    it('mid-reveal: the question and its reveal', () => {
      const q = question(2);
      const r = reveal(2, { players: [{ id: 'usr_me', outcome: 'right', gained: 900, points: 1800, streak: 2, place: 1 }] });
      const s = run([joined('usr_me', { phase: 'reveal', question: q, reveal: r, answered: false })], lobby());
      expect(s.phase).toBe('reveal');
      expect(s.question).toEqual(q);
      expect(s.reveal).toEqual(r);
    });

    it('in a pause: the pause and until when', () => {
      const s = run([joined('usr_me', { phase: 'paused', until: NOW + 60_000 })], lobby());
      expect(s.phase).toBe('paused');
      expect(s.pause).toEqual({ until: NOW + 60_000 });
    });

    it('after the end: the ended phase, the ranking to follow', () => {
      const s = run([joined('usr_me', { phase: 'ended', players: [{ id: 'usr_me', points: 4000, streak: 0, place: 1 }] })], lobby());
      expect(s.phase).toBe('ended');
      expect(s.ended).toBeNull();
      const ranked = run([ended([{ id: 'usr_me', name: 'me', look: 'koi', points: 4000, place: 1 }])], s);
      expect(ranked.ended?.ranking[0].points).toBe(4000);
    });

    it('locks my answer on the hook my fish was swimming to', () => {
      const q = question(1, { opensAt: NOW - 1000 });
      const s = run([joined('usr_me', {
        phase: 'question', question: q, answered: true, swims: [swim('usr_me', slotPoint(0), HOOKS[1], NOW - 900)],
      })]);
      expect(s.answered).toBeTrue();
      expect(s.lockedHook).toBe(1);
    });
  });

  it('takes a live copy of the question already in the snapshot with no second effect', () => {
    const q = question(4, { opensAt: NOW - 3000 });
    const mine = swim('usr_me', slotPoint(0), HOOKS[2], NOW - 2000);
    const s = run([joined('usr_me', { phase: 'question', question: q, swims: [mine] }), roster(ME, A)]);
    const again = run([{ t: 'resumed' }, q, mine], s);
    expect(again.swims).toEqual(s.swims);
    expect(again.swims['usr_me'].to).toEqual(HOOKS[2]);
    expect(again.phase).toBe('question');
    expect(again.question).toBe(s.question);
  });

  it('ignores every room message before joined, pong included, without a crash', () => {
    const start = initialRoom();
    const s = run([{ t: 'pong', now: 5 }, roster(ME), question(1), swim('usr_a', p(1, 1), p(2, 2), 0), { t: 'locked', hook: 1 },
      reveal(1), { t: 'paused', until: null }, ended([])], start);
    expect(s).toBe(start);
  });

  it('ignores room messages while reconnecting, until the next joined', () => {
    const s = run([{ t: '#status', status: { kind: 'reconnecting', attempt: 1 } }, question(9)], lobby());
    expect(s.question).toBeNull();
    expect(s.status).toEqual({ kind: 'reconnecting', attempt: 1 });
  });

  it('ends the question with a reveal, and the reveal with the next question', () => {
    const q1 = question(1, { opensAt: NOW - 100 });
    let s = run([q1, { t: 'locked', hook: 2 }, { t: 'count', answered: 1, of: 3 }], lobby());
    expect(s.phase).toBe('question');
    const r1 = reveal(1, { right: 2, players: [{ id: 'usr_me', outcome: 'right', gained: 990, points: 990, streak: 1, place: 1 }] });
    s = run([r1], s);
    expect(s.phase).toBe('reveal');
    expect(s.reveal).toEqual(r1);
    expect(s.lockedHook).toBe(2);
    expect(s.players.find(x => x.id === 'usr_me')).toEqual(jasmine.objectContaining({ points: 990, streak: 1, place: 1 }));
    s = run([fill(2, { opensAt: NOW + 5000 })], s);
    expect(s.phase).toBe('lead-in');
    expect(s.reveal).toBeNull();
    expect([s.answered, s.lockedHook, s.count, s.clock]).toEqual([false, null, null, null]);
    // A late reveal of the question before changes nothing.
    expect(run([r1], s)).toBe(s);
  });

  describe('the hidden phase of a hook question', () => {
    it('holds no fish but my own for a player, from the lead-in on, and puts mine back on its slot', () => {
      let s = run([question(1, { opensAt: NOW + 5000 })], lobby());
      expect(s.phase).toBe('lead-in');
      expect(s.swims).toEqual({ usr_me: { from: slotPoint(0), to: slotPoint(0), at: NOW } });
      s = run([swim('usr_a', slotPoint(1), HOOKS[0], NOW + 5100)], s);
      expect(Object.keys(s.swims)).toEqual(['usr_me']);
      s = run([swim('usr_me', slotPoint(0), HOOKS[3], NOW + 5200)], s, NOW + 5200);
      expect(s.swims['usr_me'].to).toEqual(HOOKS[3]);
      expect(Object.keys(s.swims)).toEqual(['usr_me']);
    });

    it('holds every fish for a watching host, each put back on its slot', () => {
      let s = lobby('usr_host');
      s = run([roster(ME, A, B)], s);
      expect(s.watching).toBeTrue();
      s = run([question(1, { opensAt: NOW + 5000 })], s);
      expect(s.swims).toEqual({
        usr_me: { from: slotPoint(0), to: slotPoint(0), at: NOW },
        usr_a: { from: slotPoint(1), to: slotPoint(1), at: NOW },
        usr_b: { from: slotPoint(2), to: slotPoint(2), at: NOW },
      });
      s = run([swim('usr_a', slotPoint(1), HOOKS[0], NOW + 5100)], s);
      expect(s.swims['usr_a'].to).toEqual(HOOKS[0]);
    });

    it('lets a fill question keep the fish where they are', () => {
      const before = lobby();
      const s = run([fill(1)], before);
      expect(s.swims).toBe(before.swims);
    });
  });

  describe('a break', () => {
    const brk: BreakMsg = { t: 'break', until: NOW + 5000, rainbow: 'usr_a', slimed: ['usr_b'] };
    const r1 = reveal(1, { players: [{ id: 'usr_me', outcome: 'right', gained: 900, points: 900, streak: 1, place: 1 }] });

    it('follows a reveal with every fish seen, each put back on its slot, and keeps the scores and the question', () => {
      let s = run([question(1, { opensAt: NOW - 1000 }), swim('usr_me', slotPoint(0), HOOKS[1], NOW - 500), r1], lobby());
      expect(Object.keys(s.swims)).toEqual(['usr_me']);
      s = run([brk], s, NOW + 10);
      expect(s.phase).toBe('break');
      expect(s.break).toEqual({ until: NOW + 5000, rainbow: 'usr_a', slimed: ['usr_b'] });
      expect(s.swims).toEqual({
        usr_me: { from: slotPoint(0), to: slotPoint(0), at: NOW + 10 },
        usr_a: { from: slotPoint(1), to: slotPoint(1), at: NOW + 10 },
        usr_b: { from: slotPoint(2), to: slotPoint(2), at: NOW + 10 },
      });
      expect([s.question?.n, s.myTap, s.players.find(x => x.id === 'usr_me')?.points]).toEqual([1, null, 900]);
      expect(phaseAt(s, NOW + 60_000)).toBe('break');
      // Every swim is seen in it.
      s = run([swim('usr_a', slotPoint(1), p(300, 300), NOW + 20)], s);
      expect(s.swims['usr_a'].to).toEqual(p(300, 300));
      // A copy of it moves nobody back.
      expect(run([brk], s, NOW + 30)).toBe(s);
    });

    it('ends with the next question or a pause, each clearing it', () => {
      const s = run([question(1, { opensAt: NOW - 1000 }), r1, brk], lobby());
      const next = run([question(2, { opensAt: NOW + 6000 })], s);
      expect([next.phase, next.break]).toEqual(['lead-in', null]);
      const paused = run([{ t: 'paused', until: NOW + 300_000 }], s);
      expect([paused.phase, paused.break]).toEqual(['paused', null]);
      const over = run([ended([])], s);
      expect([over.phase, over.break]).toEqual(['ended', null]);
    });

    it('is rebuilt from a snapshot taken in it, as the server sends it (no question, no reveal), with every swim it holds', () => {
      const s = run([joined('usr_me', {
        phase: 'break', question: null, swims: [swim('usr_a', slotPoint(1), p(800, 400), NOW - 100)], answered: false, count: null,
        clock: null, reveal: null, break: brk, until: null, players: [{ id: 'usr_me', points: 10, streak: 1, place: 2 }],
      }), roster(ME, A, B)]);
      expect([s.phase, s.break, s.question, s.reveal]).toEqual(['break', { until: NOW + 5000, rainbow: 'usr_a', slimed: ['usr_b'] }, null, null]);
      expect(s.players.find(x => x.id === 'usr_me')).toEqual(jasmine.objectContaining({ points: 10, place: 2 }));
      expect(canTap(s, NOW, { x: 5, y: 500 })).toBeTrue();
      expect(s.swims['usr_a'].to).toEqual(p(800, 400));
      expect(run([joined('usr_me', { phase: 'reveal', question: question(3), reveal: reveal(3), break: null })]).break).toBeNull();
    });

    it('takes a point, never a hook; so do the lobby and a lead-in, while a reveal and a pause take none', () => {
      const s = run([question(1, { opensAt: NOW - 1000 }), r1], lobby());
      expect(canTap(s, NOW, { x: 5, y: 500 })).withContext('reveal').toBeFalse();
      const b = run([brk], s);
      expect(canTap(b, NOW, { x: 5, y: 500 })).toBeTrue();
      expect(canTap(b, NOW, { hook: 1 })).toBeFalse();
      const lead = run([question(2, { opensAt: NOW + 5000 })], b);
      expect(canTap(lead, NOW, { x: 5, y: 500 })).withContext('lead-in').toBeTrue();
      expect(canTap(lead, NOW, { hook: 1 })).withContext('lead-in hook').toBeFalse();
      expect(canTap(run([{ t: 'paused', until: null }], b), NOW, { x: 5, y: 500 })).withContext('paused').toBeFalse();
      expect(canTap(run([brk], lobby('usr_host')), NOW, { x: 5, y: 500 })).withContext('a watching host').toBeFalse();
    });
  });

  it('takes a point in an open typed question, before and after my answer, never a hook', () => {
    let s = run([fill(1, { opensAt: NOW - 1000 })], lobby());
    expect(canTap(s, NOW, { x: 5, y: 500 })).toBeTrue();
    expect(canTap(s, NOW, { hook: 0 })).toBeFalse();
    s = run([{ t: 'locked' }], s);
    expect(canTap(s, NOW, { x: 5, y: 500 })).toBeTrue();
    expect(canTap(run([reveal(1, { right: 'x' })], s), NOW, { x: 5, y: 500 })).toBeFalse();
  });

  it('keeps the ranking when the visit ends after ended', () => {
    const ranking = [{ id: 'usr_a', name: 'a', look: 'koi', points: 2000, place: 1 }, { id: 'usr_me', name: 'me', look: 'tang', points: 900, place: 2 }];
    const s = run([ended(ranking, true), { t: '#status', status: { kind: 'over', why: 'ended', reason: null } }], lobby());
    expect(s.phase).toBe('ended');
    expect(s.ended).toEqual({ early: true, ranking });
    expect(s.players.find(x => x.id === 'usr_a')?.place).toBe(1);
  });

  it('does not crash on ids it does not know', () => {
    const s = run([
      swim('usr_ghost', p(1, 1), p(2, 2), NOW),
      reveal(1, { fastest: 'usr_ghost', players: [{ id: 'usr_ghost', outcome: 'right', gained: 1, points: 1, streak: 1, place: 1 }] }),
      roster(A),
      question(2, { rainbow: 'usr_ghost', slimed: ['usr_nobody'] }),
      ended([{ id: 'usr_nobody', name: '', look: 'tangerine', points: 0, place: 3 }]),
    ], lobby());
    expect(s.scores['usr_ghost'].points).toBe(1);
    expect(s.players.map(x => x.id)).toEqual(['usr_a']);
    expect(s.swims).toEqual({});
  });

  it('follows Watch or Play from the roster', () => {
    let s = run([joined('usr_host', {}, { hostPlays: true }), roster(ME, A, rosterRow('usr_host', 3))]);
    expect([s.hostPlays, s.watching]).toEqual([true, false]);
    s = run([roster(ME, A)], s);
    expect([s.hostPlays, s.watching]).toEqual([false, true]);
    s = run([roster(ME, A, rosterRow('usr_host', 3))], s);
    expect([s.hostPlays, s.watching]).toEqual([true, false]);
  });

  it('keeps pauses, counts, the net clock and refusals for a screen', () => {
    let s = run([fill(1, { opensAt: NOW - 10 }), { t: 'clock', deadline: NOW + 21_000, safe: true }, { t: 'count', answered: 2, of: 3 },
      { t: 'refused', reason: 'Too late.' }, { t: 'refused', reason: 'Again.' }], lobby());
    expect(s.clock).toEqual({ deadline: NOW + 21_000, safe: true });
    expect(s.count).toEqual({ answered: 2, of: 3 });
    expect(s.refusal).toEqual({ reason: 'Again.', seq: 2, of: null });
    s = run([{ t: 'locked' }], s);
    expect([s.answered, s.lockedHook]).toEqual([true, null]);
    s = run([{ t: 'paused', until: null }], s);
    expect([s.phase, s.pause]).toEqual(['paused', { until: null }]);
    s = run([{ t: 'resumed' }], s);
    expect(s.pause).toBeNull();
  });

  it('turns the lead-in into the question when its clock starts, and allows a hook only then', () => {
    const s = run([question(1, { opensAt: NOW + 5000, clockMs: 20_000 })], lobby());
    expect(phaseAt(s, NOW + 4999)).toBe('lead-in');
    expect(phaseAt(s, NOW + 5000)).toBe('question');
    expect(canTap(s, NOW + 4999, { hook: 1 })).toBeFalse();
    expect(canTap(s, NOW + 4999, { x: 5, y: 500 })).toBeTrue();
    expect(canTap(s, NOW + 25_000, { x: 5, y: 500 })).toBeFalse();
    expect(canTap(run([{ t: 'locked', hook: 1 }], s), NOW + 6000, { x: 5, y: 500 })).toBeFalse();
    expect(canTap(s, NOW + 5000, { hook: 1 })).toBeTrue();
    expect(canTap(s, NOW + 5000, { hook: 4 })).toBeFalse();
    expect(canTap(s, NOW + 25_000, { hook: 1 })).toBeFalse();
    expect(canTap(run([{ t: 'locked', hook: 1 }], s), NOW + 6000, { hook: 2 })).toBeFalse();
    expect(canTap(lobby(), NOW, { x: 5, y: 5 })).toBeTrue();
    expect(canTap(lobby(), NOW, { hook: 0 })).toBeFalse();
    expect(canTap(lobby('usr_host'), NOW, { x: 5, y: 5 })).toBeFalse();
  });

  it('allows no tap the server would not take: a point of finite numbers, or a hook of the sea, never both', () => {
    const s = run([question(1, { opensAt: NOW - 1000 })], lobby());
    for (const t of [{ x: NaN, y: 400 }, { x: 5, y: -Infinity }, { x: '5', y: 5 }, { hook: 1.5 }, { hook: -1 }, { hook: 4 },
      { hook: 1, x: 5, y: 5 }, {}, null]) {
      expect(canTap(s, NOW, t as never)).withContext(JSON.stringify(t)).toBeFalse();
    }
    expect(canTap(s, NOW, { hook: 3 })).toBeTrue();
    expect(canTap(s, NOW, { x: 0.5, y: 899.5 })).toBeTrue();
    expect(canTap(lobby(), NOW, { x: NaN, y: 5 })).toBeFalse();
  });

  it('allows a hook only at a spot the question uses: the middle two for two answers, the first three for three', () => {
    const two = run([question(1, { opensAt: NOW - 1000, options: [null, 'a', 'b', null] })], lobby());
    expect([0, 1, 2, 3].map(hook => canTap(two, NOW, { hook }))).toEqual([false, true, true, false]);
    const three = run([question(1, { opensAt: NOW - 1000, options: ['a', 'b', 'c', null] })], lobby());
    expect([0, 1, 2, 3].map(hook => canTap(three, NOW, { hook }))).toEqual([true, true, true, false]);
    // water at a resting angler's spot is water: a point
    expect(canTap(two, NOW, { x: HOOKS[0].x, y: HOOKS[0].y })).toBeTrue();
    // from a snapshot too
    const rejoined = run([joined('usr_me', { phase: 'question', question: question(1, { opensAt: NOW - 1000, options: [null, 'a', 'b', null] }) }), roster(ME, A, B)]);
    expect([0, 1, 2, 3].map(hook => canTap(rejoined, NOW, { hook }))).toEqual([false, true, true, false]);
  });
});
