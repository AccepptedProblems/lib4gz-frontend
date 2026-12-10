import Phaser from 'phaser';
import { ANSWER_FIELD_CLASS } from '../answer-field';
import { GameData } from '../bridge';
import { C } from '../constants';
import { ended, fill, joined, question, reveal, roster, rosterRow, swim } from '../engine/fakes';
import { NET } from '../engine/numbers';
import { slotPoint } from '../engine/swim';
import { Status } from '../engine/room';
import { BrowserMessage, CLOSE, JoinedMsg, QuestionMsg, RevealRow, Snapshot, Standing } from '../engine/wire';
import { FISH_IDS } from '../look/fish';
import { School, SCHOOL_FADE_MS } from '../look/jelly';
import { BAKE_MARGIN } from '../look/bake';
import { PACK_SCALE } from '../look/net';
import { finishedGame, room } from '../testing/fakes';
import { brokenNotice, buttonsOf, HeadlessGame, headlessGame, mouse, pressReload, shown, tap, texts } from '../testing/scene';
import { SpecClock } from '../testing/spec-clock';
import { DRAFT_KEY, SCENE } from './keys';
import { LAYER } from '../look/layers';
import { MEDALS, RankingScene } from './ranking';
import { RoundScene } from './round';
import { MenuDrawn, rowsThatFit, standingRows } from './round-menu';
import { takeDrawingErrors } from './guard';
import { NET_LABEL_DEPTH, RoundStage } from './round-stage';
import { SidewaysScene } from './sideways';

const R = C.round;
const HOOK = [{ x: 260, y: 330 }, { x: 620, y: 330 }, { x: 980, y: 330 }, { x: 1340, y: 330 }];

/**
 * The rounds on headless Phaser, the visit on the engine's fake network and fake clock. The server's messages are
 * shaped as the plan's Live messages tables shape them. `h.live.time` is the browser's clock the connection reads;
 * the spec clock steps the game's frames, whose own time drives only how drawings move.
 */
