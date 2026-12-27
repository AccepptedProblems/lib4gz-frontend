import Phaser from 'phaser';
import { ANSWER_FIELD_CLASS } from '../answer-field';
import { GameData } from '../bridge';
import { C } from '../constants';
import { ended, fill, joined, question, reveal, roster, rosterRow, swim } from '../engine/fakes';
import { NET } from '../engine/numbers';
import { slotPoint } from '../engine/swim';
import { RoomState, Status } from '../engine/room';
import { BrowserMessage, CLOSE, JoinedMsg, QuestionMsg, RevealRow, Snapshot, Standing } from '../engine/wire';
import { FISH_IDS } from '../look/fish';
import { BAKE_MARGIN } from '../look/bake';
import { PACK_SCALE } from '../look/net';
import { finishedGame, room } from '../testing/fakes';
import { brokenNotice, buttonsOf, HeadlessGame, headlessGame, mouse, mouseMove, pressReload, shown, tap, texts } from '../testing/scene';
import { linesOf } from '../testing/fonts';
import { SpecClock } from '../testing/spec-clock';
import { DRAFT_KEY, SCENE } from './keys';
import { LAYER } from '../look/layers';
import { MEDALS, RankingScene } from './ranking';
import { BoardDrawn, BoardRow } from './break-board';
import { RoundScene } from './round';
import { MenuDrawn, rowsThatFit, standingRows } from './round-menu';
import { takeDrawingErrors } from './guard';
import { NET_LABEL_DEPTH, RoundStage } from './round-stage';
import { SidewaysScene } from './sideways';

const R = C.round;
const HOOK = [{ x: 260, y: 330 }, { x: 620, y: 330 }, { x: 980, y: 330 }, { x: 1340, y: 330 }];
/** How far apart the server stands two fish in a row under one hook. */
const DX = 76;

/**
 * The rounds on headless Phaser, the visit on the engine's fake network and fake clock. The server's messages are
 * shaped as the plan's Live messages tables shape them. `h.live.time` is the browser's clock the connection reads;
 * the spec clock steps the game's frames, whose own time drives only how drawings move.
 */