describe('tangerine fisher rounds', () => {
  let h: HeadlessGame;
  let destroyed = false;
  /** How far the fake server's clock is ahead of the browser's. */
  let offset = 0;
  const clock = new SpecClock();
  const { until, play } = clock;

  const round = (): RoundScene => h.game.scene.getScene(SCENE.round) as RoundScene;
  const stage = (): RoundStage => round().stage!;
  const active = (key: string): boolean => h.game.scene.isActive(key);
  const sent = (t: BrowserMessage['t']): BrowserMessage[] => h.live.net.last.sent.filter(m => m.t === t);
  const sees = (text: string, scene: Phaser.Scene = round()): boolean => texts(scene).some(t => t.includes(text));
  const field = (): HTMLFormElement | null => document.querySelector<HTMLFormElement>(`.${ANSWER_FIELD_CLASS}`);
  const server = (): number => round().visit!.live.serverNow();
  const at = (id: string): { x: number; y: number } => stage().shownOf(id)!.at!;

  const ROSTER = [rosterRow('usr_me', 0, 'koi'), rosterRow('usr_ana', 1, 'puffer'), rosterRow('usr_bo', 2, 'clown'), rosterRow('usr_cy', 3, 'tang')];
  const STANDING: Standing[] = [
    { id: 'usr_me', points: 0, streak: 0, place: 1 }, { id: 'usr_ana', points: 0, streak: 1, place: 1 },
    { id: 'usr_bo', points: 0, streak: 0, place: 1 }, { id: 'usr_cy', points: 0, streak: 2, place: 1 },
  ];

  async function boot(data: Partial<GameData>, width?: number, type?: number): Promise<void> {
    destroyed = false;
    h = headlessGame(data, width, type);
    await clock.take(h.game);
    await until(() => active(SCENE.home), 'Home');
  }

  /** Moves the browser's clock on in steps, the server answering every ping, then lets the game draw. */
  async function advance(ms: number, frames = 48): Promise<void> {
    for (let left = ms; left > 0; left -= Math.min(left, 1000)) {
      await h.live.time.advance(Math.min(left, 1000));
      if (h.live.net.sockets.length && h.live.net.last.isOpen) h.live.net.pong(h.live.net.last, offset);
    }
    if (ms === 0) await h.live.time.advance(0);
    await play(frames);
  }

  async function say(message: object, frames = 48): Promise<void> {
    h.live.net.last.say(message);
    await play(frames);
  }

  /** A student joins the running room from Home and the server lets them in with `snapshot`. */
  async function studentIn(snapshot: Partial<Snapshot>, more: Partial<JoinedMsg> = {}, width?: number): Promise<void> {
    await boot({ teaches: false, room: room('usr_teacher', 'RUNNING') }, width);
    tap(buttonsOf(h.game.scene.getScene(SCENE.home), 'Join')[0]);
    await until(() => active(SCENE.lobby), 'the lobby');
    await advance(0);
    await letIn(joined('usr_me', { players: STANDING, ...snapshot }, { host: 'usr_teacher', ...more }));
  }

  /** The host enters their running room from Home and watches. */
  async function hostIn(snapshot: Partial<Snapshot>, type?: number): Promise<void> {
    await boot({ room: room('usr_me', 'RUNNING') }, undefined, type);
    tap(buttonsOf(h.game.scene.getScene(SCENE.home), 'Enter')[0]);
    await until(() => active(SCENE.lobby), 'the lobby');
    await advance(0);
    await letIn(joined('usr_me', { players: STANDING.filter(s => s.id !== 'usr_me'), ...snapshot }, { host: 'usr_me', hostPlays: false }));
  }

  async function letIn(message: JoinedMsg): Promise<void> {
    h.live.net.last.open();
    offset = message.now - h.live.time.t;
    h.live.net.last.say(message);
    const others = message.you === message.host && !message.hostPlays ? ROSTER.filter(r => r.id !== 'usr_me') : ROSTER;
    h.live.net.last.say(roster(...others));
    await play(48);
  }

  /** The server opens question `q` now, with the lead-in's 5 s; the lobby hands over to the round. */
  async function opens(q: (opensAt: number) => QuestionMsg): Promise<QuestionMsg> {
    const now = h.live.time.t + offset;
    const message = q(now + 5000);
    await say(message);
    await until(() => active(SCENE.round), 'the round');
    return message;
  }

  function row(id: string, outcome: RevealRow['outcome'], hookIndex: number | null, gained: number, points: number, streak: number, place: number): RevealRow {
    return { id, outcome, hook: hookIndex, gained, points, streak, place };
  }

  const HOOK_REVEAL = (): RevealRow[] => [
    row('usr_me', 'right', 2, 850, 850, 1, 1), row('usr_ana', 'wrong', 0, 0, 0, 0, 3),
    row('usr_bo', 'none', null, 0, 0, 0, 3), row('usr_cy', 'right', 2, 600, 600, 3, 2),
  ];

  /** Presses on the stage at `x, y` (the canvas is stage size). */
  async function press(x: number, y: number): Promise<void> {
    round().input.emit(Phaser.Input.Events.POINTER_DOWN, { x, y }, []);
    await advance(0);
  }

  function type(text: string): void {
    const input = field()!.querySelector('input')!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
  }

  function submit(): void {
    field()!.dispatchEvent(new Event('submit', { cancelable: true }));
  }

  afterEach(async () => {
    if (!destroyed) await clock.destroy(h.game);
    expect(h.live.net.violations).toEqual([]);
    expect(field()).toBeNull();
  });

  /** A player's hook round, from its lead-in to its reveal: the first half of the next specs. */
  async function hookRoundToReveal(): Promise<QuestionMsg> {
    await studentIn({ phase: 'lobby' });
    const q = await opens(o => question(1, { opensAt: o, asker: 1 }));
    expect(round().visit).toBe(h.live.visits.current);

    // The lead-in: the question to read, a countdown, no hook out, every fish back on its slot. A tap swims: a point,
    // even on a hook's place, since the hooks are still in the anglers' hands.
    expect(sees('Question 1 of 5')).toBeTrue();
    expect(sees('Starts in 5')).toBeTrue();
    expect(stage().hookOf(0)!.object.visible).toBeFalse();
    expect(stage().hookOf(0)!.lines).toEqual(['a']); // fitted while people read
    expect(stage().schoolShown).toBeFalse();
    expect(stage().shows('usr_ana')).toBeTrue();
    expect(at('usr_ana')).toEqual(slotPoint(1));
    await press(HOOK[2].x, HOOK[2].y);
    expect(sent('tap')).toEqual([{ t: 'tap', x: HOOK[2].x, y: HOOK[2].y }]);
    await advance(NET.tapGapMs);

    // The clock starts: hooks out, the school in, then every other fish and its name hidden outright.
    await advance(5000);
    expect(stage().hookOf(2)!.object.visible).toBeTrue();
    expect(stage().hookOf(2)!.tag.visible).toBeTrue();
    expect(stage().schoolShown).toBeTrue();
    await play(SCHOOL_FADE_MS + 100);
    expect(stage().shows('usr_ana')).toBeFalse();
    expect(stage().shows('usr_bo')).toBeFalse();
    expect(stage().fishOf('usr_ana')!.label.visible).toBeFalse();
    expect(stage().shows('usr_me')).toBeTrue();

    // A tap near hook 2 sends the hook; one in open water a point. The fish moves on the server's swim only.
    await press(HOOK[2].x + 20, HOOK[2].y + 50);
    expect(sent('tap').slice(1)).toEqual([{ t: 'tap', hook: 2 }]);
    await advance(NET.tapGapMs);
    await press(800, 700);
    expect(sent('tap').slice(1)).toEqual([{ t: 'tap', hook: 2 }, { t: 'tap', x: 800, y: 700 }]);
    await advance(NET.tapGapMs);
    expect(at('usr_me')).toEqual(slotPoint(0));
    await say(swim('usr_me', slotPoint(0), HOOK[2], server()));
    await advance(500);
    expect(at('usr_me').x).toBeGreaterThan(slotPoint(0).x);
    expect(at('usr_me').x).toBeLessThan(HOOK[2].x);
    await advance(1500);
    expect(at('usr_me')).toEqual(HOOK[2]);

    // Locked: the tag shows my choice; nothing says right or wrong. The count shows.
    const modes = spyOn(stage().hookOf(2)!, 'setState').and.callThrough();
    await say({ t: 'locked', hook: 2 });
    expect(modes).toHaveBeenCalledWith({ mode: 'locked' });
    await say({ t: 'count', answered: 3, of: 4 });
    expect(sees('3 of 4 answered')).toBeTrue();
    expect(sees('Right')).toBeFalse();

    // The reveal.
    const lit = [0, 1, 2, 3].map(i => (i === 2 ? modes : spyOn(stage().hookOf(i)!, 'setState').and.callThrough()));
    expect(modes).not.toHaveBeenCalledWith({ mode: 'right' });
    await say(reveal(1, { right: 2, fastest: 'usr_me', players: HOOK_REVEAL(), nextAt: server() + 5000 }));
    expect(lit[2]).toHaveBeenCalledWith({ mode: 'right' });
    for (const i of [0, 1, 3]) expect(lit[i]).toHaveBeenCalledWith({ mode: 'dimmed' });
    return q;
  }

  for (const width of [2000, 800]) {
    it(`takes a tap on a hook through the camera off the stage's centre, on a canvas ${width} wide`, async () => {
      await studentIn({ phase: 'lobby' }, {}, width);
      await opens(o => question(1, { opensAt: o }));
      await advance(5000);
      const k = width / C.ui.stage.w;
      const canvas = (x: number, y: number): { x: number; y: number } => ({ x: (x - C.ui.stage.w / 2) * k + width / 2, y: (y - C.ui.stage.h / 2) * k + (width * C.ui.stage.h) / C.ui.stage.w / 2 });
      const at0 = canvas(HOOK[0].x + 30, HOOK[0].y + 40);
      round().input.emit(Phaser.Input.Events.POINTER_DOWN, at0, []);
      await advance(NET.tapGapMs);
      expect(sent('tap')).toEqual([{ t: 'tap', hook: 0 }]);
      // Open water off the centre, left of hook 0 by more than the hook's reach.
      round().input.emit(Phaser.Input.Events.POINTER_DOWN, canvas(100, 700), []);
      await advance(NET.tapGapMs);
      expect(sent('tap')[1]).toEqual({ t: 'tap', x: 100, y: 700 });
    });
  }

  it('plays a hook round to its reveal and on to the ranking as a player', async () => {
    await hookRoundToReveal();
    expect(stage().schoolShown).toBeFalse();
    expect(stage().shows('usr_ana')).toBeTrue();
    expect(sees('Right! +850 points.  You are 1st of 4')).toBeTrue();
    expect(sees('The answer: c')).toBeTrue();
    await play(R.reveal.outcomeMs + R.reveal.reelMs + 400);
    // every fish at the hook it bit, the right ones in a cluster under hook 2
    expect(Math.abs(at('usr_me').x - HOOK[2].x)).toBeLessThan(R.reveal.cluster.dx + 1);
    expect(Math.abs(at('usr_cy').x - HOOK[2].x)).toBeLessThan(R.reveal.cluster.dx + 1);
    expect(at('usr_me').x).not.toBeCloseTo(at('usr_cy').x, 0);
    // the wrong one reeled up out of the water with its hook and its line
    expect(Math.abs(at('usr_ana').x - HOOK[0].x)).toBeLessThan(R.reveal.cluster.dx + 1);
    expect(at('usr_ana').y).toBeLessThan(C.sea.waterline);
    expect(stage().hookOf(0)!.object.y).toBeCloseTo(R.reveal.reelY, 0);
    expect(stage().hookOf(2)!.object.y).toBe(HOOK[2].y);
    // the unanswered one swallowed and held where it was
    const octopus = stage().octopusOf('usr_bo')!;
    expect(octopus).not.toBeNull();
    expect(at('usr_bo').x).toBeCloseTo(octopus.belly.x, 0);
    expect(at('usr_bo').y).toBeCloseTo(octopus.belly.y, 0);
    expect(Math.abs(octopus.object.x - slotPoint(2).x)).toBeLessThan(2);
    // the right ones fatter, with their points; the fastest in the rainbow; my place on the badge
    expect(stage().shownOf('usr_me')!.streak).toBe(1);
    expect(stage().shownOf('usr_cy')!.streak).toBe(3);
    expect(stage().shownOf('usr_ana')!.streak).toBe(0);
    expect(stage().gainOf('usr_me')).toBe('+850');
    expect(stage().gainOf('usr_ana')).toBeNull();
    expect(stage().shownOf('usr_me')!.rainbow).toBeTrue();
    expect(sees('1st of 4')).toBeTrue();
    expect(sees('850 points')).toBeTrue();

    // The end: the ranking, which stays through the server's close that follows `ended` at once.
    h.live.net.last.say(ended([
      { id: 'usr_me', name: 'me', look: 'koi', points: 850, place: 1 }, { id: 'usr_cy', name: 'cy', look: 'tang', points: 600, place: 2 },
      { id: 'usr_ana', name: 'ana', look: 'puffer', points: 0, place: 3 }, { id: 'usr_bo', name: 'bo', look: 'clown', points: 0, place: 3 },
    ]));
    h.live.net.last.drop(CLOSE.refused, 'The game is over.');
    await until(() => active(SCENE.ranking), 'the ranking');
    const ranking = h.game.scene.getScene(SCENE.ranking) as RankingScene;
    await play(500);
    expect(active(SCENE.ranking)).toBeTrue();
    expect(sees('You came 1st of 4 with 850 points', ranking)).toBeTrue();
    expect(sees('cy', ranking)).toBeTrue();
    expect(sees('Final ranking', ranking)).toBeTrue();
    tap(buttonsOf(ranking, 'Back')[0]);
    await until(() => active(SCENE.home), 'Home');
    expect(h.live.visits.current).toBeNull();
    expect(h.live.timers()).toBe(0);
  });

  it('breaks after a reveal: open sea and every fish, the swallowed one spat out slimed as it starts, a point for a tap; then the next question', async () => {
    await hookRoundToReveal();
    await play(R.reveal.outcomeMs + R.reveal.reelMs + 400);
    const octopus = stage().octopusOf('usr_bo')!;
    expect(at('usr_bo')).toEqual({ ...octopus.belly });
    // the break: the octopus spits Bo out where it holds him, as it starts
    await say({ t: 'break', until: server() + 5000, rainbow: 'usr_me', slimed: ['usr_bo'] }, 16);
    // every fish swims back to its slot, the reeled one too, never jumping there
    const reeled = at('usr_ana');
    expect(reeled).not.toEqual(slotPoint(1));
    await play(16);
    const step = Math.hypot(at('usr_ana').x - reeled.x, at('usr_ana').y - reeled.y);
    expect(step).toBeGreaterThan(0);
    expect(step).toBeLessThanOrEqual(R.catchUp.perMs * 100 + 1e-6);
    await play(128);
    expect(stage().octopusOf('usr_bo')).toBe(octopus);
    expect(at('usr_bo')).toEqual(octopus.leaving(1));
    expect(stage().shownOf('usr_bo')!.slimed).toBeTrue();
    // open sea: no hook, no school, no question strip; every fish and the rainbow; a quiet line
    expect(stage().hookOf(0)!.object.visible).toBeFalse();
    expect(stage().hookOf(2)!.tag.visible).toBeFalse();
    expect(stage().schoolShown).toBeFalse();
    expect((round() as unknown as { strip: unknown }).strip).toBeNull();
    expect(sees('Next question in 5')).toBeTrue();
    expect(stage().shownOf('usr_me')!.rainbow).toBeTrue();
    for (const r of ROSTER) expect(stage().shows(r.id)).withContext(r.id).toBeTrue();
    // free once spat out, slimed, and back on its slot like every fish
    await play(R.spitMs);
    expect(stage().octopusOf('usr_bo')).toBeNull();
    expect(stage().shownOf('usr_bo')!.slimed).toBeTrue();
    await play(1000);
    for (const r of ROSTER) expect(at(r.id)).withContext(r.id).toEqual(slotPoint(r.slot));
    // every swim is seen, and a tap, on a hook's place too, is a point
    await say(swim('usr_ana', slotPoint(1), { x: 300, y: 700 }, server()));
    await advance(1000);
    expect(at('usr_ana')).toEqual({ x: 300, y: 700 });
    expect(sees('Next question in 4')).toBeTrue();
    const before = sent('tap').length;
    await press(HOOK[0].x, HOOK[0].y);
    expect(sent('tap').slice(before)).toEqual([{ t: 'tap', x: HOOK[0].x, y: HOOK[0].y }]);
    await say(swim('usr_me', slotPoint(0), HOOK[0], server()));
    await advance(1000);
    expect(at('usr_me')).toEqual(HOOK[0]);

    // the next question: every fish back on its slot, Bo still slimed and in no octopus, the hooks home
    await opens(o => question(2, { opensAt: o, slimed: ['usr_bo'], rainbow: 'usr_me' }));
    expect(sees('Next question in')).toBeFalse();
    await play(500);
    for (const r of ROSTER) expect(at(r.id)).withContext(r.id).toEqual(slotPoint(r.slot));
    expect(stage().octopusOf('usr_bo')).toBeNull();
    expect(stage().shownOf('usr_bo')!.slimed).toBeTrue();
    expect(stage().shownOf('usr_me')!.rainbow).toBeTrue();
    expect(stage().shownOf('usr_ana')!.streak).toBe(0);
    expect(stage().hookOf(0)!.object.visible).toBeFalse();
    await advance(5000);
    expect(stage().octopusOf('usr_bo')).toBeNull();
    expect(stage().hookOf(0)!.object.y).toBe(HOOK[0].y);
  });

  it('shows a watching host every fish all the time, the count, and no school', async () => {
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    expect(sees('Watching')).toBeTrue();
    await advance(5000);
    await say(swim('usr_ana', slotPoint(1), HOOK[0], server()));
    await say({ t: 'count', answered: 2, of: 4 });
    for (let i = 0; i < 4; i++) {
      await advance(300, 19);
      expect(stage().schoolShown).toBeFalse();
      for (const r of ROSTER.slice(1)) expect(stage().shows(r.id)).withContext(r.id).toBeTrue();
    }
    expect(at('usr_ana').y).toBeLessThan(slotPoint(1).y);
    expect(sees('2 of 4 answered')).toBeTrue();
    expect(stage().fishOf('usr_me')).toBeUndefined();
    await press(HOOK[1].x, HOOK[1].y);
    expect(sent('tap')).toEqual([]);
    await say(reveal(1, { right: 2, fastest: 'usr_cy', players: HOOK_REVEAL().filter(r => r.id !== 'usr_me'), nextAt: server() + 5000 }));
    expect(sees('1 of 3 right  ·  fastest: cy')).toBeTrue();
    for (const r of ROSTER.slice(1)) expect(stage().shows(r.id)).toBeTrue();
  });

  /** A net question to its clock's start; the bar shows then, not in the lead-in. */
  async function netRoundOpen(): Promise<QuestionMsg> {
    await studentIn({ phase: 'lobby' });
    const q = await opens(o => fill(1, { opensAt: o, text: 'The capital of Viet Nam is ____.' }));
    expect(sees('then type your answer')).toBeTrue();
    expect(field()).toBeNull();
    expect(stage().net).toBeNull();
    await advance(5000);
    expect(field()).not.toBeNull();
    expect(stage().net).not.toBeNull();
    expect(stage().schoolShown).toBeFalse();
    for (const r of ROSTER) expect(stage().shows(r.id)).toBeTrue();
    // A tap swims in a net round too: a point, never a hook.
    await press(HOOK[1].x, HOOK[1].y);
    expect(sent('tap')).toEqual([{ t: 'tap', x: HOOK[1].x, y: HOOK[1].y }]);
    return q;
  }

  it('lets every fish swim in a typed question, inside the net and carried up by it, while the bar keeps what is typed', async () => {
    await netRoundOpen();
    type('Hà');
    // my tap of the net round's opening went as a point; the server's swims move the fish, every one seen
    await say(swim('usr_me', slotPoint(0), { x: 620, y: 330 }, server()));
    await say(swim('usr_ana', slotPoint(1), { x: 900, y: 800 }, server()));
    await press(700, 700);
    expect(field()).not.toBeNull();
    expect(field()!.querySelector('input')!.value).toBe('Hà');
    await advance(4000, 2000);
    const net = stage().net!;
    const top = slotPoint(0).y - R.net.above;
    // above the net's top: held just inside it; within it: where it swam; both lifted with the net
    expect(net.lift).toBeGreaterThan(0);
    expect(at('usr_me').x).toBeCloseTo(620, 0);
    expect(at('usr_me').y).toBeCloseTo(top + R.netInside - net.lift, 0);
    expect(at('usr_ana').x).toBeCloseTo(900, 0);
    expect(at('usr_ana').y).toBeCloseTo(800 - net.lift, 0);
    expect(stage().shows('usr_ana')).toBeTrue();
    expect(field()!.querySelector('input')!.value).toBe('Hà');
  });

  it('rebuilds a break from a snapshot taken in it, as the server sends it (no question): open sea, every fish where it swam, the slime and the rainbow, the line, the menu', async () => {
    await studentIn({
      phase: 'break', question: null, swims: [swim('usr_ana', slotPoint(1), { x: 700, y: 400 }, 1_000_000 - 2000)], answered: false,
      count: null, clock: null, reveal: null, break: { t: 'break', until: 1_000_000 + 3000, rainbow: 'usr_cy', slimed: ['usr_bo'] }, until: null,
      players: [
        { id: 'usr_me', points: 1700, streak: 2, place: 2 }, { id: 'usr_ana', points: 0, streak: 0, place: 4 },
        { id: 'usr_bo', points: 900, streak: 0, place: 3 }, { id: 'usr_cy', points: 2600, streak: 3, place: 1 },
      ],
    });
    await until(() => active(SCENE.round), 'the round');
    await play(200);
    expect(sees('Next question in 3')).toBeTrue();
    expect(sees('Question')).withContext('no number the snapshot does not give').toBeFalse();
    expect(sees('2nd of 4')).toBeTrue();
    expect((round() as unknown as { strip: unknown }).strip).toBeNull();
    expect(at('usr_ana')).toEqual({ x: 700, y: 400 });
    expect(at('usr_bo')).toEqual(slotPoint(2));
    expect(stage().octopusOf('usr_bo')).toBeNull();
    expect(stage().shownOf('usr_bo')!.slimed).toBeTrue();
    expect(stage().shownOf('usr_cy')!.rainbow).toBeTrue();
    for (const r of ROSTER) expect(stage().shows(r.id)).withContext(r.id).toBeTrue();
    expect(stage().hookOf(0)!.object.visible).toBeFalse();
    // the menu: the break and its count, the standings as they stand
    await openMenu();
    expect(sees('Break  ·  next question in 3')).toBeTrue();
    expect(sees('STANDINGS')).toBeTrue();
    expect(sees('NO QUESTION FINISHED YET')).toBeFalse();
    expect(sees('Waiting for the first question')).toBeFalse();
    expect(standingRows(round().visit!.live.state.players, 'usr_me', 8).map(r => r.name)).toEqual(['cy', 'me', 'bo', 'ana']);
    // a pause after it: the break's line goes
    await say({ t: 'paused', until: server() + 300_000 });
    expect(sees('Next question in')).toBeFalse();
    expect(sees('Paused  ·  back in 5:00')).toBeTrue();
  });

  it('rebuilds a pause from a snapshot with no question, as the server sends it: the wait, and the menu with the standings', async () => {
    await studentIn({
      phase: 'paused', question: null, swims: [], answered: false, count: null, clock: null, reveal: null, break: null, until: 1_000_000 + 125_000,
      players: [{ id: 'usr_me', points: 800, streak: 1, place: 1 }, { id: 'usr_ana', points: 0, streak: 0, place: 2 }, { id: 'usr_bo', points: 0, streak: 0, place: 2 }, { id: 'usr_cy', points: 0, streak: 0, place: 2 }],
    });
    await until(() => active(SCENE.round), 'the round');
    expect(sees('Paused  ·  back in 2:05')).toBeTrue();
    await openMenu();
    expect(texts(round()).filter(t => t === 'Paused  ·  back in 2:05').length).withContext('the board and the menu').toBe(2);
    expect(sees('STANDINGS')).toBeTrue();
    expect(sees('NO QUESTION FINISHED YET')).toBeFalse();
    await say({ t: 'paused', until: null });
    expect(sees('Paused  ·  waiting for a player')).toBeTrue();
  });

  it('toggles the menu once for a held Esc: the key\'s repeats do nothing', async () => {
    await studentIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    const key = (type: string, repeat: boolean): void => {
      const e = new KeyboardEvent(type, { key: 'Escape', code: 'Escape', repeat, bubbles: true });
      Object.defineProperty(e, 'keyCode', { value: 27 });
      window.dispatchEvent(e);
    };
    for (const open of [true, false]) {
      key('keydown', false);
      for (let i = 0; i < 5; i++) {
        await play(16);
        key('keydown', true);
      }
      await play(16);
      key('keyup', false);
      await play(16);
      expect(round().menu !== null).withContext(open ? 'held once: open' : 'held again: closed').toBe(open);
    }
  });

  it('plays a net round to a torn net: the bar, its send, the net on the server\'s deadline, and on to the ranking', async () => {
    const q = await netRoundOpen();
    const bar = field()!;
    expect(bar.querySelector('label')!.textContent).toBe('Your answer');
    expect(bar.querySelector('input')!.maxLength).toBe(200);
    const send = bar.querySelector('button')!;
    expect(send.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);

    // a blank answer cannot be sent; one too long for the server says so
    type('   ');
    expect(send.disabled).toBeTrue();
    submit();
    await advance(0);
    expect(sent('answer')).toEqual([]);
    type('İ'.repeat(150));
    expect(send.disabled).toBeTrue();
    expect(bar.textContent).toContain('Too long');

    // the net climbs with the server's clock and reaches the surface as the deadline does
    const net = stage().net!;
    const slip = spyOn(net, 'slip').and.callThrough();
    const jump = spyOn(net, 'jump').and.callThrough();
    await advance(10_000);
    expect(stage().netProgress).toBeCloseTo(0.5, 1);
    await say({ t: 'clock', deadline: q.opensAt + q.clockMs + 1000, safe: false });
    expect(slip).toHaveBeenCalledTimes(1);
    expect(stage().netProgress).toBeCloseTo((server() - q.opensAt) / (q.clockMs + 1000), 2);
    expect(sees(String(Math.ceil((q.opensAt + q.clockMs + 1000 - server() - R.marginMs) / 1000)))).toBeTrue();
    await say({ t: 'clock', deadline: q.opensAt + q.clockMs + 500, safe: false });
    expect(jump).toHaveBeenCalledTimes(1);
    expect(stage().netProgress).toBeCloseTo((server() - q.opensAt) / (q.clockMs + 500), 2);

    // Enter sends; the bar leaves and the answer shows in the game
    type('  Hà   Nội ');
    expect(send.disabled).toBeFalse();
    submit();
    await advance(0);
    expect(sent('answer')).toEqual([{ t: 'answer', text: 'Hà Nội' }]);
    expect(field()).toBeNull();
    // on its way until the server's word, sent only after it
    expect(sees('Your answer: Hà Nội, sending…')).toBeTrue();
    expect(sees('Your answer: Hà Nội, sent')).toBeFalse();
    await say({ t: 'locked' });
    expect(sees('Your answer: Hà Nội, sent')).toBeTrue();
    await say({ t: 'count', answered: 1, of: 4 });
    expect(field()).toBeNull();

    // more than half right: the net stops climbing
    await say({ t: 'clock', deadline: q.opensAt + q.clockMs + 2500, safe: true });
    const held = stage().netProgress;
    await advance(3000);
    expect(stage().netProgress).toBe(held);

    const torn = spyOn(net, 'setOutcome').and.callThrough();
    await say(reveal(1, {
      right: 'Hà Nội', net: 'torn', fastest: 'usr_me', nextAt: server() + 5000,
      players: [row('usr_me', 'right', null, 900, 900, 1, 1), row('usr_ana', 'right', null, 700, 700, 2, 2), row('usr_bo', 'right', null, 650, 650, 1, 3), row('usr_cy', 'wrong', null, 0, 0, 0, 4)],
    }));
    expect(torn).toHaveBeenCalledWith('torn');
    expect(sees('The net tore and every fish swam free. The answer: Hà Nội')).toBeTrue();
    expect(sees('Right! +900 points.  You are 1st of 4')).toBeTrue();
    await play(R.reveal.outcomeMs + 1000);
    expect(at('usr_cy').y).toBeCloseTo(slotPoint(3).y, 0);
    expect(stage().shownOf('usr_ana')!.streak).toBe(2);
    expect(stage().shownOf('usr_cy')!.streak).toBe(0);
    expect(stage().gainOf('usr_ana')).toBe('+700');

    h.live.net.last.say(ended([{ id: 'usr_me', name: 'me', look: 'koi', points: 900, place: 1 }]));
    h.live.net.last.drop(CLOSE.refused, '');
    await until(() => active(SCENE.ranking), 'the ranking');
    await play(300);
    expect(sees('You came 1st of 1 with 900 points', h.game.scene.getScene(SCENE.ranking))).toBeTrue();
  });

  it('plays a net round to a pulled bag: a refused answer brings the bar back, the question\'s end takes it away, every fish packed', async () => {
    await netRoundOpen();
    type('Sài Gòn');
    submit();
    await advance(0);
    expect(field()).toBeNull();
    await say({ t: 'refused', reason: 'Your answer did not reach the game.' });
    expect(sees('Your answer did not reach the game.')).toBeTrue();
    expect(field()).not.toBeNull();
    expect(field()!.querySelector('input')!.value).toBe('Sài Gòn');

    const net = stage().net!;
    const outcome = spyOn(net, 'setOutcome').and.callThrough();
    await say(reveal(1, {
      right: 'Hà Nội', net: 'pulled', fastest: 'usr_cy', nextAt: server() + 5000,
      players: [row('usr_me', 'none', null, 0, 0, 0, 2), row('usr_ana', 'wrong', null, 0, 0, 0, 2), row('usr_bo', 'wrong', null, 0, 0, 0, 2), row('usr_cy', 'right', null, 800, 800, 0, 1)],
    }));
    expect(field()).toBeNull();
    expect(outcome).toHaveBeenCalledWith('pulled');
    await play(1500);
    // Four fish fill the sack drawn bigger than its own scale, all by the same factor.
    const scale = stage().fishOf('usr_me')!.object.scaleX;
    expect(scale).toBeGreaterThan(PACK_SCALE);
    for (const r of ROSTER) {
      expect(stage().fishOf(r.id)!.object.scaleX).withContext(r.id).toBe(scale);
      const box = net.box;
      const p = at(r.id);
      expect(p.x).toBeGreaterThan(box.left);
      expect(p.x).toBeLessThan(box.right);
      expect(p.y).toBeGreaterThan(box.top);
      expect(p.y).toBeLessThan(box.bottom);
      expect(stage().fishOf(r.id)!.label.visible).withContext(r.id).toBe(r.id === 'usr_me');
      expect(stage().shownOf(r.id)!.streak).toBe(0);
    }
    expect(stage().ringed).not.toBeNull();
    expect(sees('No answer.  You are 2nd of 4')).toBeTrue();
    expect(sees('The net was pulled out with the class in it. The answer: Hà Nội')).toBeTrue();
  });

  it('takes the bar away and leaves no socket, timer, listener or field behind on Quit', async () => {
    await netRoundOpen();
    expect(field()).not.toBeNull();
    const socket = h.live.net.last;
    await openMenu();
    tap(buttonsOf(round(), 'Quit')[0]);
    await until(() => active(SCENE.home), 'Home');
    expect(field()).toBeNull();
    expect(h.live.visits.current).toBeNull();
    expect(socket.clientClosed).not.toBeNull();
    await h.live.time.advance(NET.deadMs * 3);
    expect(h.live.timers()).toBe(0);
    expect(h.live.listeners()).toBe(0);
    expect(h.live.net.sockets.length).toBe(1);
  });

  it('takes the bar away when the game is destroyed', async () => {
    await netRoundOpen();
    expect(field()).not.toBeNull();
    await clock.destroy(h.game);
    destroyed = true;
    expect(field()).toBeNull();
    expect(h.live.timers()).toBe(0);
  });

  it('lands a person who joins mid-question, mid-reveal or in a pause in the right phase from the snapshot alone', async () => {
    // mid-question: the hooks out, the school in, my own swim
    const S = 1_000_000;
    const q = question(3, { opensAt: S - 4000 });
    await studentIn({ phase: 'question', question: q, swims: [swim('usr_me', slotPoint(0), HOOK[1], S - 10_000)], count: { t: 'count', answered: 1, of: 4 } });
    await until(() => active(SCENE.round), 'the round');
    expect(stage().hookOf(1)!.object.visible).toBeTrue();
    expect(stage().schoolShown).toBeTrue();
    expect(at('usr_me')).toEqual(HOOK[1]);
    expect(sees('1 of 4 answered')).toBeTrue();
    expect(sees('Question 3 of 5')).toBeTrue();
    // The server's clock as estimated may step back just after joining: the countdown never goes up for it.
    const deadline = q.opensAt + q.clockMs;
    const now = spyOn(round().visit!.live, 'serverNow').and.returnValue(deadline - R.marginMs - 4500);
    await play(48);
    expect(texts(round())).toContain('5');
    now.and.returnValue(deadline - R.marginMs - 5100);
    await play(48);
    expect(texts(round())).toContain('5');
    expect(texts(round())).not.toContain('6');
    now.and.callThrough();
    await clock.destroy(h.game);

    // mid-reveal
    await studentIn({ phase: 'reveal', question: q, answered: true, reveal: reveal(3, { right: 2, players: HOOK_REVEAL(), nextAt: S + 3000 }) });
    await until(() => active(SCENE.round), 'the round');
    expect(sees('Right! +850 points.  You are 1st of 4')).toBeTrue();
    expect(stage().hookOf(2)!.object.visible).toBeTrue();
    expect(stage().schoolShown).toBeFalse();
    await clock.destroy(h.game);

    // a pause with an end, a wait with none, then resumed
    await studentIn({ phase: 'paused', question: q, until: S + 125_000 });
    await until(() => active(SCENE.round), 'the round');
    expect(sees('Paused  ·  back in 2:05')).toBeTrue();
    await say({ t: 'paused', until: null });
    expect(sees('Waiting for a player…')).toBeTrue();
    await say({ t: 'resumed' });
    expect(sees('Resuming…')).toBeTrue();
    await say(question(4, { opensAt: h.live.time.t + offset + 5000 }));
    expect(sees('Question 4 of 5')).toBeTrue();
    expect(sees('Resuming…')).toBeFalse();
  });

  it('says what follows a reveal with no next moment: the last question, or a pause the host holds for after it, whose break counts to nothing', async () => {
    await studentIn({ phase: 'reveal', question: question(2, { opensAt: 1_000_000 - 30_000 }), answered: true, reveal: reveal(2, { right: 2, players: HOOK_REVEAL(), nextAt: null }) });
    await until(() => active(SCENE.round), 'the round');
    expect(sees('Then a pause')).toBeTrue();
    expect(sees('Last question')).toBeFalse();
    // the break before that pause counts down to nothing: a quiet "Break", no number, in the menu too
    await say({ t: 'break', until: server() + 5000, rainbow: null, slimed: [] });
    expect(sees('Break')).toBeTrue();
    expect(sees('Next question in')).toBeFalse();
    await openMenu();
    expect(sees('After question 2 of 5  ·  break')).toBeTrue();
    expect(sees('next question in')).toBeFalse();
    await clock.destroy(h.game);
    await studentIn({ phase: 'reveal', question: question(5, { opensAt: 1_000_000 - 30_000 }), answered: true, reveal: reveal(5, { right: 2, players: HOOK_REVEAL(), nextAt: null }) });
    await until(() => active(SCENE.round), 'the round');
    expect(sees('Last question')).toBeTrue();
    expect(sees('Then a pause')).toBeFalse();
  });

  it('opens a saved ranking from Home with no connection, and shows a refused read\'s sentence', async () => {
    await boot({ finished: [finishedGame(1), finishedGame(2, true)] });
    const home = h.game.scene.getScene(SCENE.home);
    tap(buttonsOf(home, 'Ranking')[1]);
    await play(48);
    expect(h.calls.rankings.map(c => c.roomId)).toEqual(['fgm_2']);
    h.calls.rankings[0].reject('Only a teacher of this course can read a ranking.');
    await play(48);
    expect(sees('Only a teacher of this course can read a ranking.', home)).toBeTrue();
    expect(active(SCENE.ranking)).toBeFalse();

    tap(buttonsOf(home, 'Ranking')[0]);
    await play(48);
    h.calls.rankings[1].resolve({
      id: 'fgm_1', quizTitle: 'Finished 1', finishedAt: 1_700_000_000_000, endedEarly: true,
      ranking: Array.from({ length: 30 }, (_, i) => ({ id: `usr_${i}`, name: `Player ${i + 1}`, look: 'guppy', points: 3000 - i * 100, place: i + 1 })),
    });
    await until(() => active(SCENE.ranking), 'the ranking');
    const ranking = h.game.scene.getScene(SCENE.ranking);
    expect(sees('Finished 1', ranking)).toBeTrue();
    expect(sees('ended early', ranking)).toBeTrue();
    expect(sees('Player 1', ranking)).toBeTrue();
    expect(sees('Player 30', ranking)).toBeTrue();
    expect(h.live.net.sockets.length).toBe(0);
    expect(h.live.visits.current).toBeNull();
    tap(buttonsOf(ranking, 'Back')[0]);
    await until(() => active(SCENE.home), 'Home');
  });

  // ---- Step 16: the host and the edges; round 8: the menu ----

  const meets = (a: Phaser.Geom.Rectangle, b: Phaser.Geom.Rectangle): boolean => Phaser.Geom.Intersects.RectangleToRectangle(a, b);
  const sideways = (): SidewaysScene => h.game.scene.getScene(SCENE.sideways) as SidewaysScene;
  /** The corner's gear or the menu's close, while it shows. */
  const icon = (name: 'gear' | 'close'): Phaser.GameObjects.Container | undefined =>
    shown(round()).find((o): o is Phaser.GameObjects.Container => o instanceof Phaser.GameObjects.Container && o.name === name);
  const menuShown = (): MenuDrawn | null => (round() as unknown as { menuUi: MenuDrawn | null }).menuUi;
  const caption = (b: Phaser.GameObjects.Container): Phaser.GameObjects.Text => b.list.find((c): c is Phaser.GameObjects.Text => c instanceof Phaser.GameObjects.Text)!;
  /** Another look for every fish but mine: a roster that draws the menu's standings again. */
  let relooks = 0;
  const relook = (): Promise<void> => {
    const free = FISH_IDS.filter(id => !ROSTER.some(r => r.look === id));
    const look = free[relooks++ % free.length];
    return say(roster(...ROSTER.filter(r => r.id !== 'usr_me').map(r => rosterRow(r.id, r.slot, r.id === 'usr_ana' ? look : r.look))), 0);
  };

  /** Opens the menu with the gear. */
  async function openMenu(): Promise<void> {
    tap(icon('gear')!);
    await play(16);
    expect(round().menu).withContext('the menu open').not.toBeNull();
  }

  /** Esc as a keyboard sends it to the page, down and up. */
  async function esc(): Promise<void> {
    for (const type of ['keydown', 'keyup']) {
      const e = new KeyboardEvent(type, { key: 'Escape', code: 'Escape', bubbles: true });
      Object.defineProperty(e, 'keyCode', { value: 27 });
      window.dispatchEvent(e);
    }
    await play(16);
  }

  it('keeps a press through a redraw: the gear held while the clock ticks, End game held while the standings change or pressed in the frame that drew it, Quit; a press begun off it does nothing', async () => {
    relooks = 0;
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    await advance(5000);
    const centre = (b: Phaser.GameObjects.Container): [number, number] => [b.getBounds().centerX, b.getBounds().centerY];

    // Down on the gear, the clock ticks (the bar is drawn again, the gear with it), up on the new gear: the menu opens
    const gear = icon('gear')!;
    mouse(h.game, 'down', ...centre(gear));
    expect(round().input.hitTestPointer(h.game.input.activePointer)).toContain(gear); // the press itself landed on it
    await advance(1000);
    expect(icon('gear')).not.toBe(gear);
    mouse(h.game, 'up', ...centre(icon('gear')!));
    await play(4);
    expect(round().menu).toEqual({ confirming: false });

    // Down on End game, a new look draws the standings again, up on the new End game: it asks
    const end = buttonsOf(round(), 'End game')[0];
    mouse(h.game, 'down', ...centre(end));
    await relook();
    await play(4);
    expect(buttonsOf(round(), 'End game')[0]).not.toBe(end);
    mouse(h.game, 'up', ...centre(buttonsOf(round(), 'End game')[0]));
    await play(4);
    expect(round().menu).toEqual({ confirming: true });
    tap(buttonsOf(round(), 'Keep playing')[0]);
    await play(4);

    // Down on the scrim off the plate, a redraw, up on End game: nothing, and the menu stays
    mouse(h.game, 'down', 60, 860);
    await relook();
    await play(4);
    mouse(h.game, 'up', ...centre(buttonsOf(round(), 'End game')[0]));
    await play(4);
    expect(round().menu).toEqual({ confirming: false });

    // Pressed in the very frame that drew End game again: Phaser makes a new button pressable only at its next step
    const old = buttonsOf(round(), 'End game')[0];
    await relook();
    await play(16);
    const fresh = buttonsOf(round(), 'End game')[0];
    expect(fresh).not.toBe(old);
    mouse(h.game, 'down', ...centre(fresh));
    mouse(h.game, 'up', ...centre(fresh));
    await play(64);
    expect(round().menu).toEqual({ confirming: true });
    tap(buttonsOf(round(), 'Keep playing')[0]);
    await play(64);

    // Quit the same way: held through a redraw, it leaves
    const quit = buttonsOf(round(), 'Quit')[0];
    mouse(h.game, 'down', ...centre(quit));
    await relook();
    await play(4);
    expect(buttonsOf(round(), 'Quit')[0]).not.toBe(quit);
    mouse(h.game, 'up', ...centre(buttonsOf(round(), 'Quit')[0]));
    await until(() => active(SCENE.home), 'Home after Quit');
    expect(sent('end')).toEqual([]);
  });

  it('gives the host Pause, Quit and, set apart, End game in the menu: each pending until the server shows it done, End game asked once in place, a refusal clearing only its own', async () => {
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    await advance(5000);

    // the play screen keeps only the gear, in the corner, as big as a touch target: 44 CSS px on a phone's 800 by 450
    for (const gone of ['Back', 'Pause', 'End']) expect(buttonsOf(round(), gone).length).withContext(gone).toBe(0);
    const gear = icon('gear')!;
    expect(gear.width).toBeGreaterThanOrEqual(88);
    expect(gear.getBounds().left).toBeGreaterThanOrEqual(0);
    expect(gear.getBounds().right).toBeLessThanOrEqual(R.back.x + R.back.w / 2 + 1);
    await openMenu();

    // Pause and Quit together on the left, End game alone on the right; all big enough to press
    const pause = buttonsOf(round(), 'Pause')[0];
    const quit = buttonsOf(round(), 'Quit')[0];
    const end = buttonsOf(round(), 'End game')[0];
    for (const b of [pause, quit, end]) {
      expect(b.height).toBeGreaterThanOrEqual(88);
      expect(parseInt(String(caption(b).style.fontSize), 10)).toBeGreaterThanOrEqual(24);
      expect(menuShown()!.box.contains(b.x, b.y)).toBeTrue();
    }
    expect(pause.x).toBeLessThan(quit.x);
    const gap = (a: Phaser.GameObjects.Container, b: Phaser.GameObjects.Container): number => (b.x - b.width / 2) - (a.x + a.width / 2);
    expect(gap(quit, end)).withContext('End game set apart').toBeGreaterThan(3 * gap(pause, quit));
    expect(icon('close')!.width).toBeGreaterThanOrEqual(88);

    // End game asks first, in place of the buttons; Keep playing sends nothing
    tap(end);
    await play(16);
    expect(sees('End the game for everyone?')).toBeTrue();
    expect(sees('The ranking is saved as it stands and marked "ended early". This cannot be undone.')).toBeTrue();
    expect(buttonsOf(round(), 'Pause').length).toBe(0);
    for (const c of ['End', 'Keep playing']) expect(buttonsOf(round(), c)[0].height).toBeGreaterThanOrEqual(88);
    tap(buttonsOf(round(), 'Keep playing')[0]);
    await play(16);
    expect(round().menu).toEqual({ confirming: false });
    expect(sees('End the game for everyone?')).toBeFalse();
    await advance(0);
    expect(sent('end')).toEqual([]);

    // Esc takes the question back, and only that
    tap(buttonsOf(round(), 'End game')[0]);
    await play(16);
    await esc();
    expect(round().menu).toEqual({ confirming: false });

    // End, then its refusal: the sentence once, over the menu, and End game back
    tap(buttonsOf(round(), 'End game')[0]);
    await play(16);
    tap(buttonsOf(round(), 'End')[0]);
    await play(16);
    await advance(0);
    expect(sent('end').length).toBe(1);
    expect(round().pending).toBe('end');
    expect(sees('Ending the game for everyone…')).toBeTrue();
    expect(buttonsOf(round(), 'Ending…').length).toBe(1);
    await say({ t: 'refused', reason: 'The game could not end.' });
    expect(round().pending).toBeNull();
    const toast = shown(round()).find((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.text === 'The game could not end.');
    expect(toast!.depth).withContext('the refusal over the menu').toBeGreaterThan(R.menu.depth + 1);
    expect(buttonsOf(round(), 'End game').length).toBe(1);

    // Pause waits for the question's end; a second press sends nothing; a refusal of something else keeps it
    const pauseButton = buttonsOf(round(), 'Pause')[0];
    tap(pauseButton);
    tap(pauseButton); // a second press in the same frame, before the button shows it pending
    await advance(0);
    expect(sent('pause').length).toBe(1);
    expect(round().pending).toBe('pause');
    expect(sees('Pausing after this question')).toBeTrue();
    tap(buttonsOf(round(), 'Pausing…')[0]);
    await advance(0);
    expect(sent('pause').length).toBe(1);
    await advance(1000); // the server has read the pause: nothing awaits any more
    expect(sent('pause').length).toBe(1);
    await say({ t: 'refused', reason: 'Not now.' });
    expect(sees('Not now.')).toBeTrue();
    expect(round().pending).toBe('pause');
    // closed, the menu leaves the pending line on the play screen
    await esc();
    expect(round().menu).toBeNull();
    expect(sees('Pausing after this question')).toBeTrue();

    // `paused` arrives at the question's end: the menu's Resume, and the server's end of the pause counted down
    await say({ t: 'paused', until: server() + 300_000 });
    expect(round().pending).toBeNull();
    expect(sees('Pausing after this question')).toBeFalse();
    expect(sees('Paused  ·  back in 5:00')).toBeTrue();
    expect(sees('Resume in the menu goes on now.')).toBeTrue();
    await advance(61_000);
    expect(sees('Paused  ·  back in 3:59')).toBeTrue();
    await openMenu();
    expect(sees('After question 1 of 5  ·  paused, back in 3:59')).toBeTrue();
    tap(buttonsOf(round(), 'Resume')[0]);
    await advance(0);
    expect(sent('resume').length).toBe(1);
    expect(sees('Resuming the game…')).toBeTrue();
    await say({ t: 'resumed' });
    expect(round().pending).toBeNull();
    expect(buttonsOf(round(), 'Resuming…').length).toBe(1);

    // the same message covers the wait for a player and the wait after a restart, worded so the host sees why
    await say({ t: 'paused', until: null });
    expect(sees('Waiting for a player…')).toBeTrue();
    expect(sees('No question starts until a player is connected.')).toBeTrue();
    await say({ t: 'paused', until: server() + 20_000 });
    expect(sees('Starting again in 0:20')).toBeTrue();
    expect(sees('or now with Resume in the menu.')).toBeTrue();
    await say(question(2, { opensAt: server() + 5000 }));
    expect(buttonsOf(round(), 'Pause').length).toBe(1);
    expect(sees('Question 2 of 5  ·  starts in 5')).toBeTrue();

    // Quit leaves for Home; the room runs on
    tap(buttonsOf(round(), 'Quit')[0]);
    await until(() => active(SCENE.home), 'Home');
    expect(h.live.visits.current).toBeNull();
    expect(sent('end').length).toBe(1);
  });

  it('opens the menu over a game that runs on, by the gear or Esc: the quiz, the question and its clock, the standings, Quit alone for a player; closed by its close, the scrim or Esc', async () => {
    await studentIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    await advance(2000);
    expect(buttonsOf(round(), 'Back').length).toBe(0);
    await esc();
    expect(round().menu).toEqual({ confirming: false });
    expect(sees('Quiz 1')).toBeTrue();
    expect(sees('Question 1 of 5  ·  starts in 3')).toBeTrue();
    expect(sees('NO QUESTION FINISHED YET')).toBeTrue();
    for (const r of ROSTER) expect(sees(r.name)).withContext(r.name).toBeTrue();
    expect(sees('YOU')).toBeTrue();
    expect(buttonsOf(round(), 'Quit').length).toBe(1);
    for (const c of ['Pause', 'Resume', 'End game']) expect(buttonsOf(round(), c).length).withContext(c).toBe(0);

    // the game runs on behind it: the clock opens and counts in the menu, the hooks go out, a swim moves my fish,
    // and a tap on the sea goes nowhere
    await advance(3000);
    expect(round().visit!.live.phaseNow()).toBe('question');
    expect(sees('Question 1 of 5  ·  20 s left')).toBeTrue();
    await advance(1000);
    expect(sees('Question 1 of 5  ·  19 s left')).toBeTrue();
    expect(stage().hookOf(0)!.object.visible).toBeTrue();
    await say(swim('usr_me', slotPoint(0), HOOK[1], server()));
    await advance(2000);
    expect(at('usr_me')).toEqual(HOOK[1]);
    const taps = sent('tap').length;
    await press(800, 700);
    await advance(NET.tapGapMs);
    expect(sent('tap').length).withContext('no tap under the menu').toBe(taps);

    // its close
    tap(icon('close')!);
    await play(16);
    expect(round().menu).toBeNull();
    expect(menuShown()).toBeNull();
    // the scrim: a press and release on it off the plate closes; one on the plate does not
    await openMenu();
    const box = menuShown()!.box;
    mouse(h.game, 'down', box.centerX, box.centerY);
    mouse(h.game, 'up', box.centerX, box.centerY);
    await play(16);
    expect(round().menu).not.toBeNull();
    mouse(h.game, 'down', 60, 860);
    mouse(h.game, 'up', 60, 860);
    await play(16);
    expect(round().menu).toBeNull();
    // Esc closes as it opens
    await esc();
    expect(round().menu).not.toBeNull();
    await esc();
    expect(round().menu).toBeNull();

    // the reveal lands behind it: the standings after it, by place
    await openMenu();
    await say(reveal(1, { right: 2, players: HOOK_REVEAL(), nextAt: server() + 5000 }));
    expect(sees('STANDINGS AFTER QUESTION 1')).toBeTrue();
    expect(sees('Question 1 of 5  ·  the answer  ·  next in 5')).toBeTrue();
    expect(standingRows(round().visit!.live.state.players, 'usr_me', 8).map(r => [r.name, r.place])).toEqual([['me', 1], ['cy', 2], ['ana', 3], ['bo', 3]]);
    // the break, then the next question, open it still
    await say({ t: 'break', until: server() + 5000, rainbow: 'usr_me', slimed: ['usr_bo'] });
    expect(sees('After question 1 of 5  ·  next question in 5')).toBeTrue();
    await opens(o => question(2, { opensAt: o }));
    expect(sees('Question 2 of 5  ·  starts in 5')).toBeTrue();
    expect(round().menu).not.toBeNull();

    // the game's end closes it and goes to the ranking as ever
    await say(ended([{ id: 'usr_me', name: 'me', look: 'koi', points: 850, place: 1 }]));
    await until(() => active(SCENE.ranking), 'the ranking');
    expect(round().menu).toBeNull();
  });

  it('covers the typing bar with the menu: a net question opening behind it brings the bar on close, and what was typed comes back with it', async () => {
    await studentIn({ phase: 'lobby' });
    await opens(o => fill(1, { opensAt: o }));
    await openMenu();
    await advance(5000);
    expect(round().visit!.live.phaseNow()).toBe('question');
    expect(stage().net).not.toBeNull();
    expect(field()).withContext('no bar under the menu').toBeNull();
    await esc();
    expect(field()).not.toBeNull();
    type('Hà N');
    await openMenu();
    expect(field()).toBeNull();
    await play(48);
    tap(icon('close')!);
    await play(16);
    expect(field()!.querySelector('input')!.value).toBe('Hà N');
    expect(sent('answer')).toEqual([]);
  });

  it('fits a class of 30 in the menu on a phone held sideways: the top rows on their medals, my own row pinned under them, the plate on the stage', async () => {
    const people = Array.from({ length: 30 }, (_, i) => ({ id: i === 19 ? 'usr_me' : `usr_p${i + 1}`, slot: i }));
    const players: Standing[] = people.map((p, i) => ({ id: p.id, points: 3000 - i * 100, streak: 0, place: i + 1 }));
    await studentIn({ phase: 'reveal', question: question(4, { opensAt: 1_000_000 - 30_000 }), reveal: reveal(4, { players: [], nextAt: 1_000_000 + 4000 }), players }, {}, 800);
    await say(roster(...people.map(p => rosterRow(p.id, p.slot, FISH_IDS[p.slot % FISH_IDS.length]))));
    await openMenu();
    const fit = rowsThatFit();
    expect(fit).withContext('a top big enough to read').toBeGreaterThanOrEqual(6);
    const rows = standingRows(round().visit!.live.state.players, 'usr_me', fit);
    expect(rows.length).toBe(fit);
    expect(rows.slice(0, -1).map(r => r.place)).toEqual(Array.from({ length: fit - 1 }, (_, i) => i + 1));
    expect(rows.at(-1)).toEqual(jasmine.objectContaining({ id: 'usr_me', place: 20, pinned: true, mine: true }));
    expect(sees('• • •')).toBeTrue();
    const menuTexts = menuShown()!.objects.filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text).map(t => t.text);
    expect(menuTexts).toContain('me');
    expect(menuTexts).toContain(`p${fit - 1}`);
    expect(menuTexts).withContext('no row past the top').not.toContain(`p${fit}`);
    // the plate, and everything on it, within the stage
    const box = menuShown()!.box;
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(C.ui.stage.h);
    for (const o of menuShown()!.objects) {
      if (o instanceof Phaser.GameObjects.Graphics && o.depth === R.menu.depth) continue; // the scrim
      const b = (o as unknown as { getBounds(): Phaser.Geom.Rectangle }).getBounds?.();
      if (!b || o instanceof Phaser.GameObjects.Graphics) continue;
      expect(b.top).withContext(`${o.type} ${o.name}`).toBeGreaterThanOrEqual(box.top - 1);
      expect(b.bottom).withContext(`${o.type} ${o.name}`).toBeLessThanOrEqual(box.bottom + 1);
    }
    // the top three on medals: three discs drawn behind places 1 to 3
    const discs = shown(round()).filter(o => o instanceof Phaser.GameObjects.Graphics && Math.abs(o.depth - (R.menu.depth + 0.18)) < 1e-6);
    expect(discs.length).toBe(3);
    expect(MEDALS.length).toBe(3);
  });

  it('keeps a player\'s own row among a class of 3, in place, and a watching host has none', async () => {
    expect(standingRows([], null, 7)).toEqual([]);
    const p = (id: string, points: number, place: number | null) => ({ id, name: id, look: 'koi', slot: 0, connected: true, points, streak: 0, place });
    const three = [p('c', 100, 2), p('a', 300, 1), p('b', 100, 2)];
    expect(standingRows(three, 'c', 7).map(r => [r.id, r.mine, r.pinned])).toEqual([['a', false, false], ['b', false, false], ['c', true, false]]);
    expect(standingRows(three, 'host', 7).some(r => r.mine)).toBeFalse();
    // no place yet goes last; my row pinned in the last row shown when it falls below
    const many = [p('z', 0, null), ...Array.from({ length: 9 }, (_, i) => p(`q${i}`, 900 - i * 100, i + 1))];
    expect(standingRows(many, 'z', 4).map(r => [r.id, r.pinned])).toEqual([['q0', false], ['q1', false], ['q2', false], ['z', true]]);
    expect(standingRows(many, 'q1', 4).map(r => r.id)).toEqual(['q0', 'q1', 'q2', 'q3']);
  });

  it('makes a watching host\'s screen the one a class sees: every fish, those on a hook full and the rest faint, the count, never a bar or a tap', async () => {
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    await advance(5000);
    expect(sees('Watching')).toBeTrue();
    expect(sees('every fish shown')).toBeTrue();
    await say(swim('usr_ana', slotPoint(1), HOOK[0], server()));
    await say({ t: 'count', answered: 1, of: 3 });
    await advance(300, 19);
    expect(stage().schoolShown).toBeFalse();
    expect(stage().shownOf('usr_ana')!.alpha).toBe(1);
    expect(stage().shownOf('usr_bo')!.alpha).toBe(0.5);
    expect(stage().shownOf('usr_cy')!.alpha).toBe(0.5);
    expect(sees('1 of 3 answered')).toBeTrue();
    expect(icon('gear')).toBeDefined();
    expect(buttonsOf(round(), 'Pause').length).toBe(0);
    await press(HOOK[1].x, HOOK[1].y);
    expect(sent('tap')).toEqual([]);
    await say(reveal(1, { right: 0, players: HOOK_REVEAL().filter(r => r.id !== 'usr_me'), nextAt: server() + 5000 }));
    expect(stage().shownOf('usr_bo')!.alpha).toBe(1);

    // a net question: no typing bar, ever
    await say(fill(2, { opensAt: server() + 5000 }));
    await advance(6000);
    expect(field()).toBeNull();
    expect(stage().net).not.toBeNull();
    await press(800, 600);
    expect(sent('tap')).toEqual([]);
    expect(sent('answer')).toEqual([]);
  });

  it('covers a lost connection with Reconnecting and Back: the stage keeps its last state, no tap, no bar, the bar back with its text after joined', async () => {
    const q = await netRoundOpen();
    type('Hà');
    await play(600);
    const before = at('usr_ana');
    h.live.net.last.drop(CLOSE.broken);
    await play(48);
    expect(sees('Reconnecting…')).toBeTrue();
    expect(sees('Your points are kept.')).toBeTrue();
    expect(field()).toBeNull();
    await play(300);
    expect(at('usr_ana').x).toBeCloseTo(before.x, 0);
    expect(at('usr_ana').y).toBeCloseTo(before.y, 0);
    expect(buttonsOf(round(), 'Back').length).toBe(1); // the board's
    expect(icon('gear')).withContext('no menu while the connection is gone').toBeUndefined();
    await press(HOOK[1].x, HOOK[1].y);
    expect(sent('tap').length).withContext('the one tap before the drop').toBe(1);

    // back in with the question still open: the bar comes back with what was typed
    await advance(NET.backoffBaseMs);
    expect(h.live.net.sockets.length).toBe(2);
    await letIn(joined('usr_me', { phase: 'question', question: q, players: STANDING }, { host: 'usr_teacher', now: h.live.time.t + offset }));
    expect(sees('Reconnecting…')).toBeFalse();
    expect(field()).not.toBeNull();
    expect(field()!.querySelector('input')!.value).toBe('Hà');

    // a connection that never comes back still has its way out
    h.live.net.last.drop(CLOSE.broken);
    await play(48);
    expect(field()).toBeNull();
    const backs = buttonsOf(round(), 'Back');
    tap(backs[backs.length - 1]);
    await until(() => active(SCENE.home), 'Home');
    expect(h.live.visits.current).toBeNull();
  });

  it('says "You are playing in another tab" in the round with Play here, a new visit; every other final state, even one it does not know, gets a board', async () => {
    await studentIn({ phase: 'question', question: question(2, { opensAt: 1_000_000 - 3000 }) });
    await until(() => active(SCENE.round), 'the round');
    const first = round().visit!;
    h.live.net.last.drop(CLOSE.takenOver);
    await play(48);
    expect(sees('You are playing in another tab.')).toBeTrue();
    tap(buttonsOf(round(), 'Play here')[0]);
    await until(() => active(SCENE.lobby), 'the lobby');
    await advance(0);
    expect(first.isClosed).toBeTrue();
    expect(h.live.visits.current).not.toBe(first);
    expect(h.live.net.sockets.length).toBe(2);
    await clock.destroy(h.game);

    const finals: [() => void, string][] = [
      [() => h.live.net.last.drop(CLOSE.refused, 'You were taken out of the room.'), 'You were taken out of the room.'],
      [() => h.live.net.last.drop(CLOSE.notUnderstood), 'This page is out of date.'],
      [() => {
        h.bridge.onIntent('refreshRoom', () => h.bridge.set({ room: null }));
        h.live.net.last.drop(CLOSE.roomClosed);
      }, 'The room was closed.'],
      [() => (round().visit!.live as unknown as { setStatus(s: Status): void }).setStatus({ kind: 'over', why: 'mystery' as never, reason: null }), 'This visit to the room is over.'],
    ];
    for (const [end, words] of finals) {
      await studentIn({ phase: 'question', question: question(2, { opensAt: 1_000_000 - 3000 }) });
      await until(() => active(SCENE.round), 'the round');
      end();
      await advance(0);
      expect(sees(words)).withContext(words).toBeTrue();
      expect(buttonsOf(round(), 'Back').length).withContext('the board\'s Back').toBe(1);
      expect(icon('gear')).toBeUndefined();
      await clock.destroy(h.game);
    }
    destroyed = true;
  });

  it('covers every scene with "Turn your phone sideways" while upright: no tap, no bar, and it follows the device live', async () => {
    await netRoundOpen();
    type('Hu');
    expect(h.game.scene.getScenes(false).at(-1)!.scene.key).toBe(SCENE.sideways);
    expect(sideways().cover).toEqual([]);
    expect(sideways().cameras.main.transparent).withContext('the cover\'s camera paints nothing over the game').toBeTrue();
    h.device.upright = true;
    await play(48);
    expect(sees('Turn your phone sideways', sideways())).toBeTrue();
    expect(sees('If the screen does not turn, switch off rotation lock.', sideways())).toBeTrue();
    expect(sideways().cover[0].input?.enabled).toBeTrue(); // the cover takes every tap
    expect(field()).toBeNull();
    h.device.upright = false;
    await play(48);
    expect(sideways().cover).toEqual([]);
    expect(field()!.querySelector('input')!.value).toBe('Hu');
    await clock.destroy(h.game);

    // a hook question: a tap behind the cover goes nowhere
    await studentIn({ phase: 'question', question: question(2, { opensAt: 1_000_000 - 3000 }) });
    await until(() => active(SCENE.round), 'the round');
    h.device.upright = true;
    await play(48);
    await press(HOOK[1].x, HOOK[1].y);
    expect(sent('tap')).toEqual([]);
    h.device.upright = false;
    await play(48);
    await press(HOOK[1].x, HOOK[1].y);
    expect(sent('tap')).toEqual([{ t: 'tap', hook: 1 }]);
    // Home is covered too
    await openMenu();
    tap(buttonsOf(round(), 'Quit')[0]);
    await until(() => active(SCENE.home), 'Home');
    h.device.upright = true;
    await play(48);
    expect(sideways().cover.length).toBeGreaterThan(0);
  });

  it('takes everyone to the ranking marked "ended early" on an early end, a player mid-answer included, and leaves no bar behind', async () => {
    await netRoundOpen();
    type('Hà N');
    await say(ended([{ id: 'usr_me', name: 'me', look: 'koi', points: 0, place: 1 }], true));
    await until(() => active(SCENE.ranking), 'the ranking');
    expect(field()).toBeNull();
    expect(sees('ended early', h.game.scene.getScene(SCENE.ranking))).toBeTrue();
    await clock.destroy(h.game);

    // the host who ended it, mid-question
    await hostIn({ phase: 'question', question: question(3, { opensAt: 1_000_000 - 3000 }) });
    await until(() => active(SCENE.round), 'the round');
    await say(ended([{ id: 'usr_ana', name: 'ana', look: 'puffer', points: 300, place: 1 }], true));
    await until(() => active(SCENE.ranking), 'the ranking');
    expect(sees('ended early', h.game.scene.getScene(SCENE.ranking))).toBeTrue();
    expect(round().menu).toBeNull();
  });

  it('stands still under reduced motion: the rainbow, the school and the octopus fade in place, the podium; the fish still swim; and it follows the setting live', async () => {
    await studentIn({ phase: 'lobby' });
    h.device.lessMotion = true;
    await opens(o => question(1, { opensAt: o, rainbow: 'usr_ana' }));
    await advance(5000);
    const ana = stage().fishOf('usr_ana')!;
    const fishTick = spyOn(ana, 'tick').and.callThrough();
    const school = (stage() as unknown as { school: School }).school;
    const schoolTick = spyOn(school, 'tick').and.callThrough();
    await play(160);
    expect(fishTick.calls.all().every(c => c.args[1] === false)).toBeTrue();
    expect(schoolTick.calls.all().every(c => c.args[1] === false)).toBeTrue();
    expect(fishTick).toHaveBeenCalled();

    // the fish still swim
    const from = at('usr_me');
    await say(swim('usr_me', slotPoint(0), HOOK[1], server()));
    await advance(300, 19);
    expect(at('usr_me')).not.toEqual(from);

    // live: motion comes back with the setting
    h.device.lessMotion = false;
    fishTick.calls.reset();
    await play(48);
    expect(fishTick.calls.mostRecent().args[1]).toBeTrue();
    h.device.lessMotion = true;

    // the octopus fades in where it holds the fish: no rise
    await say(reveal(1, { right: 2, players: HOOK_REVEAL(), nextAt: server() + 5000 }));
    await play(R.reveal.outcomeMs + 100);
    const octopus = stage().octopusOf('usr_bo')!;
    const y = octopus.object.y;
    expect(octopus.object.alpha).toBeLessThan(1);
    await play(160);
    expect(octopus.object.y).toBe(y);

    // the podium stands still
    h.live.net.last.say(ended([{ id: 'usr_me', name: 'me', look: 'koi', points: 850, place: 1 }, { id: 'usr_cy', name: 'cy', look: 'tang', points: 600, place: 2 }]));
    await until(() => active(SCENE.ranking), 'the ranking');
    const ranking = h.game.scene.getScene(SCENE.ranking) as RankingScene;
    const portraits = (ranking as unknown as { bobbing: { node: Phaser.GameObjects.Container; y: number }[] }).bobbing;
    expect(portraits.length).toBe(2);
    await play(300);
    for (const p of portraits) expect(p.node.y).toBe(p.y);
    h.device.lessMotion = false;
    await play(300);
    expect(portraits.some(p => p.node.y !== p.y)).toBeTrue();
    expect(shown(ranking).length).toBeGreaterThan(0);
  });

  // ---- Step 16's review follow-ups ----

  const mid = (b: Phaser.GameObjects.Container): [number, number] => [b.getBounds().centerX, b.getBounds().centerY];

  /** Where every object of `scene` stands (x, y, turn, scale), containers opened; `skip`'s objects (fish swim) left out. */
  function poses(scene: Phaser.Scene, skip: readonly Phaser.GameObjects.GameObject[]): Map<Phaser.GameObjects.GameObject, string> {
    const out = new Map<Phaser.GameObjects.GameObject, string>();
    const walk = (o: Phaser.GameObjects.GameObject): void => {
      if (skip.includes(o)) return;
      const t = o as unknown as { x?: number; y?: number; rotation?: number; scaleX?: number; scaleY?: number };
      out.set(o, [t.x, t.y, t.rotation, t.scaleX, t.scaleY].map(v => (v === undefined ? '-' : v.toFixed(2))).join(' '));
      if (o instanceof Phaser.GameObjects.Container) o.list.forEach(walk);
    };
    scene.children.list.forEach(walk);
    return out;
  }

  /** What moved between two `poses`, named for the failure message; objects made or gone in between are not compared. */
  function moved(before: Map<Phaser.GameObjects.GameObject, string>, after: Map<Phaser.GameObjects.GameObject, string>): string[] {
    const name = (o: Phaser.GameObjects.GameObject): string =>
      `${o.constructor.name}${o instanceof Phaser.GameObjects.Text ? `"${o.text}"` : ''}@${(o as unknown as { depth: number }).depth}`;
    return [...before].filter(([o, p]) => after.has(o) && after.get(o) !== p).map(([o, p]) => `${name(o)}: ${p} -> ${after.get(o)}`);
  }

  /** The round's fish and their names, which swim even under reduced motion. */
  const roundFish = (): Phaser.GameObjects.GameObject[] =>
    ROSTER.flatMap(r => { const f = stage().fishOf(r.id); return f ? [f.object, f.label] : []; });

  it('never turns a kept press into another action: Pause held while a pause arrives sends no Resume; a press on one button released on another sends nothing', async () => {
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    await advance(5000);
    await say(reveal(1, { right: 0, players: HOOK_REVEAL().filter(r => r.id !== 'usr_me'), nextAt: server() + 5000 }));
    await openMenu();
    const pause = mid(buttonsOf(round(), 'Pause')[0]);
    mouse(h.game, 'down', ...pause);
    await say({ t: 'paused', until: server() + 20_000 }); // from elsewhere: Pause is drawn again as Resume under the finger
    expect(buttonsOf(round(), 'Resume').length).toBe(1);
    mouse(h.game, 'up', ...pause);
    await advance(0);
    expect(sent('resume')).withContext('a Pause press became a Resume').toEqual([]);
    expect(sent('pause')).toEqual([]);

    // down on Resume, a new look draws every button again, up on End game: no End question, nothing sent
    const resume = buttonsOf(round(), 'Resume')[0];
    mouse(h.game, 'down', ...mid(resume));
    await relook();
    await play(16);
    expect(buttonsOf(round(), 'Resume')[0]).not.toBe(resume);
    mouse(h.game, 'up', ...mid(buttonsOf(round(), 'End game')[0]));
    await play(64);
    await advance(0);
    expect(round().menu).withContext('a press on Resume released on End game').toEqual({ confirming: false });
    expect(sent('resume')).toEqual([]);
    expect(sent('end')).toEqual([]);
  });

  it('fits "30 of 30 answered" in the strip\'s cell, on a watching host\'s strip and a player\'s', async () => {
    const left = (C.ui.stage.w - R.strip.w) / 2;
    const fits = (who: string): void => {
      const t = shown(round()).find((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.text === '30 of 30 answered');
      expect(t).withContext(who).toBeDefined();
      const b = t!.getBounds();
      expect(b.left).withContext(`${who}: left edge`).toBeGreaterThanOrEqual(left + R.strip.pad);
      expect(b.right).withContext(`${who}: right edge`).toBeLessThanOrEqual(left + R.strip.cell - R.strip.pad);
    };
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    await advance(5000);
    await say({ t: 'count', answered: 30, of: 30 });
    fits('host');
    await clock.destroy(h.game);
    await studentIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    await advance(5000);
    await say({ t: 'count', answered: 30, of: 30 });
    fits('player');
  });

  it('moves nothing under reduced motion: anglers, hooks, the octopus, the net, the gains and the lobby\'s sea stand still; the net fades in place', async () => {
    // the lobby's sea
    await studentIn({ phase: 'lobby' });
    h.device.lessMotion = true;
    await play(64);
    const lobbyFish = (): Phaser.GameObjects.GameObject[] => {
      const lobby = h.game.scene.getScene(SCENE.lobby) as unknown as { view: { fishOf(id: string): { object: Phaser.GameObjects.GameObject; label: Phaser.GameObjects.GameObject } | undefined } };
      return ROSTER.flatMap(r => { const f = lobby.view.fishOf(r.id); return f ? [f.object, f.label] : []; });
    };
    const lobbyScene = h.game.scene.getScene(SCENE.lobby);
    let before = poses(lobbyScene, lobbyFish());
    await play(800);
    expect(moved(before, poses(lobbyScene, lobbyFish()))).withContext('the lobby').toEqual([]);

    // a hook question's lead-in: the asker, the octopus holding a slimed fish
    await opens(o => question(1, { opensAt: o, asker: 1, slimed: ['usr_bo'] }));
    await play(1000);
    before = poses(round(), roundFish());
    await play(800);
    expect(moved(before, poses(round(), roundFish()))).withContext('the lead-in').toEqual([]);

    // the question open: anglers and hooks
    await advance(5000);
    await play(SCHOOL_FADE_MS + 100);
    before = poses(round(), roundFish());
    await play(800);
    expect(moved(before, poses(round(), roundFish()))).withContext('the open question').toEqual([]);

    // the reveal, once its reel is done: the right hook does not pulse
    await say(reveal(1, { right: 2, players: HOOK_REVEAL(), nextAt: server() + 20_000 }));
    await play(4000);
    before = poses(round(), roundFish());
    await play(800);
    expect(moved(before, poses(round(), roundFish()))).withContext('the reveal').toEqual([]);

    // a net question: the net fades in where it hangs, and neither sways nor slips nor jumps
    await say(fill(2, { opensAt: server() + 5000, asker: 3 }));
    await advance(5000, 0);
    await play(16);
    const net = stage().net!;
    expect(net.object.alpha).withContext('the net fades in').toBeLessThan(1);
    before = poses(round(), roundFish());
    await play(R.net.fadeMs + 100);
    expect(net.object.alpha).toBe(1);
    expect(moved(before, poses(round(), roundFish()))).withContext('the net fading in').toEqual([]);
    h.live.net.last.say({ t: 'clock', deadline: server() + 4000, safe: false }); // a repeated wrong answer: sooner
    await play(32);
    // motion back within the accent's time: a jump made under reduced motion does not play late
    const lift = net.lift;
    h.device.lessMotion = false;
    await play(32);
    expect(net.lift).withContext('the jump made under reduced motion, played late').toBe(lift);
    h.device.lessMotion = true;
    await play(32);
    before = poses(round(), roundFish());
    await play(800);
    expect(moved(before, poses(round(), roundFish()))).withContext('the net after its clock moved').toEqual([]);

    // the pulled sack: my gain beside my fish does not rise
    await say(reveal(2, {
      right: 'x', net: 'pulled', fastest: 'usr_me', nextAt: server() + 20_000,
      players: [row('usr_me', 'right', null, 800, 1650, 2, 1), row('usr_ana', 'wrong', null, 0, 0, 0, 2), row('usr_bo', 'wrong', null, 0, 0, 0, 2), row('usr_cy', 'right', null, 600, 1200, 4, 2)],
    }));
    await play(R.reveal.outcomeMs + 1200);
    expect(texts(round()).some(t => t.startsWith('+800'))).withContext('my gain beside my fish').toBeTrue();
    before = poses(round(), roundFish());
    await play(600);
    expect(moved(before, poses(round(), roundFish()))).withContext('the pulled sack').toEqual([]);
  });

  it('gives a room closed under the round a big Back on its board, as every final board has a way out', async () => {
    await studentIn({ phase: 'question', question: question(2, { opensAt: 1_000_000 - 3000 }) });
    await until(() => active(SCENE.round), 'the round');
    h.bridge.onIntent('refreshRoom', () => h.bridge.set({ room: null }));
    h.live.net.last.drop(CLOSE.roomClosed);
    await advance(0);
    expect(sees('The room was closed.')).toBeTrue();
    const backs = buttonsOf(round(), 'Back');
    expect(backs.length).withContext('the board\'s Back').toBe(1);
    expect(backs[0].width).toBe(300);
    tap(backs[0]);
    await until(() => active(SCENE.home), 'Home');
  });

  it('takes the menu and its End question away with a lost connection, and sends nothing after the return', async () => {
    await hostIn({ phase: 'lobby' });
    const q = await opens(o => question(1, { opensAt: o }));
    await advance(5000);
    await openMenu();
    tap(buttonsOf(round(), 'End game')[0]);
    await play(48);
    expect(round().menu).toEqual({ confirming: true });
    h.live.net.last.drop(CLOSE.broken);
    await play(48);
    expect(round().menu).withContext('the menu goes with the connection').toBeNull();
    expect(sees('End the game for everyone?')).toBeFalse();
    await esc();
    expect(round().menu).withContext('no menu while the connection is gone').toBeNull();
    await advance(NET.backoffBaseMs);
    await letIn(joined('usr_me', { phase: 'question', question: q, players: STANDING.filter(s => s.id !== 'usr_me') }, { host: 'usr_me', hostPlays: false, now: h.live.time.t + offset }));
    await advance(0);
    expect(sent('end')).toEqual([]);
    expect(round().menu).toBeNull();
  });

  it('puts the name of a fish on its hook under the fish, where its tag cannot cover it on a watching host\'s screen', async () => {
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    await advance(5000);
    // the scene places the name from the fish's own drawn box: a fish's live bounds read its baked textures
    const bounds = spyOn(stage().fishOf('usr_ana')!.object, 'getBounds').and.throwError('the scene read a fish\'s live bounds');
    await say(swim('usr_ana', slotPoint(1), HOOK[0], server()));
    await advance(2000, 64);
    bounds.and.callThrough();
    const name = stage().fishOf('usr_ana')!.label;
    expect(name.visible).toBeTrue();
    const n = name.getBounds();
    const fish = stage().fishOf('usr_ana')!.object.getBounds();
    for (let i = 0; i < 4; i++) {
      const t = stage().tagOf(i);
      if (!t) continue;
      const covered = n.right > t.left && n.left < t.right && n.bottom > t.top && n.top < t.bottom;
      expect(covered).withContext(`ana's name under hook ${i}'s tag`).toBeFalse();
    }
    // under her, not beside: her baked Images' bounds are her ink and BAKE_MARGIN round it (turned by the tail's flap)
    expect(n.top).toBeGreaterThanOrEqual(fish.bottom - 1.23 * BAKE_MARGIN * stage().shownOf('usr_ana')!.scale - 1);
  });

  // ---- The browser game that froze: a stale texture, and drawing that must never stop the game ----

  it('lives through a fish whose slime went, hanging on a hook under a tag, on a real renderer: the class game that froze', async () => {
    await hostIn({ phase: 'lobby' }, Phaser.CANVAS); // baked textures, as in a browser; headless bakes none
    await opens(o => question(1, { opensAt: o, slimed: ['usr_ana'] }));
    await advance(5000 + R.spitMs + 200);
    expect(stage().shownOf('usr_ana')!.slimed).toBeTrue();
    await say(reveal(1, { right: 0, players: HOOK_REVEAL().filter(r => r.id !== 'usr_me'), nextAt: server() + 5000 }));
    await play(R.reveal.outcomeMs + R.reveal.reelMs + 400);
    // nobody slimed now: ana's goo goes, and its texture with it (she is the only puffer)
    await say(question(2, { opensAt: server() + 5000 }));
    expect(stage().shownOf('usr_ana')!.slimed).toBeFalse();
    expect(h.game.textures.getTextureKeys().some(k => k.startsWith('fish-slime:puffer'))).toBeFalse();
    await advance(5000);
    await say(swim('usr_ana', slotPoint(1), HOOK[0], server()));
    await advance(2000, 64); // on hook 0, under its tag: her name is moved under her every frame
    const name = stage().fishOf('usr_ana')!.label.getBounds();
    const t = stage().tagOf(0)!;
    expect(name.right > t.left && name.left < t.right && name.bottom > t.top && name.top < t.bottom).withContext('her name under the tag').toBeFalse();
    // no Image the round holds, hidden ones in a fish included, shows a texture that was removed
    const stale = shown(round()).filter(o => o instanceof Phaser.GameObjects.Image && !h.game.textures.exists(o.texture.key));
    expect(stale.length).withContext('Images left on a removed texture').toBe(0);
    expect(() => stage().fishOf('usr_ana')!.object.getBounds()).not.toThrow();
  });

  // ---- Fail-stop (`guard.ts`): the first throw stops the game for good, under a notice with Reload ----

  async function click(o: Phaser.GameObjects.Container): Promise<void> {
    const b = o.getBounds();
    mouse(h.game, 'down', b.centerX, b.centerY);
    mouse(h.game, 'up', b.centerX, b.centerY);
    await advance(0);
    expect(round().sys.isActive()).toBeTrue();
  }

  /** After a throw: the notice and its Reload, the error taken, and no more frames of the round. */
  async function stopped(): Promise<void> {
    expect(brokenNotice()).withContext('the notice, in the frame of the throw').not.toBeNull();
    const scenes = spyOn(h.game.scene, 'update').and.callThrough();
    const render = spyOn(h.game.scene, 'render').and.callThrough();
    await play(300);
    expect(scenes).withContext('no scene runs any more').not.toHaveBeenCalled();
    expect(render).withContext('nothing draws any more').not.toHaveBeenCalled();
    pressReload();
    expect(h.device.reloads).toBe(1);
    expect(takeDrawingErrors()).toBe(1);
  }

  for (const [what, target, name] of [
    ['the stage', RoundStage.prototype, 'frame'],
    ['the question\'s panel', RoundScene.prototype, 'drawPanel'],
    ['the bar', RoundScene.prototype, 'drawHud'],
  ] as const) {
    it(`stops the game at the first throw in ${what}: the notice at once, the typing bar gone, no key, press or tap does anything`, async () => {
      const error = spyOn(console, 'error');
      const drawing = spyOn(target as unknown as Record<string, () => void>, name).and.callThrough();
      await netRoundOpen();
      type('Hà Nội');
      const input = field()!.querySelector('input')!;
      const gear = icon('gear')!;
      drawing.and.throwError(`${what} broke`);
      await play(16);
      expect(field()).withContext('the typing bar').toBeNull();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await click(gear); // the gear would open the menu
      await esc(); // and so would Esc
      expect(round().menu).toBeNull();
      mouse(h.game, 'down', C.ui.stage.w / 2, C.ui.stage.h * 0.7);
      mouse(h.game, 'up', C.ui.stage.w / 2, C.ui.stage.h * 0.7);
      await advance(0);
      expect(sent('answer')).toEqual([]);
      expect(sent('tap').length).withContext('the one tap before the throw').toBe(1);
      await stopped();
      expect(error).toHaveBeenCalledTimes(1);
    });
  }

  it('stops the game at the first throw in the menu: the notice over it, and Pause, End game, Quit, close and Esc do nothing', async () => {
    spyOn(console, 'error');
    const drawing = spyOn(RoundScene.prototype as unknown as { menuFrame(): void }, 'menuFrame').and.callThrough();
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    await advance(5000);
    await openMenu();
    const buttons = ['Pause', 'End game', 'Quit'].map(c => buttonsOf(round(), c)[0]);
    const close = icon('close')!;
    drawing.and.throwError('the menu broke');
    await play(16);
    expect(brokenNotice()).not.toBeNull();
    for (const b of [...buttons, close]) await click(b);
    await esc();
    await play(48);
    expect(sent('pause')).toEqual([]);
    expect(sent('end')).toEqual([]);
    expect(round().menu).withContext('still open under the notice').toEqual({ confirming: false });
    expect(texts(round()).filter(t => t.includes('End the game'))).withContext('no question asked').toEqual([]);
    await stopped();
  });

  it('stops the game at the first throw in the ranking: its Back does nothing, and nothing piles up when it is shown again', async () => {
    spyOn(console, 'error');
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    const rows = [{ id: 'usr_ana', name: 'ana', look: 'koi', points: 900, place: 1 }];
    h.live.net.last.say(ended(rows));
    await until(() => active(SCENE.ranking), 'the ranking');
    await play(48);
    const ranking = h.game.scene.getScene(SCENE.ranking);
    const interactive = (): number => (ranking.input as unknown as { _list: unknown[] })._list.length;
    const before = { interactive: interactive(), textures: h.game.textures.getTextureKeys().length };
    // shown again: the scene's shutdown destroys what it drew
    ranking.scene.restart({ title: 'Quiz', early: false, rows, me: null, saved: false }); // as the game starts a scene: queued, in the step
    await play(48);
    expect({ interactive: interactive(), textures: h.game.textures.getTextureKeys().length }).toEqual(before);
    // thrown part way, with Back drawn already
    spyOn(RankingScene.prototype as unknown as { podium(): void }, 'podium').and.throwError('the ranking broke');
    ranking.scene.restart({ title: 'Quiz', early: false, rows, me: null, saved: false }); // as the game starts a scene: queued, in the step
    await play(48);
    expect(brokenNotice()).not.toBeNull();
    // the ranking stopped part way through its create: Back is drawn, and does nothing
    const back = buttonsOf(ranking, 'Back')[0].getBounds();
    mouse(h.game, 'down', back.centerX, back.centerY);
    mouse(h.game, 'up', back.centerX, back.centerY);
    await advance(0);
    expect(active(SCENE.home)).toBeFalse();
    pressReload();
    expect(h.device.reloads).toBe(1);
    expect(takeDrawingErrors()).toBe(1);
  });

  it('stops the frame loop when a stopped round\'s destroy throws: logged once, no step back into it, the notice and inert gone', async () => {
    const error = spyOn(console, 'error');
    await studentIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    spyOn(RoundStage.prototype, 'frame').and.throwError('the stage broke');
    await play(16);
    expect(brokenNotice()).not.toBeNull();
    expect(takeDrawingErrors()).toBe(1);
    error.calls.reset();
    const real = RoundStage.prototype.destroy;
    let once = true;
    spyOn(RoundStage.prototype, 'destroy').and.callFake(function (this: RoundStage) {
      if (once) { once = false; throw new Error('the stage would not go'); }
      real.call(this);
    });
    const canvas = h.game.canvas;
    destroyed = true;
    await clock.destroy(h.game); // Phaser's destroy runs from the next step, and throws there
    const again = spyOn(h.game as unknown as { runDestroy(): void }, 'runDestroy').and.callThrough();
    for (let i = 0; i < 5; i++) h.game.step(16 * i, 16);
    expect(again).withContext('no step goes back into the destroy').not.toHaveBeenCalled();
    expect(h.game.loop.started).withContext('the frame loop stopped').toBeFalse();
    expect(brokenNotice()).toBeNull();
    expect(canvas.inert).toBeFalse();
    expect(error).toHaveBeenCalledTimes(1);
    expect(takeDrawingErrors()).toBe(1);
    canvas.remove(); // a failed destroy leaves it
  });

  it('brings back what was typed only in its own room and question', async () => {
    let started = false;
    for (const [kept, shown] of [
      [{ room: 'rom_other', n: 1, text: 'Par' }, ''],
      [{ room: room('usr_teacher', 'RUNNING').id, n: 2, text: 'Par' }, ''],
      [{ room: room('usr_teacher', 'RUNNING').id, n: 1, text: 'Par' }, 'Par'],
    ] as const) {
      if (started) await clock.destroy(h.game);
      started = true;
      await studentIn({ phase: 'lobby' });
      h.game.registry.set(DRAFT_KEY, kept);
      await opens(o => fill(1, { opensAt: o }));
      await advance(5000);
      expect(field()!.querySelector('input')!.value).withContext(JSON.stringify(kept)).toBe(shown);
    }
  });

  it('fits the next question\'s answers to the room over each hook at home, never a hook still reeled up', async () => {
    await hookRoundToReveal();
    await play(R.reveal.outcomeMs + R.reveal.reelMs + 400); // hook 0 reeled up with ana
    await opens(o => question(2, { opensAt: o, options: ['Crow', 'Tuna', 'Frog', 'Cats'] }));
    expect([0, 1, 2, 3].map(i => stage().hookOf(i)!.fontPx)).toEqual([C.tag.startPx, C.tag.startPx, C.tag.startPx, C.tag.startPx]);
    const heights = [0, 1, 2, 3].map(i => { const b = stage().hookOf(i)!.tagBox!; return b.bottom - b.top; });
    expect(new Set(heights).size).toBe(1);
  });

  it('keeps what was typed through Play here: the next visit\'s bar starts with it', async () => {
    const q = await netRoundOpen();
    type('Par');
    h.live.net.last.drop(CLOSE.takenOver);
    await play(48);
    expect(field()).toBeNull();
    tap(buttonsOf(round(), 'Play here')[0]);
    await until(() => active(SCENE.lobby), 'the lobby');
    await advance(0);
    await letIn(joined('usr_me', { players: STANDING, phase: 'question', question: q }, { host: 'usr_teacher' }));
    await until(() => active(SCENE.round), 'the round');
    await advance(0);
    expect(field()?.querySelector('input')?.value).toBe('Par');
  });

  it('never runs one final board\'s action for a press that went down on another: Play here held while the visit ends otherwise does not sign in', async () => {
    await studentIn({ phase: 'question', question: question(2, { opensAt: 1_000_000 - 3000 }) });
    await until(() => active(SCENE.round), 'the round');
    h.live.net.last.drop(CLOSE.takenOver);
    await play(48);
    let signIn = 0;
    h.bridge.onIntent('signIn', () => { signIn++; });
    const here = mid(buttonsOf(round(), 'Play here')[0]);
    mouse(h.game, 'down', ...here);
    // no engine path ends a visit twice today; the board's own rule must not depend on that
    (round().visit!.live as unknown as { setStatus(s: Status): void }).setStatus({ kind: 'over', why: 'signed-out', reason: null });
    await play(48);
    expect(buttonsOf(round(), 'Sign in').length).toBe(1);
    mouse(h.game, 'up', ...here);
    await play(48);
    expect(signIn).withContext('a press on Play here released on Sign in').toBe(0);
    expect(active(SCENE.round)).toBeTrue();
  });

  // ---- Step 15's review: the answer from the engine alone, the phase latched, tags, the ranking's order ----

  it('brings the bar back with my answer when a reconnect\'s snapshot shows it never arrived, and keeps it away when it did', async () => {
    const q = await netRoundOpen();
    expect(stage().fishOf('usr_ana')!.label.depth).toBe(NET_LABEL_DEPTH); // names over the mesh
    expect(NET_LABEL_DEPTH).toBeGreaterThan(LAYER.net);
    expect(round().field!.question.textContent).toBe(q.text); // the question, for when a keyboard covers the strip
    type('Hà Nội');
    submit();
    await advance(0);
    expect(sent('answer').length).toBe(1);
    expect(field()).toBeNull();
    expect(sees('Your answer: Hà Nội, sending…')).toBeTrue();

    // the socket breaks before the server read it; the snapshot says not answered
    h.live.net.last.drop(CLOSE.broken);
    await advance(NET.backoffBaseMs);
    expect(h.live.net.sockets.length).toBe(2);
    await letIn(joined('usr_me', { phase: 'question', question: q, answered: false, players: STANDING }, { host: 'usr_teacher', now: h.live.time.t + offset }));
    expect(field()).withContext('the bar for an answer the server never got').not.toBeNull();
    expect(field()!.querySelector('input')!.value).toBe('Hà Nội');
    expect(sees('sending…')).toBeFalse();
    submit();
    await advance(0);
    expect(sent('answer')).toEqual([{ t: 'answer', text: 'Hà Nội' }]);
    expect(field()).toBeNull();
    await say({ t: 'locked' });
    expect(sees('Your answer: Hà Nội, sent')).toBeTrue();

    // a drop after the server took it: the snapshot says answered, and the bar stays away
    h.live.net.last.drop(CLOSE.broken);
    await advance(NET.backoffBaseMs);
    expect(h.live.net.sockets.length).toBe(3);
    await letIn(joined('usr_me', { phase: 'question', question: q, answered: true, players: STANDING }, { host: 'usr_teacher', now: h.live.time.t + offset }));
    expect(field()).toBeNull();
    expect(sees('Your answer: Hà Nội, sent')).toBeTrue();
  });

  it('keeps the bar away for a refusal the engine does not match to my answer: one answer, still "sending…", never "could not be sent"', async () => {
    await netRoundOpen();
    type('Huế');
    submit();
    await advance(0);
    // a ping after the answer and its pong: the server read past it
    await advance(NET.pingMs + 1000);
    await say({ t: 'refused', reason: 'Something else was refused.' });
    expect(sees('Something else was refused.')).toBeTrue();
    expect(field()).toBeNull();
    expect(sees('Your answer: Huế, sending…')).toBeTrue();
    expect(sent('answer').length).toBe(1);
    await say({ t: 'locked' });
    expect(field()).toBeNull();
    expect(sees('Your answer: Huế, sent')).toBeTrue();
  });

  it('never goes back to the lead-in within a question when a reconnect steps the clock back, and the bar keeps what was typed', async () => {
    const q = await netRoundOpen();
    type('Hà');
    h.live.net.last.drop(CLOSE.broken);
    await play(48);
    expect(field()).toBeNull();
    await advance(NET.backoffBaseMs);
    expect(h.live.net.sockets.length).toBe(2);
    // the server's clock, as this device now reads it, is a little before the question's start
    await letIn(joined('usr_me', { phase: 'lead-in', question: q, players: STANDING }, { host: 'usr_teacher', now: q.opensAt - 1500 }));
    expect(round().visit!.live.serverNow()).toBeLessThan(q.opensAt);
    expect(sees('Starts in')).toBeFalse();
    expect(field()).not.toBeNull();
    expect(field()!.querySelector('input')!.value).toBe('Hà');
  });

  it('takes the bar away when the room is closed under it', async () => {
    await netRoundOpen();
    type('Hà');
    h.bridge.onIntent('refreshRoom', () => h.bridge.set({ room: null }));
    h.live.net.last.drop(CLOSE.roomClosed);
    await advance(0);
    expect(field()).toBeNull();
    expect(sees('The room was closed.')).toBeTrue();
  });

  it('sends the hook whose tag is tapped, a tag moved down off the top bar included', async () => {
    await studentIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o, options: ['﷽'.repeat(200), 'b', 'c', 'd'] }));
    await advance(5000);
    expect(stage().fishOf('usr_ana')!.label.depth).toBeLessThan(LAYER.net); // a hook round's names stay under the school
    const targets = stage().hookTargets();
    // hook 1's tag, well above its point's reach
    const t1 = targets[1].tag!;
    await press((t1.left + t1.right) / 2, t1.top + 4);
    expect(sent('tap')).toEqual([{ t: 'tap', hook: 1 }]);
    // hook 0's tag came down under Back: a press where only the moved tag is sends hook 0
    const t0 = targets[0].tag!;
    const placed = stage().hookOf(0)!.tagBox!;
    expect(t0.top).toBeGreaterThanOrEqual(R.barBottom);
    expect(t0.bottom).toBeGreaterThan(placed.bottom + 20);
    await advance(NET.tapGapMs);
    await press(t0.left + 6, placed.bottom + 10);
    expect(sent('tap')).toEqual([{ t: 'tap', hook: 1 }, { t: 'tap', hook: 0 }]);
  });

  /** Per spot 0 to 3: the anglers' poses, and whether each hook and its tag show. */
  const poses4 = (): string[] => [0, 1, 2, 3].map(i => stage().poseOf(i));
  const hooksShown = (): boolean[] => [0, 1, 2, 3].map(i => stage().hookOf(i)!.object.visible);
  const tagsShown = (): boolean[] => [0, 1, 2, 3].map(i => stage().hookOf(i)!.tag.visible);

  it('rests the outer two anglers in a question of two answers, through its lead-in, clock and reveal: no hook, no line, no tag; a resting asker still asks; a tap at a resting spot is water', async () => {
    await studentIn({ phase: 'lobby' });
    // asker 0, the grandfather, whose spot the question does not use
    await opens(o => question(1, { opensAt: o, asker: 0, options: [null, 'Sai', 'Đúng', null] }));
    await play(48);
    expect(poses4()).toEqual(['asking', 'idle', 'idle', 'idle']);
    expect(hooksShown()).toEqual([false, false, false, false]);
    const unused = [0, 3].map(i => spyOn(stage().hookOf(i)!, 'setState').and.callThrough());

    await advance(5000);
    expect(poses4()).toEqual(['idle', 'cast', 'cast', 'idle']);
    expect(hooksShown()).toEqual([false, true, true, false]);
    expect(tagsShown()).toEqual([false, true, true, false]);
    expect(stage().hookTargets().map(t => t.tag !== null)).toEqual([false, true, true, false]);
    // a press on a resting angler's spot is a point in the water; on a used hook, that hook
    await press(HOOK[0].x, HOOK[0].y);
    expect(sent('tap')).toEqual([{ t: 'tap', x: HOOK[0].x, y: HOOK[0].y }]);
    await advance(NET.tapGapMs);
    await press(HOOK[3].x + 20, HOOK[3].y + 20);
    await advance(NET.tapGapMs);
    expect(sent('tap')[1]).toEqual({ t: 'tap', x: HOOK[3].x + 20, y: HOOK[3].y + 20 });
    // the engine sends no hook at an unused spot, whoever asks
    expect(round().visit!.live.tap({ hook: 0 })).toBeFalse();
    expect(round().visit!.live.tap({ hook: 3 })).toBeFalse();
    await advance(NET.tapGapMs);
    await press(HOOK[1].x, HOOK[1].y);
    await advance(NET.tapGapMs);
    expect(sent('tap').filter(t => 'hook' in t)).toEqual([{ t: 'tap', hook: 1 }]);

    await say({ t: 'locked', hook: 1 });
    await say(reveal(1, {
      right: 2, nextAt: server() + 5000, players: [
        row('usr_me', 'wrong', 1, 0, 0, 0, 3), row('usr_ana', 'right', 2, 900, 900, 2, 1),
        row('usr_bo', 'none', null, 0, 0, 0, 3), row('usr_cy', 'right', 2, 700, 700, 3, 2),
      ],
    }));
    await play(R.reveal.outcomeMs + R.reveal.reelMs + 400);
    expect(poses4()).toEqual(['idle', 'cast', 'cast', 'idle']);
    expect(hooksShown()).toEqual([false, true, true, false]);
    expect(stage().hookOf(1)!.object.y).toBeCloseTo(R.reveal.reelY, 0);
    expect(stage().hookOf(2)!.object.y).toBe(HOOK[2].y);
    expect(Math.abs(at('usr_ana').x - HOOK[2].x)).toBeLessThan(R.reveal.cluster.dx + 1);
    expect(Math.abs(at('usr_me').x - HOOK[1].x)).toBeLessThan(R.reveal.cluster.dx + 1);
    expect(sees('The answer: Đúng')).toBeTrue();
    // the resting spots' hooks were never lit, dimmed or locked
    for (const spy of unused) expect(spy).not.toHaveBeenCalledWith(jasmine.objectContaining({ mode: jasmine.anything() }));
  });

  it('rests the fourth angler in a question of three answers, also for a person who joins mid-question or mid-reveal, and under reduced motion', async () => {
    const S = 1_000_000;
    // asker 3, the granddaughter, rests and asks
    const q = question(4, { opensAt: S + 3000, options: ['6', '4', '5', null] });
    expect(q.asker).toBe(3);
    await studentIn({ phase: 'lead-in', question: q });
    await until(() => active(SCENE.round), 'the round');
    h.device.lessMotion = true;
    await play(48);
    expect(poses4()).toEqual(['idle', 'idle', 'idle', 'asking']);
    expect(hooksShown()).toEqual([false, false, false, false]);
    await advance(3000);
    expect(poses4()).toEqual(['cast', 'cast', 'cast', 'idle']);
    expect(hooksShown()).toEqual([true, true, true, false]);
    expect(tagsShown()).toEqual([true, true, true, false]);
    await clock.destroy(h.game);

    // a rejoin mid-question, its clock running
    await studentIn({ phase: 'question', question: { ...q, opensAt: S - 4000 } });
    await until(() => active(SCENE.round), 'the round');
    await play(48);
    expect(poses4()).toEqual(['cast', 'cast', 'cast', 'idle']);
    expect(hooksShown()).toEqual([true, true, true, false]);
    await press(HOOK[3].x, HOOK[3].y);
    expect(sent('tap')).toEqual([{ t: 'tap', x: HOOK[3].x, y: HOOK[3].y }]);
    await clock.destroy(h.game);

    // a rejoin mid-reveal: the right hook lit, the anglers as they were
    const players = [row('usr_me', 'right', 0, 800, 800, 1, 1), row('usr_ana', 'wrong', 1, 0, 0, 0, 2), row('usr_bo', 'none', null, 0, 0, 0, 2), row('usr_cy', 'wrong', 2, 0, 0, 0, 2)];
    await studentIn({ phase: 'reveal', question: { ...q, opensAt: S - 22_000 }, answered: true, reveal: reveal(4, { right: 0, players, nextAt: S + 3000 }) });
    await until(() => active(SCENE.round), 'the round');
    await play(R.reveal.outcomeMs + R.reveal.reelMs + 400);
    expect(poses4()).toEqual(['cast', 'cast', 'cast', 'idle']);
    expect(hooksShown()).toEqual([true, true, true, false]);
    expect(stage().hookOf(0)!.object.y).toBe(HOOK[0].y);
    expect(stage().hookOf(1)!.object.y).toBeCloseTo(R.reveal.reelY, 0);
    expect(stage().hookOf(2)!.object.y).toBeCloseTo(R.reveal.reelY, 0);
    expect(sees('The answer: 6')).toBeTrue();
  });

  it('shows a watching host the hooks of a question of three answers only, and a fish whose swim ends at the resting spot as still choosing', async () => {
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o, options: ['6', '4', '5', null] }));
    await advance(5000);
    expect(poses4()).toEqual(['cast', 'cast', 'cast', 'idle']);
    expect(hooksShown()).toEqual([true, true, true, false]);
    await say(swim('usr_ana', slotPoint(1), HOOK[0], server()));
    await say(swim('usr_bo', slotPoint(2), HOOK[3], server()));
    await advance(1500, 19);
    expect(stage().shownOf('usr_ana')!.alpha).toBe(1);
    expect(stage().shownOf('usr_bo')!.alpha).toBe(0.5);
  });

  it('keeps the server\'s order on the ranking, ties included, with medals by place; a watching host has no "You came" line', async () => {
    await hostIn({ phase: 'question', question: question(1, { opensAt: 1_000_000 - 1000 }) });
    await until(() => active(SCENE.round), 'the round');
    h.live.net.last.say(ended([
      { id: 'usr_zed', name: 'Zed', look: 'koi', points: 900, place: 1 }, { id: 'usr_amy', name: 'Amy', look: 'koi', points: 900, place: 1 },
      { id: 'usr_bob', name: 'Bob', look: 'koi', points: 100, place: 3 }, { id: 'usr_al', name: 'Al', look: 'koi', points: 50, place: 4 },
      { id: 'usr_ab', name: 'Ab', look: 'koi', points: 50, place: 4 },
    ]));
    await until(() => active(SCENE.ranking), 'the ranking');
    await play(48);
    const r = h.game.scene.getScene(SCENE.ranking) as RankingScene;
    expect(texts(r).some(t => t.startsWith('You came'))).toBeFalse();
    // left, middle, right: the server's second, first, third; the two tied for first both gold
    expect(r.podiumShown).toEqual([{ id: 'usr_amy', medal: MEDALS[0] }, { id: 'usr_zed', medal: MEDALS[0] }, { id: 'usr_bob', medal: MEDALS[2] }]);
    const text = (s: string): Phaser.GameObjects.Text => r.children.list.find(o => o instanceof Phaser.GameObjects.Text && o.text === s) as Phaser.GameObjects.Text;
    expect(text('Zed').x).toBeGreaterThan(text('Amy').x);
    expect(text('Al').y).toBeLessThan(text('Ab').y);
    expect(texts(r).filter(t => t === '1st').length).toBe(2);
    expect(texts(r).filter(t => t === '4th').length).toBe(2);
  });
});