describe('tangerine fisher rounds', () => {
  let h: HeadlessGame;
  let destroyed = false;
  /** A game was booted by this spec and not yet torn down: a spec that boots none (a pure function) leaves `h` unset or the last spec's, already destroyed. */
  let booted = false;
  /** How far the fake server's clock is ahead of the browser's. */
  let offset = 0;
  const clock = new SpecClock();
  const { until, play } = clock;
  /** Lets what just left the screen finish its fade (`C.ui.fadeMs` of the scene's time) and go; the server's clock stands still. */
  const faded = (): Promise<void> => play(C.ui.fadeMs);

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
    booted = true;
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

  /** Where every fish the stage shows stands now. */
  const places = (): Map<string, { x: number; y: number }> => new Map(ROSTER.filter(r => stage().shownOf(r.id)?.at).map(r => [r.id, at(r.id)]));

  /**
   * A reconnect: the socket drops, comes back and the server lets the person in again with `snapshot`, on the same scene.
   * Plays `ms` of frames and gives the most any fish moved in one of them. `as` a host reads it as the watching host.
   */
  async function rejoin(snapshot: Partial<Snapshot>, ms = 1000, as: 'player' | 'host' = 'player'): Promise<number> {
    h.live.net.last.drop(CLOSE.broken);
    await advance(NET.backoffBaseMs);
    expect(h.live.net.sockets.length).toBeGreaterThan(1);
    let last = places();
    const host = as === 'host';
    const message = host
      ? joined('usr_me', { players: STANDING.filter(x => x.id !== 'usr_me'), ...snapshot }, { host: 'usr_me', hostPlays: false, now: h.live.time.t + offset })
      : joined('usr_me', { players: STANDING, ...snapshot }, { host: 'usr_teacher', now: h.live.time.t + offset });
    h.live.net.last.open();
    offset = message.now - h.live.time.t;
    h.live.net.last.say(message);
    h.live.net.last.say(roster(...(host ? ROSTER.filter(r => r.id !== 'usr_me') : ROSTER)));
    let worst = 0;
    for (let t = 0; t < ms; t += 16) {
      await play(16);
      const now = places();
      for (const id of last.keys()) worst = Math.max(worst, Math.hypot(now.get(id)!.x - last.get(id)!.x, now.get(id)!.y - last.get(id)!.y));
      last = now;
    }
    return worst;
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

  /**
   * Where the server puts the fish that bit in HOOK_REVEAL: under hook 2 Cy (the longer streak before it) then Me, a row of
   * two `DX` apart 70 under the hook; under hook 0 Ana alone.
   */
  const PLACE = { usr_cy: { x: 942, y: 400 }, usr_me: { x: 1018, y: 400 }, usr_ana: { x: 260, y: 400 } };

  /** The swims the server sends everyone right after HOOK_REVEAL's reveal at `at`: each fish that bit from its hook to its place, Bo (who never swam) on his slot. */
  const resultSwims = (at: number): ReturnType<typeof swim>[] => [
    swim('usr_me', HOOK[2], PLACE.usr_me, at), swim('usr_ana', HOOK[0], PLACE.usr_ana, at),
    swim('usr_bo', slotPoint(2), slotPoint(2), at), swim('usr_cy', HOOK[2], PLACE.usr_cy, at),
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
    if (!booted) return;
    booted = false;
    if (!destroyed) await clock.destroy(h.game);
    expect(h.live.net.violations).toEqual([]);
    expect(field()).toBeNull();
  });

  /** The spots whose jellyfish shows. */
  const waiting = (): number[] => [0, 1, 2, 3].filter(i => stage().lurkerOf(i)?.object.visible);
  /** Long enough for the jellyfish to come up and the other fish to pale. */
  const UP = C.lurker.riseMs + 100;
  /** From a reveal's start until every fish taken is at its hold. */
  const TAKEN = R.reveal.outcomeMs + R.reveal.reachMs + R.reveal.dragMs + 900;

  /**
   * A player's hook round, from its lead-in to its reveal: the first half of the next specs. The server's swims follow the
   * reveal one frame later (`resultSwims`), unless `swimsAfter` is false.
   */
  async function hookRoundToReveal(swimsAfter = true): Promise<QuestionMsg> {
    await studentIn({ phase: 'lobby' });
    const q = await opens(o => question(1, { opensAt: o, asker: 1 }));
    expect(round().visit).toBe(h.live.visits.current);

    // The lead-in: the question to read, a countdown, no hook out, every fish back on its slot. A tap swims: a point,
    // even on a hook's place, since the hooks are still in the anglers' hands.
    expect(sees('Question 1 of 5')).toBeTrue();
    expect(sees('Starts in')).toBeTrue();
    expect(texts(round())).toContain('5');
    expect(sees('then tap the hook')).toBeFalse();
    expect(stage().hookOf(0)!.object.visible).toBeFalse();
    expect(stage().hookOf(0)!.lines).toEqual(['a']); // fitted while people read
    expect(waiting()).toEqual([]);
    expect(stage().shows('usr_ana')).toBeTrue();
    expect(at('usr_ana')).toEqual(slotPoint(1));
    await press(HOOK[2].x, HOOK[2].y);
    expect(sent('tap')).toEqual([{ t: 'tap', x: HOOK[2].x, y: HOOK[2].y }]);
    await advance(NET.tapGapMs);

    // The clock starts: hooks out, a jellyfish up under each, every other fish a pale print with no name.
    await advance(5000);
    expect(stage().hookOf(2)!.object.visible).toBeTrue();
    expect(stage().hookOf(2)!.tag.visible).toBeTrue();
    await play(UP);
    expect(waiting()).toEqual([0, 1, 2, 3]);
    for (const id of ['usr_ana', 'usr_bo', 'usr_cy']) {
      expect(stage().shownOf(id)!.alpha).withContext(id).toBeCloseTo(C.lurker.pale, 6);
      expect(stage().fishOf(id)!.object.visible).withContext(id).toBeTrue();
      expect(stage().fishOf(id)!.label.visible).withContext(id).toBeFalse();
    }
    expect(stage().shows('usr_me')).toBeTrue();
    expect(stage().shownOf('usr_me')!.alpha).toBe(1);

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
    // the question ended at the last bite, a moment before the reveal: the places' swims start then
    const resultAt = server() - 500;
    await say(reveal(1, { right: 2, fastest: 'usr_me', players: HOOK_REVEAL(), nextAt: server() + 5000 }), 16);
    if (swimsAfter) for (const w of resultSwims(resultAt)) await say(w, 0);
    await play(32);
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

  it('draws the yellow edge round the player\'s own fish and no other', async () => {
    await hookRoundToReveal();
    const edged = [...stage()['fish']].filter(([, f]) => {
      const [edge] = (f.view.object.list[0] as Phaser.GameObjects.Container).list as Phaser.GameObjects.Graphics[];
      return edge.visible;
    });
    expect(stage()['fish'].size).toBeGreaterThan(2);
    expect(edged.map(([id]) => id)).toEqual(['usr_me']);
  });

  it('plays a hook round to its reveal and on to the ranking as a player', async () => {
    await hookRoundToReveal();
    expect(stage().shows('usr_ana')).toBeTrue();
    expect(stage().shownOf('usr_ana')!.alpha).toBe(1);
    expect(sees('Right! +850 points.  You are 1st of 4')).toBeTrue();
    expect(sees('The answer: c')).toBeTrue();
    await play(R.reveal.outcomeMs + R.reveal.reelMs + 400);
    // every fish that bit at the place the server gave it under its hook, the right ones side by side under hook 2
    expect(at('usr_me').x).toBeCloseTo(PLACE.usr_me.x, 0);
    expect(at('usr_me').y).toBeCloseTo(PLACE.usr_me.y, 0);
    expect(at('usr_cy').x).toBeCloseTo(PLACE.usr_cy.x, 0);
    expect(at('usr_cy').y).toBeCloseTo(PLACE.usr_cy.y, 0);
    // the wrong one reeled up out of the water with its hook and its line
    expect(at('usr_ana').x).toBeCloseTo(PLACE.usr_ana.x, 0);
    expect(at('usr_ana').y).toBeLessThan(C.sea.waterline);
    expect(stage().hookOf(0)!.object.y).toBeCloseTo(R.reveal.reelY, 0);
    expect(stage().hookOf(2)!.object.y).toBe(HOOK[2].y);
    // the unanswered one taken by the nearest jellyfish and held at its side; the others have sunk away
    await play(800);
    const hold = stage().heldOf('usr_bo')!;
    expect(hold.hook).toBe(0);
    expect(hold.ids).toEqual(['usr_bo']);
    expect(at('usr_bo').x).toBeCloseTo(hold.at.x, 0);
    expect(at('usr_bo').y).toBeCloseTo(hold.at.y, 0);
    expect(Math.hypot(hold.at.x - HOOK[0].x, hold.at.y - C.lurker.y)).toBeLessThan(150);
    expect(waiting()).toEqual([0]);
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

  it('breaks after a reveal: open sea and every fish, the taken one let go inked as it starts, in a cloud of ink, each fish where the server says (the ones that bit at their places under their hooks), a point for a tap; then the next question', async () => {
    await hookRoundToReveal();
    await play(R.reveal.outcomeMs + R.reveal.reelMs + 400);
    expect(stage().heldOf('usr_bo')).not.toBeNull();
    expect(stage().shownOf('usr_bo')!.slimed).toBeFalse();
    expect(stage().inkClouds).toBe(0);
    const held = round().visit!.live.state.swims;
    const again = async (id: string): Promise<void> => say(swim(id, held[id].from, held[id].to, held[id].at), 0);
    const near = (a: { x: number; y: number }, b: { x: number; y: number }, what: string): void => {
      expect(a.x).withContext(`${what} x`).toBeCloseTo(b.x, 0);
      expect(a.y).withContext(`${what} y`).toBeCloseTo(b.y, 0);
    };
    expect(at('usr_me').x).toBeCloseTo(PLACE.usr_me.x, 0);
    expect(at('usr_cy').x).toBeCloseTo(PLACE.usr_cy.x, 0);
    // the break: the jellyfish lets Bo go as it starts
    await say({ t: 'break', until: server() + 5000, rainbow: 'usr_me', slimed: ['usr_bo'] }, 16);
    // the server then says every swim again as it stands: the ones that bit at their places, each with the result's `at`
    for (const id of ['usr_me', 'usr_cy', 'usr_ana']) await again(id);
    // the reeled one comes back from the line without jumping, the others do not move
    const reeled = at('usr_ana');
    expect(reeled.y).toBeLessThan(PLACE.usr_ana.y - 100);
    await play(16);
    const step = Math.hypot(at('usr_ana').x - reeled.x, at('usr_ana').y - reeled.y);
    expect(step).toBeGreaterThan(0);
    expect(step).toBeLessThanOrEqual(R.catchUp.perMs * 100 + 1e-6);
    near(at('usr_me'), PLACE.usr_me, 'me');
    near(at('usr_cy'), PLACE.usr_cy, 'cy');
    await play(128);
    expect(stage().heldOf('usr_bo')).toBeNull();
    expect(stage().inkClouds).toBe(1);
    expect(stage().shownOf('usr_bo')!.slimed).toBeTrue();
    // open sea: no hook, no jellyfish once it has sunk, no question strip; every fish and the rainbow; a quiet line
    expect(stage().hookOf(0)!.object.visible).toBeFalse();
    expect(stage().hookOf(2)!.tag.visible).toBeFalse();
    expect((round() as unknown as { strip: unknown }).strip).toBeNull();
    expect(sees('Next question in 5')).toBeTrue();
    expect(stage().shownOf('usr_me')!.rainbow).toBeTrue();
    for (const r of ROSTER) expect(stage().shows(r.id)).withContext(r.id).toBeTrue();
    // free, inked, and standing where its swim puts it: Bo none, so its slot
    await play(Math.max(R.puffMs, C.lurker.sinkMs));
    expect(stage().inkClouds).toBe(0);
    expect(waiting()).toEqual([]);
    expect(stage().shownOf('usr_bo')!.slimed).toBeTrue();
    await play(1000);
    expect(at('usr_bo')).toEqual(slotPoint(2));
    // nobody was put back on a slot: the fish that bit keep their places under their hooks
    expect(at('usr_ana')).toEqual(PLACE.usr_ana);
    near(at('usr_me'), PLACE.usr_me, 'me');
    near(at('usr_cy'), PLACE.usr_cy, 'cy');
    // a swim that only repeats the one held (the server says it again at the next break and open) moves nobody
    await again('usr_cy');
    await play(200);
    near(at('usr_cy'), PLACE.usr_cy, 'cy again');
    // every swim is seen, and a tap, on a hook's place too, is a point; the fish swims from its place for it
    await say(swim('usr_ana', PLACE.usr_ana, { x: 300, y: 700 }, server()));
    await advance(2000, 2000);
    expect(at('usr_ana')).toEqual({ x: 300, y: 700 });
    expect(sees('Next question in 3')).toBeTrue();
    const before = sent('tap').length;
    await press(HOOK[0].x, HOOK[0].y);
    expect(sent('tap').slice(before)).toEqual([{ t: 'tap', x: HOOK[0].x, y: HOOK[0].y }]);
    await say(swim('usr_me', PLACE.usr_me, HOOK[0], server()));
    await advance(2000, 2000);
    expect(at('usr_me')).toEqual(HOOK[0]);

    // the next question: no fish put back, the server says my swim again as it stands, Bo still inked and in no hold, the hooks home
    await opens(o => question(2, { opensAt: o, slimed: ['usr_bo'], rainbow: 'usr_me' }));
    await say(swim('usr_me', PLACE.usr_me, HOOK[0], round().visit!.live.state.swims['usr_me'].at), 0);
    await faded();
    expect(sees('Next question in')).toBeFalse();
    await play(500);
    expect(at('usr_me')).toEqual(HOOK[0]);
    expect(at('usr_ana')).toEqual({ x: 300, y: 700 });
    near(at('usr_cy'), PLACE.usr_cy, 'cy at the next lead-in');
    expect(at('usr_bo')).toEqual(slotPoint(2));
    expect(stage().heldOf('usr_bo')).toBeNull();
    expect(stage().shownOf('usr_bo')!.slimed).toBeTrue();
    expect(stage().shownOf('usr_me')!.rainbow).toBeTrue();
    expect(stage().shownOf('usr_ana')!.streak).toBe(0);
    expect(stage().hookOf(0)!.object.visible).toBeFalse();
    await advance(5000, 5000);
    expect(at('usr_me')).toEqual(HOOK[0]);
    expect(stage().heldOf('usr_bo')).toBeNull();
    expect(stage().hookOf(0)!.object.y).toBe(HOOK[0].y);
  });

  it('shows a watching host every fish in full all the time, the count, and the jellyfish', async () => {
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    expect(sees('Watching')).toBeTrue();
    await advance(5000);
    await say(swim('usr_ana', slotPoint(1), HOOK[0], server()));
    await say({ t: 'count', answered: 2, of: 4 });
    for (let i = 0; i < 4; i++) {
      await advance(300, 19);
      for (const r of ROSTER.slice(1)) expect(stage().shows(r.id)).withContext(r.id).toBeTrue();
    }
    expect(at('usr_ana').y).toBeLessThan(slotPoint(1).y);
    expect(waiting()).toEqual([0, 1, 2, 3]);
    expect(stage().shownOf('usr_ana')!.alpha).toBeGreaterThan(C.lurker.pale);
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
    expect(sees('Starts in')).toBeTrue();
    expect(sees('then type your answer')).toBeFalse();
    expect(field()).toBeNull();
    expect(stage().net).toBeNull();
    await advance(5000);
    expect(field()).not.toBeNull();
    expect(stage().net).not.toBeNull();
    expect(waiting()).toEqual([]);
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
    expect(stage().heldOf('usr_bo')).toBeNull();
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
    await faded();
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
    await faded();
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
    await faded();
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
    await faded();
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
    // mid-question: the hooks out, the jellyfish coming up, my own swim
    const S = 1_000_000;
    const q = question(3, { opensAt: S - 4000 });
    await studentIn({ phase: 'question', question: q, swims: [swim('usr_me', slotPoint(0), HOOK[1], S - 10_000)], count: { t: 'count', answered: 1, of: 4 } });
    await until(() => active(SCENE.round), 'the round');
    expect(stage().hookOf(1)!.object.visible).toBeTrue();
    await play(64);
    expect(waiting()).toEqual([0, 1, 2, 3]);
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
    await play(TAKEN);
    expect(stage().heldOf('usr_bo')).not.toBeNull();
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
    await faded();
    expect(sees('Resuming…')).toBeFalse();
  });

  describe('a person who is not a member of the open question (joined late, or away when it opened)', () => {
    const S = 1_000_000;
    const LINE = 'You can answer the next question.';
    const late = (q: QuestionMsg): QuestionMsg => ({ ...q, member: false });
    const lineShown = (): boolean => texts(round()).includes(LINE);

    it('in a hook question\'s clock: the line, no hook, tag or point sent; the line stays through its reveal and goes with it; the next question plays', async () => {
      const q = late(question(3, { opensAt: S - 4000 }));
      await studentIn({ phase: 'question', question: q, count: { t: 'count', answered: 1, of: 3 } });
      await until(() => active(SCENE.round), 'the round');
      expect(lineShown()).toBeTrue();
      expect(stage().hookOf(1)!.object.visible).toBeTrue();
      await press(HOOK[1].x, HOOK[1].y);
      const tag = stage().hookTargets()[2].tag!;
      await press((tag.left + tag.right) / 2, (tag.top + tag.bottom) / 2);
      await press(800, 700);
      await advance(NET.tapGapMs * 2);
      expect(sent('tap')).toEqual([]);

      const rows = [row('usr_ana', 'right', 2, 900, 900, 1, 1), row('usr_bo', 'wrong', 0, 0, 0, 0, 2), row('usr_cy', 'none', null, 0, 0, 0, 2), row('usr_me', 'none', null, 0, 0, 0, 2)];
      await say(reveal(3, { right: 2, players: rows, nextAt: server() + 3000 }));
      expect(sees('No answer.')).toBeTrue();
      expect(lineShown()).withContext('through the reveal').toBeTrue();
      await press(800, 700);
      expect(sent('tap')).toEqual([]);
      await say({ t: 'break', until: server() + 9000, rainbow: null, slimed: ['usr_me'] });
      await faded();
      expect(lineShown()).withContext('gone with the reveal').toBeFalse();
      await press(800, 700);
      expect(sent('tap')).toEqual([{ t: 'tap', x: 800, y: 700 }]);
      await say(question(4, { opensAt: server() + 5000 }));
      expect(lineShown()).toBeFalse();
      await advance(5100);
      await press(HOOK[1].x, HOOK[1].y);
      expect(sent('tap').at(-1)).toEqual({ t: 'tap', hook: 1 });
    });

    it('in a hook question\'s lead-in: the line and a point that swims, then nothing once the clock runs', async () => {
      await studentIn({ phase: 'lead-in', question: late(question(3, { opensAt: S + 4000 })) });
      await until(() => active(SCENE.round), 'the round');
      expect(lineShown()).toBeTrue();
      expect(sees('Starts in')).toBeTrue();
      await press(800, 700);
      expect(sent('tap')).toEqual([{ t: 'tap', x: 800, y: 700 }]);
      await advance(4500);
      expect(lineShown()).toBeTrue();
      await press(HOOK[1].x, HOOK[1].y);
      await press(900, 700);
      await advance(NET.tapGapMs * 2);
      expect(sent('tap')).toEqual([{ t: 'tap', x: 800, y: 700 }]);
    });

    it('in a net question: no typing bar, so no answer by any path, a point that swims, and the line', async () => {
      await studentIn({ phase: 'question', question: late(fill(3, { opensAt: S - 2000 })), clock: { t: 'clock', deadline: S + 18_000, safe: false } });
      await until(() => active(SCENE.round), 'the round');
      await play(600);
      expect(field()).toBeNull();
      expect(lineShown()).toBeTrue();
      expect(round().visit!.live.canAnswer()).toBeFalse();
      expect(round().visit!.live.answer('Hà Nội')).toBeFalse();
      await press(800, 700);
      expect(sent('tap')).toEqual([{ t: 'tap', x: 800, y: 700 }]);
      await advance(1000);
      expect(sent('answer')).toEqual([]);
      expect(field()).toBeNull();
    });

    it('shows the line again after a reconnect inside that question, and not after one in the next', async () => {
      const q = late(question(3, { opensAt: S - 4000 }));
      await studentIn({ phase: 'question', question: q });
      await until(() => active(SCENE.round), 'the round');
      expect(lineShown()).toBeTrue();
      h.live.net.last.drop(CLOSE.broken);
      await play(48);
      await faded();
      expect(lineShown()).withContext('the reconnecting board covers it').toBeFalse();
      await advance(NET.backoffBaseMs);
      await letIn(joined('usr_me', { phase: 'question', question: q, players: STANDING }, { host: 'usr_teacher', now: h.live.time.t + offset }));
      expect(lineShown()).toBeTrue();
      await press(HOOK[1].x, HOOK[1].y);
      expect(sent('tap')).toEqual([]);
      h.live.net.last.drop(CLOSE.broken);
      await advance(NET.backoffCeilingMs);
      const next = question(4, { opensAt: h.live.time.t + offset - 1000 });
      await letIn(joined('usr_me', { phase: 'question', question: next, players: STANDING }, { host: 'usr_teacher', now: h.live.time.t + offset }));
      await faded();
      expect(lineShown()).toBeFalse();
      await press(HOOK[1].x, HOOK[1].y);
      expect(sent('tap')).toEqual([{ t: 'tap', hook: 1 }]);
    });

    it('never shows the line to a watching host, whatever the snapshot says', async () => {
      await hostIn({ phase: 'question', question: late(question(3, { opensAt: S - 4000 })), count: { t: 'count', answered: 1, of: 3 } });
      await until(() => active(SCENE.round), 'the round');
      expect(texts(round())).toContain('Watching');
      expect(lineShown()).toBeFalse();
      await advance(1000);
      expect(lineShown()).toBeFalse();
    });

    it('dims the round under its board with Back when the server asks to choose after a reconnect; Back goes Home and nothing is left or sent', async () => {
      await studentIn({ phase: 'question', question: question(3, { opensAt: S - 4000 }) });
      await until(() => active(SCENE.round), 'the round');
      h.live.net.last.drop(CLOSE.broken);
      await advance(NET.backoffBaseMs);
      expect(h.live.net.sockets.length).toBe(2);
      const second = h.live.net.last;
      second.open();
      second.say({ t: 'choose', look: 'koi' });
      await play(48);
      expect(sees('The game asks you to pick a fish.')).toBeTrue();
      expect(sees('Go back and join again to pick one.')).toBeTrue();
      expect(buttonsOf(round(), 'Join game').length).toBe(0);
      // the dim takes the taps meant for the sea
      await press(HOOK[1].x, HOOK[1].y);
      await press(800, 700);
      await advance(5000);
      expect([...new Set(second.sent.map(m => m.t))]).toEqual(['auth', 'ping']);
      tap(buttonsOf(round(), 'Back')[0]);
      await until(() => active(SCENE.home), 'Home');
      expect(second.clientClosed).toBe(1000);
      expect(h.live.timers()).toBe(0);
      expect(h.live.listeners()).toBe(0);
      expect(h.live.visits.current).toBeNull();
      await advance(NET.wakeWindowMs);
      expect(h.live.net.sockets.length).toBe(2);
    });

    it('takes a join during the reveal, with no line of the reader\'s: the class\'s result, the line, then the break\'s board with the reader\'s row', async () => {
      const others = HOOK_REVEAL().filter(r => r.id !== 'usr_me');
      await studentIn({
        phase: 'reveal', question: late(question(3, { opensAt: S - 30_000 })), reveal: reveal(3, { right: 2, players: others, nextAt: S + 2000 }),
        players: STANDING.filter(x => x.id !== 'usr_me'),
      });
      await until(() => active(SCENE.round), 'the round');
      expect(sees('1 of 3 right')).toBeTrue();
      expect(lineShown()).toBeTrue();
      await say({ t: 'break', until: server() + 9000, rainbow: null, slimed: [] });
      await faded();
      expect(lineShown()).toBeFalse();
      expect(texts(round())).toContain('YOU');
      expect(texts(round())).toContain('me');
      // and the next reveal, with the reader's line of no answer, then its break's board
      await say(question(4, { opensAt: server() - 100 }));
      await say(reveal(4, { right: 2, players: [...HOOK_REVEAL().filter(r => r.id !== 'usr_me'), row('usr_me', 'none', null, 0, 0, 0, 4)], nextAt: server() + 2000 }));
      expect(sees('No answer.  You are 4th of 4')).toBeTrue();
      await say({ t: 'break', until: server() + 9000, rainbow: null, slimed: ['usr_me'] });
      expect(texts(round())).toContain('YOU');
    });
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

  it('puts a speaker in the menu, beside its close and clear of the title: it switches all sound and the menu stays open; the corner has none', async () => {
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    await advance(5000);
    const named = (name: string): Phaser.GameObjects.Container[] => shown(round()).filter((o): o is Phaser.GameObjects.Container => o instanceof Phaser.GameObjects.Container && o.name === name);
    expect(named('sound-on').length).withContext('none before the menu opens').toBe(0);
    await openMenu();
    const speaker = named('sound-on');
    expect(speaker.length).toBe(1);
    const box = speaker[0].getBounds();
    expect(Phaser.Geom.Rectangle.ContainsRect(menuShown()!.box, box)).toBeTrue();
    expect(Phaser.Geom.Intersects.RectangleToRectangle(box, icon('close')!.getBounds())).withContext('clear of the close').toBeFalse();
    for (const t of shown(round()).filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.depth >= C.round.menu.depth)) {
      expect(Phaser.Geom.Intersects.RectangleToRectangle(box, t.getBounds())).withContext(`clear of "${t.text}"`).toBeFalse();
    }
    tap(speaker[0]);
    await play(16);
    expect(h.sound.enabled).toBeFalse();
    expect(round().menu).withContext('the menu stays open').not.toBeNull();
    expect(named('sound-on').length).toBe(0);
    expect(named('sound-off').length).toBe(1);
    tap(named('sound-off')[0]);
    await play(16);
    expect(h.sound.enabled).toBeTrue();
    expect(named('sound-on').length).toBe(1);
    // the lobby played once and Home stopped once on the way in: the round and its menu add neither
    expect(h.sound.plays).withContext('the round never starts the tune').toBe(1);
    expect(h.sound.stops).withContext('nor stops it').toBe(1);
  });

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

  it('paints a held button pressed, through a redraw, and puts it back on release, elsewhere or a move off it; no button\'s size or hit box changes', async () => {
    relooks = 0;
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    await advance(5000);
    const centre = (b: Phaser.GameObjects.Container): [number, number] => [b.getBounds().centerX, b.getBounds().centerY];
    const dip = C.ui.button.press.dip;
    /** An icon button's drawing lies on the plate and dips with it. */
    const iconY = (b: Phaser.GameObjects.Container): number => (b.list[1] as Phaser.GameObjects.Graphics).y;

    const gear = icon('gear')!;
    const box = { w: gear.width, h: gear.height, hit: { ...gear.input!.hitArea } };
    expect(iconY(gear)).toBe(0);
    mouse(h.game, 'down', ...centre(gear));
    expect(iconY(gear)).withContext('held').toBe(dip);
    await advance(1000); // the clock ticks: the gear is drawn again while held
    const again = icon('gear')!;
    expect(again).not.toBe(gear);
    expect(iconY(again)).withContext('held through the redraw').toBe(dip);
    expect([again.width, again.height, { ...again.input!.hitArea }]).toEqual([box.w, box.h, box.hit]);
    mouse(h.game, 'up', ...centre(again));
    await play(4);
    expect(round().menu).toEqual({ confirming: false });

    // End game held, then released off it: back to rest, nothing asked
    const end = buttonsOf(round(), 'End game')[0];
    const endBox = { w: end.width, h: end.height, hit: { ...end.input!.hitArea } };
    expect(caption(end).y).toBe(0);
    mouse(h.game, 'down', ...centre(end));
    expect(caption(end).y).withContext('held').toBe(dip);
    await relook();
    await play(4);
    const fresh = buttonsOf(round(), 'End game')[0];
    expect(fresh).not.toBe(end);
    expect(caption(fresh).y).withContext('held through a redraw').toBe(dip);
    expect([fresh.width, fresh.height, { ...fresh.input!.hitArea }]).toEqual([endBox.w, endBox.h, endBox.hit]);
    mouse(h.game, 'up', 60, 860);
    await play(4);
    expect(caption(fresh).y).withContext('released elsewhere').toBe(0);
    expect(round().menu).toEqual({ confirming: false });
    // held, then the pointer leaves it: back to rest
    mouse(h.game, 'down', ...centre(fresh));
    expect(caption(fresh).y).toBe(dip);
    mouseMove(h.game, 60, 860, true);
    expect(caption(fresh).y).withContext('the pointer left').toBe(0);
    mouse(h.game, 'up', 60, 860);
    await play(4);
    // a plain press still asks
    mouse(h.game, 'down', ...centre(fresh));
    mouse(h.game, 'up', ...centre(fresh));
    await play(4);
    expect(round().menu).toEqual({ confirming: true });
  });

  it('still opens the menu when a finger presses the gear, the mouse presses it too, the clock redraws it and the finger lifts over it (the look never decides the action)', async () => {
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    await advance(5000);
    const centre = (b: Phaser.GameObjects.Container): [number, number] => [b.getBounds().centerX, b.getBounds().centerY];
    const gear = icon('gear')!;
    const input = h.game.input;
    input.addPointer(1);
    const finger = input.pointers[1];
    finger.isDown = true;
    finger.downTime = performance.now();
    gear.emit('pointerdown', finger);
    mouse(h.game, 'down', ...centre(gear));
    await advance(1000); // the clock's tick draws the gear again, the pointers' presses re-emitted in pointer order
    const again = icon('gear')!;
    expect(again).not.toBe(gear);
    again.emit('pointerup', finger);
    finger.isDown = false;
    await play(4);
    expect(round().menu).toEqual({ confirming: false });
    mouse(h.game, 'up', 800, 600);
    await play(4);
    expect((icon('gear')!.list[1] as Phaser.GameObjects.Graphics).y).withContext('the look is not stuck').toBe(0);
  });

  it('fires the gear once when the first of two pointers pressing it lets go over it, and the second one\'s release then fires nothing, as before the look existed', async () => {
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    await advance(5000);
    const gear = icon('gear')!;
    const mouseP = { id: 0 } as Phaser.Input.Pointer;
    const finger = { id: 1 } as Phaser.Input.Pointer;
    gear.emit('pointerdown', mouseP);
    gear.emit('pointerdown', finger);
    expect(round().menu).toBeNull();
    gear.emit('pointerup', mouseP);
    expect(round().menu).withContext('the first release fires').toEqual({ confirming: false });
    gear.emit('pointerup', finger); // the gear toggles: a second firing would close the menu
    expect(round().menu).withContext('the second release fires nothing').toEqual({ confirming: false });
  });

  it('leaves no pointer listener on the scene from a held button: redrawn through keepPress, released elsewhere and destroyed while held (a stopped scene is Phaser cleanup, not asserted)', async () => {
    relooks = 0;
    await hostIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o }));
    await advance(5000);
    const centre = (b: Phaser.GameObjects.Container): [number, number] => [b.getBounds().centerX, b.getBounds().centerY];
    const input = round().input;
    const counts = (): number[] => [Phaser.Input.Events.POINTER_UP, Phaser.Input.Events.POINTER_UP_OUTSIDE].map(e => input.listenerCount(e));
    const rest = counts();
    // held, then drawn again by the clock's tick: one pair of listeners, the old button's gone
    const gear = icon('gear')!;
    mouse(h.game, 'down', ...centre(gear));
    expect(counts()).toEqual(rest.map(n => n + 1));
    await advance(1000);
    expect(icon('gear')).not.toBe(gear);
    expect(counts()).withContext('redrawn while held').toEqual(rest.map(n => n + 1));
    mouse(h.game, 'up', 800, 600);
    expect(counts()).withContext('released elsewhere').toEqual(rest);
    // held, then destroyed
    mouse(h.game, 'down', ...centre(icon('gear')!));
    expect(counts()).toEqual(rest.map(n => n + 1));
    icon('gear')!.destroy();
    expect(counts()).withContext('destroyed while held').toEqual(rest);
    mouse(h.game, 'up', 800, 600);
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
    await faded();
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
    await faded();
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
    await faded();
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
    await faded();
    expect(sees('Reconnecting…')).toBeFalse();
    expect(field()).not.toBeNull();
    expect(field()!.querySelector('input')!.value).toBe('Hà');

    // a connection that never comes back still has its way out
    h.live.net.last.drop(CLOSE.broken);
    await play(48);
    await faded();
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
        h.live.net.last.drop(CLOSE.roomClosed, 'The host closed the room.');
      }, 'The host closed the room.'], // a player's own words, given the host's reason: the host sees "The room was closed."
      [() => (round().visit!.live as unknown as { setStatus(s: Status): void }).setStatus({ kind: 'over', why: 'mystery' as never, reason: null }), 'This visit to the room is over.'],
    ];
    for (const [end, words] of finals) {
      await studentIn({ phase: 'question', question: question(2, { opensAt: 1_000_000 - 3000 }) });
      await until(() => active(SCENE.round), 'the round');
      end();
      await advance(0);
      await faded();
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
    await faded();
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

  it('keeps a full class of long names clear of their points in the ranking, and the badge\'s longest line inside its box', async () => {
    await netRoundOpen();
    const rows = Array.from({ length: 30 }, (_, i) => ({ id: `usr_${i}`, name: 'Nguyễn Hoàng Bảo Trâm', look: 'koi', points: 25_000 - i * 100, place: i + 1 }));
    const line = shown(round()).find((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.text.startsWith('Question '))!;
    line.setText('Question 30 of 30');
    expect(line.width).toBeLessThan(R.badge.w - 16);
    await say(ended(rows));
    await until(() => active(SCENE.ranking), 'the ranking');
    const all = shown(h.game.scene.getScene(SCENE.ranking)).filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text);
    for (const row of rows.slice(3)) {
      const won = all.find(t => t.text === row.points.toLocaleString('en-US'))!;
      const name = all.find(t => t.originX === 0 && t.y === won.y && t.x < won.x && t.x > won.x - R.ranking.columnW)!;
      expect(name.text.length).withContext(`${row.place}: still a name`).toBeGreaterThan(8);
      expect(name.x + name.width).withContext(`${row.place}: clear of its points`).toBeLessThan(won.x - won.width);
    }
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

  // ---- Step 6: the host ended the game or closed the room ----

  const NOTICE = 'The host ended the game.';
  const CLOSED = 'The host closed the room.';
  const HOST_END = R.hostEndMs;
  /** The number in "Back to Home in N" on `scene`, or null when no such line shows. */
  const countOf = (scene: Phaser.Scene): number | null => {
    const line = texts(scene).find(t => t.startsWith('Back to Home in '));
    return line === undefined ? null : Number(line.slice('Back to Home in '.length));
  };
  const finalRows = [{ id: 'usr_me', name: 'me', look: 'koi', points: 0, place: 1 }];

  /** Nothing the scenes made stays after Home shows: no visit, socket, timer or listener. */
  async function nothingLeft(): Promise<void> {
    expect(h.live.visits.current).toBeNull();
    await h.live.time.advance(NET.deadMs * 3);
    expect(h.live.timers()).toBe(0);
    expect(h.live.listeners()).toBe(0);
    expect(h.live.net.sockets.length).toBe(1);
  }

  /**
   * Taps `scene`'s Back in the very frame its count crosses 0 (before its update, as a real press is) and steps on:
   * Home must be started once and the visit ended once.
   */
  async function backAtTheCountsEnd(scene: Phaser.Scene, startedAt: () => number | null, back: () => Phaser.GameObjects.Container): Promise<void> {
    const start = spyOn(scene.scene, 'start').and.callThrough();
    const end = spyOn(h.live.visits, 'end').and.callThrough();
    let tapped = 0;
    const press = (t: number): void => {
      const at = startedAt();
      if (at !== null && t - at >= HOST_END && tapped === 0) {
        tapped++;
        tap(back());
      }
    };
    scene.events.on(Phaser.Scenes.Events.UPDATE, press);
    await play(HOST_END + 1500);
    expect(tapped).withContext('the press came in the crossing frame').toBe(1);
    expect(active(SCENE.home)).toBeTrue();
    expect(start).toHaveBeenCalledTimes(1);
    expect(end).toHaveBeenCalledTimes(1);
  }

  it('shows an early end to a player over the ranking with a count, goes Home by itself after 10 s, and leaves nothing behind', async () => {
    await netRoundOpen();
    const socket = h.live.net.last;
    await say(ended(finalRows, true));
    await until(() => active(SCENE.ranking), 'the ranking');
    const ranking = h.game.scene.getScene(SCENE.ranking) as RankingScene;
    expect(sees(NOTICE, ranking)).toBeTrue();
    expect(sees('ended early', ranking)).toBeTrue();
    expect(sees('You came 1st of 1 with 0 points', ranking)).toBeTrue();
    // no resting on the notice: it counts down, never up, to the end
    let last = countOf(ranking)!;
    expect(last).toBe(10);
    for (let i = 0; i < 8; i++) {
      await play(1000);
      const now = countOf(ranking)!;
      expect(now).toBeLessThanOrEqual(last);
      last = now;
    }
    expect(last).toBeLessThanOrEqual(2);
    expect(active(SCENE.ranking)).toBeTrue();
    await play(HOST_END - 8000 + 1500);
    expect(active(SCENE.home)).toBeTrue();
    expect(active(SCENE.ranking)).toBeFalse();
    expect(socket.clientClosed).not.toBeNull();
    await nothingLeft();
  });

  it('lets Back leave sooner than the count on the ranking after an early end, and once when the count ends in the same frame', async () => {
    await netRoundOpen();
    await say(ended(finalRows, true));
    await until(() => active(SCENE.ranking), 'the ranking');
    const ranking = h.game.scene.getScene(SCENE.ranking) as RankingScene;
    await play(2000);
    expect(countOf(ranking)).toBeLessThan(10);
    tap(buttonsOf(ranking, 'Back')[0]);
    await until(() => active(SCENE.home), 'Home');
    expect(h.live.visits.current).toBeNull();
    await clock.destroy(h.game);

    await netRoundOpen();
    await say(ended(finalRows, true));
    await until(() => active(SCENE.ranking), 'the ranking');
    const again = h.game.scene.getScene(SCENE.ranking) as RankingScene;
    await backAtTheCountsEnd(again, () => (again as unknown as { since: number | null }).since, () => buttonsOf(again, 'Back')[0]);
  });

  it('shows no notice to the host who ended the game, for a game that was played to its end, or for a saved ranking', async () => {
    await hostIn({ phase: 'question', question: question(3, { opensAt: 1_000_000 - 3000 }) });
    await until(() => active(SCENE.round), 'the round');
    await say(ended(finalRows, true));
    await until(() => active(SCENE.ranking), 'the ranking');
    let ranking = h.game.scene.getScene(SCENE.ranking);
    expect(sees('ended early', ranking)).toBeTrue();
    expect(sees(NOTICE, ranking)).toBeFalse();
    expect(countOf(ranking)).toBeNull();
    await play(HOST_END + 2000);
    expect(active(SCENE.ranking)).toBeTrue();
    await clock.destroy(h.game);

    // a player, but the game ran out of questions
    await netRoundOpen();
    await say(ended(finalRows, false));
    await until(() => active(SCENE.ranking), 'the ranking');
    ranking = h.game.scene.getScene(SCENE.ranking);
    expect(sees(NOTICE, ranking)).toBeFalse();
    expect(countOf(ranking)).toBeNull();
    await play(HOST_END + 2000);
    expect(active(SCENE.ranking)).toBeTrue();
    await clock.destroy(h.game);

    // a saved ranking read from Home, marked "ended early"
    await boot({ finished: [finishedGame(1, true)] });
    tap(buttonsOf(h.game.scene.getScene(SCENE.home), 'Ranking')[0]);
    await play(48);
    h.calls.rankings[0].resolve({ id: 'fgm_1', quizTitle: 'Finished 1', finishedAt: 1_700_000_000_000, endedEarly: true, ranking: [{ id: 'usr_a', name: 'A', look: 'guppy', points: 10, place: 1 }] });
    await until(() => active(SCENE.ranking), 'the ranking');
    ranking = h.game.scene.getScene(SCENE.ranking);
    expect(sees('ended early', ranking)).toBeTrue();
    expect(countOf(ranking)).toBeNull();
    await play(HOST_END + 2000);
    expect(active(SCENE.ranking)).toBeTrue();
  });

  /** A player's round, then the room closed from outside: the engine ends the visit as `room-closed`. */
  async function closedUnder(who: 'player' | 'host', reason: string | null = CLOSED): Promise<void> {
    const snapshot = { phase: 'question' as const, question: question(2, { opensAt: 1_000_000 - 3000 }) };
    if (who === 'player') await studentIn(snapshot);
    else await hostIn(snapshot);
    await until(() => active(SCENE.round), 'the round');
    h.bridge.onIntent('refreshRoom', () => h.bridge.set({ room: null }));
    h.live.net.last.drop(CLOSE.roomClosed, reason ?? undefined);
    await advance(0);
  }

  it('tells a player the host closed the room with a count, goes Home by itself after 10 s without restarting on a redraw, and leaves nothing behind', async () => {
    await closedUnder('player');
    expect(sees(CLOSED)).toBeTrue();
    expect(sees('The room was closed.')).toBeFalse();
    expect(buttonsOf(round(), 'Back').length).toBe(1);
    expect(countOf(round())).toBe(10);
    await play(3000);
    const mid = countOf(round())!;
    expect(mid).toBeLessThanOrEqual(7);
    // the board drawn again keeps the count where it stood: it never goes up
    (round() as unknown as { hudKey: string }).hudKey = '';
    await play(64);
    expect(countOf(round())).toBeLessThanOrEqual(mid);
    expect(texts(round()).filter(t => t.startsWith('Back to Home in ')).length).toBe(1);
    await play(HOST_END - 3000 - 64 + 1500);
    expect(active(SCENE.home)).toBeTrue();
    expect(active(SCENE.round)).toBeFalse();
    await nothingLeft();
  });

  it('lets Back leave sooner than the count on a closed room, the count redrawing nothing, and once when the count ends in the same frame', async () => {
    await closedUnder('player');
    await play(2000);
    // the count's seconds draw nothing again, so a press on Back never lands on a new button
    const before = buttonsOf(round(), 'Back')[0];
    await play(1100);
    expect(buttonsOf(round(), 'Back')[0]).withContext('the count does not redraw the board').toBe(before);
    tap(buttonsOf(round(), 'Back')[0]);
    await until(() => active(SCENE.home), 'Home');
    expect(h.live.visits.current).toBeNull();
    await clock.destroy(h.game);

    await closedUnder('player');
    await backAtTheCountsEnd(round(), () => (round() as unknown as { closedAt: number | null }).closedAt, () => buttonsOf(round(), 'Back')[0]);
  });

  for (const [name, reason] of [["today's reason", 'The room closed.'], ['no reason', null], ['a near miss', 'The host closed the room']] as const) {
    it(`tells a player "The room was closed." with the count when the close carries ${name}, and goes Home after 10 s`, async () => {
      await closedUnder('player', reason);
      expect(sees('The room was closed.')).toBeTrue();
      expect(sees(CLOSED)).toBeFalse();
      expect(buttonsOf(round(), 'Back').length).toBe(1);
      expect(countOf(round())).toBe(10);
      await play(3000);
      expect(countOf(round())).toBeLessThanOrEqual(7);
      await play(HOST_END - 3000 + 1500);
      expect(active(SCENE.home)).toBeTrue();
      expect(active(SCENE.round)).toBeFalse();
      await nothingLeft();
    });
  }

  it('shows the host the board it has always had, with no count, whatever reason the close carries', async () => {
    for (const reason of [CLOSED, 'The room closed.', null]) {
      await closedUnder('host', reason);
      expect(sees('The room was closed.')).toBeTrue();
      expect(sees(CLOSED)).toBeFalse();
      expect(countOf(round())).toBeNull();
      await clock.destroy(h.game);
    }
  });

  it('shows the host the board it has always had for a room closed under the game, with no count and no leaving by itself', async () => {
    await closedUnder('host');
    expect(sees('The room was closed.')).toBeTrue();
    expect(sees(CLOSED)).toBeFalse();
    expect(countOf(round())).toBeNull();
    expect(buttonsOf(round(), 'Back').length).toBe(1);
    await play(HOST_END + 2000);
    expect(active(SCENE.round)).toBeTrue();
  });

  it('stands still under reduced motion: the rainbow, the jellyfish and their tentacles fade in place, the podium; the fish still swim; and it follows the setting live', async () => {
    await studentIn({ phase: 'lobby' });
    h.device.lessMotion = true;
    await opens(o => question(1, { opensAt: o, rainbow: 'usr_ana' }));
    await advance(5000);
    const ana = stage().fishOf('usr_ana')!;
    const fishTick = spyOn(ana, 'tick').and.callThrough();
    const lurkerTick = spyOn(stage().lurkerOf(0)!, 'tick').and.callThrough();
    await play(160);
    expect(fishTick.calls.all().every(c => c.args[1] === false)).toBeTrue();
    expect(lurkerTick).toHaveBeenCalled();
    expect(lurkerTick.calls.all().every(c => c.args[1] === false)).toBeTrue();
    expect(stage().lurkerOf(0)!.object.alpha).toBeLessThan(1);
    expect(stage().lurkerOf(0)!.object.y).toBe(C.lurker.y);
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

    // the tentacle fades in, already round the fish: no reach
    await say(reveal(1, { right: 2, players: HOOK_REVEAL(), nextAt: server() + 5000 }));
    await play(R.reveal.outcomeMs + 100);
    expect(stage().heldOf('usr_bo')).not.toBeNull();
    const tentacle = stage()['reveal']!.catches[0].tentacle!.object;
    expect(tentacle.alpha).toBeLessThan(1);
    expect((tentacle.list[tentacle.list.length - 1] as Phaser.GameObjects.Image).visible).toBeTrue();
    await play(R.reveal.reachMs);
    expect(tentacle.alpha).toBe(1);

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

  it('moves nothing under reduced motion: anglers, hooks, the jellyfish, the net, the gains and the lobby\'s sea stand still; the net fades in place', async () => {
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

    // a hook question's lead-in: the asker, an inked fish
    await opens(o => question(1, { opensAt: o, asker: 1, slimed: ['usr_bo'] }));
    await play(1000);
    before = poses(round(), roundFish());
    await play(800);
    expect(moved(before, poses(round(), roundFish()))).withContext('the lead-in').toEqual([]);

    // the question open: anglers and hooks
    await advance(5000);
    await play(UP);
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
    h.live.net.last.drop(CLOSE.roomClosed, 'The host closed the room.');
    await advance(0);
    expect(sees('The host closed the room.')).toBeTrue();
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
    await faded();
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
    await advance(5000 + R.puffMs + 200);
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

  it('brings back what was typed only in its own room and question (its number and its opening)', async () => {
    let started = false;
    const mine = room('usr_teacher', 'RUNNING').id;
    for (const [kept, shown] of [
      [{ room: 'rom_other', n: 1, text: 'Par' }, ''],
      [{ room: mine, n: 2, text: 'Par' }, ''],
      [{ room: mine, n: 1, early: 60_000, text: 'Par' }, ''],
      [{ room: mine, n: 1, text: 'Par' }, 'Par'],
    ] as const) {
      if (started) await clock.destroy(h.game);
      started = true;
      await studentIn({ phase: 'lobby' });
      // `opens` opens the question 5 s from now; `early` makes the draft one of a question that opened before it
      const opensAt = h.live.time.t + offset + 5000;
      h.game.registry.set(DRAFT_KEY, { room: kept.room, n: kept.n, opensAt: opensAt - ('early' in kept ? kept.early : 0), text: kept.text });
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
    await faded();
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
    await faded();
    expect(field()).toBeNull();
    expect(sees('Your answer: Hà Nội, sending…')).toBeTrue();

    // the socket breaks before the server read it; the snapshot says not answered
    h.live.net.last.drop(CLOSE.broken);
    await advance(NET.backoffBaseMs);
    expect(h.live.net.sockets.length).toBe(2);
    await letIn(joined('usr_me', { phase: 'question', question: q, answered: false, players: STANDING }, { host: 'usr_teacher', now: h.live.time.t + offset }));
    expect(field()).withContext('the bar for an answer the server never got').not.toBeNull();
    expect(field()!.querySelector('input')!.value).toBe('Hà Nội');
    await faded();
    expect(sees('sending…')).toBeFalse();
    submit();
    await advance(0);
    expect(sent('answer')).toEqual([{ t: 'answer', text: 'Hà Nội' }]);
    await faded();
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
    await faded();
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
    await faded();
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

  it('takes nothing of question 1 into question 1 of the course\'s next game after a reconnect: its lead-in shows, nothing typed or sent comes back', async () => {
    await netRoundOpen();
    type('Hà');
    h.live.net.last.drop(CLOSE.broken);
    await play(48);
    await advance(NET.backoffBaseMs);
    // that game ended without this page; the next game's question 1 is in its lead-in
    const next = fill(1, { opensAt: h.live.time.t + offset + 3000, text: 'The capital of France is ____.' });
    await letIn(joined('usr_me', { phase: 'lead-in', question: next, players: STANDING }, { host: 'usr_teacher', now: h.live.time.t + offset }));
    expect(round().visit!.live.phaseNow()).toBe('lead-in');
    expect(sees('Starts in')).toBeTrue();
    await faded();
    expect(field()).toBeNull();
    await advance(3500);
    expect(field()).not.toBeNull();
    expect(field()!.querySelector('input')!.value).withContext('nothing typed for the last game').toBe('');
    // an answer sent there, lost with a drop; the game after that is in its question 1's clock
    type('Paris');
    submit();
    await advance(0);
    expect(sent('answer')).toEqual([{ t: 'answer', text: 'Paris' }]);
    h.live.net.last.drop(CLOSE.broken);
    await advance(NET.backoffBaseMs);
    const after = fill(1, { opensAt: h.live.time.t + offset - 1000 });
    await letIn(joined('usr_me', { phase: 'question', question: after, answered: false, players: STANDING }, { host: 'usr_teacher', now: h.live.time.t + offset }));
    await faded();
    expect(field()).not.toBeNull();
    expect(field()!.querySelector('input')!.value).withContext('no answer of the last game').toBe('');
    expect(sees('Paris')).toBeFalse();
  });

  it('leaves the round for the Lobby of the room read again when a reconnect lands in a lobby: the next room\'s title, roster and, for its host, Start (a student\'s and a watching host\'s)', async () => {
    const S = 1_000_000;
    for (const as of ['player', 'host'] as const) {
      const q = question(3, { opensAt: S - 4000 });
      if (as === 'player') await studentIn({ phase: 'question', question: q });
      else await hostIn({ phase: 'question', question: q });
      await until(() => active(SCENE.round), 'the round');
      const visit = round().visit!;
      expect(visit.room.quizTitle).toBe('Quiz 1');
      let asked = 0;
      h.bridge.onIntent('refreshRoom', () => asked++);
      // the socket drops (no 4003); meanwhile the host closes room A and opens room B: the page's reconnect lands in B's lobby
      h.live.net.last.drop(CLOSE.broken);
      await advance(NET.backoffBaseMs);
      h.live.net.last.open();
      offset = S - h.live.time.t;
      await say(as === 'host'
        ? joined('usr_me', { phase: 'lobby', players: [] }, { host: 'usr_me', hostPlays: false, now: S })
        : joined('usr_me', { phase: 'lobby', players: [] }, { host: 'usr_teacher', now: S }));
      // until the room read answers: the round, dimmed under "Connecting…", and the room asked for once
      expect(active(SCENE.round)).withContext(as).toBeTrue();
      expect(sees('Connecting…')).withContext(as).toBeTrue();
      expect(asked).withContext(as).toBe(1);
      const next = { ...room(as === 'host' ? 'usr_me' : 'usr_teacher', 'LOBBY'), id: 'fgm_next', quizTitle: 'Quiz B' };
      h.bridge.set({ room: next });
      await until(() => active(SCENE.lobby), `the Lobby (${as})`);
      expect(active(SCENE.round)).withContext(as).toBeFalse();
      const lobby = h.game.scene.getScene(SCENE.lobby) as unknown as Phaser.Scene & { room: { id: string }; visit: { room: { id: string } } };
      expect(lobby.room.id).withContext(as).toBe('fgm_next');
      expect(lobby.visit.room.id).withContext(as).toBe('fgm_next');
      expect(visit.isClosed).withContext(`${as}: the visit to room A is closed`).toBeTrue();
      // the new visit's socket lands in B's lobby: B's title and roster, and Start for B's host
      await advance(0);
      h.live.net.last.open();
      h.live.net.last.say(as === 'host'
        ? joined('usr_me', { phase: 'lobby', players: [] }, { host: 'usr_me', hostPlays: false, now: S })
        : joined('usr_me', { phase: 'lobby', players: [] }, { host: 'usr_teacher', now: S }));
      h.live.net.last.say(as === 'host' ? roster(rosterRow('usr_zed', 0, 'koi')) : roster(rosterRow('usr_me', 0, 'koi'), rosterRow('usr_zed', 1, 'tang')));
      await play(48);
      expect(sees('Quiz B', lobby)).withContext(as).toBeTrue();
      expect(sees('Quiz 1', lobby)).withContext(as).toBeFalse();
      expect(sees('zed', lobby)).withContext(as).toBeTrue();
      expect(sees('ana', lobby)).withContext(as).toBeFalse();
      expect(buttonsOf(lobby, 'Start').length).withContext(as).toBe(as === 'host' ? 1 : 0);
      if (as === 'player') await clock.destroy(h.game);
    }
  });

  it('goes Home, not to a Lobby of the last room, when the room read after a reconnect into a lobby finds none or does not answer', async () => {
    const S = 1_000_000;
    for (const answer of ['none', 'silent'] as const) {
      await studentIn({ phase: 'question', question: question(3, { opensAt: S - 4000 }) });
      await until(() => active(SCENE.round), 'the round');
      const visit = round().visit!;
      if (answer === 'none') h.bridge.onIntent('refreshRoom', () => h.bridge.set({ room: null }));
      h.live.net.last.drop(CLOSE.broken);
      await advance(NET.backoffBaseMs);
      h.live.net.last.open();
      offset = S - h.live.time.t;
      await say(joined('usr_me', { phase: 'lobby', players: [] }, { host: 'usr_teacher', now: S }));
      if (answer === 'silent') {
        expect(sees('Connecting…')).toBeTrue();
        await play(NET.roomCheckMs - 500);
        expect(active(SCENE.round)).withContext('still waiting').toBeTrue();
        await play(1000);
      }
      await until(() => active(SCENE.home), `Home (${answer})`);
      expect(active(SCENE.lobby)).withContext(answer).toBeFalse();
      expect(visit.isClosed).withContext(answer).toBeTrue();
      expect(h.live.net.sockets.filter(x => x.isOpen).length).withContext(`${answer}: no socket left open`).toBe(0);
      if (answer === 'none') {
        expect(sees('The room was closed.', h.game.scene.getScene(SCENE.home))).toBeTrue();
        await clock.destroy(h.game);
      }
    }
  });

  it('takes the bar away when the room is closed under it', async () => {
    await netRoundOpen();
    type('Hà');
    h.bridge.onIntent('refreshRoom', () => h.bridge.set({ room: null }));
    h.live.net.last.drop(CLOSE.roomClosed, 'The host closed the room.');
    await advance(0);
    await faded();
    expect(field()).toBeNull();
    expect(sees('The host closed the room.')).toBeTrue();
  });

  it('sends the hook whose tag is tapped, a tag moved down off the top bar included', async () => {
    await studentIn({ phase: 'lobby' });
    await opens(o => question(1, { opensAt: o, options: ['﷽'.repeat(200), 'b', 'c', 'd'] }));
    await advance(5000);
    expect(stage().fishOf('usr_ana')!.label.depth).toBeLessThan(LAYER.net); // a hook round's names stay under its box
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

    await say(swim('usr_me', slotPoint(0), HOOK[1], server() - 1500));
    await say({ t: 'locked', hook: 1 });
    // the question ended at the last bite, a moment before the reveal: the places' swims start then
    const resultAt = server() - 500;
    await say(reveal(1, {
      right: 2, nextAt: server() + 5000, players: [
        row('usr_me', 'wrong', 1, 0, 0, 0, 3), row('usr_ana', 'right', 2, 900, 900, 2, 1),
        row('usr_bo', 'none', null, 0, 0, 0, 3), row('usr_cy', 'right', 2, 700, 700, 3, 2),
      ],
    }), 0);
    // the server's places: Me alone under hook 1, Cy (the longer streak) then Ana under hook 2
    for (const w of [swim('usr_me', HOOK[1], { x: 620, y: 400 }, resultAt), swim('usr_ana', HOOK[2], { x: 1018, y: 400 }, resultAt), swim('usr_cy', HOOK[2], { x: 942, y: 400 }, resultAt)]) await say(w, 0);
    await play(R.reveal.outcomeMs + R.reveal.reelMs + 400);
    expect(poses4()).toEqual(['idle', 'cast', 'cast', 'idle']);
    expect(hooksShown()).toEqual([false, true, true, false]);
    expect(stage().hookOf(1)!.object.y).toBeCloseTo(R.reveal.reelY, 0);
    expect(stage().hookOf(2)!.object.y).toBe(HOOK[2].y);
    expect(Math.abs(at('usr_ana').x - HOOK[2].x)).toBeLessThan(DX + 1);
    expect(Math.abs(at('usr_me').x - HOOK[1].x)).toBeLessThan(DX + 1);
    expect(at('usr_ana').x).not.toBeCloseTo(at('usr_cy').x, 0);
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

  /** A class of `n` in a hook question's clock with `options`, me among them, then a reveal in which nobody answered. */
  async function nobodyAnswers(n: number, options: QuestionMsg['options'], right: number): Promise<string[]> {
    const ids = [...ROSTER.map(r => r.id), ...Array.from({ length: n - ROSTER.length }, (_, i) => `usr_x${i}`)];
    const players: Standing[] = ids.map((id, i) => ({ id, points: 0, streak: i % 7, place: 1 }));
    await studentIn({ phase: 'question', question: question(1, { opensAt: 1_000_000 - 2000, options }), players });
    await say(roster(...ids.map((id, i) => rosterRow(id, i, FISH_IDS[i % FISH_IDS.length]))));
    await until(() => active(SCENE.round), 'the round');
    await play(UP);
    await say(reveal(1, { right, fastest: null, nextAt: server() + 20_000, players: ids.map(id => row(id, 'none', null, 0, 0, 0, 1)) }), 0);
    return ids;
  }

  for (const { name, options, spots } of [
    { name: 'two', options: [null, 'Sai', 'Đúng', null], spots: [1, 2] },
    { name: 'three', options: ['6', '4', '5', null], spots: [0, 1, 2] },
  ]) {
    it(`sends jellyfish up under the ${name} answers in use only, and they take every fish of a class where nobody answered`, async () => {
      const ids = await nobodyAnswers(4, options, spots[0]);
      expect(waiting()).toEqual(spots);
      await play(TAKEN);
      for (const id of ids) expect(spots).withContext(id).toContain(stage().heldOf(id)!.hook);
    });
  }

  it('takes a whole class of 30 that did not answer: twelve tentacles at most, bunches of near one size, every fish at its own hold in the sea, mine named', async () => {
    const ids = await nobodyAnswers(30, ['a', 'b', 'c', 'd'], 2);
    await play(TAKEN);
    const catches = stage()['reveal']!.catches;
    expect(catches.length).toBe(12);
    expect(catches.flatMap(c => c.ids).sort()).toEqual([...ids].sort());
    const sizes = catches.map(c => c.ids.length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    for (const id of ids) {
      const hold = stage().heldOf(id)!;
      expect(Math.hypot(at(id).x - hold.at.x, at(id).y - hold.at.y)).withContext(id).toBeLessThan(2);
      expect(hold.at.y).withContext(id).toBeGreaterThan(C.sea.waterline + 100);
      expect(hold.at.y).withContext(id).toBeLessThan(C.ui.stage.h - 60);
      expect(stage().shownOf(id)!.named).withContext(id).toBe(id === 'usr_me');
    }
    expect(new Set(ids.map(id => JSON.stringify(stage().heldOf(id)!.at))).size).toBe(30);
    const mine = catches.find(c => c.ids.includes('usr_me'))!;
    expect(mine.ids[0]).toBe('usr_me');
    expect(mine.tentacle!.object.depth).toBe(LAYER.ownGrip);
  });

  it('draws a crowd on one hook without scale lines but for my own fish, fewer fish with them, and gives them back after the reveal', async () => {
    const ids = Array.from({ length: 12 }, (_, i) => (i === 0 ? 'usr_me' : `usr_x${i}`));
    await studentIn({ phase: 'question', question: question(1, { opensAt: 1_000_000 - 2000 }), players: ids.map(id => ({ id, points: 0, streak: 0, place: 1 })) });
    await say(roster(...ids.map((id, i) => rosterRow(id, i, FISH_IDS[i % FISH_IDS.length]))));
    await until(() => active(SCENE.round), 'the round');
    const crowded = ids.slice(0, C.fish.crowd + 1);
    const bare = (): string[] => ids.filter(id => stage()['fish'].get(id)!.bare);
    await play(200);
    expect(bare()).toEqual([]);
    await say(reveal(1, { right: 2, nextAt: server() + 5000, players: ids.map(id => (crowded.includes(id) ? row(id, 'right', 2, 500, 500, 1, 1) : row(id, 'wrong', 0, 0, 0, 0, 2))) }));
    await play(600);
    expect(bare()).toEqual(crowded.slice(1));
    expect(stage().shownOf('usr_me')!.scale).withContext('my own is bigger').toBeCloseTo(C.fish.own, 5);
    expect(stage().shownOf('usr_x1')!.scale).toBeCloseTo(1, 5);
    await say({ t: 'break', until: server() + 5000, rainbow: null, slimed: [] });
    await play(600);
    expect(bare()).toEqual([]);
  });

  it('takes a player whose tap came too late to bite: the reveal\'s row decides, not where the fish is', async () => {
    await studentIn({ phase: 'question', question: question(1, { opensAt: 1_000_000 - 2000 }) });
    await until(() => active(SCENE.round), 'the round');
    await play(UP);
    await say(swim('usr_me', slotPoint(0), HOOK[2], server()));
    await advance(100);
    await say(reveal(1, { right: 2, fastest: 'usr_cy', nextAt: server() + 8000, players: HOOK_REVEAL().map(r => (r.id === 'usr_me' ? row('usr_me', 'none', null, 0, 0, 0, 3) : r)) }), 0);
    await play(TAKEN);
    const hold = stage().heldOf('usr_me')!;
    expect(hold).not.toBeNull();
    expect(at('usr_me').x).toBeCloseTo(hold.at.x, 0);
    expect(at('usr_me').y).toBeCloseTo(hold.at.y, 0);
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

  // ---- The one question box and its time bar ----

  type Rect = { top: number; bottom: number; left: number; w: number };
  const stripNow = (): Rect | null => (round() as unknown as { strip: Rect | null }).strip;
  const barNow = (): { fraction: number; color: number } | null => (round() as unknown as { bar: { fraction: number; color: number } | null }).bar;
  const secondsLabel = (): Phaser.GameObjects.Text | null => (round() as unknown as { seconds: Phaser.GameObjects.Text | null }).seconds;
  const T = R.timeBar;

  it('keeps a hook question\'s box where it is from the lead-in through the question and the reveal, and through a rejoin', async () => {
    await studentIn({ phase: 'lobby' });
    const text = 'Which of these is the biggest city?';
    await opens(o => question(1, { opensAt: o, asker: 1, text }));
    const lead = stripNow()!;
    expect(lead).not.toBeNull();
    expect(lead.bottom).toBe(C.ui.stage.h - R.strip.edge);
    expect(lead.w).toBe(R.strip.w);
    await advance(5000);
    expect(stripNow()).toEqual(lead);
    await say(reveal(1, { right: 2, players: HOOK_REVEAL(), nextAt: server() + 5000 }));
    expect(stripNow()).toEqual(lead);
    expect(barNow()).toBeNull();
    // a person who lands in a fresh scene mid-question gets the same box: it depends on the text alone
    await clock.destroy(h.game);
    offset = 0;
    await studentIn({ phase: 'question', question: question(1, { opensAt: 1_000_000 - 4000, asker: 1, text }) });
    await until(() => active(SCENE.round), 'the round');
    expect(stripNow()).toEqual(lead);
  });

  it('lifts a typing question\'s box by the bar\'s room in the lead-in, the question and the reveal alike', async () => {
    await studentIn({ phase: 'lobby' });
    const q = await opens(o => fill(1, { opensAt: o, text: 'The capital of Viet Nam is ____.' }));
    const lead = stripNow()!;
    expect(lead.bottom).toBe(C.ui.stage.h - R.strip.edge - R.strip.barRoom);
    await advance(5000);
    expect(stripNow()).toEqual(lead);
    await say(reveal(1, {
      right: 'Hà Nội', net: 'torn', nextAt: server() + 5000,
      players: [row('usr_me', 'right', null, 900, 900, 1, 1), row('usr_ana', 'wrong', null, 0, 0, 0, 2), row('usr_bo', 'none', null, 0, 0, 0, 2), row('usr_cy', 'none', null, 0, 0, 0, 2)],
    }));
    expect(stripNow()).toEqual(lead);
  });

  it('grows the box for a long question and lets go of the room at its result, whose lines stay inside it', async () => {
    await studentIn({ phase: 'lobby' });
    const long = 'A very long question that goes on and on about many things so that it needs more than one line, ' + 'and then some more words to fill the box well past a few lines. '.repeat(6);
    await opens(o => question(1, { opensAt: o, asker: 1, text: long }));
    const lead = stripNow()!;
    const boxH = lead.bottom - lead.top;
    expect(boxH).toBeGreaterThan(R.strip.cellH + 2 * R.strip.pad);
    await advance(5000);
    expect(stripNow()).toEqual(lead);
    await say(reveal(1, { right: 2, players: HOOK_REVEAL(), nextAt: server() + 5000 }));
    const result = stripNow()!;
    expect(result.bottom).toBe(lead.bottom);
    expect(result.bottom - result.top).withContext('two lines need no more').toBeLessThanOrEqual(R.strip.cellH + 2 * R.strip.pad + 1);
    const r = shown(round()).filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.text.startsWith('Right!'));
    expect(r.length).toBe(1);
    expect(linesOf(r[0]).bottom).toBeLessThanOrEqual(result.bottom);
    expect(linesOf(r[0]).top).toBeGreaterThanOrEqual(result.top);
  });

  it('runs the time bar: full in the lead-in, draining with the clock, green then amber then red, none in the reveal', async () => {
    await studentIn({ phase: 'lobby' });
    const q = await opens(o => question(1, { opensAt: o, asker: 1, clockMs: 20_000 }));
    expect(barNow()!.fraction).toBe(1);
    expect(barNow()!.color).toBe(T.green);
    await advance(5000 + 10_000);
    const left = (q.opensAt + q.clockMs - server() - R.marginMs) / q.clockMs;
    expect(barNow()!.fraction).toBeCloseTo(left, 2);
    expect(barNow()!.fraction).toBeCloseTo(0.5, 1);
    await advance(1000);
    expect(barNow()!.fraction).toBeLessThan(T.half);
    expect(barNow()!.color).toBe(T.amber);
    await advance(5000);
    expect(barNow()!.fraction).toBeLessThan(T.quarter);
    expect(barNow()!.color).toBe(T.red);
    await say(reveal(1, { right: 2, players: HOOK_REVEAL(), nextAt: server() + 5000 }));
    expect(barNow()).toBeNull();
  });

  it('follows a typing question\'s moved deadline with the bar', async () => {
    const q = await netRoundOpen();
    await advance(10_000);
    expect(barNow()!.fraction).toBeCloseTo(0.5, 1);
    await say({ t: 'clock', deadline: q.opensAt + q.clockMs - 6000, safe: false });
    expect(barNow()!.fraction).toBeCloseTo((q.opensAt + q.clockMs - 6000 - server() - R.marginMs) / q.clockMs, 2);
    expect(barNow()!.fraction).toBeLessThan(0.3);
    await say({ t: 'clock', deadline: q.opensAt + q.clockMs, safe: false });
    expect(barNow()!.fraction).toBeCloseTo(0.5, 1);
  });

  it('never lets the bar rise while it counts to the same end, and empties it when the seconds read 0', async () => {
    await studentIn({ phase: 'lobby' });
    const q = await opens(o => question(1, { opensAt: o, asker: 1, clockMs: 20_000 }));
    await advance(5000 + 10_000);
    const before = barNow()!.fraction;
    // the server's clock, as this device estimates it, steps back
    const now = spyOn(round().visit!.live, 'serverNow').and.returnValue(q.opensAt + q.clockMs - R.marginMs - 12_000);
    await play(8);
    expect(barNow()!.fraction).toBeLessThanOrEqual(before);
    now.and.returnValue(q.opensAt + q.clockMs - R.marginMs - 100);
    await play(8);
    expect(sees('Starts in')).toBeFalse();
    expect(secondsLabel()!.text).toBe('1');
    now.and.returnValue(q.opensAt + q.clockMs - R.marginMs);
    await play(8);
    expect(secondsLabel()!.text).toBe('0');
    expect(barNow()!.fraction).toBe(0);
  });

  it('turns the seconds red and pulses them in the last quarter, and pulses nothing under reduced motion', async () => {
    await studentIn({ phase: 'lobby' });
    const q = await opens(o => question(1, { opensAt: o, asker: 1, clockMs: 20_000 }));
    await advance(5000 + 5000);
    expect(secondsLabel()!.style.color).toBe(C.ui.colors.text);
    expect(secondsLabel()!.scale).toBe(1);
    await advance(11_000);
    expect(barNow()!.fraction).toBeLessThan(T.quarter);
    expect(secondsLabel()!.style.color).toBe(C.ui.colors.danger);
    const scales = new Set<number>();
    for (let i = 0; i < 12; i++) {
      await play(8);
      scales.add(secondsLabel()!.scale);
    }
    expect(scales.size).toBeGreaterThan(1);
    h.device.lessMotion = true;
    await play(8);
    for (let i = 0; i < 6; i++) {
      await play(8);
      expect(secondsLabel()!.scale).toBe(1);
    }
    expect(secondsLabel()!.style.color).toBe(C.ui.colors.danger);
  });
  describe('the keys 1 to 4', () => {
    const S = 1_000_000;
    const ONE = 49;
    const PAD_ONE = 97;
    /** A key down as the browser sends it to the page (Phaser reads `keyCode`); from `target`, as a typed digit in the bar is. */
    function down(keyCode: number, init: KeyboardEventInit = {}, target: EventTarget = window): KeyboardEvent {
      const e = new KeyboardEvent('keydown', { key: String(keyCode), bubbles: true, cancelable: true, ...init });
      Object.defineProperty(e, 'keyCode', { value: keyCode });
      target.dispatchEvent(e);
      return e;
    }
    /** Key `n` (1 to 4), as the row's key or the number pad's, then the gap the connection coalesces taps over. */
    async function key(n: number, pad = false): Promise<void> {
      down((pad ? PAD_ONE : ONE) + n - 1);
      await play(16);
      await advance(NET.tapGapMs);
    }
    /** An open hook question (3 s into its clock) with `options`, for a student. */
    async function open(options: (string | null)[] = ['a', 'b', 'c', 'd'], more: Partial<QuestionMsg> = {}): Promise<void> {
      await studentIn({ phase: 'question', question: question(2, { opensAt: S - 3000, options, ...more }) });
      await until(() => active(SCENE.round), 'the round');
    }
    const taps = (): BrowserMessage[] => sent('tap');
    const hookTap = (hook: number): BrowserMessage => ({ t: 'tap', hook });

    it('chooses the n-th hook in use, left to right, by the row\'s keys and the number pad\'s: four answers 1 to 4, three 1 to 3, two the middle pair', async () => {
      const cases: { options: (string | null)[]; spots: number[] }[] = [
        { options: ['a', 'b', 'c', 'd'], spots: [0, 1, 2, 3] },
        { options: ['a', 'b', 'c', null], spots: [0, 1, 2] },
        { options: [null, 'b', 'c', null], spots: [1, 2] },
      ];
      for (const [c, { options, spots }] of cases.entries()) {
        if (c > 0) await clock.destroy(h.game);
        await open(options);
        const want: BrowserMessage[] = [];
        for (let n = 1; n <= 4; n++) {
          await key(n, n % 2 === 0);
          // each key past the hooks in use does nothing; each one before it changes course to its own hook
          if (n <= spots.length) want.push(hookTap(spots[n - 1]));
          expect(taps()).withContext(`${options} key ${n}`).toEqual(want);
        }
        expect(round().chooseHook(spots[0])).withContext('a spot in use').toBeTrue();
        const unused = [0, 1, 2, 3].find(i => !spots.includes(i));
        if (unused !== undefined) expect(round().chooseHook(unused)).withContext('a spot not in use').toBeFalse();
      }
    });

    it('sends one tap for a held key and none for a key with Ctrl, Alt or Cmd', async () => {
      await open();
      down(ONE + 1);
      for (let i = 0; i < 6; i++) {
        await play(16);
        down(ONE + 1, { repeat: true });
      }
      await advance(NET.tapGapMs * 2);
      expect(taps()).toEqual([hookTap(1)]);
      for (const init of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) down(ONE, init);
      await advance(NET.tapGapMs * 2);
      expect(taps()).toEqual([hookTap(1)]);
      // other keys do nothing either
      down(ONE + 4);
      down(PAD_ONE + 4);
      down(48);
      await advance(NET.tapGapMs * 2);
      expect(taps()).toEqual([hookTap(1)]);
    });

    it('does nothing in the lead-in, and works from the first frame of the clock', async () => {
      const opensAt = S + 4000;
      await studentIn({ phase: 'lead-in', question: question(3, { opensAt }) });
      await until(() => active(SCENE.round), 'the round');
      expect(sees('Starts in')).toBeTrue();
      await key(1);
      expect(round().chooseHook(0)).toBeFalse();
      expect(taps()).toEqual([]);
      // just before the clock: still the lead-in
      while (server() < opensAt - 400) await advance(Math.min(1000, opensAt - 400 - server()));
      await advance(380, 1);
      expect(server()).toBeLessThan(opensAt);
      expect(server()).toBeGreaterThan(opensAt - 100);
      down(ONE);
      await play(2);
      expect(taps()).toEqual([]);
      // 8 ms into the clock: the first frame of it takes the key
      await advance(8 + opensAt - server(), 1);
      expect(server()).toBeGreaterThan(opensAt);
      expect(server()).toBeLessThan(opensAt + 100);
      down(ONE);
      await advance(NET.tapGapMs);
      expect(taps()).toEqual([hookTap(0)]);
    });

    it('does nothing during a pause, the start countdown, a lost connection and after the reader\'s bite is locked', async () => {
      await open();
      await say({ t: 'paused', until: server() + 300_000 });
      await key(1);
      expect(round().chooseHook(0)).withContext('pause').toBeFalse();
      expect(taps()).withContext('pause').toEqual([]);
      await say({ t: 'paused', until: null });

      await clock.destroy(h.game);
      await studentIn({ phase: 'lobby' });
      await say({ t: 'break', until: h.live.time.t + offset + 4000, rainbow: null, slimed: [], first: true });
      await until(() => active(SCENE.round), 'the round');
      await key(1);
      expect(round().chooseHook(0)).withContext('start countdown').toBeFalse();
      expect(taps()).withContext('start countdown').toEqual([]);

      await clock.destroy(h.game);
      await open();
      h.live.net.last.drop(CLOSE.broken);
      await play(48);
      expect(round().visit!.live.state.status.kind).not.toBe('in-room');
      await key(1);
      expect(round().chooseHook(0)).withContext('reconnecting').toBeFalse();
      expect(taps()).withContext('reconnecting').toEqual([]);

      await clock.destroy(h.game);
      await open();
      await key(1);
      expect(taps()).toEqual([hookTap(0)]);
      await say({ t: 'locked', hook: 0 });
      await key(2);
      expect(round().chooseHook(1)).withContext('locked').toBeFalse();
      expect(taps()).withContext('locked').toEqual([hookTap(0)]);
    });

    it('takes no key an input method is composing (keyCode 229), and takes a digit pressed with Shift', async () => {
      await open();
      down(229);
      down(229, { key: 'Process', isComposing: true });
      await advance(NET.tapGapMs * 2);
      expect(taps()).toEqual([]);
      down(ONE + 1, { shiftKey: true });
      await advance(NET.tapGapMs * 2);
      expect(taps()).toEqual([hookTap(1)]);
    });

    it('takes no digit typed into a field outside the game, and one from the page itself chooses', async () => {
      await open();
      const fields: HTMLElement[] = [document.createElement('input'), document.createElement('textarea'), document.createElement('select')];
      const editable = document.createElement('div');
      editable.contentEditable = 'true';
      fields.push(editable);
      for (const f of fields) {
        f.style.position = 'fixed'; // a focus must not scroll the page: other specs find the canvas by its place
        f.style.top = '0';
        document.body.appendChild(f);
      }
      try {
        expect(editable.isContentEditable).toBeTrue();
        for (const f of fields) {
          f.focus();
          const e = down(ONE, {}, f);
          expect(e.defaultPrevented).withContext(f.tagName).toBeFalse();
          await play(16);
        }
        await advance(NET.tapGapMs * 2);
        expect(taps()).withContext('from fields').toEqual([]);
        await key(2);
        expect(taps()).withContext('from the window').toEqual([hookTap(1)]);
        down(ONE, {}, document.body);
        await advance(NET.tapGapMs * 2);
        expect(taps()).withContext('from the body').toEqual([hookTap(1), hookTap(0)]);
      } finally {
        for (const f of fields) f.remove();
        window.scrollTo(0, 0);
      }
    });

    it('does nothing in a net round, and a digit typed in the bar types: nothing is prevented, chosen or sent', async () => {
      await netRoundOpen();
      const before = taps().length;
      const input = field()!.querySelector('input')!;
      input.focus();
      for (let n = 1; n <= 4; n++) {
        for (const code of [ONE + n - 1, PAD_ONE + n - 1]) {
          expect(down(code, {}, input).defaultPrevented).withContext(`key ${code}`).toBeFalse();
          await play(16);
        }
      }
      await advance(NET.tapGapMs * 2);
      expect(taps().length).toBe(before);
      expect(round().chooseHook(1)).toBeFalse();
      expect(field()).not.toBeNull();
      type('12');
      expect(input.value).toBe('12');
    });

    it('does nothing under the menu, in a reveal, in a break, for a watching host, for a non-member and under the Sideways cover, and works again after each', async () => {
      await open();
      await openMenu();
      await key(2);
      expect(round().chooseHook(1)).withContext('menu').toBeFalse();
      expect(taps()).withContext('menu').toEqual([]);
      await esc();
      expect(round().menu).toBeNull();
      h.device.upright = true;
      await play(48);
      await key(2);
      expect(round().chooseHook(1)).withContext('cover').toBeFalse();
      expect(taps()).withContext('cover').toEqual([]);
      h.device.upright = false;
      await play(48);
      await key(2);
      expect(taps()).withContext('after both').toEqual([hookTap(1)]);

      const rows = [row('usr_me', 'right', 2, 900, 900, 1, 1), row('usr_ana', 'wrong', 0, 0, 0, 0, 2), row('usr_bo', 'none', null, 0, 0, 0, 2), row('usr_cy', 'none', null, 0, 0, 0, 2)];
      await say(reveal(2, { right: 2, players: rows, nextAt: server() + 3000 }));
      await key(3);
      expect(round().chooseHook(2)).withContext('reveal').toBeFalse();
      await say({ t: 'break', until: server() + 9000, rainbow: null, slimed: [] });
      await key(3);
      expect(round().chooseHook(2)).withContext('break').toBeFalse();
      expect(taps()).withContext('reveal and break').toEqual([hookTap(1)]);
      await say(question(3, { opensAt: server() + 4000 }));
      await advance(4100);
      await key(3);
      expect(taps()).withContext('the next question').toEqual([hookTap(1), hookTap(2)]);

      await clock.destroy(h.game);
      await studentIn({ phase: 'question', question: { ...question(2, { opensAt: S - 3000 }), member: false } });
      await until(() => active(SCENE.round), 'the round');
      await key(1);
      expect(round().chooseHook(0)).withContext('non-member').toBeFalse();
      expect(taps()).withContext('non-member').toEqual([]);

      await clock.destroy(h.game);
      await hostIn({ phase: 'question', question: question(2, { opensAt: S - 3000 }) });
      await until(() => active(SCENE.round), 'the round');
      await key(1);
      expect(round().chooseHook(0)).withContext('watching host').toBeFalse();
      expect(taps()).withContext('watching host').toEqual([]);
    });

    /** The number each tag shows now (null: none, or the tag is not shown). */
    const numbers = (): (string | null)[] => [0, 1, 2, 3].map(i => {
      const hook = stage().hookOf(i)!;
      if (!hook.object.visible || !hook.tag.visible) return null;
      const texts = hook.tag.list.filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text);
      return texts.length > 1 ? texts[1].text : null;
    });

    it('shows the numbers on the tags only while the device has a precise pointer, switched live, and the n-th used spot gets n', async () => {
      await open();
      expect(numbers()).withContext('a phone').toEqual([null, null, null, null]);
      h.device.fine = true;
      await play(8);
      expect(numbers()).toEqual(['1', '2', '3', '4']);
      h.device.fine = false;
      await play(8);
      expect(numbers()).toEqual([null, null, null, null]);
      h.device.fine = true;
      await play(8);
      const rows = [row('usr_me', 'right', 2, 900, 900, 1, 1), row('usr_ana', 'wrong', 0, 0, 0, 0, 2), row('usr_bo', 'none', null, 0, 0, 0, 2), row('usr_cy', 'none', null, 0, 0, 0, 2)];
      await say(reveal(2, { right: 2, players: rows, nextAt: server() + 3000 }));
      expect(numbers()).withContext('a reveal').toEqual([null, null, null, null]);

      await clock.destroy(h.game);
      await open([null, 'b', 'c', null]);
      h.device.fine = true;
      await play(8);
      expect(numbers()).withContext('two answers').toEqual([null, '1', '2', null]);
      await clock.destroy(h.game);
      await open(['a', 'b', 'c', null]);
      h.device.fine = true;
      await play(8);
      expect(numbers()).withContext('three answers').toEqual(['1', '2', '3', null]);

      await clock.destroy(h.game);
      await open(['a', 'b', 'c', 'd'], { member: false });
      h.device.fine = true;
      await play(8);
      expect(numbers()).withContext('a non-member').toEqual([null, null, null, null]);
      await clock.destroy(h.game);
      await hostIn({ phase: 'question', question: question(2, { opensAt: S - 3000 }) });
      await until(() => active(SCENE.round), 'the round');
      h.device.fine = true;
      await play(8);
      expect(numbers()).withContext('a watching host').toEqual([null, null, null, null]);
    });

    it('moves no tag and widens no tap box when the numbers show: a tap just left of a numbered tag swims, a press on its disc outside the plate chooses nothing', async () => {
      await open(['a', 'b', 'c', 'd']);
      const boxes = (): (Record<string, number> | null)[] => [0, 1, 2, 3].map(i => stage().tagOf(i) && { ...stage().tagOf(i)! });
      const plain = boxes();
      expect(plain.every(b => b !== null)).toBeTrue();
      h.device.fine = true;
      await play(8);
      expect(numbers()).toEqual(['1', '2', '3', '4']);
      expect(boxes()).withContext('numbers on').toEqual(plain);
      const t = stage().tagOf(1)!;
      const mid = (t.top + t.bottom) / 2;
      expect(t.top - 12).toBeGreaterThan(C.sea.waterline);
      // just left of the plate: water, so a point
      await press(t.left - 4, mid);
      await advance(NET.tapGapMs);
      expect(taps()).toEqual([{ t: 'tap', x: t.left - 4, y: mid }]);
      // the disc's part outside the plate: water too
      await press(t.left - 6, t.top - 6);
      await advance(NET.tapGapMs);
      expect(taps()).toEqual([{ t: 'tap', x: t.left - 4, y: mid }, { t: 'tap', x: t.left - 6, y: t.top - 6 }]);
      // inside the plate, the disc's overlap with it included: the hook
      await press(t.left + 3, t.top + 3);
      await advance(NET.tapGapMs);
      expect(taps()[2]).toEqual(hookTap(1));
      expect(taps().length).toBe(3);
    });

    describe('seeing what you did', () => {
      const modes = (): (string | undefined)[] => [0, 1, 2, 3].map(i => stage().modeOf(i));
      const calm = ['carrying', 'carrying', 'carrying', 'carrying'];
      /** A tap on stage point `x, y`, then one frame. */
      async function tapAt(x: number, y: number): Promise<void> {
        round().input.emit(Phaser.Input.Events.POINTER_DOWN, { x, y }, []);
        await play(1);
      }
      const rings = (): { x: number; y: number }[] => round().ripples!.rings.map(r => ({ x: r.x, y: r.y }));
      const ownSwim = (to: { x: number; y: number }, at: number): Partial<Snapshot> => ({
        phase: 'question', question: question(2, { opensAt: S - 3000 }), swims: [swim('usr_me', slotPoint(0), to, at)],
      });

      it('marks a hook aimed in the very next frame after a tap or a key, before any word from the server, moves the mark with a second choice and locks it at the bite', async () => {
        await open();
        expect(modes()).toEqual(calm);
        await tapAt(HOOK[1].x, HOOK[1].y);
        expect(modes()).toEqual(['carrying', 'aimed', 'carrying', 'carrying']);
        down(ONE + 2);
        await play(1);
        expect(modes()).withContext('a key, the same frame').toEqual(['carrying', 'carrying', 'aimed', 'carrying']);
        await tapAt(HOOK[0].x, HOOK[0].y);
        expect(modes()).withContext('a second choice moves it').toEqual(['aimed', 'carrying', 'carrying', 'carrying']);
        await advance(NET.tapGapMs);
        expect(modes()).toEqual(['aimed', 'carrying', 'carrying', 'carrying']);
        // the bite
        await say({ t: 'locked', hook: 0 });
        expect(modes()).toEqual(['locked', 'carrying', 'carrying', 'carrying']);
        // the reveal ends every mark
        const rows = [row('usr_me', 'wrong', 0, 0, 0, 0, 2), row('usr_ana', 'right', 2, 900, 900, 1, 1), row('usr_bo', 'none', null, 0, 0, 0, 2), row('usr_cy', 'none', null, 0, 0, 0, 2)];
        await say(reveal(2, { right: 2, players: rows, nextAt: server() + 3000 }));
        expect(modes()).toEqual(['dimmed', 'dimmed', 'right', 'dimmed']);
      });

      it('has the mark leave when a tap on open water replaces the choice', async () => {
        await open();
        await tapAt(HOOK[2].x, HOOK[2].y);
        expect(modes()[2]).toBe('aimed');
        await advance(NET.tapGapMs);
        await tapAt(900, 600);
        expect(modes()).withContext('a water tap').toEqual(calm);
      });

      /** Steps the server's clock `ms` on in 100 ms steps, one frame each, calling `each` after every step. */
      async function waitMs(ms: number, each: () => void = () => undefined): Promise<void> {
        for (let t = 0; t < ms; t += 100) {
          await advance(100, 1);
          each();
        }
      }

      it('keeps the mark while the server agrees: a choice whose swim arrives keeps it with no gap, past the wait', async () => {
        await open();
        await tapAt(HOOK[1].x, HOOK[1].y);
        await say(swim('usr_me', slotPoint(0), HOOK[1], server()), 1);
        const seen = new Set<string | undefined>();
        await waitMs(C.round.aimWaitMs + 1500, () => seen.add(modes()[1]));
        expect([...seen]).toEqual(['aimed']);
        expect(modes()).toEqual(['carrying', 'aimed', 'carrying', 'carrying']);
      });

      it('takes the mark away just after aimWaitMs when no swim comes, and a second choice inside the wait moves it and restarts the wait', async () => {
        await open();
        await tapAt(HOOK[2].x, HOOK[2].y);
        await waitMs(C.round.aimWaitMs - 400);
        expect(modes()).withContext('inside the wait').toEqual(['carrying', 'carrying', 'aimed', 'carrying']);
        await waitMs(900);
        expect(modes()).withContext('after the wait').toEqual(calm);

        await clock.destroy(h.game);
        await open();
        await tapAt(HOOK[0].x, HOOK[0].y);
        await waitMs(1000);
        await h.live.time.advance(NET.tapGapMs);
        await tapAt(HOOK[1].x, HOOK[1].y);
        expect(modes()).toEqual(['carrying', 'aimed', 'carrying', 'carrying']);
        await waitMs(1100); // more than aimWaitMs since the first choice, less since the second
        expect(modes()).withContext('the wait restarted').toEqual(['carrying', 'aimed', 'carrying', 'carrying']);
        await waitMs(800);
        expect(modes()).toEqual(calm);
      });

      it('lets a water tap hide the mark for the wait only: a swim to a hook still standing shows it again after', async () => {
        await open();
        await tapAt(HOOK[1].x, HOOK[1].y);
        await say(swim('usr_me', slotPoint(0), HOOK[1], server()), 1);
        await advance(NET.tapGapMs);
        await tapAt(900, 600);
        expect(modes()).withContext('inside the wait').toEqual(calm);
        await waitMs(C.round.aimWaitMs - 400);
        expect(modes()).withContext('still inside the wait').toEqual(calm);
        await waitMs(900);
        expect(modes()).withContext('after the wait').toEqual(['carrying', 'aimed', 'carrying', 'carrying']);
      });

      it('leaves the mark on the newer choice when a late swim for an earlier choice arrives inside its wait', async () => {
        await open();
        await tapAt(HOOK[0].x, HOOK[0].y);
        await advance(NET.tapGapMs);
        await tapAt(HOOK[1].x, HOOK[1].y);
        await say(swim('usr_me', slotPoint(0), HOOK[0], S - 2000), 1);
        expect(modes()).toEqual(['carrying', 'aimed', 'carrying', 'carrying']);
      });

      it('ends the mark at the clock\'s close even with a swim to the hook, and at the reveal', async () => {
        await open();
        await tapAt(HOOK[3].x, HOOK[3].y);
        await say(swim('usr_me', slotPoint(0), HOOK[3], server()), 1);
        await advance(C.round.aimWaitMs + 3000);
        expect(modes()[3]).withContext('the swim keeps it').toBe('aimed');
        await advance(S + 17_000 - server() + 300);
        expect(modes()).not.toContain('aimed');
      });

      it('after a reconnect lets the snapshot\'s swim alone decide, inside the wait of a tap the socket lost', async () => {
        // A: tap a hook, its swim arrives, tap open water, the socket drops
        await open();
        await tapAt(HOOK[1].x, HOOK[1].y);
        await say(swim('usr_me', slotPoint(0), HOOK[1], server()), 1);
        await advance(NET.tapGapMs);
        await tapAt(900, 600);
        expect(modes()).toEqual(calm);
        await rejoin(ownSwim(HOOK[1], S - 2500), 100);
        expect(modes()).withContext('A: the swim of the snapshot').toEqual(['carrying', 'aimed', 'carrying', 'carrying']);

        // B: tap hook 2, the socket drops at once; the snapshot has a swim to another hook
        await clock.destroy(h.game);
        await open();
        await tapAt(HOOK[2].x, HOOK[2].y);
        expect(modes()[2]).toBe('aimed');
        await rejoin(ownSwim(HOOK[0], S - 2500), 100);
        expect(modes()).withContext('B: the older swim').toEqual(['aimed', 'carrying', 'carrying', 'carrying']);

        // B: the snapshot has no swim of mine
        await clock.destroy(h.game);
        await open();
        await tapAt(HOOK[2].x, HOOK[2].y);
        await rejoin({ phase: 'question', question: question(2, { opensAt: S - 3000 }), swims: [] }, 100);
        expect(modes()).withContext('B: no swim').toEqual(calm);

        // B: the snapshot has the swim to hook 2
        await clock.destroy(h.game);
        await open();
        await tapAt(HOOK[2].x, HOOK[2].y);
        await rejoin(ownSwim(HOOK[2], S - 2500), 100);
        expect(modes()).withContext('B: the swim to the same hook').toEqual(['carrying', 'carrying', 'aimed', 'carrying']);
      });

      it('brings the mark back from a late swim after the wait, and shows the hook the server swims to when it is another one', async () => {
        await open();
        await tapAt(HOOK[3].x, HOOK[3].y);
        await waitMs(C.round.aimWaitMs + 500);
        expect(modes()).toEqual(calm);
        await say(swim('usr_me', slotPoint(0), HOOK[3], S - 2000), 1);
        expect(modes()).withContext('a late swim').toEqual(['carrying', 'carrying', 'carrying', 'aimed']);
        await say(swim('usr_me', slotPoint(0), HOOK[1], S - 1500), 1);
        expect(modes()).withContext('the server swims to another hook').toEqual(['carrying', 'aimed', 'carrying', 'carrying']);
        // a water tap ends it, swim or not
        await h.live.time.advance(NET.tapGapMs);
        await tapAt(900, 600);
        expect(modes()).toEqual(calm);
      });

      it('keeps the mark across a rejoin from the reader\'s own swim made in this question, and shows none for one kept from an earlier question', async () => {
        const cases: { what: string; snapshot: Partial<Snapshot>; want: string[] }[] = [
          { what: 'a swim made in this question', snapshot: ownSwim(HOOK[1], S - 2000), want: ['carrying', 'aimed', 'carrying', 'carrying'] },
          { what: 'after the bite', snapshot: { ...ownSwim(HOOK[1], S - 2000), answered: true }, want: ['carrying', 'locked', 'carrying', 'carrying'] },
          { what: 'a swim kept from an earlier question', snapshot: ownSwim(HOOK[2], S - 3000 - 500), want: ['carrying', 'carrying', 'carrying', 'carrying'] },
          { what: 'a swim to open water', snapshot: ownSwim({ x: 900, y: 600 }, S - 2000), want: ['carrying', 'carrying', 'carrying', 'carrying'] },
        ];
        for (const [c, { what, snapshot, want }] of cases.entries()) {
          if (c > 0) await clock.destroy(h.game);
          await open();
          await rejoin(snapshot, 300);
          expect(modes()).withContext(what).toEqual(want);
        }
        // a choice made after the rejoin takes over
        await tapAt(HOOK[0].x, HOOK[0].y);
        expect(modes()).toEqual(['aimed', 'carrying', 'carrying', 'carrying']);
      });

      it('marks nothing for a watching host or a person who is not a member of the question', async () => {
        await open(['a', 'b', 'c', 'd'], { member: false });
        await tapAt(HOOK[1].x, HOOK[1].y);
        down(ONE);
        await play(2);
        expect(modes()).toEqual(calm);
        await rejoin({ ...ownSwim(HOOK[1], S - 2000), question: { ...question(2, { opensAt: S - 3000 }), member: false } }, 300);
        expect(modes()).withContext('rejoined as a non-member').toEqual(calm);

        await clock.destroy(h.game);
        await hostIn({ phase: 'question', question: question(2, { opensAt: S - 3000 }), swims: [swim('usr_ana', slotPoint(1), HOOK[1], S - 2000)] });
        await until(() => active(SCENE.round), 'the round');
        await tapAt(HOOK[1].x, HOOK[1].y);
        down(ONE);
        await play(2);
        expect(modes()).toEqual(calm);
      });

      it('rings the water where the engine took a tap: in the lead-in, a hook question, a break and a net question, each ending by itself', async () => {
        // a lead-in
        await studentIn({ phase: 'lead-in', question: question(3, { opensAt: S + 4000 }) });
        await until(() => active(SCENE.round), 'the round');
        await tapAt(500, 600);
        expect(rings()).withContext('lead-in').toEqual([{ x: 500, y: 600 }]);
        const g = round().children.list.filter(o => o instanceof Phaser.GameObjects.Graphics && o.depth === LAYER.ripple);
        expect(g.length).toBe(1);
        await play(R.rippleMs + 100);
        expect(rings()).toEqual([]);
        expect(round().children.list.some(o => (o as unknown as { depth: number }).depth === LAYER.ripple)).toBeFalse();
        // a hook question: water is a ring, a hook is none
        await clock.destroy(h.game);
        await open();
        await tapAt(700, 650);
        expect(rings()).withContext('hook question').toEqual([{ x: 700, y: 650 }]);
        await h.live.time.advance(NET.tapGapMs);
        await tapAt(HOOK[1].x, HOOK[1].y);
        expect(rings()).withContext('a tap that chose a hook adds none').toEqual([{ x: 700, y: 650 }]);
        // a break
        await say({ t: 'break', until: server() + 9000, rainbow: null, slimed: [] });
        await play(R.rippleMs + 100);
        await tapAt(800, 700);
        expect(rings()).withContext('break').toEqual([{ x: 800, y: 700 }]);
        // a net question
        await clock.destroy(h.game);
        await netRoundOpen();
        await advance(NET.tapGapMs);
        await play(R.rippleMs + 100);
        await tapAt(600, 600);
        expect(rings()).withContext('net question').toEqual([{ x: 600, y: 600 }]);
      });

      it('rings nothing for a tap the engine drops or the scene refuses: a reveal, a pause, the shore, a widget, the menu, the cover', async () => {
        await open();
        const rows = [row('usr_me', 'wrong', 0, 0, 0, 0, 2), row('usr_ana', 'right', 2, 900, 900, 1, 1), row('usr_bo', 'none', null, 0, 0, 0, 2), row('usr_cy', 'none', null, 0, 0, 0, 2)];
        await tapAt(500, 100); // above the waterline
        expect(rings()).withContext('shore').toEqual([]);
        round().input.emit(Phaser.Input.Events.POINTER_DOWN, { x: 500, y: 600 }, [{}]);
        await play(1);
        expect(rings()).withContext('over a widget').toEqual([]);
        h.device.upright = true;
        await play(8);
        await tapAt(500, 600);
        expect(rings()).withContext('cover').toEqual([]);
        h.device.upright = false;
        await play(8);
        await openMenu();
        await tapAt(500, 600);
        expect(rings()).withContext('menu').toEqual([]);
        await esc();
        await say(reveal(2, { right: 2, players: rows, nextAt: server() + 3000 }));
        await tapAt(500, 600);
        expect(rings()).withContext('reveal').toEqual([]);
        await say({ t: 'paused', until: server() + 300_000 });
        await tapAt(500, 600);
        expect(rings()).withContext('pause').toEqual([]);
        expect(taps()).toEqual([]);
      });

      it('lets several rings live at once, each widening and fading to its own end, and a ring only fades under reduced motion', async () => {
        await open();
        for (const x of [300, 500, 700]) {
          await h.live.time.advance(NET.tapGapMs);
          await tapAt(x, 600);
          await play(100);
        }
        expect(rings().map(r => r.x)).toEqual([300, 500, 700]);
        const radius = round().ripples!.rings.map(r => r.radius);
        expect(radius[0]).toBeGreaterThan(radius[1]);
        expect(radius[1]).toBeGreaterThan(radius[2]);
        await play(300);
        expect(rings().map(r => r.x)).toEqual([500, 700]);
        await play(400);
        expect(rings()).toEqual([]);
        await clock.destroy(h.game);
        await open();
        h.device.lessMotion = true;
        await tapAt(300, 600);
        const seen = new Set<number>();
        const alpha: number[] = [];
        for (let i = 0; i < 20; i++) {
          await play(1);
          seen.add(round().ripples!.rings[0].radius);
          alpha.push(round().ripples!.rings[0].alpha);
        }
        expect([...seen]).toEqual([R.ripple.still]);
        expect(alpha[19]).toBeLessThan(alpha[0]);
      });

      it('leaves no ring, timer or tween behind when the scene ends: Quit, and the game\'s destroy', async () => {
        await open();
        await tapAt(300, 600);
        await h.live.time.advance(NET.tapGapMs);
        await tapAt(500, 600);
        const scene = round();
        expect(rings().length).toBe(2);
        await openMenu();
        tap(buttonsOf(round(), 'Quit')[0]);
        await until(() => active(SCENE.home), 'Home');
        expect(scene.ripples).toBeNull();
        expect(scene.children.list.some(o => (o as unknown as { depth: number }).depth === LAYER.ripple)).toBeFalse();
        expect(scene.tweens.getTweens().length).toBe(0);
        const clockOf = scene.time as unknown as { _active: unknown[]; _pendingInsertion: unknown[] };
        expect(clockOf._active.length + clockOf._pendingInsertion.length).toBe(0);
        await clock.destroy(h.game);
        destroyed = true;
        await open();
        await tapAt(300, 600);
        const second = round();
        await clock.destroy(h.game);
        destroyed = true;
        expect(second.ripples).toBeNull();
      });
    });

    it('takes its key listener off with the scene: nothing is left on the keyboard after Quit', async () => {
      await open();
      const keyboard = round().input.keyboard!;
      expect(keyboard.listenerCount('keydown')).toBeGreaterThan(0);
      const scene = round();
      const choose = spyOn(scene, 'chooseHook').and.callThrough();
      await key(1);
      expect(choose).toHaveBeenCalledTimes(1);
      await openMenu();
      tap(buttonsOf(round(), 'Quit')[0]);
      await until(() => active(SCENE.home), 'Home');
      expect(keyboard.listenerCount('keydown')).toBe(0);
      expect(keyboard.listenerCount('keydown-ESC')).toBe(0);
      await key(1);
      expect(choose).toHaveBeenCalledTimes(1);
    });
    it('sounds one choose for a key the round took, and nothing for a key past the hooks in use, a held key or one with Ctrl', async () => {
      await open([null, 'b', 'c', null]);
      h.sound.fxs.length = 0;
      await key(3);
      expect(taps()).toEqual([]);
      expect(h.sound.fxs).withContext('a key past the hooks in use').toEqual([]);
      await key(1);
      expect(taps()).toEqual([hookTap(1)]);
      expect(h.sound.fxs).withContext('one choose and no press').toEqual(['choose']);
      for (let i = 0; i < 4; i++) down(ONE, { repeat: true });
      down(ONE, { ctrlKey: true });
      await advance(NET.tapGapMs * 2);
      expect(h.sound.fxs).toEqual(['choose']);
    });

  });

  describe('the break\'s ranking board', () => {
    const B = R.breakBoard;
    /** A sampled frame: a class of 30 draws slowly, and the spec's own limit is 5 s. */
    const STEP = 32;
    const LONG = 30_000;
    const board = (): { rows: BoardRow[]; ui: BoardDrawn | null } => {
      const r = round() as unknown as { boardRows: BoardRow[]; boardUi: BoardDrawn | null };
      return { rows: r.boardRows, ui: r.boardUi };
    };
    /** The y of a row's white bar. */
    const rowY = (i: number): number => board().ui!.rows[i].parts[0].o.y;
    const shownRow = (i: number): boolean => (board().ui!.rows[i].parts[0].o as Phaser.GameObjects.Graphics).visible;
    const graphicsIn = (i: number): number => board().ui!.rows[i].parts.filter(x => x.o instanceof Phaser.GameObjects.Graphics).length;
    const slot = (i: number, pinned = false): number => B.top + i * B.rowH + (pinned ? B.pinGap : 0);
    /** Each row's y now, null while it is not drawn. */
    const ys = (): (number | null)[] => board().rows.map((_, i) => (shownRow(i) ? rowY(i) : null));
    /** No two drawn rows share a y. */
    const expectDistinct = (frame: (number | null)[], what: string): void => {
      const drawn = frame.filter((y): y is number => y !== null);
      expect(new Set(drawn).size).withContext(`${what}: ${frame.join(', ')}`).toBe(drawn.length);
    };

    /** Before the reveal: Ana 1st, Me 2nd, Cy 3rd, Bo 4th. After it: Me 1st (+400), Ana 2nd, Cy 3rd (+300), Bo 4th. */
    const before: Standing[] = [
      { id: 'usr_me', points: 900, streak: 0, place: 2 }, { id: 'usr_ana', points: 1000, streak: 0, place: 1 },
      { id: 'usr_bo', points: 0, streak: 0, place: 4 }, { id: 'usr_cy', points: 500, streak: 0, place: 3 },
    ];
    const after: Standing[] = [
      { id: 'usr_me', points: 1300, streak: 1, place: 1 }, { id: 'usr_ana', points: 1000, streak: 0, place: 2 },
      { id: 'usr_bo', points: 0, streak: 0, place: 4 }, { id: 'usr_cy', points: 800, streak: 1, place: 3 },
    ];

    /** A question's reveal moves the places, then its break comes. */
    async function breakAfterReveal(lessMotion = false): Promise<void> {
      await studentIn({ phase: 'question', question: question(1, { opensAt: 1_000_000 - 5000 }), players: before });
      await until(() => active(SCENE.round), 'the round');
      h.device.lessMotion = lessMotion;
      expect(board().ui).withContext('no board before the break').toBeNull();
      await say(reveal(1, {
        players: [row('usr_me', 'right', 2, 400, 1300, 1, 1), row('usr_ana', 'wrong', 0, 0, 1000, 0, 2), row('usr_bo', 'none', null, 0, 0, 0, 4), row('usr_cy', 'right', 2, 300, 800, 1, 3)],
        nextAt: server() + 2000,
      }));
      expect(board().ui).withContext('none in the reveal').toBeNull();
      await say({ t: 'break', until: server() + 10_000, rainbow: null, slimed: [] }, 48);
    }

    it('shows the places moved, the points won and the reader\'s row; the rows start in the old order, hold, slide to the new one and stay', async () => {
      await breakAfterReveal();
      const state = round().visit!.live.state;
      expect(state.change).toEqual({ place: { usr_me: 2, usr_ana: 1, usr_bo: 4, usr_cy: 3 }, gained: { usr_me: 400, usr_ana: 0, usr_bo: 0, usr_cy: 300 } });
      expect(board().rows.map(r => [r.id, r.place, r.moved, r.gain, r.from, r.fresh, r.mine])).toEqual([
        ['usr_me', 1, 1, 400, slot(1), false, true], ['usr_ana', 2, -1, 0, slot(0), false, false],
        ['usr_cy', 3, null, 300, slot(2), false, false], ['usr_bo', 4, null, 0, slot(3), false, false],
      ]);
      expect(sees('+400')).toBeTrue();
      expect(sees('+300')).toBeTrue();
      expect(sees('+0')).toBeFalse();
      expect(sees('YOU')).toBeTrue();
      expect(texts(round()).filter(t => t === '1,300').length).toBe(1);
      // an arrow for Me (up) and Ana (down), none for the others, who show a dash
      expect([0, 1, 2, 3].map(graphicsIn)).toEqual([3, 3, 2, 1]);
      expect(texts(round()).filter(t => t === '–').length).toBe(2);
      // at the right of the sea, under the badge and above the break's line
      expect(B.top + B.rowH * 4).toBeLessThan(C.ui.stage.h - R.strip.edge - R.breakLine.h);
      expect(B.top).toBeGreaterThan(R.badge.y + R.badge.h / 2 + 16);
      expect(B.right - B.w).toBeGreaterThan(C.ui.stage.w / 2);
      // the old order: Ana on top, Me second
      expect(rowY(1)).toBe(slot(0));
      expect(rowY(0)).toBe(slot(1));
      await play(1000);
      expect(rowY(0)).withContext('held').toBe(slot(1));
      await play(600);
      expect(rowY(0)).withContext('sliding').toBeLessThan(slot(1));
      expect(rowY(0)).toBeGreaterThan(slot(0));
      expect(rowY(1)).toBeGreaterThan(slot(0));
      expect(rowY(1)).toBeLessThan(slot(1));
      await play(1200);
      expect([0, 1, 2, 3].map(rowY)).toEqual([0, 1, 2, 3].map(i => slot(i)));
      await play(500);
      expect([0, 1, 2, 3].map(rowY)).withContext('stays').toEqual([0, 1, 2, 3].map(i => slot(i)));
      // the next question takes the board away
      await say(question(2, { opensAt: server() + 5000 }));
      expect(board().ui).toBeNull();
    });

    it('shows the first break of a game with dashes and the gains, no slide: the places before the first points are only the order of joining', async () => {
      await studentIn({ phase: 'lobby' });
      await opens(o => question(1, { opensAt: o }));
      await advance(5000);
      // the lobby's snapshot placed everyone at 0 points, in joining order; after the reveal Cy and Me lead
      await say(reveal(1, {
        players: [row('usr_cy', 'right', 2, 900, 900, 1, 1), row('usr_me', 'right', 2, 600, 600, 1, 2), row('usr_ana', 'wrong', 0, 0, 0, 0, 3), row('usr_bo', 'none', null, 0, 0, 0, 3)],
        nextAt: server() + 2000,
      }));
      await say({ t: 'break', until: server() + 10_000, rainbow: null, slimed: [] }, 2);
      expect(round().visit!.live.state.change!.place).toEqual({ usr_me: null, usr_ana: null, usr_bo: null, usr_cy: null });
      expect(board().rows.map(r => [r.id, r.moved, r.gain, r.from, r.fresh])).toEqual([
        ['usr_cy', null, 900, null, false], ['usr_me', null, 600, null, false], ['usr_ana', null, 0, null, false], ['usr_bo', null, 0, null, false],
      ]);
      expect(sees('+900')).toBeTrue();
      expect(sees('+600')).toBeTrue();
      expect(texts(round()).filter(t => t === '–').length).toBe(4);
      // at rest from the first frame, all drawn, and they never move
      expect(ys()).toEqual([0, 1, 2, 3].map(i => slot(i)));
      await play(2500);
      expect(ys()).toEqual([0, 1, 2, 3].map(i => slot(i)));
    });

    it('stands in the new order at once under reduced motion, and stays there when motion comes back mid-break', async () => {
      await breakAfterReveal(true);
      expect(board().rows.some(r => r.moved !== null)).toBeTrue();
      expect([0, 1, 2, 3].map(rowY)).toEqual([0, 1, 2, 3].map(i => slot(i)));
      h.device.lessMotion = false;
      await play(100);
      expect([0, 1, 2, 3].map(rowY)).withContext('not back in the old order').toEqual([0, 1, 2, 3].map(i => slot(i)));
    });

    it('takes no press: a tap on it reaches the sea and swims the fish', async () => {
      await breakAfterReveal();
      const x = B.right - B.w / 2;
      const y = slot(2) + 10;
      expect(y).toBeGreaterThan(C.sea.waterline);
      expect(sent('tap')).toEqual([]);
      mouse(h.game, 'down', x, y);
      mouse(h.game, 'up', x, y);
      await advance(NET.tapGapMs);
      expect(sent('tap')).toEqual([{ t: 'tap', x, y }]);
      expect(board().ui!.objects.every(o => o.input === null || o.input === undefined)).toBeTrue();
    });

    it('shows a person who joins mid-break no arrows and no slide', async () => {
      await breakAfterReveal();
      await play(300);
      await say(joined('usr_me', { phase: 'break', break: { t: 'break', until: server() + 8000, rainbow: null, slimed: [] }, players: after }, { host: 'usr_teacher', now: server() }));
      await say(roster(...ROSTER));
      expect(round().visit!.live.state.change).toBeNull();
      expect(board().rows.map(r => [r.id, r.moved, r.gain, r.from, r.fresh])).toEqual([['usr_me', null, 0, null, false], ['usr_ana', null, 0, null, false], ['usr_cy', null, 0, null, false], ['usr_bo', null, 0, null, false]]);
      expect([0, 1, 2, 3].map(rowY)).toEqual([0, 1, 2, 3].map(i => slot(i)));
      expect(texts(round()).some(t => t.startsWith('+'))).toBeFalse();
      expect([0, 1, 2, 3].map(graphicsIn)).toEqual([2, 2, 2, 1]);
    });

    it('moves no row by a jump when a player joins mid-slide: the newcomer appears at rest once the slide ends', async () => {
      await breakAfterReveal();
      await play(1500);
      const mid = ys();
      expect(mid.every(y => y !== null)).toBeTrue();
      expect(mid[0]).toBeLessThan(slot(1));
      expect(mid[0]).toBeGreaterThan(slot(0));
      await say(roster(...ROSTER, rosterRow('usr_dee', 4, 'koi')), 1);
      expect(board().rows.map(r => r.id)).toEqual(['usr_me', 'usr_ana', 'usr_cy', 'usr_bo', 'usr_dee']);
      expect(board().rows[4]).toEqual(jasmine.objectContaining({ fresh: true, from: null }));
      const next = ys();
      for (let i = 0; i < 4; i++) expect(Math.abs(next[i]! - mid[i]!)).withContext(`row ${i}`).toBeLessThan(6);
      expect(next[4]).withContext('not drawn while sliding').toBeNull();
      await play(1000);
      expect(ys()).toEqual([0, 1, 2, 3, 4].map(i => slot(i)));
    });

    it('is the same for a watching host, who has no row of their own', async () => {
      await hostIn({ phase: 'break', question: null, break: { t: 'break', until: 1_000_000 + 8000, rainbow: null, slimed: [] }, players: after.filter(p => p.id !== 'usr_me') });
      await until(() => active(SCENE.round), 'the round');
      expect(board().rows.map(r => r.id)).toEqual(['usr_ana', 'usr_cy', 'usr_bo']);
      expect(board().rows.some(r => r.mine)).toBeFalse();
      expect(sees('YOU')).toBeFalse();
    });

    /** A class of 30, the reader 20th before the reveal: `now` is the order after it; the movers gain points. */
    const ids = Array.from({ length: 30 }, (_, i) => (i === 19 ? 'usr_me' : `usr_p${i + 1}`));
    const withoutIt = (id: string): string[] => ids.filter(x => x !== id);
    const put = (id: string, at: number): string[] => { const o = withoutIt(id); o.splice(at, 0, id); return o; };

    async function classBreak(now: string[], wasOrder: string[] = ids, width = 800): Promise<void> {
      const was: Standing[] = wasOrder.map((id, i) => ({ id, points: 3000 - i * 100, streak: 0, place: i + 1 }));
      await studentIn({ phase: 'question', question: question(1, { opensAt: 1_000_000 - 5000 }), players: was }, {}, width);
      await say(roster(...ids.map((id, i) => rosterRow(id, i, FISH_IDS[i % FISH_IDS.length]))));
      await until(() => active(SCENE.round), 'the round');
      const place = (id: string): number => was.find(x => x.id === id)!.place;
      await say(reveal(1, {
        players: now.map((id, i) => row(id, place(id) > i + 1 ? 'right' : 'wrong', place(id) > i + 1 ? 2 : 0, place(id) > i + 1 ? 500 : 0, 4000 - i * 100, 0, i + 1)),
        nextAt: server() + 2000,
      }), 16);
      await say({ t: 'break', until: server() + 10_000, rainbow: null, slimed: [] }, 2);
    }

    /** Samples the rows every frame through the hold and the slide and a little after. */
    async function sampled(): Promise<(number | null)[][]> {
      const frames = [ys()];
      for (let t = 0; t < 2400; t += STEP) {
        await play(STEP);
        frames.push(ys());
      }
      return frames;
    }

    it('shows ten rows of a class of 30: the top nine and my own row under them, clear of the break\'s line', async () => {
      await classBreak(ids);
      const rows = board().rows;
      expect(rows.length).toBe(B.max);
      expect(rows.slice(0, 9).map(r => r.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(rows[9]).toEqual(jasmine.objectContaining({ id: 'usr_me', place: 20, pinned: true, mine: true }));
      expect(rowY(9)).toBe(slot(9, true));
      const lineTop = C.ui.stage.h - R.strip.edge - R.breakLine.h;
      expect(rowY(9) + B.rowH).toBeLessThan(lineTop);
      const names = board().ui!.objects.filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text).map(t => t.text);
      expect(names).toContain('p9');
      expect(names).toContain('me');
      expect(names).not.toContain('p10');
    }, LONG);

    it('draws rows that come from outside the rows shown only once the slide ends, and no two drawn rows ever share a y; the reader pinned before and after stands still', async () => {
      // the 11th and the 12th overtake everyone: both come from below the rows shown; the 10th and the 9th drop out of them
      await classBreak([ids[10], ids[11], ...ids.slice(0, 10), ...ids.slice(12)]);
      const rows = board().rows;
      expect(rows.map(r => r.id)).toEqual(['usr_p11', 'usr_p12', 'usr_p1', 'usr_p2', 'usr_p3', 'usr_p4', 'usr_p5', 'usr_p6', 'usr_p7', 'usr_me']);
      expect(rows.map(r => r.fresh)).toEqual([true, true, false, false, false, false, false, false, false, false]);
      expect(rows[2].from).toBe(slot(0));
      expect(rows[9]).toEqual(jasmine.objectContaining({ pinned: true, moved: null, from: slot(9, true) }));
      const rest = rows.map((r, i) => slot(i, r.pinned));
      const frames = await sampled();
      let drawnAt = -1;
      frames.forEach((f, n) => {
        expectDistinct(f, `frame ${n}`);
        expect(f[9]).withContext(`the reader at frame ${n}`).toBe(rest[9]);
        if (f[0] !== null && drawnAt < 0) drawnAt = n;
        if (n * STEP < 1000) {
          expect(f[0]).withContext(`p11 at ${n * STEP} ms`).toBeNull();
          expect(f[1]).withContext(`p12 at ${n * STEP} ms`).toBeNull();
          expect(f.slice(2)).withContext(`held at ${n * STEP} ms`).toEqual(frames[0].slice(2));
        }
      });
      // not before the slide's end (hold plus slide), less one sampled frame
      expect(drawnAt).toBeGreaterThanOrEqual((B.holdMs + B.slideMs) / STEP - 1);
      expect(frames.at(-1)).toEqual(rest);
      // between two frames no row moves by more than the ease's steepest slope allows
      const most = (3 * 2 * B.rowH * STEP) / B.slideMs + 1;
      for (let n = 1; n < frames.length; n++) {
        frames[n].forEach((y, i) => {
          if (y !== null && frames[n - 1][i] !== null) expect(Math.abs(y - frames[n - 1][i]!)).withContext(`row ${i} at frame ${n}`).toBeLessThanOrEqual(most);
        });
      }
    }, LONG);

    it('lifts a reader pinned before into the top nine from the pinned slot, with no jump', async () => {
      // 20th before (pinned), 1st after
      await classBreak(put('usr_me', 0));
      const rows = board().rows;
      expect(rows[0]).toEqual(jasmine.objectContaining({ id: 'usr_me', place: 1, pinned: false, fresh: false, from: slot(9, true), moved: 19 }));
      expect(rows.length).toBe(B.max);
      expect(rowY(0)).toBe(slot(9, true));
      const frames = await sampled();
      expect(frames.at(-1)![0]).toBe(slot(0));
      const most = (3 * (slot(9, true) - slot(0)) * STEP) / B.slideMs + 1;
      for (let n = 1; n < frames.length; n++) {
        expect(Math.abs(frames[n][0]! - frames[n - 1][0]!)).withContext(`frame ${n}`).toBeLessThanOrEqual(most);
        expect(frames[n][0]!).withContext(`up only, frame ${n}`).toBeLessThanOrEqual(frames[n - 1][0]!);
      }
    }, LONG);

    it('sinks a reader from the top ten to the pinned slot, with no jump', async () => {
      // 3rd before, 20th after
      await classBreak(ids, put('usr_me', 2));
      const rows = board().rows;
      expect(rows[9]).toEqual(jasmine.objectContaining({ id: 'usr_me', place: 20, pinned: true, fresh: false, from: slot(2), moved: -17 }));
      expect(rowY(9)).toBe(slot(2));
      const frames = await sampled();
      expect(frames.at(-1)![9]).toBe(slot(9, true));
      const most = (3 * (slot(9, true) - slot(2)) * STEP) / B.slideMs + 1;
      for (let n = 1; n < frames.length; n++) {
        expect(Math.abs(frames[n][9]! - frames[n - 1][9]!)).withContext(`frame ${n}`).toBeLessThanOrEqual(most);
        expect(frames[n][9]!).withContext(`down only, frame ${n}`).toBeGreaterThanOrEqual(frames[n - 1][9]!);
      }
    }, LONG);
  });

  describe('the start countdown', () => {
    const word = (): string | null => (round() as unknown as { startWord: string | null }).startWord;
    const letters = (): Phaser.GameObjects.Text | null => (round() as unknown as { startText: Phaser.GameObjects.Text | null }).startText;
    const boardUi = (): unknown => (round() as unknown as { boardUi: unknown }).boardUi;
    const WORDS = ['3', '2', '1', "Let's go!"];
    /** Which of the countdown's words show now, as exact texts. */
    const shownWords = (): string[] => texts(round()).filter(t => WORDS.includes(t));

    /** A student in the lobby, with one fish swum away, when the server says the game starts: a `first` break, 4 s long. */
    async function startCount(): Promise<number> {
      await studentIn({ phase: 'lobby' });
      await say(swim('usr_me', slotPoint(0), { x: 500, y: 620 }, h.live.time.t + offset - 5000));
      const end = h.live.time.t + offset + 4000;
      await say({ t: 'break', until: end, rainbow: null, slimed: [], first: true });
      await say(swim('usr_me', slotPoint(0), { x: 500, y: 620 }, end - 9000));
      await until(() => active(SCENE.round), 'the round');
      return end;
    }

    it('counts 3, 2, 1, Let\'s go! from the time left, in the middle of the sea with no board and no "Next question in", then hands over to question 1', async () => {
      const end = await startCount();
      expect(word()).toBe('3');
      expect(shownWords()).toEqual(['3']);
      expect(sees('Next question in')).toBeFalse();
      expect(sees('Break')).toBeFalse();
      expect(boardUi()).toBeNull();
      expect((round() as unknown as { strip: unknown }).strip).toBeNull();
      // big, centred, and clear of the gear and the badge
      const box = letters()!.getBounds();
      expect(box.centerX).toBeCloseTo(C.ui.stage.w / 2, 0);
      expect(letters()!.style.fontSize).toBe(`${R.startCount.px}px`);
      expect(box.left).toBeGreaterThan(R.back.x + R.back.w / 2);
      expect(box.right).toBeLessThan(R.badge.x - R.badge.w / 2);
      await advance(1500, 100);
      expect(server()).toBeLessThan(end - 2000);
      expect(shownWords()).toEqual(['2']);
      await advance(1000, 100);
      expect(shownWords()).toEqual(['1']);
      await advance(1000, 100);
      expect(shownWords()).toEqual(["Let's go!"]);
      expect(letters()!.style.fontSize).toBe(`${R.startCount.goPx}px`);
      expect(letters()!.getBounds().left).toBeGreaterThan(R.back.x + R.back.w / 2);
      expect(letters()!.getBounds().right).toBeLessThan(R.badge.x - R.badge.w / 2);
      // the first question, with its full reading time: no countdown after it
      await say(question(1, { opensAt: end + 5000 }));
      await faded();
      expect(shownWords()).toEqual([]);
      expect(sees('Question 1 of 5')).toBeTrue();
      expect(sees('Starts in')).toBeTrue();
    });

    it('moves no fish: the one that swam in the lobby stays where it swam', async () => {
      await startCount();
      expect(at('usr_me')).toEqual({ x: 500, y: 620 });
      await advance(2000, 2000);
      expect(at('usr_me')).toEqual({ x: 500, y: 620 });
      expect(at('usr_ana')).toEqual(slotPoint(1));
    });

    it('pops each new word and not under reduced motion', async () => {
      await startCount();
      const pop = R.startCount.pop;
      await play(pop.ms + 100);
      expect(letters()!.scaleX).toBe(1);
      await advance(1500, 32);
      expect(shownWords()).toEqual(['2']);
      expect(letters()!.scaleX).withContext('a new word pops').toBeGreaterThan(1);
      expect(letters()!.scaleX).toBeLessThanOrEqual(pop.from);
      await play(pop.ms + 100);
      expect(letters()!.scaleX).toBe(1);
      // under reduced motion the letters never grow
      h.device.lessMotion = true;
      await advance(1000, 32);
      expect(shownWords()).toEqual(['1']);
      expect(letters()!.scaleX).toBe(1);
    });

    it('never goes back up while it counts to the same moment, though the estimate of the server\'s clock steps back', async () => {
      const end = await startCount();
      const now = spyOn(round().visit!.live, 'serverNow').and.returnValue(end - 1500);
      await play(32);
      expect(shownWords()).toEqual(['1']);
      now.and.returnValue(end - 3500);
      await play(32);
      expect(shownWords()).toEqual(['1']);
      now.and.returnValue(end - 200);
      await play(32);
      expect(shownWords()).toEqual(["Let's go!"]);
    });

    it('lands a person who joins or comes back mid-countdown in it, from the snapshot', async () => {
      await studentIn({
        phase: 'break', question: null, break: { t: 'break', until: 1_000_000 + 2500, rainbow: null, slimed: [], first: true },
        swims: [swim('usr_me', slotPoint(0), { x: 700, y: 640 }, 1_000_000 - 4000)],
        players: STANDING,
      });
      await until(() => active(SCENE.round), 'the round');
      await play(100);
      expect(shownWords()).toEqual(['2']);
      expect(boardUi()).toBeNull();
      expect(sees('Next question in')).toBeFalse();
      expect(at('usr_me')).toEqual({ x: 700, y: 640 });
      await advance(1000, 100);
      expect(shownWords()).toEqual(['1']);
    });

    it('keeps the countdown across a reconnect on the same scene, from the snapshot', async () => {
      const end = await startCount();
      await advance(1500, 100);
      const held = round().visit!.live.state.swims['usr_me'];
      const worst = await rejoin({
        phase: 'break', question: null, break: { t: 'break', until: end, rainbow: null, slimed: [], first: true },
        swims: [swim('usr_me', held.from, held.to, held.at)],
      }, 300);
      expect(worst).toBeLessThanOrEqual(R.catchUp.perMs * 16 + 1e-6);
      expect(shownWords().length).toBe(1);
      expect(boardUi()).toBeNull();
      await advance(3000, 100);
      expect(shownWords()).toEqual(["Let's go!"]);
    });

    it('shows a plain wait, not the countdown, for a break with no `first`', async () => {
      await studentIn({ phase: 'break', question: null, break: { t: 'break', until: 1_000_000 + 2500, rainbow: null, slimed: [] }, players: STANDING });
      await until(() => active(SCENE.round), 'the round');
      await play(100);
      expect(letters()).toBeNull();
      expect(shownWords()).not.toContain("Let's go!");
      expect(sees('Next question in')).toBeTrue();
    });

    it('ends in the pause when a Pause was set during it, as any break does', async () => {
      const end = await startCount();
      await advance(3500, 100);
      expect(shownWords()).toEqual(["Let's go!"]);
      await say({ t: 'paused', until: end + 300_000 });
      await faded();
      expect(shownWords()).toEqual([]);
      expect(sees('Paused')).toBeTrue();
      expect(letters()).toBeNull();
    });

    it('lets a tap swim the fish during it', async () => {
      await startCount();
      await press(900, 700);
      expect(sent('tap').slice(-1)).toEqual([{ t: 'tap', x: 900, y: 700 }]);
      await advance(NET.tapGapMs);
      await say(swim('usr_me', { x: 500, y: 620 }, { x: 900, y: 700 }, server()));
      await advance(2000, 2000);
      expect(at('usr_me')).toEqual({ x: 900, y: 700 });
    });
  });

  describe('fish keep their places', () => {
    /** The most a fish may move in one frame without a jump: the catch-up's, with the swims' own pace far below it. */
    const MOST = R.catchUp.perMs * 16 + 1e-6;
    const ME_AT = { x: 420, y: 520 };
    const ANA_AT = { x: 900, y: 760 };

    /** Plays `ms` a frame at a time and gives the most any fish moved in one frame. */
    async function biggestStep(ms: number, from: Map<string, { x: number; y: number }> = places()): Promise<number> {
      let worst = 0;
      let last = from;
      for (let t = 0; t < ms; t += 16) {
        await advance(16, 16);
        for (const id of last.keys()) {
          const now = at(id);
          worst = Math.max(worst, Math.hypot(now.x - last.get(id)!.x, now.y - last.get(id)!.y));
          last.set(id, now);
        }
      }
      return worst;
    }

    /** A break rebuilt from a snapshot: Me and Ana swam away from their slots, Bo and Cy never did. */
    async function away(): Promise<void> {
      await studentIn({
        phase: 'break', question: null, break: { t: 'break', until: 1_000_000 + 30_000, rainbow: null, slimed: [] }, players: STANDING,
        swims: [swim('usr_me', slotPoint(0), ME_AT, 1_000_000 - 4000), swim('usr_ana', slotPoint(1), ANA_AT, 1_000_000 - 4000)],
      });
      await until(() => active(SCENE.round), 'the round');
      await play(100);
    }

    it('keeps a fish away from its slot there through a hook question\'s lead-in and clock, the others where they stood when it opened and never where they move', async () => {
      await away();
      expect(at('usr_me')).toEqual(ME_AT);
      expect(at('usr_ana')).toEqual(ANA_AT);
      await opens(o => question(2, { opensAt: o }));
      // the server says each swim again as it stands, mine only (the others' are hidden), with its old `at`
      await say(swim('usr_me', slotPoint(0), ME_AT, 1_000_000 - 4000), 0);
      expect(await biggestStep(1000)).toBe(0);
      expect(at('usr_me')).toEqual(ME_AT);
      expect(at('usr_ana')).withContext('in the lead-in the others stand where they were').toEqual(ANA_AT);
      expect(at('usr_bo')).toEqual(slotPoint(2));
      await advance(5000, 5000);
      await play(UP);
      expect(at('usr_me')).toEqual(ME_AT);
      expect(stage().shownOf('usr_ana')!.alpha).toBeCloseTo(C.lurker.pale, 6);
      // what Ana does now stays hidden, a pale print where she was: the server sends none, and one that came would change nothing
      await say(swim('usr_ana', ANA_AT, HOOK[3], server()));
      await advance(1500, 1500);
      expect(at('usr_ana')).toEqual(ANA_AT);
      expect(at('usr_me')).toEqual(ME_AT);
    });

    it('stands a watching host\'s fish where the server says, from the break through the question', async () => {
      await hostIn({
        phase: 'break', question: null, break: { t: 'break', until: 1_000_000 + 30_000, rainbow: null, slimed: [] },
        players: STANDING.filter(r => r.id !== 'usr_me'), swims: [swim('usr_ana', slotPoint(1), ANA_AT, 1_000_000 - 4000)],
      });
      await until(() => active(SCENE.round), 'the round');
      await play(100);
      expect(at('usr_ana')).toEqual(ANA_AT);
      await opens(o => question(2, { opensAt: o }));
      await say(swim('usr_ana', slotPoint(1), ANA_AT, 1_000_000 - 4000), 0);
      await advance(5000, 5000);
      expect(at('usr_ana')).toEqual(ANA_AT);
      expect(stage().shows('usr_ana')).toBeTrue();
    });

    const near = (a: { x: number; y: number }, b: { x: number; y: number }, what: string): void => {
      expect(a.x).withContext(`${what} x`).toBeCloseTo(b.x, 0);
      expect(a.y).withContext(`${what} y`).toBeCloseTo(b.y, 0);
    };
    const apart = (ids: readonly string[], what: string): void => {
      for (const a of ids) for (const b of ids) if (a < b) expect(Math.hypot(at(a).x - at(b).x, at(b).y - at(a).y)).withContext(`${what}: ${a} and ${b} share a point`).toBeGreaterThan(10);
    };
    /** Every fish where it stood before: `before` against now, one by one. */
    const allWhere = (before: Map<string, { x: number; y: number }>, what: string): void => {
      for (const id of before.keys()) near(at(id), before.get(id)!, `${what}: ${id}`);
    };
    const NONE_ROWS = (): RevealRow[] => [row('usr_me', 'none', null, 0, 0, 0, 1), row('usr_ana', 'none', null, 0, 0, 0, 1), row('usr_bo', 'none', null, 0, 0, 0, 1), row('usr_cy', 'none', null, 0, 0, 0, 1)];
    /** The fish that bit in HOOK_REVEAL. */
    const BIT = ['usr_me', 'usr_cy', 'usr_ana'] as const;
    /** Each fish that bit at its place, and none sharing a point with another or with Bo. */
    const atPlaces = (what: string, ids: readonly (typeof BIT[number])[] = BIT): void => {
      for (const id of ids) near(at(id), PLACE[id], `${what}: ${id}`);
      apart([...ids, 'usr_bo'], what);
    };
    const swimsHeld = (): RoomState['swims'] => round().visit!.live.state.swims;
    /** Every swim the page holds, as a snapshot would carry it. */
    const asSnapshot = (): ReturnType<typeof swim>[] => Object.entries(swimsHeld()).map(([id, w]) => swim(id, w.from, w.to, w.at));

    /**
     * The server says again each swim the page holds (of `ids`, or all), as it stands with its old `at`: what follows a
     * break and a hook question's open (the reducer keeps the others' out of an open hook question, as the server does).
     */
    async function sayAgain(ids?: readonly string[]): Promise<void> {
      const held = swimsHeld();
      for (const id of ids ?? Object.keys(held)) await say(swim(id, held[id].from, held[id].to, held[id].at), 0);
    }

    /** HOOK_REVEAL's reveal has played out with the server's swims after it; the break has begun and every swim was said again. */
    async function breakAfterBites(): Promise<void> {
      await hookRoundToReveal();
      await play(R.reveal.outcomeMs + R.reveal.reelMs + 400);
      await say({ t: 'break', until: server() + 8000, rainbow: null, slimed: ['usr_bo'] }, 0);
      await sayAgain();
      await play(1500);
    }

    it('moves no fish at a change of phase: the break, the lead-in and the clock', async () => {
      await hookRoundToReveal();
      await play(R.reveal.outcomeMs + R.reveal.reelMs + 400);
      await say({ t: 'break', until: server() + 8000, rainbow: null, slimed: ['usr_bo'] }, 0);
      await sayAgain();
      expect(await biggestStep(600)).withContext('the break').toBeLessThanOrEqual(MOST);
      await opens(o => question(2, { opensAt: o }));
      await sayAgain(['usr_me']);
      expect(await biggestStep(1200)).withContext('the lead-in').toBeLessThanOrEqual(MOST);
      await advance(5000, 16);
      expect(await biggestStep(600)).withContext('the clock').toBeLessThanOrEqual(MOST);
    });

    it('stands each fish that bit at the place its server swim gives it under its hook at the result, no two on one point; names show where a fish is alone, its own, or the fastest\'s', async () => {
      await hookRoundToReveal();
      await play(R.reveal.outcomeMs + R.reveal.reelMs + 400);
      atPlaces('the result', ['usr_me', 'usr_cy']);
      // the wrong one hangs reeled up under its hook, at its place's x
      expect(at('usr_ana').x).toBeCloseTo(PLACE.usr_ana.x, 0);
      expect(at('usr_ana').y).toBeLessThan(C.sea.waterline);
      // Me and Cy share hook 2: my own name shows (and I was the fastest), Cy's does not; Ana is alone on hook 0
      expect(stage().shownOf('usr_me')!.named).toBeTrue();
      expect(stage().shownOf('usr_cy')!.named).toBeFalse();
      expect(stage().shownOf('usr_ana')!.named).toBeTrue();
      // the column of points beside the right hook holds both right fish
      expect(stage().gainOf('usr_me')).toBe('+850');
      expect(stage().gainOf('usr_cy')).toBe('+600');
    });

    it('moves no fish to a wrong place for good in the frames between the reveal and its swims, and none by a jump', async () => {
      await hookRoundToReveal(false);
      // the reveal shows and its swims have not come: each fish stands on the swim the page holds (mine on hook 2, the
      // others, hidden in the question, where they stood when it opened: their slots)
      await play(200);
      near(at('usr_me'), HOOK[2], 'me on my bite');
      near(at('usr_cy'), slotPoint(3), 'cy where it stood');
      near(at('usr_ana'), slotPoint(1), 'ana where she stood');
      const resultAt = server() - 250;
      for (const w of resultSwims(resultAt)) await say(w, 0);
      const first = places();
      let worst = 0;
      let last = first;
      for (let t = 0; t < 500; t += 16) {
        await play(16);
        const now = places();
        for (const id of BIT) worst = Math.max(worst, Math.hypot(now.get(id)!.x - last.get(id)!.x, now.get(id)!.y - last.get(id)!.y));
        last = now;
      }
      const far = Math.max(...BIT.map(id => Math.hypot(first.get(id)!.x - last.get(id)!.x, first.get(id)!.y - last.get(id)!.y)));
      expect(far).toBeGreaterThan(100);
      expect(worst).withContext('no jump: the easing moves a share of the way a frame').toBeLessThanOrEqual(0.15 * far + 1);
      await play(R.reveal.outcomeMs + R.reveal.reelMs);
      atPlaces('the result', ['usr_me', 'usr_cy']);
      expect(at('usr_ana').x).toBeCloseTo(PLACE.usr_ana.x, 0);
    });

    it('keeps the fish that bit at their places through the break, the next lead-in and clock until each swims, a swim said again moving nothing', async () => {
      await breakAfterBites();
      atPlaces('the break');
      await sayAgain();
      await play(300);
      atPlaces('a swim said again');
      await opens(o => question(2, { opensAt: o }));
      await sayAgain(['usr_me']);
      await play(800);
      atPlaces('the lead-in');
      await advance(5000, 100);
      atPlaces('the clock');
      // Me swims from its place: only Me moves, with no jump
      await say(swim('usr_me', PLACE.usr_me, { x: 700, y: 800 }, server()), 0);
      expect(await biggestStep(3000)).toBeLessThanOrEqual(MOST);
      // its place is under the question's box: it waits on the box's top edge, clear of the words
      const box = (round() as unknown as { strip: { top: number } }).strip;
      expect(at('usr_me').x).toBe(700);
      expect(at('usr_me').y + stage().fishOf('usr_me')!.below()).toBeCloseTo(box.top - 4, 1);
      atPlaces('the others still', ['usr_cy', 'usr_ana']);
    });

    it('swims the reader\'s own fish from its place at a tap on the hook it bit again, with no jump', async () => {
      await breakAfterBites();
      await opens(o => question(2, { opensAt: o }));
      await sayAgain(['usr_me']);
      await advance(5000, 100);
      await say(swim('usr_me', PLACE.usr_me, HOOK[2], server()));
      expect(await biggestStep(600)).toBeLessThanOrEqual(MOST);
      expect(at('usr_me')).withContext('where the server has it').toEqual(HOOK[2]);
    });

    it('stands every fish where its swim says when rebuilt from a snapshot in the break after a result: the ones that bit at their places', async () => {
      await studentIn({
        phase: 'break', question: null, break: { t: 'break', until: 1_000_000 + 30_000, rainbow: null, slimed: [] }, players: STANDING,
        swims: resultSwims(1_000_000 - 9000),
      });
      await until(() => active(SCENE.round), 'the round');
      await play(100);
      atPlaces('rebuilt in the break', ['usr_me', 'usr_cy', 'usr_ana']);
    });

    it('puts a fish at a server restart on its slot until it swims: the snapshot holds no swim', async () => {
      await hookRoundToReveal();
      await play(R.reveal.outcomeMs + R.reveal.reelMs + 400);
      await say({ t: 'break', until: server() + 8000, rainbow: null, slimed: [] }, 0);
      const brk = round().visit!.live.state.break!;
      // the connection comes back to a restarted server: a snapshot in the break with no swim at all
      h.live.net.last.drop(CLOSE.broken);
      await advance(NET.backoffBaseMs);
      expect(h.live.net.sockets.length).toBe(2);
      await letIn(joined('usr_me', { phase: 'break', question: null, break: { t: 'break', ...brk }, players: STANDING }, { host: 'usr_teacher', now: h.live.time.t + offset }));
      await advance(2000, 2000);
      for (const r of ROSTER) expect(at(r.id)).withContext(r.id).toEqual(slotPoint(r.slot));
    });

    /** The server's places under hook 2 for the host's screen: Cy (the longer streak before) then Ana. */
    const HOST_PLACE = { usr_cy: { x: 942, y: 400 }, usr_ana: { x: 1018, y: 400 } };

    /** The host watches question 1: Ana and Cy bite hook 2; the reveal, the server's swims after it, the break, every swim said again. */
    async function hostSeesBites(): Promise<void> {
      await hostIn({ phase: 'lobby' });
      await opens(o => question(1, { opensAt: o }));
      await advance(5000, 100);
      await say(swim('usr_ana', slotPoint(1), HOOK[2], server()));
      await say(swim('usr_cy', slotPoint(3), HOOK[2], server()));
      await advance(1500, 100);
      // the question ended at the last bite, a moment before the reveal: the places' swims start then
      const resultAt = server() - 500;
      await say(reveal(1, {
        right: 2, fastest: 'usr_ana', nextAt: server() + 5000,
        players: [row('usr_ana', 'right', 2, 800, 800, 2, 1), row('usr_bo', 'none', null, 0, 0, 0, 3), row('usr_cy', 'right', 2, 700, 700, 3, 2)],
      }), 16);
      for (const w of [swim('usr_ana', HOOK[2], HOST_PLACE.usr_ana, resultAt), swim('usr_bo', slotPoint(2), slotPoint(2), resultAt), swim('usr_cy', HOOK[2], HOST_PLACE.usr_cy, resultAt)]) await say(w, 0);
      await play(R.reveal.outcomeMs + R.reveal.reelMs + 400);
      await say({ t: 'break', until: server() + 8000, rainbow: null, slimed: ['usr_bo'] }, 0);
      await sayAgain();
      await play(1500);
    }

    it('shows a watching host the same: each fish that bit at its server place, apart, through the break, the lead-in and the clock, until it swims', async () => {
      await hostSeesBites();
      near(at('usr_ana'), HOST_PLACE.usr_ana, 'ana in the break');
      near(at('usr_cy'), HOST_PLACE.usr_cy, 'cy in the break');
      apart(['usr_ana', 'usr_cy', 'usr_bo'], 'the break');
      await opens(o => question(2, { opensAt: o }));
      await sayAgain();
      await play(800);
      near(at('usr_ana'), HOST_PLACE.usr_ana, 'ana in the lead-in');
      near(at('usr_cy'), HOST_PLACE.usr_cy, 'cy in the lead-in');
      await advance(5000, 100);
      expect(stage().shows('usr_cy')).toBeTrue();
      near(at('usr_cy'), HOST_PLACE.usr_cy, 'cy in the clock');
      await say(swim('usr_ana', HOST_PLACE.usr_ana, HOOK[2], server()));
      expect(await biggestStep(600)).toBeLessThanOrEqual(MOST);
      expect(at('usr_ana')).toEqual(HOOK[2]);
      near(at('usr_cy'), HOST_PLACE.usr_cy, 'cy still');
    });

    it('shows a watching host a fish that has not answered the open question faint, though its swim from an earlier question ends on a hook; full once it taps a hook', async () => {
      await hostSeesBites();
      await opens(o => question(2, { opensAt: o }));
      await sayAgain();
      // Ana goes back onto hook 2 in the break's last moment: a swim made before this question opened is no answer
      await say(swim('usr_ana', HOST_PLACE.usr_ana, HOOK[2], server() - 100), 0);
      await advance(5000, 100);
      await play(UP);
      expect(stage().shownOf('usr_ana')!.alpha).withContext('Ana has not answered').toBe(0.5);
      expect(stage().shownOf('usr_bo')!.alpha).toBe(0.5);
      await say(swim('usr_ana', HOOK[2], HOOK[1], server()));
      await play(100);
      expect(stage().shownOf('usr_ana')!.alpha).withContext('Ana tapped a hook').toBe(1);
    });

    it('shows a watching host who rejoins mid-question the fish that bit in it at full strength and the others faint', async () => {
      await hostIn({
        phase: 'question', question: question(2, { opensAt: 1_000_000 - 5000 }), players: STANDING.filter(x => x.id !== 'usr_me'),
        swims: [swim('usr_ana', slotPoint(1), HOOK[2], 1_000_000 - 3000), swim('usr_cy', slotPoint(3), HOOK[1], 1_000_000 - 9000)],
      });
      await until(() => active(SCENE.round), 'the round');
      await play(UP);
      expect(stage().shownOf('usr_ana')!.alpha).withContext('bit in this question').toBe(1);
      expect(stage().shownOf('usr_cy')!.alpha).withContext('a swim from before it opened').toBe(0.5);
      expect(stage().shownOf('usr_bo')!.alpha).toBe(0.5);
    });

    it('keeps every fish where it stood across a rejoin in the reveal: the snapshot holds the server\'s swims, and no fish moves', async () => {
      const q = await hookRoundToReveal();
      await play(R.reveal.outcomeMs + R.reveal.reelMs + 400);
      const before = places();
      const worst = await rejoin({
        phase: 'reveal', question: q, answered: true,
        reveal: reveal(1, { right: 2, fastest: 'usr_me', players: HOOK_REVEAL(), nextAt: server() + 4000 }), swims: asSnapshot(),
      });
      expect(worst).toBeLessThanOrEqual(MOST);
      for (const id of ['usr_me', 'usr_cy']) near(at(id), before.get(id)!, `${id} in the reveal after the rejoin`);
    });

    it('keeps every fish where it stood across a rejoin in the break: the snapshot holds every swim, and no fish moves', async () => {
      await breakAfterBites();
      const before = places();
      const worst = await rejoin({ phase: 'break', question: null, break: { t: 'break', until: server() + 4000, rainbow: null, slimed: ['usr_bo'] }, swims: asSnapshot() });
      expect(worst).toBeLessThanOrEqual(MOST);
      allWhere(before, 'after the rejoin in the break');
      atPlaces('after the rejoin in the break');
    });

    it('keeps the fish at their places through a net question: its lead-in, clock, a torn net and the break after, no fish sharing a point or jumping', async () => {
      await breakAfterBites();
      await opens(o => fill(2, { opensAt: o }));
      let worst = await biggestStep(5400);
      worst = Math.max(worst, await biggestStep(1000));
      expect(worst).withContext('through the lead-in and the clock').toBeLessThanOrEqual(MOST);
      expect(stage().net).not.toBeNull();
      for (const id of BIT) expect(at(id).x).withContext(`${id} x in the net`).toBeCloseTo(PLACE[id].x, 0);
      apart(BIT, 'in the net');
      await say(reveal(2, { right: 'Hà Nội', net: 'torn', fastest: null, nextAt: server() + 8000, players: [row('usr_me', 'wrong', null, 0, 0, 0, 1), row('usr_ana', 'wrong', null, 0, 0, 0, 1), row('usr_bo', 'wrong', null, 0, 0, 0, 1), row('usr_cy', 'wrong', null, 0, 0, 0, 1)] }), 0);
      await play(4000);
      atPlaces('after the torn net');
      await say({ t: 'break', until: server() + 8000, rainbow: null, slimed: [] }, 0);
      await sayAgain();
      expect(await biggestStep(2000)).toBeLessThanOrEqual(MOST);
      atPlaces('in the break after');
    });

    it('brings the fish back to their places after a pulled sack, not to the hook\'s point', async () => {
      await breakAfterBites();
      await opens(o => fill(2, { opensAt: o }));
      await advance(5400, 100);
      await say(reveal(2, { right: 'Hà Nội', net: 'pulled', fastest: 'usr_cy', nextAt: server() + 8000, players: [row('usr_me', 'wrong', null, 0, 0, 0, 1), row('usr_ana', 'wrong', null, 0, 0, 0, 1), row('usr_bo', 'wrong', null, 0, 0, 0, 1), row('usr_cy', 'right', null, 800, 800, 0, 1)] }), 0);
      await play(3000);
      await say({ t: 'break', until: server() + 8000, rainbow: null, slimed: [] }, 0);
      await sayAgain();
      await play(3000);
      atPlaces('after the sack');
    });

    it('keeps the place of a fish that took no bite in the next hook result: the jellyfish takes it from there, and once let go it stands there again', async () => {
      await breakAfterBites();
      await opens(o => question(2, { opensAt: o }));
      await sayAgain(['usr_me']);
      await advance(5000, 100);
      await advance(3000, 100);
      await say(reveal(2, { right: 1, fastest: null, nextAt: server() + 8000, players: NONE_ROWS() }), 0);
      // the server says every swim after the result: nobody bit, so each as it stands
      await sayAgain();
      await takenFrom('usr_cy', PLACE.usr_cy, 'cy');
      await say({ t: 'break', until: server() + 8000, rainbow: null, slimed: ['usr_me', 'usr_ana', 'usr_bo', 'usr_cy'] }, 0);
      await sayAgain();
      await play(R.puffMs + 3000);
      atPlaces('once let go');
      // each taps and leaves
      await say(swim('usr_cy', PLACE.usr_cy, { x: 700, y: 700 }, server()), 0);
      await say(swim('usr_me', PLACE.usr_me, { x: 500, y: 600 }, server()), 0);
      expect(await biggestStep(600)).toBeLessThanOrEqual(MOST);
      await advance(3000, 3000);
      expect(at('usr_cy')).toEqual({ x: 700, y: 700 });
      expect(at('usr_me')).toEqual({ x: 500, y: 600 });
    });

    /** Ana swam away from her place in the break (900, 760); Bo never swam; Me and Cy bit hook 2. */
    async function breakWithAnaAway(): Promise<void> {
      await breakAfterBites();
      await say(swim('usr_ana', PLACE.usr_ana, ANA_AT, server()), 0);
      await advance(3000, 3000);
      near(at('usr_ana'), ANA_AT, 'ana away');
    }

    it('after a reconnect in a hook question\'s lead-in shows every fish where the snapshot says (where it stood), and the reveal shows an unanswered fish there until its jellyfish takes it', async () => {
      await breakWithAnaAway();
      const q2 = await opens(o => question(2, { opensAt: o }));
      await sayAgain(['usr_me']);
      await advance(1000, 100);
      const before = places();
      // the snapshot gives the others as they stood when the question opened, and mine as it stands
      const worst = await rejoin({ phase: 'lead-in', question: q2, swims: asSnapshot() }, 3000);
      expect(worst).toBeLessThanOrEqual(MOST);
      allWhere(before, 'after the reconnect in the lead-in');
      near(at('usr_cy'), PLACE.usr_cy, 'cy');
      await advance(5000, 100);
      await advance(3000, 100);
      await say(reveal(2, { right: 1, fastest: null, nextAt: server() + 8000, players: NONE_ROWS() }), 0);
      await sayAgain();
      await takenFrom('usr_ana', ANA_AT, 'ana');
    });

    it('after a reconnect in a hook question\'s clock shows every fish where the snapshot says (where it stood), and the reveal shows an unanswered fish there until its jellyfish takes it', async () => {
      await breakWithAnaAway();
      const q2 = await opens(o => question(2, { opensAt: o }));
      await sayAgain(['usr_me']);
      await advance(5000, 100);
      await play(UP);
      const before = places();
      const worst = await rejoin({ phase: 'question', question: q2, swims: asSnapshot() }, 3000);
      expect(worst).toBeLessThanOrEqual(MOST);
      allWhere(before, 'after the reconnect in the clock');
      await advance(3000, 100);
      await say(reveal(2, { right: 1, fastest: null, nextAt: server() + 8000, players: NONE_ROWS() }), 0);
      await sayAgain();
      await takenFrom('usr_ana', ANA_AT, 'ana');
    });

    it('after a reconnect in the next question\'s clock moves a fish that swam while the reader was away to where the snapshot says, with no jump', async () => {
      await breakWithAnaAway();
      // away in the break: Cy swam from its place, which this page never heard; the next question opened with Cy there
      const cyThere = { x: 700, y: 760 };
      const snapshot = [...asSnapshot().filter(w => w.player !== 'usr_cy'), swim('usr_cy', PLACE.usr_cy, cyThere, server() - 3000)];
      const before = places();
      const worst = await rejoin({ phase: 'question', question: question(2, { opensAt: server() - 2000 }), swims: snapshot }, 3000);
      expect(worst).toBeLessThanOrEqual(MOST);
      expect(at('usr_cy')).toEqual(cyThere);
      before.delete('usr_cy');
      allWhere(before, 'the others');
    });

    it('after a reconnect in the same break moves a fish that swam while the reader was away to where the snapshot says, with no jump', async () => {
      await breakAfterBites();
      const cyThere = { x: 700, y: 760 };
      const snapshot = [...asSnapshot().filter(w => w.player !== 'usr_cy'), swim('usr_cy', PLACE.usr_cy, cyThere, server() - 3000)];
      const before = places();
      const worst = await rejoin({ phase: 'break', question: null, break: { t: 'break', until: server() + 4000, rainbow: null, slimed: ['usr_bo'] }, swims: snapshot }, 3000);
      expect(worst).toBeLessThanOrEqual(MOST);
      expect(at('usr_cy')).toEqual(cyThere);
      before.delete('usr_cy');
      allWhere(before, 'the others');
    });

    it('shows nothing of the last game after a reconnect that lands in the course\'s next game: each fish where the new snapshot says, with no jump', async () => {
      await breakAfterBites();
      // the socket drops; that game ends without this page; the same teacher's next game in the course is in its
      // question 2's clock, where the server holds Me and Ana on their slots, Cy where it swam in the lobby, Bo with no swim
      const cyThere = { x: 700, y: 760 };
      const next = question(2, { opensAt: server() - 2000, options: ['w', 'x', 'y', 'z'] });
      const worst = await rejoin({
        phase: 'question', question: next, players: STANDING.map(st => ({ ...st, points: 0, streak: 0 })),
        swims: [swim('usr_me', slotPoint(0), slotPoint(0), server() - 9000), swim('usr_ana', slotPoint(1), slotPoint(1), server() - 9000), swim('usr_cy', slotPoint(3), cyThere, server() - 12_000)],
      }, 3000);
      expect(worst).toBeLessThanOrEqual(MOST);
      expect(at('usr_me')).toEqual(slotPoint(0));
      expect(at('usr_ana')).toEqual(slotPoint(1));
      expect(at('usr_bo')).toEqual(slotPoint(2));
      expect(at('usr_cy')).toEqual(cyThere);
      for (const id of BIT) expect(Math.hypot(at(id).x - PLACE[id].x, at(id).y - PLACE[id].y)).withContext(`${id} off its old place`).toBeGreaterThan(10);
      for (const r of ROSTER) {
        expect(stage().heldOf(r.id)).withContext(`${r.id} held`).toBeNull();
        expect(stage().gainOf(r.id)).withContext(`${r.id} gain`).toBeNull();
      }
      expect(stage().hookOf(0)!.lines).toEqual(['w']);
    });

    /** The course's next game, as a snapshot gives it: every point and streak back to 0. */
    const ANEW = (): Snapshot['players'] => STANDING.map(st => ({ ...st, points: 0, streak: 0 }));

    it('takes question 1 of the course\'s next game as new after a reconnect that lands in its clock from question 1\'s reveal: its answers on the hooks, none reeled, no fish at an old place, no mark, its own clock', async () => {
      await hookRoundToReveal();
      await play(R.reveal.outcomeMs + R.reveal.reelMs + 400); // hook 0 reeled up with Ana; gains beside hook 2
      // the socket drops; that game ends without this page; the next game's question 1 is in its clock, opened later
      const next = question(1, { opensAt: server() - 2000, options: ['w', 'x', 'y', 'z'], asker: 1 });
      const worst = await rejoin({
        phase: 'question', question: next, players: ANEW(),
        swims: [swim('usr_me', slotPoint(0), slotPoint(0), server() - 9000), swim('usr_ana', slotPoint(1), slotPoint(1), server() - 9000), swim('usr_cy', slotPoint(3), slotPoint(3), server() - 9000)],
      }, 3000);
      expect(worst).toBeLessThanOrEqual(MOST);
      expect([0, 1, 2, 3].map(i => stage().hookOf(i)!.lines)).toEqual([['w'], ['x'], ['y'], ['z']]);
      for (const i of [0, 1, 2, 3]) {
        expect(stage().modeOf(i)).withContext(`hook ${i}: no mark`).toBe('carrying');
        expect(stage().hookOf(i)!.object.y).withContext(`hook ${i} in the water`).toBe(HOOK[i].y);
      }
      for (const id of BIT) expect(Math.hypot(at(id).x - PLACE[id].x, at(id).y - PLACE[id].y)).withContext(`${id} off its old place`).toBeGreaterThan(10);
      for (const r of ROSTER) {
        expect(stage().heldOf(r.id)).withContext(`${r.id} held`).toBeNull();
        expect(stage().gainOf(r.id)).withContext(`${r.id} gain`).toBeNull();
      }
      expect(round().visit!.live.phaseNow()).toBe('question');
      expect(barNow()!.fraction).toBeCloseTo((next.opensAt + next.clockMs - server() - R.marginMs) / next.clockMs, 2);
    });

    it('draws the reveal of question 1 of the course\'s next game after a reconnect that lands in it from question 1\'s reveal: its own picture, nothing of the old one', async () => {
      await hookRoundToReveal();
      await play(R.reveal.outcomeMs + R.reveal.reelMs + 400); // hook 0 reeled up with Ana; Me and Cy right with gains
      // the next game's question 1, opened later: Bo alone bit, hook 1 and right; the server placed it under its hook
      const boPlace = { x: HOOK[1].x, y: HOOK[1].y + 70 };
      // Cy took no bite in it, but stands at a place the server gave it under hook 3 at a result before
      const cyPlace = { x: HOOK[3].x - 38, y: HOOK[3].y + 70 };
      const next = question(1, { opensAt: server() - 22_000, options: ['w', 'x', 'y', 'z'], asker: 0 });
      const rows = [row('usr_me', 'none', null, 0, 0, 0, 2), row('usr_ana', 'none', null, 0, 0, 0, 2), row('usr_bo', 'right', 1, 900, 900, 1, 1), row('usr_cy', 'none', null, 0, 0, 0, 2)];
      const worst = await rejoin({
        phase: 'reveal', question: next, players: ANEW().map(p => (p.id === 'usr_bo' ? { ...p, points: 900, streak: 1 } : p)),
        reveal: reveal(1, { right: 1, fastest: 'usr_bo', players: rows, nextAt: server() + 8000 }),
        swims: [swim('usr_me', slotPoint(0), slotPoint(0), server() - 30_000), swim('usr_ana', slotPoint(1), slotPoint(1), server() - 30_000),
          swim('usr_bo', HOOK[1], boPlace, server() - 3000), swim('usr_cy', HOOK[3], cyPlace, server() - 40_000)],
      }, 16);
      expect(worst).toBeLessThanOrEqual(MOST);
      await takenFrom('usr_cy', cyPlace, 'the next game\'s reveal');
      expect([0, 1, 2, 3].map(i => stage().hookOf(i)!.lines)).toEqual([['w'], ['x'], ['y'], ['z']]);
      expect([0, 1, 2, 3].map(i => stage().modeOf(i))).toEqual(['dimmed', 'right', 'dimmed', 'dimmed']);
      for (const i of [0, 1, 2, 3]) expect(stage().hookOf(i)!.object.y).withContext(`hook ${i}: none reeled`).toBe(HOOK[i].y);
      near(at('usr_bo'), boPlace, 'Bo at its place');
      expect(stage().gainOf('usr_bo')).not.toBeNull();
      for (const id of ['usr_me', 'usr_ana', 'usr_cy']) {
        expect(stage().gainOf(id)).withContext(`${id}: no old gain`).toBeNull();
        expect(stage().heldOf(id)).withContext(`${id}: held, no bite in this question`).not.toBeNull();
      }
      for (const id of BIT) expect(Math.hypot(at(id).x - PLACE[id].x, at(id).y - PLACE[id].y)).withContext(`${id} off its old place`).toBeGreaterThan(10);
    });

    /**
     * Plays a reveal through its catch: fish `id`, which took no bite, stands at `place` (where its swim puts it now)
     * until the tentacle is round it, then is dragged with no jump to its hold beside the jellyfish.
     */
    async function takenFrom(id: string, place: { x: number; y: number }, what: string): Promise<void> {
      await play(R.reveal.outcomeMs + R.reveal.reachMs - 100);
      const hold = stage().heldOf(id);
      expect(hold).withContext(`${what}: ${id} has a tentacle`).not.toBeNull();
      near(at(id), place, `${what}: ${id} until it is reached`);
      expect(await biggestStep(R.reveal.dragMs + 900)).withContext(`${what}: dragged`).toBeLessThanOrEqual(MOST);
      near(at(id), hold!.at, `${what}: ${id} at its hold`);
      expect(Math.hypot(hold!.at.x - HOOK[hold!.hook].x, hold!.at.y - C.lurker.y)).withContext(`${what}: beside the jellyfish`).toBeLessThan(200);
    }

    /** Question 2 after HOOK_REVEAL's: Me, Ana and Bo bit hook 1 and were placed under it; Cy took no bite. */
    const Q2_PLACE = { usr_me: { x: 544, y: 400 }, usr_ana: { x: 620, y: 400 }, usr_bo: { x: 696, y: 400 } };
    const Q2_ROWS = (): RevealRow[] => [row('usr_me', 'right', 1, 900, 900, 1, 1), row('usr_ana', 'right', 1, 800, 800, 2, 2), row('usr_bo', 'right', 1, 700, 700, 1, 3), row('usr_cy', 'none', null, 0, 0, 0, 4)];
    const q2Places = (at: number): ReturnType<typeof swim>[] => (['usr_me', 'usr_ana', 'usr_bo'] as const).map(id => swim(id, HOOK[1], Q2_PLACE[id], at));
    /** Cy's swim from question 1's result, from hook 2's point to its place: the server says it again after question 2's reveal. */
    const cyFromQ1 = (): ReturnType<typeof swim> => { const w = swimsHeld()['usr_cy']; return swim('usr_cy', w.from, w.to, w.at); };

    it('holds a fish that took no bite where it stands when the page meets the reveal with its question, not where its last swim began: a fresh page, a reconnect, a tab hidden from the break', async () => {
      // a fresh page in question 2's reveal: Cy's swim is question 1's place swim, from hook 2's point
      await studentIn({
        phase: 'reveal', question: question(2, { opensAt: 1_000_000 - 22_000 }), answered: true,
        reveal: reveal(2, { right: 1, fastest: 'usr_me', players: Q2_ROWS(), nextAt: 1_000_000 + 8000 }),
        swims: [...q2Places(1_000_000 - 3000), swim('usr_cy', HOOK[2], PLACE.usr_cy, 1_000_000 - 40_000)],
      });
      await until(() => active(SCENE.round), 'the round');
      await takenFrom('usr_cy', PLACE.usr_cy, 'a fresh page');

      // a reconnect after a drop in question 1's break, landing in question 2's reveal
      await clock.destroy(h.game);
      await breakAfterBites();
      near(at('usr_cy'), PLACE.usr_cy, 'Cy at its place in the break');
      const cy = cyFromQ1();
      await rejoin({
        phase: 'reveal', question: question(2, { opensAt: server() - 22_000 }), answered: true,
        reveal: reveal(2, { right: 1, fastest: 'usr_me', players: Q2_ROWS(), nextAt: server() + 8000 }), swims: [...q2Places(server() - 3000), cy],
      }, 16);
      await takenFrom('usr_cy', PLACE.usr_cy, 'a reconnect');

      // no reconnect: the tab hidden from question 1's break to question 2's reveal, so no frame runs between
      await clock.destroy(h.game);
      await breakAfterBites();
      const q2 = question(2, { opensAt: server() + 1000, clockMs: 3000 });
      await say(q2, 0);
      for (let i = 0; i < 5; i++) {
        await h.live.time.advance(900);
        if (h.live.net.last.isOpen) h.live.net.pong(h.live.net.last, offset);
      }
      const ended = server() - 500;
      await say(reveal(2, { right: 1, fastest: 'usr_me', players: Q2_ROWS(), nextAt: server() + 8000 }), 0);
      for (const w of [...q2Places(ended), cyFromQ1()]) await say(w, 0);
      await takenFrom('usr_cy', PLACE.usr_cy, 'a hidden tab');
    });

    it('shows a page loaded anew in a hook question\'s clock the others where the snapshot says, and a fish it holds no swim of on its slot', async () => {
      await studentIn({
        phase: 'question', question: question(2, { opensAt: 1_000_000 - 2000 }),
        swims: [swim('usr_me', slotPoint(0), { x: 500, y: 600 }, 1_000_000 - 1500), swim('usr_ana', slotPoint(1), ANA_AT, 1_000_000 - 9000)],
      });
      await until(() => active(SCENE.round), 'the round');
      await advance(2000, 3000);
      near(at('usr_me'), { x: 500, y: 600 }, 'me');
      expect(at('usr_ana')).toEqual(ANA_AT);
      expect(at('usr_bo')).toEqual(slotPoint(2));
      expect(at('usr_cy')).toEqual(slotPoint(3));
    });

    it('keeps every fish where it stood across a reconnect of a watching host in a question\'s clock, the snapshot holding every swim', async () => {
      await hostIn({ phase: 'lobby' });
      await opens(o => question(1, { opensAt: o }));
      await say(swim('usr_ana', slotPoint(1), HOOK[2], server()), 0);
      await say(swim('usr_cy', slotPoint(3), { x: 700, y: 800 }, server()), 0);
      await advance(5000, 100);
      await advance(3000, 3000);
      const before = places();
      const state = round().visit!.live.state;
      const worst = await rejoin({ phase: 'question', question: state.question!, swims: asSnapshot() }, 1500, 'host');
      expect(worst).toBeLessThanOrEqual(MOST);
      allWhere(before, 'watching host');
    });

    it('sends each freed fish of a torn net to its server swim, not to its slot, with no jump, and the break after starts where the reveal left it', async () => {
      await netRoundOpen();
      await say(swim('usr_ana', slotPoint(1), { x: 900, y: 800 }, server() - 5000));
      await say(swim('usr_me', slotPoint(0), { x: 620, y: 560 }, server() - 5000));
      await say(reveal(1, {
        right: 'Hà Nội', net: 'torn', fastest: null, nextAt: server() + 8000,
        players: [row('usr_me', 'right', null, 700, 700, 1, 1), row('usr_ana', 'right', null, 600, 600, 1, 2), row('usr_bo', 'wrong', null, 0, 0, 0, 3), row('usr_cy', 'wrong', null, 0, 0, 0, 3)],
      }), 0);
      const first = places();
      let worst = 0;
      let last = first;
      for (let t = 0; t < 3000; t += 16) {
        await play(16);
        const now = places();
        for (const r of ROSTER) worst = Math.max(worst, Math.hypot(now.get(r.id)!.x - last.get(r.id)!.x, now.get(r.id)!.y - last.get(r.id)!.y));
        last = now;
      }
      const far = Math.max(...ROSTER.map(r => Math.hypot(first.get(r.id)!.x - last.get(r.id)!.x, first.get(r.id)!.y - last.get(r.id)!.y)));
      expect(worst).withContext('no jump: the easing moves a share of the way a frame').toBeLessThanOrEqual(0.15 * far + 1);
      near(at('usr_ana'), { x: 900, y: 800 }, 'ana where she swam');
      near(at('usr_me'), { x: 620, y: 560 }, 'me where I swam');
      expect(at('usr_bo')).withContext('no swim: its slot').toEqual(slotPoint(2));
      await say({ t: 'break', until: server() + 8000, rainbow: null, slimed: [] }, 16);
      expect(await biggestStep(500, last)).toBeLessThanOrEqual(1);
      near(at('usr_ana'), { x: 900, y: 800 }, 'ana in the break');
    });

  });

  describe('the sounds of a player\'s actions', () => {
    const S = 1_000_000;
    const heard = (): string[] => h.sound.fxs;
    const quiet = (): void => { h.sound.fxs.length = 0; h.sound.fxOn.length = 0; };

    it('sounds one choose for a tap on a hook and one tap for a tap on the water: a point in the lead-in is a tap, not a choose', async () => {
      await studentIn({ phase: 'lead-in', question: question(2, { opensAt: S + 4000 }) });
      await until(() => active(SCENE.round), 'the round');
      quiet();
      await press(HOOK[1].x, HOOK[1].y);
      expect(sent('tap')).toEqual([{ t: 'tap', x: HOOK[1].x, y: HOOK[1].y }]);
      expect(heard()).withContext('the hooks are not out yet: the tap is a point').toEqual(['tap']);
      await advance(4500);
      quiet();
      await press(HOOK[1].x, HOOK[1].y);
      expect(sent('tap').at(-1)).toEqual({ t: 'tap', hook: 1 });
      expect(heard()).toEqual(['choose']);
      await advance(NET.tapGapMs);
      await press(800, 700);
      expect(sent('tap').at(-1)).toEqual({ t: 'tap', x: 800, y: 700 });
      expect(heard()).toEqual(['choose', 'tap']);
    });

    it('sounds nothing for a tap the game refused: a person who is not a member of the question, and a tap on the shore', async () => {
      await studentIn({ phase: 'question', question: { ...question(3, { opensAt: S - 4000 }), member: false } });
      await until(() => active(SCENE.round), 'the round');
      quiet();
      await press(HOOK[1].x, HOOK[1].y);
      await press(800, 700);
      await advance(NET.tapGapMs * 2);
      expect(sent('tap')).toEqual([]);
      expect(heard()).toEqual([]);
      expect(round().chooseHook(1)).toBeFalse();
      expect(heard()).withContext('chooseHook says no').toEqual([]);
      await advance(5000);
      await press(800, 20); // the shore: above the waterline
      await advance(NET.tapGapMs * 2);
      expect(heard()).toEqual([]);
    });

    it('sounds one send for a typed answer handed to the engine, and nothing for a blank one the bar refuses', async () => {
      await netRoundOpen();
      quiet();
      type('   ');
      submit();
      await advance(0);
      expect(sent('answer')).toEqual([]);
      expect(heard()).toEqual([]);
      type('Hà Nội');
      submit();
      await advance(0);
      expect(sent('answer')).toEqual([{ t: 'answer', text: 'Hà Nội' }]);
      expect(heard()).withContext('one send and no press: the bar\'s button is the page\'s, not a drawn one').toEqual(['send']);
    });

    it('sounds one press for the gear, the menu\'s Quit and the speaker (heard when it switches on, not when it switches off), also when the button leaves the scene', async () => {
      await hostIn({ phase: 'lobby' });
      await opens(o => question(1, { opensAt: o }));
      await advance(5000);
      quiet();
      await openMenu();
      expect(heard()).toEqual(['press']);
      const named = (name: string): Phaser.GameObjects.Container[] => shown(round()).filter((o): o is Phaser.GameObjects.Container => o instanceof Phaser.GameObjects.Container && o.name === name);
      tap(named('sound-on')[0]);
      await play(16);
      expect(heard()).toEqual(['press', 'press']);
      expect(h.sound.fxOn).withContext('switched off: nothing is heard').toEqual([true, false]);
      tap(named('sound-off')[0]);
      await play(16);
      expect(h.sound.fxOn).withContext('switched on: heard').toEqual([true, false, true]);
      tap(buttonsOf(round(), 'Quit')[0]);
      await until(() => active(SCENE.home), 'Home after Quit');
      expect(heard()).toEqual(['press', 'press', 'press', 'press']);
    });
  });
  // ---- Nothing sudden (`fade.ts`): what comes or goes fades over `C.ui.fadeMs`, and never delays or blocks a press ----

  describe('fades', () => {
    type Faded = Phaser.GameObjects.GameObject & { alpha: number };
    const box = (): Faded[] => ((round() as unknown as { panelUi: Record<string, Faded[]> }).panelUi['box'] ?? []);
    const hud = (part: string): Faded[] => ((round() as unknown as { hudUi: Record<string, Faded[]> }).hudUi[part] ?? []);
    const alphas = (os: readonly Faded[]): number[] => os.map(o => o.alpha);
    const centre = (o: Phaser.GameObjects.Container): [number, number] => [o.getBounds().centerX, o.getBounds().centerY];

    it('fades the question\'s box in when a question shows and out at the break after its reveal; its words change at full strength', async () => {
      await studentIn({ phase: 'lobby' });
      await opens(o => question(1, { opensAt: o }));
      await faded();
      const first = box();
      expect(first.length).toBeGreaterThan(0);
      expect(alphas(first).every(a => a === 1)).toBeTrue();
      // the reveal: the same box, its words changed at once and at full strength
      await say(reveal(1, { right: 0, players: [row('usr_me', 'right', 0, 800, 800, 1, 1)], nextAt: server() + 3000 }));
      const result = box();
      expect(result).not.toEqual(first);
      expect(first.every(o => o.scene === undefined)).withContext('the question\'s words, gone at once').toBeTrue();
      expect(alphas(result).every(a => a === 1)).toBeTrue();
      // the break: the box fades out, then goes
      await say({ t: 'break', until: server() + 9000, rainbow: null, slimed: [] });
      expect(box()).toEqual([]);
      expect(result.every(o => o.scene !== undefined && round().fades!.leaving(o))).toBeTrue();
      expect(alphas(result).every(a => a > 0 && a < 1)).withContext(JSON.stringify(alphas(result))).toBeTrue();
      await faded();
      expect(result.every(o => o.scene === undefined)).toBeTrue();
      // the next question's box fades in from its first frame
      await say(question(2, { opensAt: server() + 5000 }), 0);
      await clock.step();
      const next = box();
      expect(next.length).toBeGreaterThan(0);
      expect(alphas(next).every(a => a > 0 && a < 0.05)).withContext(JSON.stringify(alphas(next))).toBeTrue();
      await play(96);
      expect(alphas(next).every(a => a > 0.05 && a < 1)).withContext(JSON.stringify(alphas(next))).toBeTrue();
      await faded();
      expect(alphas(next).every(a => a === 1)).toBeTrue();
    });

    it('restarts no fade when the clock ticks: the seconds and the badge drawn again stand at exactly full strength', async () => {
      await studentIn({ phase: 'lobby' });
      await opens(o => question(1, { opensAt: o }));
      await advance(5000);
      await faded();
      const seconds = (): Phaser.GameObjects.Text => (round() as unknown as { seconds: Phaser.GameObjects.Text }).seconds;
      const before = seconds();
      const badge = hud('badge');
      for (let i = 0; i < 3; i++) {
        await advance(1000, 16);
        expect(seconds()).not.toBe(before);
        expect(seconds().alpha).toBe(1);
        expect(alphas(hud('badge')).every(a => a === 1)).toBeTrue();
        expect(alphas(box()).every(a => a === 1)).toBeTrue();
        expect(round().fades!.busy).withContext('nothing fades').toBeFalse();
      }
      expect(before.scene).toBeUndefined();
      expect(badge.every(o => o.scene === undefined)).toBeTrue();
    });

    it('takes a press on a button in its first frame, through Phaser\'s own hit test: the menu\'s Quit', async () => {
      await studentIn({ phase: 'lobby' });
      await opens(o => question(1, { opensAt: o }));
      await advance(5000);
      await openMenu(); // one frame
      const quit = buttonsOf(round(), 'Quit')[0];
      expect(quit.alpha).toBeLessThan(0.05);
      mouse(h.game, 'down', ...centre(quit));
      mouse(h.game, 'up', ...centre(quit));
      await until(() => active(SCENE.home), 'Home after Quit');
      expect(h.live.visits.current).toBeNull();
    });

    it('gives a button that is fading out no press and no hover, a press begun on it before included; the scrim leaving swallows nothing and a new one takes a press at once', async () => {
      await studentIn({ phase: 'lobby' });
      await opens(o => question(1, { opensAt: o }));
      await advance(5000);
      await openMenu();
      await faded();
      const quit = buttonsOf(round(), 'Quit')[0];
      const scrim = menuShown()!.objects.at(-1) as Phaser.GameObjects.Graphics;
      const at = centre(quit);
      // pressed, then the menu closes under the finger, then released on it: nothing, as when it was destroyed at once
      mouse(h.game, 'down', ...at);
      await esc();
      expect(round().menu).toBeNull();
      expect(round().fades!.leaving(quit)).toBeTrue();
      expect(quit.input).withContext('no press and no hover').toBeFalsy();
      expect(scrim.input).toBeFalsy();
      mouse(h.game, 'up', ...at);
      await play(16);
      expect(active(SCENE.round)).toBeTrue();
      expect(h.live.visits.current).not.toBeNull();
      // the gear, drawn again after the scrim, under the scrim fading out: it opens the menu
      const gear = icon('gear')!;
      expect(round().fades!.leaving(scrim)).toBeTrue();
      mouse(h.game, 'down', ...centre(gear));
      mouse(h.game, 'up', ...centre(gear));
      await play(16);
      expect(round().menu).toEqual({ confirming: false });
      // the new scrim in its first frame (the menu came back mid-fade-out, so it goes on from the old one's alpha): a press
      // and release on it, off the plate, closes the menu
      const fresh = menuShown()!.objects.at(-1) as Phaser.GameObjects.Graphics;
      expect(fresh).not.toBe(scrim);
      expect(scrim.scene).withContext('the old copy, gone at once').toBeUndefined();
      expect(fresh.alpha).toBeLessThan(1);
      mouse(h.game, 'down', 60, 860);
      mouse(h.game, 'up', 60, 860);
      await play(16);
      expect(round().menu).toBeNull();
    });

    it('keeps a held button\'s alpha and its pressed look through a redraw mid-fade, and fires it on release', async () => {
      await studentIn({ phase: 'lobby' });
      await say(question(1, { opensAt: h.live.time.t + offset + 5000 }), 0);
      await until(() => active(SCENE.round), 'the round');
      await play(96);
      const gear = icon('gear')!;
      const reached = gear.alpha;
      expect(reached).toBeGreaterThan(0.05);
      expect(reached).toBeLessThan(1);
      mouse(h.game, 'down', ...centre(gear));
      await advance(1000, 16); // the lead-in's seconds tick: the bar's group is drawn again, the gear with it
      const again = icon('gear')!;
      expect(again).not.toBe(gear);
      expect(again.alpha).withContext('its fade goes on from where it was').toBeGreaterThan(reached);
      expect(again.alpha).toBeLessThan(1);
      expect((again.list[1] as Phaser.GameObjects.Graphics).y).withContext('held').toBe(C.ui.button.press.dip);
      mouse(h.game, 'up', ...centre(again));
      await play(16);
      expect(round().menu).toEqual({ confirming: false });
    });

    it('leaks nothing over a hundred redraws: a pause counted down second by second', async () => {
      await studentIn({ phase: 'lobby' });
      await opens(o => question(1, { opensAt: o }));
      await say({ t: 'paused', until: server() + 300_000 });
      await faded();
      const count = round().children.list.length;
      for (let i = 0; i < 100; i++) {
        await advance(1000, 16);
        expect(round().children.list.length).toBeLessThanOrEqual(count);
      }
      expect(sees('Paused  ·  back in 3:20')).toBeTrue();
      expect(round().children.list.length).toBe(count);
      expect(alphas(hud('pause')).every(a => a === 1)).toBeTrue();
      expect(round().fades!.busy).toBeFalse();
    });

    it('destroys what is still fading when the scene ends', async () => {
      await studentIn({ phase: 'lobby' });
      await opens(o => question(1, { opensAt: o }));
      await advance(5000);
      await openMenu();
      await faded();
      const menu = [...menuShown()!.objects];
      await esc();
      expect(menu.every(o => round().fades!.leaving(o))).toBeTrue();
      h.live.net.last.drop(CLOSE.broken);
      await play(16);
      tap(buttonsOf(round(), 'Back')[0]);
      await until(() => active(SCENE.home), 'Home');
      expect(menu.every(o => o.scene === undefined)).toBeTrue();
    });

    it('takes the typing bar away disabled and inert at once and out of the page after its fade, what was typed kept; at once when the scene ends', async () => {
      await netRoundOpen();
      const bar = field()!;
      expect(bar.style.opacity).withContext('faded in by its transition').toBe('1');
      type('Hà');
      await openMenu(); // the bar leaves under the menu
      const input = bar.querySelector('input')!;
      expect(input.disabled).toBeTrue();
      expect(bar.inert).toBeTrue();
      expect(bar.style.opacity).toBe('0');
      expect(bar.isConnected).withContext('fading').toBeTrue();
      bar.dispatchEvent(new Event('submit', { cancelable: true }));
      await play(16);
      expect(sent('answer')).toEqual([]);
      await faded();
      expect(bar.isConnected).toBeFalse();
      expect(field()).toBeNull();
      await esc();
      expect(field()!.querySelector('input')!.value).toBe('Hà');
      // taken away again, and the scene ends within its fade
      const again = field()!;
      await openMenu();
      expect(again.isConnected).toBeTrue();
      tap(buttonsOf(round(), 'Quit')[0]);
      await until(() => active(SCENE.home), 'Home after Quit');
      expect(again.isConnected).toBeFalse();
      expect(document.querySelectorAll(`.${ANSWER_FIELD_CLASS}`).length).toBe(0);
    });

    it('stops at a throw with no typing bar left in the page, the one fading out included, and draws nothing after', async () => {
      const error = spyOn(console, 'error');
      const drawing = spyOn(RoundScene.prototype as unknown as { drawHud(): void }, 'drawHud').and.callThrough();
      await netRoundOpen();
      type('Hà');
      await openMenu(); // the bar fades out under the menu, which fades in
      expect(document.querySelectorAll(`.${ANSWER_FIELD_CLASS}`).length).toBe(1);
      drawing.and.throwError('the bar broke');
      await play(16);
      expect(document.querySelectorAll(`.${ANSWER_FIELD_CLASS}`).length).toBe(0);
      await stopped();
      expect(error).toHaveBeenCalledTimes(1);
    });
  });
});
