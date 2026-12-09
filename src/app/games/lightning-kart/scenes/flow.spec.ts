import Phaser from 'phaser';
import { RaceDrawResult } from '../../../shared/models';
import { Bridge, BRIDGE_KEY, DATA_CHANGED, FinishedRace, GameData, RaceSave } from '../bridge';
import { C } from '../engine/constants';
import { CHARACTERS, characterOf, KARTS, kartOf } from '../look/catalogue';
import { drawRacer, Facing } from '../look/draw';
import { racerTop } from '../look/head';
import { RaceOutcome, ScopeChoice } from './data';
import { GarageScene } from './garage';
import { SCENE } from './keys';
import { RaceScene } from './race';
import { ReadyScene } from './ready';
import { FIREWORK, ResultScene } from './result';
import { ScopeScene } from './scope';
import { SCENES } from './index';
import { SpecClock } from '../testing/spec-clock';
import { card, dealtRace, FRESH_DRAWS, fakeCalls, keyChecker, RIGHT, STARTERS } from '../testing/fake-calls';

/** Result's line when the server counted one more wrong answer than the game listed. */
const UNSEEN_ONE = 'One answer reached the server after your screen moved on. The server\'s count is the one that is saved.';

/** The race's question count the Ready scene asks the server for. */
const RACE_QUESTIONS = C.world.rowsPerLap * C.laps;

/** Every object `scene` shows, containers opened. */
function shown(scene: Phaser.Scene): Phaser.GameObjects.GameObject[] {
  const out: Phaser.GameObjects.GameObject[] = [];
  const walk = (list: Phaser.GameObjects.GameObject[]): void => list.forEach(o => {
    out.push(o);
    if (o instanceof Phaser.GameObjects.Container) walk(o.list);
  });
  walk(scene.children.list);
  return out;
}

function texts(scene: Phaser.Scene): string[] {
  return shown(scene).filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text).map(t => t.text);
}

function fireworks(scene: Phaser.Scene): number {
  return shown(scene).filter(o => o.name === FIREWORK).length;
}

/** Game time from a perfect Result's start to its first burst: the sheet's slide-in, then half the banner's pop. */
const FIRST_BURST_MS = C.ui.fx.resultSlideMs + C.ui.result.perfect.popMs / 2;

/** A headless game with every scene behind a fake bridge whose calls the spec settles: a big scope that can race, a small one that cannot. */
function headlessGame(type: number = Phaser.HEADLESS): { game: Phaser.Game; bridge: Bridge; calls: ReturnType<typeof fakeCalls> } {
  const calls = fakeCalls();
  const bridge = new Bridge({
    loading: false,
    error: null,
    counts: { total: 2 * C.minQuestions - 1, modules: [{ moduleId: 'mod_big', count: C.minQuestions }, { moduleId: 'mod_small', count: C.minQuestions - 1 }] },
    modules: [{ id: 'mod_big', title: 'Big' }, { id: 'mod_small', title: 'Small' }],
    user: { id: 'usr_me', name: 'Me' },
    teaches: false,
    look: { characterId: 'chr_bolt', kartId: 'krt_classic' },
    balance: 120,
    owned: STARTERS,
    draws: FRESH_DRAWS,
    leaderboard: { rows: [], mine: null },
    leaderboardError: null,
    save: null,
    debug: null,
    track: null,
  }, calls);
  const game = new Phaser.Game({
    type,
    width: C.ui.stage.w,
    height: C.ui.stage.h,
    audio: { noAudio: true },
    banner: false,
    callbacks: { preBoot: g => g.registry.set(BRIDGE_KEY, bridge) },
    scene: SCENES,
  });
  return { game, bridge, calls };
}

/** The Race scene's dealt race and deck position, as the spec reads them. */
function raceOf(race: RaceScene): { raceId: string; questions: unknown[] } {
  return race as unknown as { raceId: string; questions: unknown[] };
}

/** Walks the scenes through a fake bridge in a headless game. Scene activity only, no pixels. */
describe('lightning kart flow', () => {
  let game: Phaser.Game;
  let bridge: Bridge;
  let calls: ReturnType<typeof fakeCalls>;
  const clock = new SpecClock();
  const { until, play } = clock;

  beforeAll(async () => {
    ({ game, bridge, calls } = headlessGame());
    await clock.take(game);
  });

  afterAll(async () => {
    await clock.destroy(game);
  });

  it('boots to Home, refuses a small scope, deals and races a big one, finishes, and returns Home', async () => {
    await until(() => game.scene.isActive(SCENE.home), 'Home');

    const scopes: string[] = [];
    bridge.onIntent('scopeChosen', scope => scopes.push(scope));
    const finishes: FinishedRace[] = [];
    bridge.onIntent('finished', race => finishes.push(race));

    game.scene.start(SCENE.scope);
    await until(() => game.scene.isActive(SCENE.scope), 'Scope');
    const scope = game.scene.getScene(SCENE.scope) as ScopeScene;
    expect(scope.choices().map(c => [c.scope, c.count])).toEqual([
      ['course', 2 * C.minQuestions - 1], ['mod_big', C.minQuestions], ['mod_small', C.minQuestions - 1],
    ]);
    scope.pick('mod_small');
    await play(100);
    expect(game.scene.isActive(SCENE.scope)).toBeTrue();
    expect(game.scene.isActive(SCENE.ready)).toBeFalse();
    expect(scopes).toEqual([]);

    scope.pick('mod_big');
    await until(() => game.scene.isActive(SCENE.ready), 'Ready');
    expect(scopes).toEqual(['mod_big']);

    // START deals the race for that scope, as many questions as the race has box rows, and
    // races only once the deal is in: its id and its questions in the server's order.
    const deals = calls.deals.length;
    (game.scene.getScene(SCENE.ready) as ReadyScene).startRace();
    await play(300);
    expect(calls.deals.length).toBe(deals + 1);
    const deal = calls.deals[deals];
    expect([deal.scope, deal.questionCount]).toEqual(['mod_big', RACE_QUESTIONS]);
    expect(game.scene.isActive(SCENE.race)).toBeFalse();
    const dealt = dealtRace('rce_walk', 3); // fewer than asked: the race takes what came
    deal.resolve(dealt);
    await until(() => game.scene.isActive(SCENE.race), 'Race');
    const race = game.scene.getScene(SCENE.race) as RaceScene;
    expect(raceOf(race).raceId).toBe('rce_walk');
    expect(raceOf(race).questions).toBe(dealt.questions);

    // An answer through Scope's own checker reaches the host's answer call as the race id, the
    // question's deck position and the choice; a timeout as a null choice.
    const answering = race as unknown as { openQuestion(q: unknown): void; answer(i: number | null): void };
    answering.openQuestion(dealt.questions[1]);
    answering.answer(2);
    await play(100);
    expect(calls.answers.map(a => [a.raceId, a.seq, a.choice])).toEqual([['rce_walk', 1, 2]]);
    calls.answers[0].reply('wrong');
    await play(100);
    answering.openQuestion(dealt.questions[2]);
    answering.answer(null);
    await play(100);
    expect(calls.answers.map(a => [a.raceId, a.seq, a.choice])).toEqual([['rce_walk', 1, 2], ['rce_walk', 2, null]]);
    // The press carries its elapsed time, a whole number of ms inside the countdown; the timeout carries none.
    const pressMs = calls.answers[0].elapsedMs!;
    expect(Number.isInteger(pressMs) && pressMs >= 0 && pressMs <= C.questionCountdownS * 1000).toBeTrue();
    expect(calls.answers[1].elapsedMs).toBeUndefined();
    await play(100); // an engine frame
    race.handleEvents([{ type: 'finish', racerId: 'local', finishMs: 123456 }]);
    await until(() => game.scene.isActive(SCENE.result), 'Result');
    expect(finishes).toEqual([{ scope: 'mod_big', raceId: 'rce_walk', finishMs: 123456 }]);
    const result = game.scene.getScene(SCENE.result) as ResultScene;
    expect((result as unknown as { outcome: RaceOutcome }).outcome.bestStreak).toBe(0);
    expect(texts(result)).not.toContain('Best streak');

    result.goHome();
    await until(() => game.scene.isActive(SCENE.home), 'Home again');
  });
});

/** START's deal through the fake bridge, in a game of its own so the walk above still boots to Home whatever the order. */
describe('lightning kart deal', () => {
  let game: Phaser.Game;
  let calls: ReturnType<typeof fakeCalls>;
  const clock = new SpecClock();
  const { until, play } = clock;

  beforeAll(async () => {
    ({ game, calls } = headlessGame());
    await clock.take(game);
  });

  afterAll(async () => {
    await clock.destroy(game);
  });

  /** Ready alone for the big scope, as Scope starts it. */
  async function ready(): Promise<ReadyScene> {
    for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
    const scope = game.scene.getScene(SCENE.scope) as ScopeScene;
    game.scene.start(SCENE.ready, scope.choices().find(c => c.scope === 'mod_big'));
    await until(() => game.scene.isActive(SCENE.ready), 'Ready');
    return game.scene.getScene(SCENE.ready) as ReadyScene;
  }

  it('shows the server\'s text when the deal fails, a fixed line for anything else, and START deals again', async () => {
    const scene = await ready();
    const inside = scene as unknown as { note: Phaser.GameObjects.Text | null; buttons: { input: { enabled: boolean } | null }[] };
    const deals = calls.deals.length;
    scene.startRace();
    await play(200);
    calls.deals[deals].reject('You need an active enrollment in this course to race');
    await until(() => inside.note !== null, 'the note');
    expect(inside.note!.text.replace(/\n/g, ' ')).toBe('You need an active enrollment in this course to race');
    expect(inside.buttons.every(b => b.input?.enabled)).toBeTrue();
    expect(game.scene.isActive(SCENE.ready)).toBeTrue();

    scene.startRace();
    await play(200);
    expect(calls.deals.length).toBe(deals + 2);
    calls.deals[deals + 1].reject(new Error('a stack trace nobody should read'));
    await until(() => inside.note !== null, 'the second note');
    expect(inside.note!.text.replace(/\n/g, ' ')).toBe('Something went wrong. Press START to try again.');

    // A long text fits beside START, under the button row's top.
    scene.startRace();
    await play(200);
    calls.deals[deals + 2].reject('A very long reason from the server that goes on and on. '.repeat(4));
    await until(() => inside.note !== null, 'the long note');
    const box = inside.note!.getBounds();
    expect(box.right).toBeLessThanOrEqual(C.ui.stage.w / 2 - C.ui.button.w / 2);
    expect(box.top).toBeGreaterThanOrEqual(C.ui.stage.h - C.ui.pad - C.ui.button.h - 30);
    expect(box.bottom).toBeLessThanOrEqual(C.ui.stage.h);

    scene.startRace();
    await play(200);
    calls.deals[deals + 3].resolve(dealtRace('rce_retry', 3));
    await until(() => game.scene.isActive(SCENE.race), 'Race');
    expect(raceOf(game.scene.getScene(SCENE.race) as RaceScene).raceId).toBe('rce_retry');
  });

  it('says the server is waking when the deal is slow, and still races when it comes', async () => {
    const scene = await ready();
    const line = (): string => (scene as unknown as { loading: { line: Phaser.GameObjects.Text } }).loading.line.text;
    const deals = calls.deals.length;
    scene.startRace();
    await play(C.net.wakeMs - 300);
    expect(line()).toBe('Dealing your questions…');
    await play(500);
    expect(line()).toBe('Waking the server up…');
    calls.deals[deals].resolve(dealtRace('rce_woken', 3));
    await until(() => game.scene.isActive(SCENE.race), 'Race');
    expect(raceOf(game.scene.getScene(SCENE.race) as RaceScene).raceId).toBe('rce_woken');
  });

  it('takes Back during the deal: it cancels the call, and a late reply starts nothing, not even in the next load', async () => {
    let scene = await ready();
    const deals = calls.deals.length;
    scene.startRace();
    await play(200);
    const first = calls.deals[deals];
    expect(first.signal.aborted).toBeFalse();
    tap(buttonOf(scene, 'BACK'));
    await until(() => game.scene.isActive(SCENE.home), 'Home');
    expect(first.signal.aborted).toBeTrue();
    first.resolve(dealtRace('rce_late', 3));
    await play(300);
    expect(game.scene.isActive(SCENE.race)).toBeFalse();
    expect(game.scene.isActive(SCENE.home)).toBeTrue();

    // Scope too; then a new load whose deal is still out when an old one answers.
    scene = await ready();
    scene.startRace();
    await play(200);
    tap(buttonOf(scene, 'SCOPE'));
    await until(() => game.scene.isActive(SCENE.scope), 'Scope');
    const second = calls.deals[deals + 1];
    expect(second.signal.aborted).toBeTrue();
    scene = await ready();
    scene.startRace();
    await play(200);
    second.resolve(dealtRace('rce_old', 3));
    await play(300);
    expect(game.scene.isActive(SCENE.race)).toBeFalse();
    const back = buttonOf(scene, 'BACK') as unknown as { input: { enabled: boolean } | null };
    expect(back.input?.enabled).withContext('the old reply left this deal\'s Back alone').toBeTrue();
    calls.deals[deals + 2].resolve(dealtRace('rce_new', 3));
    await until(() => game.scene.isActive(SCENE.race), 'Race');
    expect(raceOf(game.scene.getScene(SCENE.race) as RaceScene).raceId).toBe('rce_new');
  });

  it('deals a new race for Race again, through the loading, and stays on Ready with the note when that deal fails', async () => {
    for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
    const choice = (game.scene.getScene(SCENE.scope) as ScopeScene).choices().find(c => c.scope === 'mod_big')!;
    const outcome: RaceOutcome = { choice, raceId: 'rce_done', finishMs: 60000, correctCount: 1, wrongCount: 0, missed: [], bestStreak: 1 };
    game.scene.start(SCENE.result, outcome);
    await until(() => game.scene.isActive(SCENE.result), 'Result');
    const deals = calls.deals.length;
    (game.scene.getScene(SCENE.result) as ResultScene).raceAgain();
    await until(() => game.scene.isActive(SCENE.ready), 'Ready');
    await play(200);
    expect(calls.deals.length).toBe(deals + 1);
    const inside = game.scene.getScene(SCENE.ready) as unknown as { loading: unknown; note: Phaser.GameObjects.Text | null };
    expect(inside.loading).not.toBeNull();
    calls.deals[deals].reject('There are no race questions here yet.');
    await until(() => inside.note !== null, 'the note');
    expect(game.scene.isActive(SCENE.ready)).toBeTrue();
    expect(inside.loading).toBeNull();

    (game.scene.getScene(SCENE.ready) as ReadyScene).startRace();
    await play(200);
    calls.deals[deals + 1].resolve(dealtRace('rce_again', 3));
    await until(() => game.scene.isActive(SCENE.race), 'Race');
    expect(raceOf(game.scene.getScene(SCENE.race) as RaceScene).raceId).toBe('rce_again');
  });
});

/** A game on Phaser's canvas renderer, as a browser without WebGL gets: START deals nothing. */
describe('lightning kart without WebGL', () => {
  let game: Phaser.Game;
  let calls: ReturnType<typeof fakeCalls>;
  const clock = new SpecClock();
  const { until, play } = clock;

  beforeAll(async () => {
    ({ game, calls } = headlessGame(Phaser.CANVAS));
    await clock.take(game);
  });

  afterAll(async () => {
    await clock.destroy(game);
  });

  it('says so beside START and deals no race', async () => {
    await until(() => game.scene.isActive(SCENE.home), 'Home');
    for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
    game.scene.start(SCENE.ready, (game.scene.getScene(SCENE.scope) as ScopeScene).choices()[0]);
    await until(() => game.scene.isActive(SCENE.ready), 'Ready');
    const scene = game.scene.getScene(SCENE.ready) as ReadyScene;
    scene.startRace();
    await play(300);
    expect(calls.deals).toEqual([]);
    expect(game.scene.isActive(SCENE.ready)).toBeTrue();
    expect(texts(scene)).toContain('Lightning Kart needs WebGL in this browser');
  });
});

/** The Result scene alone, in a game of its own so the walk above still boots to Home whatever the order. */
describe('lightning kart result', () => {
  let game: Phaser.Game;
  let bridge: Bridge;
  const clock = new SpecClock();
  const { until, play } = clock;
  const CHOICE: ScopeChoice = { scope: 'mod_big', name: 'Big', count: C.minQuestions, checker: keyChecker() };

  beforeAll(async () => {
    ({ game, bridge } = headlessGame());
    await clock.take(game);
  });

  afterAll(async () => {
    await clock.destroy(game);
  });

  /** Result alone, as the Race scene starts it, every other scene stopped. */
  async function showResult(o: Partial<RaceOutcome>, save: GameData['save'] = null): Promise<ResultScene> {
    for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
    bridge.set({ save });
    const outcome: RaceOutcome = {
      choice: CHOICE, raceId: 'rce_r', finishMs: 60000, correctCount: 0, wrongCount: 0, missed: [], bestStreak: 0, ...o,
    };
    game.scene.start(SCENE.result, outcome);
    await until(() => game.scene.isActive(SCENE.result), 'Result');
    return game.scene.getScene(SCENE.result) as ResultScene;
  }

  it('shows the best streak with its badge from two in a row, and nothing below', async () => {
    let result = await showResult({ correctCount: 3, wrongCount: 1, missed: [card(1)], bestStreak: 3 });
    expect(texts(result)).toContain('Best streak');
    expect(texts(result)).toContain('×3');

    result = await showResult({ correctCount: 1, wrongCount: 1, missed: [card(1)], bestStreak: 1 });
    expect(texts(result)).not.toContain('Best streak');
    expect(texts(result).some(t => t.startsWith('×'))).toBeFalse();
  });

  it('shows PERFECT with fireworks that end only when every question asked was right', async () => {
    let result = await showResult({ correctCount: 4, wrongCount: 0, bestStreak: 4 });
    expect(texts(result)).toContain('PERFECT');
    expect(texts(result)).not.toContain('Nothing missed. Clean run.'); // PERFECT says it
    expect(fireworks(result)).toBeGreaterThan(0);
    await until(() => fireworks(result) === 0, 'the fireworks to end');
    expect(texts(result)).toContain('PERFECT');

    result = await showResult({ correctCount: 4, wrongCount: 1, missed: [card(1)], bestStreak: 4 });
    expect(texts(result)).not.toContain('PERFECT');
    expect(fireworks(result)).toBe(0);

    // No question answered is no perfect race.
    result = await showResult({});
    expect(texts(result)).not.toContain('PERFECT');
  });

  /** The saved result the finish replies with, the server's counts and key (null except at the first wrong numbers). */
  const saved = (o: { correctCount: number; wrongCount: number; answerKey: (number | null)[]; gold?: number; goldLimitReached?: boolean }, raceId = 'rce_r'): RaceSave => ({
    raceId, state: 'saved',
    result: { id: 'rrs_1', userId: 'usr_me', courseId: 'crs_1', moduleId: 'mod_big', finishMs: 60000, seed: 7, createdAt: 0, gold: 0, goldLimitReached: false, ...o },
  });

  it('shows the time at once, saving until the reply, then the server\'s counts and the missed list with the key\'s right options', async () => {
    // Missed: question 2 and question 5 (a timeout); its key puts the right option at 2 and 0.
    const missed = [card(2), card(5)];
    const result = await showResult({ correctCount: 3, wrongCount: 2, missed }, { raceId: 'rce_r', state: 'saving' });
    expect(texts(result)).toContain('FINISHED  1:00.0');
    expect(texts(result)).toContain('Saving your time…');
    expect(texts(result)).toContain('Q2?');
    expect(texts(result).some(t => t.startsWith('→'))).toBeFalse(); // no key yet

    // The server counted one more wrong (a voided answer it did get, question 4), and its key names the right options.
    bridge.set({ save: saved({ correctCount: 3, wrongCount: 3, answerKey: [null, null, 2, null, 1, 0] }) });
    expect(texts(result)).toContain('3 right, 3 wrong');
    expect(texts(result)).not.toContain('Saving your time…');
    expect(texts(result)).toEqual(jasmine.arrayContaining(['Q2?', '→ c', 'Q5?', '→ a']));
    expect(texts(result).filter(t => t.startsWith('→')).length).toBe(2);

    // Three wrong on the server, two listed: one line says why.
    expect(texts(result)).toContain(UNSEEN_ONE);

    // A save for another race changes nothing on screen.
    const shownNow = texts(result);
    bridge.set({ save: saved({ correctCount: 9, wrongCount: 0, answerKey: Array<null>(9).fill(null) }, 'rce_other') });
    expect(texts(result)).toEqual(shownNow);
  });

  it('shows the gold a race earned once the save replies, never while it saves', async () => {
    const result = await showResult({ correctCount: 3, wrongCount: 1, missed: [card(1)] }, { raceId: 'rce_r', state: 'saving' });
    expect(texts(result).some(t => /gold/i.test(t))).toBeFalse();
    bridge.set({ save: saved({ correctCount: 3, wrongCount: 1, answerKey: [null, RIGHT], gold: 85 }) });
    expect(texts(result)).toContain('+85 gold');
    expect(texts(result)).not.toContain('Daily gold limit reached');
  });

  it('says the daily gold limit is reached instead of an amount', async () => {
    const result = await showResult({ correctCount: 3, wrongCount: 1, missed: [card(1)] }, { raceId: 'rce_r', state: 'saving' });
    bridge.set({ save: saved({ correctCount: 3, wrongCount: 1, answerKey: [null, RIGHT], gold: 0, goldLimitReached: true }) });
    expect(texts(result)).toContain('Daily gold limit reached');
    expect(texts(result).some(t => t.startsWith('+'))).toBeFalse();
  });

  it('shows no gold line on a save with no result (a finish already saved)', async () => {
    const result = await showResult({ correctCount: 3, wrongCount: 1, missed: [card(1)] }, { raceId: 'rce_r', state: 'saved', result: null });
    expect(texts(result)).toContain('3 right, 1 wrong · saved');
    expect(texts(result).some(t => /gold/i.test(t))).toBeFalse();
  });

  it('shows no gold line after a failed save, nor after Retry while it saves again', async () => {
    const result = await showResult({ correctCount: 3, wrongCount: 1, missed: [card(1)] }, { raceId: 'rce_r', state: 'saving' });
    bridge.set({ save: { raceId: 'rce_r', state: 'failed', error: 'Could not save your time.', retry: true } });
    expect(texts(result).some(t => /gold/i.test(t))).toBeFalse();
    bridge.set({ save: { raceId: 'rce_r', state: 'saving' } });
    expect(texts(result).some(t => /gold/i.test(t))).toBeFalse();
  });

  it('shows a missed question\'s right option only where the key has an entry for it', async () => {
    // Question 3's entry is null: the server did not record it wrong (a race running while it went live).
    const result = await showResult({ correctCount: 2, wrongCount: 2, missed: [card(1), card(3)] }, { raceId: 'rce_r', state: 'saving' });
    bridge.set({ save: saved({ correctCount: 2, wrongCount: 2, answerKey: [null, RIGHT, null, null] }) });

    expect(texts(result)).toEqual(jasmine.arrayContaining(['Q1?', '→ b', 'Q3?']));
    expect(texts(result).filter(t => t.startsWith('→'))).toEqual(['→ b']);
  });

  it('drops PERFECT and its fireworks when the server counted a wrong answer the game never showed, and says why', async () => {
    const result = await showResult({ correctCount: 4, wrongCount: 0, bestStreak: 4 }, { raceId: 'rce_r', state: 'saving' });
    expect(texts(result)).toContain('PERFECT');
    await play(FIRST_BURST_MS + 2 * clock.stepMs); // the fireworks going off
    expect(fireworks(result)).toBeGreaterThan(0);
    expect(texts(result)).not.toContain(UNSEEN_ONE);

    bridge.set({ save: saved({ correctCount: 4, wrongCount: 1, answerKey: [null, null, null, null, 1] }) });
    expect(texts(result)).not.toContain('PERFECT');
    expect(fireworks(result)).toBe(0);
    expect(texts(result)).toContain('4 right, 1 wrong');
    expect(texts(result)).toContain(UNSEEN_ONE);
    expect(texts(result)).not.toContain('Nothing missed. Clean run.');
    await play(C.ui.result.perfect.sparkMs + C.ui.result.perfect.bursts * C.ui.result.perfect.burstGapMs); // nothing left to redraw a destroyed burst
    expect(result.tweens.getTweens().length).toBe(0);

    // A server that agrees keeps PERFECT.
    const kept = await showResult({ correctCount: 4, wrongCount: 0, bestStreak: 4 }, { raceId: 'rce_r', state: 'saving' });
    bridge.set({ save: saved({ correctCount: 4, wrongCount: 0, answerKey: [null, null, null, null] }) });
    expect(texts(kept)).toContain('PERFECT');
  });

  it('shows a failed save with the game\'s own counts and Retry, which sends the finish again; a retry found saved says so', async () => {
    const finishes: FinishedRace[] = [];
    const off = bridge.onIntent('finished', race => finishes.push(race));
    const result = await showResult({ finishMs: 123456, correctCount: 2, wrongCount: 1, missed: [card(0)] },
      { raceId: 'rce_r', state: 'failed', error: 'Could not save your time.', retry: true });
    expect(texts(result)).toContain('2 right, 1 wrong');
    expect(texts(result)).toContain('Could not save your time.');
    tap(buttonOf(result, 'RETRY'));
    expect(finishes).toEqual([{ scope: 'mod_big', raceId: 'rce_r', finishMs: 123456 }]);

    bridge.set({ save: { raceId: 'rce_r', state: 'saving' } });
    expect(texts(result)).toContain('Saving your time…');
    expect(texts(result)).not.toContain('RETRY');
    bridge.set({ save: { raceId: 'rce_r', state: 'saved', result: null } }); // the retry's 409: saved before, no reply to show
    expect(texts(result)).toContain('2 right, 1 wrong · saved');
    expect(texts(result)).toContain('Q0?');
    expect(texts(result)).not.toContain('RETRY');
    off();
  });

  it('offers no Retry for a finish the server refused, and fits a long refusal on its board above where Retry would stand', async () => {
    let result = await showResult({ correctCount: 2, wrongCount: 1, missed: [card(0)] },
      { raceId: 'rce_r', state: 'failed', error: 'That finish time is faster than your right answers allow.', retry: false });
    expect(texts(result)).toContain('That finish time is faster than your right answers allow.');
    expect(texts(result)).not.toContain('RETRY');

    const long = 'A very long reason from the server that goes on and on about the race. '.repeat(6);
    result = await showResult({ correctCount: 2, wrongCount: 1, missed: [card(0)] }, { raceId: 'rce_r', state: 'failed', error: long, retry: true });
    await play(C.ui.fx.resultSlideMs + 100); // the sheet in place
    const note = shown(result).find((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.text.startsWith('A very long'))!;
    const box = note.getBounds();
    expect(note.text.endsWith('…')).toBeTrue();
    expect(box.right).toBeLessThanOrEqual(500 + 420 + 1); // the right board's content
    expect(box.bottom).toBeLessThan(buttonArea(buttonOf(result, 'RETRY')).top);
  });

  it('leaves no tween behind when Home is chosen mid-fireworks, and sets them off again next time', async () => {
    let result = await showResult({ correctCount: 4, wrongCount: 0, bestStreak: 4 });
    await play(FIRST_BURST_MS + 2 * clock.stepMs); // the first burst going off, none ended yet
    expect(fireworks(result)).toBe(C.ui.result.perfect.bursts);
    result.goHome();
    await until(() => game.scene.isActive(SCENE.home), 'Home');
    expect(result.tweens.getTweens().length).toBe(0);

    // The restarted scene makes its bursts afresh, nothing left from the first run, and every
    // one goes off: a burst is destroyed only when its tween completes.
    result = await showResult({ correctCount: 4, wrongCount: 0, bestStreak: 4 });
    expect(fireworks(result)).toBe(C.ui.result.perfect.bursts);
    await until(() => fireworks(result) === 0, 'the fireworks to end');
  });

  it('keeps PERFECT still and sets off no fireworks under reduced motion', async () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    const result = await showResult({ correctCount: 4, wrongCount: 0, bestStreak: 4 });
    const word = shown(result).find((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.text === 'PERFECT');
    expect(word).toBeDefined();
    const banner = word!.parentContainer;
    expect([banner.scale, banner.alpha]).toEqual([1, 1]);
    await play(FIRST_BURST_MS + 2 * clock.stepMs); // past where the first burst would go off
    expect(fireworks(result)).toBe(0);
    expect([banner.scale, banner.alpha]).toEqual([1, 1]);
  });
});

/** Presses and releases `target` as a pointer would. */
function tap(target: Phaser.GameObjects.GameObject): void {
  target.emit('pointerdown');
  target.emit('pointerup');
}

/** The kit's button in `scene` whose caption is `caption`. */
function buttonOf(scene: Phaser.Scene, caption: string): Phaser.GameObjects.Container {
  const found = shown(scene).find((o): o is Phaser.GameObjects.Container =>
    o instanceof Phaser.GameObjects.Container && o.list.some(c => c instanceof Phaser.GameObjects.Text && c.text === caption));
  expect(found).withContext(caption).toBeDefined();
  return found!;
}

/** The area a kit button takes on the stage: its container's size about its position. */
function buttonArea(button: Phaser.GameObjects.Container): Phaser.Geom.Rectangle {
  return new Phaser.Geom.Rectangle(button.x - button.width / 2, button.y - button.height / 2, button.width, button.height);
}

/** The Text in `scene` that reads `text`, if any. */
function textOf(scene: Phaser.Scene, text: string): Phaser.GameObjects.Text | undefined {
  return shown(scene).find((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.text === text);
}

/** How many dataChanged listeners the fake bridge holds. */
function listeners(bridge: Bridge): number {
  return (bridge as unknown as { emitter: Phaser.Events.EventEmitter }).emitter.listenerCount(DATA_CHANGED);
}

/** Keys, combos and key events `scene` holds on its keyboard plugin; all zero for a pointer-only menu. */
function keyboardUse(scene: Phaser.Scene): number[] {
  const keyboard = scene.input.keyboard!;
  return [keyboard.keys.filter(Boolean).length, keyboard.combos.length, keyboard.eventNames().filter(n => String(n).startsWith('key')).length];
}

/** Home, How to Play and the way into the Garage, in a game of their own. */
describe('lightning kart menus', () => {
  let game: Phaser.Game;
  let bridge: Bridge;
  const clock = new SpecClock();
  const { until } = clock;

  beforeAll(async () => {
    ({ game, bridge } = headlessGame());
    await clock.take(game);
  });

  afterAll(async () => {
    await clock.destroy(game);
  });

  /** `key` alone, whatever order the cases run in. */
  async function show(key: string): Promise<Phaser.Scene> {
    for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
    game.scene.start(key);
    await until(() => game.scene.isActive(key), key);
    return game.scene.getScene(key);
  }

  /** Taps `target` in the running scene and waits for `key` to run instead. */
  async function goTo(target: Phaser.GameObjects.GameObject, key: string): Promise<Phaser.Scene> {
    tap(target);
    await until(() => game.scene.isActive(key), key);
    expect(game.scene.getScenes(true).map(s => s.scene.key)).toEqual([key]);
    return game.scene.getScene(key);
  }

  /** Home's tap zone to the Garage. */
  const zoneOf = (home: Phaser.Scene): Phaser.GameObjects.Zone =>
    shown(home).find((o): o is Phaser.GameObjects.Zone => o instanceof Phaser.GameObjects.Zone)!;

  /** The Graphics in `scene` whose draw commands are exactly `drawRacer` of `look` at Home's size facing `facing`, if any. */
  function racerOf(scene: Phaser.Scene, look: { characterId: string; kartId: string }, facing: Facing): Phaser.GameObjects.Graphics | undefined {
    const scratch = new Phaser.GameObjects.Graphics(scene).clear(); // as Home clears before it draws
    drawRacer(scratch, 0, 0, C.ui.home.kartW, 0, characterOf(look.characterId), kartOf(look.kartId), null, facing);
    const want = JSON.stringify(scratch.commandBuffer);
    scratch.destroy();
    return shown(scene).find((o): o is Phaser.GameObjects.Graphics => o instanceof Phaser.GameObjects.Graphics && JSON.stringify(o.commandBuffer) === want);
  }

  it('offers a teacher ADD QUESTIONS on a row short of a race, fitting the board, and sends the scope; a student sees none of it', async () => {
    const room = C.ui.row.w - C.ui.button.stripe - 2 * C.ui.button.skew - 2 * C.ui.row.gap;
    try {
      bridge.set({ teaches: true, modules: [...bridge.data.modules, { id: 'mod_long', title: 'A module with a very long title that cannot possibly fit on one row of the board' }] });
      const scope = await show(SCENE.scope) as ScopeScene;
      const added: string[] = [];
      const off = bridge.onIntent('addQuestions', s => added.push(s));
      const caption = texts(scope).find(t => t.startsWith('Small'))!;
      expect(caption).toBe('Small · 5   ADD QUESTIONS');
      expect(texts(scope).some(t => t.includes('needs'))).toBeFalse();
      const long = shown(scope).find((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.text.endsWith('ADD QUESTIONS') && o.text.startsWith('A module'))!;
      expect(long.text).toContain('…');
      expect(long.width).toBeLessThanOrEqual(room);

      tap(buttonOf(scope, caption));
      expect(added).toEqual(['mod_small']);
      expect(game.scene.isActive(SCENE.scope)).toBeTrue();
      // a row that can race stays a race row, and a teacher's tap on it adds nothing
      expect(texts(scope)).toContain('Big · 6');
      scope.addQuestions('mod_big');
      expect(added).toEqual(['mod_small']);
      off();

      bridge.set({ teaches: false });
      const student = await show(SCENE.scope) as ScopeScene;
      expect(texts(student).some(t => t.includes('ADD QUESTIONS'))).toBeFalse();
      expect(texts(student)).toContain('Small · 5   needs 6');
      const none: string[] = [];
      const offAgain = bridge.onIntent('addQuestions', s => none.push(s));
      student.addQuestions('mod_small');
      expect(none).toEqual([]);
      offAgain();
    } finally {
      bridge.set({ teaches: false, modules: bridge.data.modules.filter(m => m.id !== 'mod_long') });
    }
  });

  it('shows 0 on Scope for a module the counts leave out, and refuses it', async () => {
    try {
      bridge.set({ modules: [...bridge.data.modules, { id: 'mod_none', title: 'Nothing' }] });
      const scope = await show(SCENE.scope) as ScopeScene;
      expect(scope.choices().find(c => c.scope === 'mod_none')!.count).toBe(0);
      expect(texts(scope)).toContain('Nothing · 0   needs 6');
    } finally {
      bridge.set({ modules: bridge.data.modules.filter(m => m.id !== 'mod_none') });
    }
  });

  it('walks Home to How to Play and back, six numbered steps on the stage, none cut and none over another', async () => {
    const home = await show(SCENE.home);
    expect(texts(home)).toContain('START');
    expect(texts(home)).toContain('HOW TO PLAY');
    expect(texts(home)).not.toContain('GARAGE');

    const rules = await goTo(buttonOf(home, 'HOW TO PLAY'), SCENE.howToPlay);
    const numbers = ['1', '2', '3', '4', '5', '6'];
    numbers.forEach(n => expect(texts(rules)).withContext(n).toContain(n));
    const steps = texts(rules).filter(t => !['HOW TO PLAY', 'BACK', ...numbers].includes(t));
    expect(steps.length).toBe(6);
    steps.forEach(step => expect(step.endsWith('…')).withContext(step).toBeFalse());
    const boxes = shown(rules)
      .filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text)
      .map(t => ({ text: t.text, box: t.getBounds() }));
    const stage = new Phaser.Geom.Rectangle(0, 0, C.ui.stage.w, C.ui.stage.h);
    boxes.forEach(({ text, box }) => expect(Phaser.Geom.Rectangle.ContainsRect(stage, box)).withContext(text).toBeTrue());
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b =>
      expect(Phaser.Geom.Intersects.RectangleToRectangle(a.box, b.box)).withContext(`${a.text} | ${b.text}`).toBeFalse()));

    await goTo(buttonOf(rules, 'BACK'), SCENE.home);
  });

  it('draws the racer facing front in a tap zone that holds it and the hint and no button, redraws it on a look change, and opens the Garage from it', async () => {
    const bolt = { characterId: 'chr_bolt', kartId: 'krt_classic' };
    const pip = { characterId: 'chr_pip', kartId: 'krt_tank' };
    bridge.set({ look: bolt });
    const home = await show(SCENE.home);
    const racer = racerOf(home, bolt, 'front');
    expect(racer).withContext('the racer facing front').toBeDefined();
    expect(racerOf(home, bolt, 'back')).withContext('the racer facing back').toBeUndefined();

    const zone = zoneOf(home).getBounds();
    const hint = textOf(home, 'tap to change');
    expect(hint).toBeDefined();
    expect(Phaser.Geom.Rectangle.ContainsRect(zone, hint!.getBounds())).withContext('the hint').toBeTrue();
    expect(zone.contains(racer!.x, racer!.y)).withContext('where the racer stands').toBeTrue();
    for (const caption of ['START', 'HOW TO PLAY']) {
      expect(Phaser.Geom.Intersects.RectangleToRectangle(zone, buttonArea(buttonOf(home, caption)))).withContext(caption).toBeFalse();
    }

    bridge.set({ look: pip });
    expect(racerOf(home, pip, 'front')).withContext('the new look').toBe(racer);
    expect(racerOf(home, bolt, 'front')).withContext('the old look').toBeUndefined();
    bridge.set({ look: bolt });

    await goTo(zoneOf(home), SCENE.garage);
  });

  it('leaves no bridge listener and no object behind over round trips, the Garage\'s Back included', async () => {
    let home = await show(SCENE.home);
    const trips: number[][] = [];
    for (let trip = 0; trip < 4; trip++) {
      const seen = [listeners(bridge), home.children.list.length];
      const rules = await goTo(buttonOf(home, 'HOW TO PLAY'), SCENE.howToPlay);
      seen.push(listeners(bridge), rules.children.list.length);
      home = await goTo(buttonOf(rules, 'BACK'), SCENE.home);
      seen.push(listeners(bridge), home.children.list.length);
      const garage = await goTo(zoneOf(home), SCENE.garage);
      seen.push(listeners(bridge), garage.children.list.length);
      home = await goTo(buttonOf(garage, 'BACK'), SCENE.home);
      trips.push(seen);
    }
    trips.forEach((seen, i) => expect(seen).withContext(`trip ${i + 1}`).toEqual(trips[0]));
  });

  it('holds no keyboard key or listener on Home, How to Play or the Garage', async () => {
    for (const key of [SCENE.home, SCENE.howToPlay, SCENE.garage]) {
      expect(keyboardUse(await show(key))).withContext(key).toEqual([0, 0, 0]);
    }
  });
});

/** The Garage and the picker, in a game of their own: the saved look stands large; a pick previews, and only Save changes it. */
describe('lightning kart garage', () => {
  let game: Phaser.Game;
  let bridge: Bridge;
  let calls: ReturnType<typeof fakeCalls>;
  const clock = new SpecClock();
  const { until } = clock;

  beforeAll(async () => {
    ({ game, bridge, calls } = headlessGame());
    await clock.take(game);
  });

  afterAll(async () => {
    await clock.destroy(game);
  });

  beforeEach(() => {
    calls.saves.length = 0;
    bridge.set({ look: { characterId: 'chr_bolt', kartId: 'krt_rocket' }, balance: 120, owned: STARTERS });
  });

  async function show(key: string): Promise<Phaser.Scene> {
    for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
    game.scene.start(key);
    await until(() => game.scene.isActive(key), key);
    return game.scene.getScene(key);
  }

  const showGarage = async (): Promise<GarageScene> => await show(SCENE.garage) as GarageScene;

  /** Taps `target` and waits for `key` to be the one scene running. */
  async function goTo(target: Phaser.GameObjects.GameObject, key: string): Promise<Phaser.Scene> {
    tap(target);
    await until(() => game.scene.isActive(key), key);
    expect(game.scene.getScenes(true).map(s => s.scene.key)).toEqual([key]);
    return game.scene.getScene(key);
  }

  /** The two names under the racer, in the Garage or the picker. */
  const names = (scene: Phaser.Scene): string[] => {
    const named = new Set<string>([...CHARACTERS, ...KARTS].map(c => c.name.toUpperCase()));
    return shown(scene)
      .filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && named.has(o.text))
      .sort((a, b) => a.x - b.x)
      .map(t => t.text);
  };

  const LOOK_NAMES = new Set<string>([...CHARACTERS.map(c => c.name), ...KARTS.map(k => k.name)]);
  const captionOf = (card: Phaser.GameObjects.Container): string =>
    (card.list.find(o => o instanceof Phaser.GameObjects.Text) as Phaser.GameObjects.Text).text;

  /** Every card on the scene's display list, row by row and left to right: a button captioned with a character's or a kart's name. */
  const cards = (scene: Phaser.Scene): Phaser.GameObjects.Container[] =>
    scene.children.list
      .filter((o): o is Phaser.GameObjects.Container => o instanceof Phaser.GameObjects.Container && LOOK_NAMES.has(captionOf(o)))
      .sort((a, b) => a.y - b.y || a.x - b.x);
  const captions = (scene: Phaser.Scene): string[] => cards(scene).map(captionOf);

  it('shows the saved driver in the saved kart large, the balance, Character, Kart and Back, no card, and bobs until left', async () => {
    const garage = await showGarage();
    expect(names(garage)).toEqual(['BOLT', 'ROCKET']);
    expect(texts(garage)).toContain('120 gold');
    for (const caption of ['CHARACTER', 'KART', 'LUCKY DRAW', 'BACK']) expect(buttonOf(garage, caption)).toBeDefined();
    expect(cards(garage)).withContext('no picker on arrival').toEqual([]);
    expect(garage.tweens.getTweens().length).toBe(1);

    // the balance and the look follow the bridge (a wallet reloaded after a race); an unknown look draws the first of each
    bridge.set({ balance: 345, look: { characterId: 'chr_gone', kartId: 'krt_gone' } });
    expect(texts(garage)).toContain('345 gold');
    expect(texts(garage)).not.toContain('120 gold');
    expect(names(garage)).toEqual(['BOLT', 'CLASSIC']);

    game.scene.stop(SCENE.garage);
    game.scene.start(SCENE.home);
    await until(() => game.scene.isActive(SCENE.home), 'Home');
    expect(garage.tweens.getTweens().length).toBe(0);
  });

  it('keeps the racer still under reduced motion', async () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    const garage = await showGarage();
    expect(names(garage)).toEqual(['BOLT', 'ROCKET']);
    expect(garage.tweens.getTweens().length).toBe(0);
  });

  it('opens the Character picker with every driver and the Kart picker with every kart, and Back from either keeps the old look', async () => {
    let garage = await showGarage();
    let pick = await goTo(buttonOf(garage, 'CHARACTER'), SCENE.pick);
    expect(captions(pick)).toEqual(CHARACTERS.map(c => c.name));
    expect(texts(pick)).toContain('CHARACTER');
    tap(cards(pick)[3]); // Rex
    expect(names(pick)).withContext('the preview').toEqual(['REX', 'ROCKET']);
    garage = await goTo(buttonOf(pick, 'BACK'), SCENE.garage) as GarageScene;
    expect(names(garage)).withContext('the old look').toEqual(['BOLT', 'ROCKET']);
    expect(bridge.data.look).toEqual({ characterId: 'chr_bolt', kartId: 'krt_rocket' });

    pick = await goTo(buttonOf(garage, 'KART'), SCENE.pick);
    expect(captions(pick)).toEqual(KARTS.map(k => k.name));
    tap(cards(pick)[2]); // the Tank
    expect(names(pick)).toEqual(['BOLT', 'TANK']);
    garage = await goTo(buttonOf(pick, 'BACK'), SCENE.garage) as GarageScene;
    expect(names(garage)).toEqual(['BOLT', 'ROCKET']);
    expect(calls.saves).withContext('nothing was saved').toEqual([]);
  });

  it('lays the 16 drivers and the 15 karts out in two rows on the stage, clear of the racer, its names, the failed-save note, Save and Back', async () => {
    const UI = C.ui;
    const stage = new Phaser.Geom.Rectangle(0, 0, UI.stage.w, UI.stage.h);
    let garage = await showGarage();
    for (const [caption, count] of [['CHARACTER', CHARACTERS.length], ['KART', KARTS.length]] as const) {
      expect(count).toBe(caption === 'CHARACTER' ? 16 : 15);
      const pick = await goTo(buttonOf(garage, caption), SCENE.pick);
      const all = cards(pick);
      expect(all.length).toBe(count);
      expect(new Set(all.map(c => c.y)).size).withContext(`${caption} rows`).toBeLessThanOrEqual(2);
      // a card's hit box, and its drawn slant, which overhangs by half the skew at the top and the bottom
      const areas = all.map(c => buttonArea(c));
      const slanted = all.map(c => new Phaser.Geom.Rectangle(c.x - UI.chip.w / 2 - UI.button.skew / 2, c.y - UI.chip.h / 2, UI.chip.w + UI.button.skew, UI.chip.h));
      slanted.forEach((a, i) => expect(Phaser.Geom.Rectangle.ContainsRect(stage, a)).withContext(`${caption}: card ${i} drawn on the stage`).toBeTrue());
      const racerW = 1.32 * UI.pick.kartW;
      const racer = new Phaser.Geom.Rectangle(UI.stage.w / 2 - racerW / 2, UI.pick.groundY - Math.max(...CHARACTERS.map(racerTop)) * UI.pick.kartW, racerW, (Math.max(...CHARACTERS.map(racerTop)) + 0.08) * UI.pick.kartW);
      const named = shown(pick).filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.y === UI.pick.namesY);
      expect(named.length).toBe(2);
      const note = new Phaser.Geom.Rectangle(2 * UI.pad, UI.pick.noteY - 0.75 * UI.font.small, UI.stage.w - 4 * UI.pad, 1.5 * UI.font.small);
      const others: [string, Phaser.Geom.Rectangle][] = [
        ['the racer', racer], ['its names', Phaser.Geom.Rectangle.Union(named[0].getBounds(), named[1].getBounds())], ['the note', note],
        ['Save', buttonArea(buttonOf(pick, 'SAVE'))], ['Back', buttonArea(buttonOf(pick, 'BACK'))],
        ...areas.map((a, i): [string, Phaser.Geom.Rectangle] => [`card ${i}`, a]),
      ];
      for (const [name, area] of others) expect(Phaser.Geom.Rectangle.ContainsRect(stage, area)).withContext(`${caption}: ${name} on the stage`).toBeTrue();
      others.forEach(([nameA, a], i) => others.slice(i + 1).forEach(([nameB, b]) => {
        expect(Phaser.Geom.Intersects.RectangleToRectangle(a, b)).withContext(`${caption}: ${nameA} against ${nameB}`).toBeFalse();
      }));
      garage = await goTo(buttonOf(pick, 'BACK'), SCENE.garage) as GarageScene;
    }
  });

  it('previews a tap without saving, outlines the chosen card, and saves only on Save, waiting for the outcome before it returns', async () => {
    const garage = await showGarage();
    const pick = await goTo(buttonOf(garage, 'CHARACTER'), SCENE.pick);
    tap(cards(pick)[3]); // Rex
    expect(calls.saves).toEqual([]);
    expect(bridge.data.look).toEqual({ characterId: 'chr_bolt', kartId: 'krt_rocket' });

    tap(buttonOf(pick, 'SAVE'));
    expect(calls.saves.map(s => s.look)).toEqual([{ characterId: 'chr_rex', kartId: 'krt_rocket' }]);
    expect(texts(pick)).toContain('SAVING…');
    await clock.play(100);
    expect(game.scene.isActive(SCENE.pick)).withContext('still waiting').toBeTrue();
    tap(buttonOf(pick, 'SAVING…')); // Save is off while it waits: a second tap sends nothing
    expect(calls.saves.length).toBe(1);
    tap(buttonOf(pick, 'BACK')); // and so is Back
    await clock.play(100);
    expect(game.scene.isActive(SCENE.pick)).withContext('Back while saving').toBeTrue();
    expect(game.scene.isActive(SCENE.garage)).toBeFalse();

    bridge.set({ look: calls.saves[0].look }); // the host puts the saved look on the bridge, then resolves
    calls.saves[0].resolve();
    await until(() => game.scene.isActive(SCENE.garage), 'Garage');
    expect(names(game.scene.getScene(SCENE.garage))).toEqual(['REX', 'ROCKET']);
  });

  it('saves a kart pick with the driver kept', async () => {
    const garage = await showGarage();
    const pick = await goTo(buttonOf(garage, 'KART'), SCENE.pick);
    tap(cards(pick)[2]); // the Tank
    tap(buttonOf(pick, 'SAVE'));
    expect(calls.saves.map(s => s.look)).toEqual([{ characterId: 'chr_bolt', kartId: 'krt_tank' }]);
  });

  it('says why a save failed, stays on the picker with the pick, and saves again on the next Save', async () => {
    const garage = await showGarage();
    const pick = await goTo(buttonOf(garage, 'CHARACTER'), SCENE.pick);
    tap(cards(pick)[1]);
    tap(buttonOf(pick, 'SAVE'));
    const error = 'You need an active enrollment in this course.';
    calls.saves[0].reject(error);
    await until(() => texts(pick).includes(error), 'the failure');
    expect(game.scene.isActive(SCENE.pick)).toBeTrue();
    expect(names(pick)).withContext('the pick stays').toEqual([CHARACTERS[1].name.toUpperCase(), 'ROCKET']);
    expect(bridge.data.look).toEqual({ characterId: 'chr_bolt', kartId: 'krt_rocket' });
    expect(texts(pick)).toContain('SAVE'); // enabled again

    tap(buttonOf(pick, 'SAVE'));
    expect(calls.saves.length).toBe(2);
    expect(texts(pick)).not.toContain(error);
    calls.saves[1].reject('again');
    await until(() => texts(pick).includes('again'), 'the second failure');
    await goTo(buttonOf(pick, 'BACK'), SCENE.garage);
    expect(bridge.data.look).toEqual({ characterId: 'chr_bolt', kartId: 'krt_rocket' });
  });

  it('writes each card\'s tier in words on its strip, for every driver and kart, inside the strip', async () => {
    const UI = C.ui;
    let garage = await showGarage();
    for (const [caption, items] of [['CHARACTER', CHARACTERS], ['KART', KARTS]] as const) {
      const pick = await goTo(buttonOf(garage, caption), SCENE.pick);
      cards(pick).forEach((card, i) => {
        const words = card.list.filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text);
        expect(words.length).toBe(2);
        const word = words[1];
        expect(word.text).withContext(items[i].name).toBe(items[i].tier.toUpperCase());
        const b = word.getBounds();
        expect(b.centerX).withContext('bounds are in the stage').toBeCloseTo(card.x, -1);
        // on the strip: under the caption, inside the card's bottom `base` px, narrower than the bar
        expect(b.top).withContext(items[i].name).toBeGreaterThanOrEqual(card.y + UI.chip.h / 2 - UI.chip.base);
        expect(b.bottom).withContext(items[i].name).toBeLessThanOrEqual(card.y + UI.chip.h / 2);
        expect(b.width).withContext(items[i].name).toBeLessThanOrEqual(UI.chip.w - 24);
        expect(b.bottom <= card.y + UI.chip.h / 2 && words[0].getBounds().bottom <= b.top).withContext('caption above the strip').toBeTrue();
      });
      garage = await goTo(buttonOf(pick, 'BACK'), SCENE.garage) as GarageScene;
    }
  });

  it('lays the Garage\'s balance and three buttons on the stage, clear of each other and of the racer and its names', async () => {
    const UI = C.ui;
    const garage = await showGarage();
    const stage = new Phaser.Geom.Rectangle(0, 0, UI.stage.w, UI.stage.h);
    const slanted = (b: Phaser.Geom.Rectangle): Phaser.Geom.Rectangle => new Phaser.Geom.Rectangle(b.x - UI.button.skew / 2, b.y, b.width + UI.button.skew, b.height);
    const racerW = 1.32 * UI.garage.kartW;
    const top = Math.max(...CHARACTERS.map(racerTop)) * UI.garage.kartW;
    const racer = new Phaser.Geom.Rectangle(700 - racerW / 2, 430 - top - UI.garage.bobPx, racerW, top + UI.garage.bobPx + 0.08 * UI.garage.kartW);
    const nameBounds = shown(garage).filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.y === 496).map(t => t.getBounds());
    const parts: [string, Phaser.Geom.Rectangle][] = [
      ['balance', textOf(garage, '120 gold')!.getBounds()],
      ...['CHARACTER', 'KART', 'LUCKY DRAW', 'BACK'].map((c): [string, Phaser.Geom.Rectangle] => [c, slanted(buttonArea(buttonOf(garage, c)))]),
      ['the racer', racer], ['its names', nameBounds.reduce((a, b) => Phaser.Geom.Rectangle.Union(a, b))],
    ];
    for (const [name, area] of parts) expect(Phaser.Geom.Rectangle.ContainsRect(stage, area)).withContext(`${name} on the stage`).toBeTrue();
    parts.forEach(([a, ra], i) => parts.slice(i + 1).forEach(([b, rb]) => {
      expect(Phaser.Geom.Intersects.RectangleToRectangle(ra, rb)).withContext(`${a} against ${b}`).toBeFalse();
    }));
  });

  it('locks the cards of items not owned with a padlock and leaves the owned ones, the starters included, open', async () => {
    bridge.set({ owned: [...STARTERS, 'chr_ember'] });
    const garage = await showGarage();
    const pick = await goTo(buttonOf(garage, 'CHARACTER'), SCENE.pick);
    const all = cards(pick);
    // a card is its fill, icon, caption and tier word, and a padlock when locked
    const lockedAt = all.map(c => c.list.length === 5);
    expect(lockedAt).toEqual(CHARACTERS.map(c => c.tier !== 'starter' && c.id !== 'chr_ember'));
  });

  it('previews an item not owned but will not save it, saying it is locked, and saves an owned one again', async () => {
    bridge.set({ owned: [...STARTERS, 'chr_ember'] });
    const garage = await showGarage();
    const pick = await goTo(buttonOf(garage, 'CHARACTER'), SCENE.pick);
    expect(texts(pick).some(t => t.includes('do not own'))).toBeFalse(); // Bolt is a starter

    tap(cards(pick)[12]); // Ace, a Rare not owned
    expect(names(pick)).withContext('the preview').toEqual(['ACE', 'ROCKET']);
    expect(texts(pick).some(t => t.includes('Ace is rare. You do not own it yet'))).toBeTrue();
    tap(buttonOf(pick, 'SAVE'));
    expect(calls.saves).withContext('nothing is sent for a locked item').toEqual([]);
    expect(texts(pick)).toContain('SAVE');

    tap(cards(pick)[4]); // Ember, owned
    expect(texts(pick).some(t => t.includes('do not own'))).toBeFalse();
    tap(buttonOf(pick, 'SAVE'));
    expect(calls.saves.map(s => s.look)).toEqual([{ characterId: 'chr_ember', kartId: 'krt_rocket' }]);
  });

  it('locks a kart not owned the same way, and the saved look\'s kart stays saveable', async () => {
    const garage = await showGarage();
    const pick = await goTo(buttonOf(garage, 'KART'), SCENE.pick);
    tap(cards(pick)[14]); // the Boneshaker, a Legendary
    tap(buttonOf(pick, 'SAVE'));
    expect(calls.saves).toEqual([]);
    tap(cards(pick)[1]); // Rocket, a starter
    tap(buttonOf(pick, 'SAVE'));
    expect(calls.saves.length).toBe(1);
  });

  it('leaves no bridge listener behind over round trips Garage, picker, Garage', async () => {
    let garage = await showGarage();
    const seen: number[] = [];
    for (let trip = 0; trip < 3; trip++) {
      const pick = await goTo(buttonOf(garage, 'CHARACTER'), SCENE.pick);
      garage = await goTo(buttonOf(pick, 'BACK'), SCENE.garage) as GarageScene;
      seen.push(listeners(bridge));
    }
    expect(seen).toEqual([seen[0], seen[0], seen[0]]);
  });

  it('holds no keyboard key or listener on the picker', async () => {
    const garage = await showGarage();
    expect(keyboardUse(await goTo(buttonOf(garage, 'KART'), SCENE.pick))).toEqual([0, 0, 0]);
  });
});

/** The game destroyed while a save is out: the late reply, either way, touches nothing. */
describe('lightning kart picker teardown', () => {
  let game: Phaser.Game;
  let calls: ReturnType<typeof fakeCalls>;
  let destroyed: boolean;
  const clock = new SpecClock();
  const { until } = clock;

  beforeEach(async () => {
    ({ game, calls } = headlessGame());
    destroyed = false;
    await clock.take(game);
  });

  afterEach(async () => {
    if (!destroyed) await clock.destroy(game);
  });

  /**
   * Opens the Kart picker, taps Save, destroys the game, answers the call with `settle`, and
   * waits for promise callbacks to run. Returns what the picker would have touched, spied on:
   * the scene change a success makes and the Save button a failure puts back.
   */
  async function destroyWhileSaving(settle: (save: (typeof calls.saves)[number]) => void): Promise<{ started: jasmine.Spy; reenabled: jasmine.Spy }> {
    game.scene.start(SCENE.garage);
    await until(() => game.scene.isActive(SCENE.garage), 'Garage');
    tap(buttonOf(game.scene.getScene(SCENE.garage), 'KART'));
    await until(() => game.scene.isActive(SCENE.pick), 'Pick');
    const pick = game.scene.getScene(SCENE.pick);
    tap(buttonOf(pick, 'SAVE'));
    expect(calls.saves.length).toBe(1);
    const started = spyOn(pick.scene, 'start');
    const reenabled = spyOn((pick as unknown as { saveButton: { setDisabled: () => unknown } }).saveButton, 'setDisabled');
    destroyed = true;
    await clock.destroy(game);
    settle(calls.saves[0]);
    await new Promise(resolve => setTimeout(resolve, 20));
    return { started, reenabled };
  }

  it('does not change scene when the save succeeds after the game is destroyed', async () => {
    const { started, reenabled } = await destroyWhileSaving(save => save.resolve());
    expect(started).not.toHaveBeenCalled();
    expect(reenabled).not.toHaveBeenCalled();
  });

  it('does not touch the Save button when the save fails after the game is destroyed', async () => {
    const { started, reenabled } = await destroyWhileSaving(save => save.reject('Could not save your look.'));
    expect(reenabled).not.toHaveBeenCalled();
    expect(started).not.toHaveBeenCalled();
  });
});

const drawn = (itemId: string, tier: 'common' | 'rare' | 'legendary', isNew: boolean, refund = 0): RaceDrawResult => ({ itemId, tier, isNew, refund });

/** Lucky Draw, in a game of its own: the tabs, a draw of one and of ten and its reveal, the locks while a draw is out, and what each failure says. */
describe('lightning kart lucky draw', () => {
  let game: Phaser.Game;
  let bridge: Bridge;
  let calls: ReturnType<typeof fakeCalls>;
  const clock = new SpecClock();
  const { until } = clock;

  beforeAll(async () => {
    ({ game, bridge, calls } = headlessGame());
    await clock.take(game);
  });

  afterAll(async () => {
    await clock.destroy(game);
  });

  beforeEach(() => {
    calls.drawCalls.length = 0;
    bridge.set({ balance: 1000, owned: STARTERS, draws: FRESH_DRAWS, look: { characterId: 'chr_bolt', kartId: 'krt_rocket' } });
  });

  async function show(): Promise<Phaser.Scene> {
    for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
    game.scene.start(SCENE.garage);
    await until(() => game.scene.isActive(SCENE.garage), 'Garage');
    tap(buttonOf(game.scene.getScene(SCENE.garage), 'LUCKY DRAW'));
    await until(() => game.scene.isActive(SCENE.luckyDraw), 'Lucky Draw');
    return game.scene.getScene(SCENE.luckyDraw);
  }

  const DRAW1 = 'DRAW 1 · 100 GOLD';
  const DRAW10 = 'DRAW 10 · 900 GOLD';
  const cardsOf = (scene: Phaser.Scene): Phaser.GameObjects.Container[] => (scene as unknown as { cards: Phaser.GameObjects.Container[] }).cards;
  const cardTexts = (card: Phaser.GameObjects.Container): string[] => card.list.filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text).map(t => t.text);

  /** What the host does on a draw: the bridge takes the reply's balance, owned ids and draws left, then the promise resolves. */
  function reply(results: RaceDrawResult[], balance: number, owned: string[], left = { untilRare: 10, untilLegendary: 89 }, kind: 'character' | 'kart' = 'character'): void {
    bridge.set({ balance, owned: [...new Set([...bridge.data.owned, ...owned])], draws: { ...bridge.data.draws, [kind]: left } });
    calls.drawCalls[0].resolve(results);
  }

  it('opens from the Garage with the two tabs, the balance, the chances, the draws left, the owned count and both draw buttons', async () => {
    const scene = await show();
    const all = texts(scene);
    expect(all).toContain('LUCKY DRAW');
    expect(all).toContain('1000 gold');
    expect(all).toContain('Chances: Legendary 0.6%, Rare 5.1%, Common 94.3%');
    expect(all).toContain('Rare or better within 10 draws. Legendary within 90 draws.');
    expect(all).toContain('Owned 0 of 12');
    for (const caption of ['CHARACTER', 'KART', 'BACK', DRAW1, DRAW10]) expect(buttonOf(scene, caption)).toBeDefined();
    expect(all.some(t => t.startsWith('Draw to win new drivers'))).toBeTrue();
    expect(all).not.toContain('Collection complete: every draw here turns into gold');
    expect(cardsOf(scene)).toEqual([]);
  });

  it('draws one, locks everything while it is out, then shows the reply\'s balance and draws left and reveals the result as new', async () => {
    const scene = await show();
    tap(buttonOf(scene, DRAW1));
    expect(calls.drawCalls.map(c => [c.kind, c.count])).toEqual([['character', 1]]);
    expect(texts(scene)).toContain('DRAWING…');
    expect(texts(scene)).toContain('Drawing…');
    // locked: a second draw, the other draw button, the other tab and Back do nothing
    tap(buttonOf(scene, 'DRAWING…'));
    tap(buttonOf(scene, DRAW10));
    tap(buttonOf(scene, 'KART'));
    tap(buttonOf(scene, 'BACK'));
    await clock.play(100);
    expect(calls.drawCalls.length).toBe(1);
    expect(game.scene.isActive(SCENE.luckyDraw)).toBeTrue();
    expect(texts(scene)).toContain('Owned 0 of 12'); // still the Character tab

    reply([drawn('chr_ace', 'rare', true)], 900, ['chr_ace'], { untilRare: 10, untilLegendary: 89 });
    await until(() => cardsOf(scene).length === 1, 'the reveal');
    expect(texts(scene)).toContain('900 gold');
    expect(texts(scene)).toContain('Owned 1 of 12');
    expect(texts(scene)).toContain('Rare or better within 10 draws. Legendary within 89 draws.');
    expect(cardTexts(cardsOf(scene)[0])).toEqual(['Ace', 'NEW!', 'RARE']);
    expect((scene as unknown as { hint: Phaser.GameObjects.Text }).hint.visible).withContext('the idle hint is gone').toBeFalse();
    // unlocked again
    tap(buttonOf(scene, DRAW1));
    expect(calls.drawCalls.length).toBe(2);
    expect(cardsOf(scene)).withContext('the old reveal is cleared by the next draw').toEqual([]);
    calls.drawCalls[1].reject('x');
    await until(() => texts(scene).includes('x'), 'the failure');
  });

  it('draws ten and reveals every result in the order drawn, each marked new or turned into gold with the amount', async () => {
    const scene = await show();
    tap(buttonOf(scene, DRAW10));
    expect(calls.drawCalls.map(c => [c.kind, c.count])).toEqual([['character', 10]]);
    const results = [
      drawn('chr_ace', 'rare', true), drawn('chr_ember', 'common', false, 10), drawn('chr_frost', 'common', true), drawn('chr_luna', 'common', true), drawn('chr_coral', 'common', true),
      drawn('chr_bones', 'legendary', true), drawn('chr_mika', 'rare', false, 50), drawn('chr_dash', 'common', true), drawn('chr_moss', 'common', true), drawn('chr_blaze', 'common', true),
    ];
    reply(results, 160, results.filter(r => r.isNew).map(r => r.itemId), { untilRare: 10, untilLegendary: 90 });
    await until(() => cardsOf(scene).length === 10, 'ten cards');
    const cards = cardsOf(scene);
    expect(cards.map(c => cardTexts(c)[0])).toEqual(['Ace', 'Ember', 'Frost', 'Luna', 'Coral', 'Bones', 'Mika', 'Dash', 'Moss', 'Blaze']);
    expect(cards.map(c => cardTexts(c)[1])).toEqual(['NEW!', 'Turned into 10 gold', 'NEW!', 'NEW!', 'NEW!', 'NEW!', 'Turned into 50 gold', 'NEW!', 'NEW!', 'NEW!']);
    expect(cards.map(c => cardTexts(c)[2])).toEqual(['RARE', 'COMMON', 'COMMON', 'COMMON', 'COMMON', 'LEGENDARY', 'RARE', 'COMMON', 'COMMON', 'COMMON']);
    await clock.play(C.ui.lucky.reveal.stepMs * 9 + C.ui.lucky.reveal.popMs + 400);
    // in reading order: five to a row, two rows
    expect(cards.map(c => c.y)).toEqual([...Array(5).fill(C.ui.lucky.card.y), ...Array(5).fill(C.ui.lucky.card.y + C.ui.lucky.card.h + C.ui.lucky.card.rowGap)]);
    expect(texts(scene)).toContain('160 gold');
    // every card finishes fully drawn, and nothing runs afterwards
    expect(cards.map(c => c.alpha)).toEqual(Array(10).fill(1));
    expect(scene.tweens.getTweens().length).toBe(0);
  });

  it('lays the tabs, the board, ten results, the note, both draw buttons and Back out on the stage without touching', async () => {
    const UI = C.ui;
    const scene = await show();
    tap(buttonOf(scene, DRAW10));
    const results = ['ace', 'ember', 'frost', 'luna', 'coral', 'bones', 'mika', 'dash', 'moss', 'blaze'].map(n => drawn(`chr_${n}`, 'common', true));
    reply(results, 100, []);
    await until(() => cardsOf(scene).length === 10, 'ten cards');
    await clock.play(2000);
    const stage = new Phaser.Geom.Rectangle(0, 0, UI.stage.w, UI.stage.h);
    const slanted = (b: Phaser.Geom.Rectangle): Phaser.Geom.Rectangle => new Phaser.Geom.Rectangle(b.x - UI.button.skew / 2, b.y, b.width + UI.button.skew, b.height);
    const note = new Phaser.Geom.Rectangle(2 * UI.pad, UI.lucky.noteY - 0.75 * UI.font.small, UI.stage.w - 4 * UI.pad, 1.5 * UI.font.small);
    const board = new Phaser.Geom.Rectangle(UI.pad, UI.lucky.info.y, UI.stage.w - 2 * UI.pad, UI.lucky.info.h);
    const parts: [string, Phaser.Geom.Rectangle][] = [
      ['Character tab', slanted(buttonArea(buttonOf(scene, 'CHARACTER')))], ['Kart tab', slanted(buttonArea(buttonOf(scene, 'KART')))],
      ['Back', slanted(buttonArea(buttonOf(scene, 'BACK')))], ['board', board], ['note', note],
      ['Draw 1', slanted(buttonArea(buttonOf(scene, DRAW1)))], ['Draw 10', slanted(buttonArea(buttonOf(scene, DRAW10)))],
      ['balance', textOf(scene, '100 gold')!.getBounds()],
      ...cardsOf(scene).map((c, i): [string, Phaser.Geom.Rectangle] => [`card ${i}`, slanted(new Phaser.Geom.Rectangle(c.x - UI.lucky.card.w / 2, c.y - UI.lucky.card.h / 2, UI.lucky.card.w, UI.lucky.card.h))]),
    ];
    for (const [name, area] of parts) expect(Phaser.Geom.Rectangle.ContainsRect(stage, area)).withContext(`${name} on the stage`).toBeTrue();
    parts.forEach(([a, ra], i) => parts.slice(i + 1).forEach(([b, rb]) => {
      expect(Phaser.Geom.Intersects.RectangleToRectangle(ra, rb)).withContext(`${a} against ${b}`).toBeFalse();
    }));
  });

  it('keeps the icon, the name, the mark line and the tier band of a card clear of each other and inside it, for the longest name and the longest mark', async () => {
    const UI = C.ui;
    const { w, h, band } = UI.lucky.card;
    const scene = await show();
    tap(buttonOf(scene, 'KART'));
    tap(buttonOf(scene, DRAW10));
    const karts = ['boneshaker', 'hotrod', 'tubby', 'bumble', 'sunny', 'mint', 'grape', 'comet', 'inferno', 'night'];
    const results = karts.map((n, i) => drawn(`krt_${n}`, i === 0 ? 'legendary' : i < 4 ? 'rare' : 'common', i % 2 === 1, i % 2 === 1 ? (i === 1 ? 150 : 50) : 0));
    results[1] = drawn('krt_boneshaker', 'legendary', false, 150); // the longest name with the longest mark line
    reply(results, 100, [], undefined, 'kart');
    await until(() => cardsOf(scene).length === 10, 'ten cards');
    await clock.play(2000);
    cardsOf(scene).forEach((card, i) => {
      const [name, mark, tier] = card.list.filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text);
      const icon = new Phaser.Geom.Rectangle(card.x - w / 2 + 18, card.y + UI.lucky.card.iconY - UI.chip.icon / 2 + 2, UI.chip.icon - 4, UI.chip.icon - 4);
      const bandTop = card.y + h / 2 - band;
      const inside = new Phaser.Geom.Rectangle(card.x - w / 2 + 8, card.y - h / 2 + UI.lucky.card.border, w - 16, h - UI.lucky.card.border);
      const parts: [string, Phaser.Geom.Rectangle][] = [['icon', icon], ['name', name.getBounds()], ['mark', mark.getBounds()], ['tier word', tier.getBounds()]];
      for (const [what, rect] of parts) expect(Phaser.Geom.Rectangle.ContainsRect(inside, rect)).withContext(`card ${i}: ${what} inside the card (${rect.x},${rect.y},${rect.width},${rect.height})`).toBeTrue();
      parts.forEach(([a, ra], k) => parts.slice(k + 1).forEach(([b, rb]) => {
        expect(Phaser.Geom.Intersects.RectangleToRectangle(ra, rb)).withContext(`card ${i}: ${a} against ${b}`).toBeFalse();
      }));
      expect(mark.getBounds().bottom).withContext(`card ${i}: mark above the band`).toBeLessThanOrEqual(bandTop);
      expect(tier.getBounds().top).withContext(`card ${i}: tier word in the band`).toBeGreaterThanOrEqual(bandTop);
    });
    expect(cardTexts(cardsOf(scene)[1])).toEqual(['Boneshaker', 'Turned into 150 gold', 'LEGENDARY']);
  });

  it('shows an item a draw granted unlocked in the picker, and saves it', async () => {
    const scene = await show();
    tap(buttonOf(scene, DRAW1));
    reply([drawn('chr_ace', 'rare', true)], 900, ['chr_ace']);
    await until(() => cardsOf(scene).length === 1, 'the reveal');
    tap(buttonOf(scene, 'BACK'));
    await until(() => game.scene.isActive(SCENE.garage), 'Garage');
    tap(buttonOf(game.scene.getScene(SCENE.garage), 'CHARACTER'));
    await until(() => game.scene.isActive(SCENE.pick), 'Pick');
    const pick = game.scene.getScene(SCENE.pick);
    const picker = pick.children.list.filter((o): o is Phaser.GameObjects.Container => o instanceof Phaser.GameObjects.Container && CHARACTERS.some(c => o.list.some(t => t instanceof Phaser.GameObjects.Text && t.text === c.name))).sort((a, b) => a.y - b.y || a.x - b.x);
    expect(picker[12].list.length).withContext('Ace is no longer locked').toBe(4);
    expect(picker[13].list.length).withContext('Mika still is').toBe(5);
    calls.saves.length = 0;
    tap(picker[12]);
    tap(buttonOf(pick, 'SAVE'));
    expect(calls.saves.map(sv => sv.look.characterId)).toEqual(['chr_ace']);
  });

  it('says it needs the gold, takes nothing and sends nothing when the balance is under the price', async () => {
    bridge.set({ balance: 50 });
    const scene = await show();
    tap(buttonOf(scene, DRAW1));
    expect(texts(scene)).toContain('You need 100 gold for this draw and have 50.');
    bridge.set({ balance: 500 });
    tap(buttonOf(scene, DRAW10));
    expect(texts(scene)).toContain('You need 900 gold for this draw and have 500.');
    expect(calls.drawCalls).toEqual([]);
    expect(texts(scene)).toContain('500 gold');
    tap(buttonOf(scene, DRAW1)); // with the gold for one, a draw is sent and the line goes
    expect(calls.drawCalls.length).toBe(1);
    expect(texts(scene).some(t => t.startsWith('You need'))).toBeFalse();
  });

  it('follows the tab: Kart shows its own counts, owned count and kind, and a switch clears the reveal', async () => {
    bridge.set({ draws: { character: { untilRare: 3, untilLegendary: 40 }, kart: { untilRare: 7, untilLegendary: 70 } }, owned: [...STARTERS, 'krt_sunny', 'krt_mint'] });
    const scene = await show();
    expect(texts(scene)).toContain('Rare or better within 3 draws. Legendary within 40 draws.');
    tap(buttonOf(scene, DRAW1));
    reply([drawn('chr_ace', 'rare', true)], 900, ['chr_ace'], { untilRare: 1, untilLegendary: 39 });
    await until(() => cardsOf(scene).length === 1, 'the reveal');
    expect(texts(scene)).toContain('Rare or better within 1 draw. Legendary within 39 draws.');
    tap(buttonOf(scene, 'KART'));
    expect(cardsOf(scene)).toEqual([]);
    expect(texts(scene)).toContain('Rare or better within 7 draws. Legendary within 70 draws.');
    expect(texts(scene)).toContain('Owned 2 of 12');
    expect(texts(scene).some(t => t.startsWith('Draw to win new karts'))).toBeTrue();
    tap(buttonOf(scene, DRAW1));
    expect(calls.drawCalls.map(c => c.kind)).toEqual(['character', 'kart']);
    calls.drawCalls[1].reject('later');
    await until(() => texts(scene).includes('later'), 'the failure');
  });

  it('says on a completed tab that every draw turns into gold, and both draw buttons still work', async () => {
    const all = CHARACTERS.filter(c => c.tier !== 'starter').map(c => c.id);
    bridge.set({ owned: [...STARTERS, ...all] });
    const scene = await show();
    expect(texts(scene)).toContain('Collection complete: every draw here turns into gold');
    expect(texts(scene)).toContain('Owned 12 of 12');
    tap(buttonOf(scene, DRAW1));
    expect(calls.drawCalls.map(c => c.count)).toEqual([1]);
    reply([drawn('chr_ember', 'common', false, 10)], 910, []);
    await until(() => cardsOf(scene).length === 1, 'the reveal');
    expect(cardTexts(cardsOf(scene)[0])).toEqual(['Ember', 'Turned into 10 gold', 'COMMON']);
    expect(texts(scene)).toContain('Collection complete: every draw here turns into gold');
    tap(buttonOf(scene, DRAW10));
    expect(calls.drawCalls.map(c => c.count)).toEqual([1, 10]);
    calls.drawCalls[1].reject('x');
    await until(() => texts(scene).includes('x'), 'the failure');
    // the other tab is not complete
    tap(buttonOf(scene, 'KART'));
    expect(texts(scene)).not.toContain('Collection complete: every draw here turns into gold');
  });

  it('says why a draw failed, in the host\'s text, and unlocks everything', async () => {
    const scene = await show();
    tap(buttonOf(scene, DRAW1));
    calls.drawCalls[0].reject('No answer came back, so the draw may have gone through. Check your gold and items.');
    await until(() => texts(scene).some(t => t.startsWith('No answer came back')), 'the failure');
    expect(texts(scene)).toContain(DRAW1);
    expect(texts(scene)).not.toContain('DRAWING…');
    expect(cardsOf(scene)).toEqual([]);
    tap(buttonOf(scene, DRAW1)); // sent on the player's own tap, never by itself
    expect(calls.drawCalls.length).toBe(2);
    expect(texts(scene).some(t => t.startsWith('No answer came back'))).withContext('the line goes with the next draw').toBeFalse();
    calls.drawCalls[1].reject('again');
    await until(() => texts(scene).includes('again'), 'the second failure');
    await goBack(scene);
  });

  async function goBack(scene: Phaser.Scene): Promise<void> {
    tap(buttonOf(scene, 'BACK'));
    await until(() => game.scene.isActive(SCENE.garage), 'Garage');
    expect(game.scene.getScenes(true).map(s => s.scene.key)).toEqual([SCENE.garage]);
  }

  it('shows the results at once, with no tween, under reduced motion', async () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    const scene = await show();
    tap(buttonOf(scene, DRAW10));
    const results = ['ace', 'ember', 'frost', 'luna', 'coral', 'bones', 'mika', 'dash', 'moss', 'blaze'].map(n => drawn(`chr_${n}`, 'common', true));
    reply(results, 100, []);
    await until(() => cardsOf(scene).length === 10, 'ten cards');
    expect(cardsOf(scene).map(c => c.alpha)).toEqual(Array(10).fill(1));
    expect(scene.tweens.getTweens().length).toBe(0);
    await goBack(scene);
  });

  it('reveals with a tween per card otherwise, none left once it ends, and stops them when a tab is chosen mid-reveal', async () => {
    const scene = await show();
    tap(buttonOf(scene, DRAW10));
    const results = ['ace', 'ember', 'frost', 'luna', 'coral', 'bones', 'mika', 'dash', 'moss', 'blaze'].map(n => drawn(`chr_${n}`, 'common', true));
    reply(results, 100, []);
    await until(() => cardsOf(scene).length === 10, 'ten cards');
    expect(scene.tweens.getTweens().length).toBe(10);
    expect(cardsOf(scene)[9].alpha).toBe(0);
    tap(buttonOf(scene, 'KART'));
    await clock.play(300); // the cleared cards' tweens must not run on destroyed objects
    expect(scene.tweens.getTweens().length).toBe(0);
    expect(cardsOf(scene)).toEqual([]);
  });

  it('leaves no bridge listener behind over round trips Garage, Lucky Draw, Garage', async () => {
    let scene = await show();
    const seen: number[] = [];
    for (let trip = 0; trip < 3; trip++) {
      await goBack(scene);
      tap(buttonOf(game.scene.getScene(SCENE.garage), 'LUCKY DRAW'));
      await until(() => game.scene.isActive(SCENE.luckyDraw), 'Lucky Draw');
      scene = game.scene.getScene(SCENE.luckyDraw);
      seen.push(listeners(bridge));
    }
    expect(seen).toEqual([seen[0], seen[0], seen[0]]);
    expect(keyboardUse(scene)).toEqual([0, 0, 0]);
  });
});

/** The game destroyed while a draw is out: the late reply, either way, touches nothing. */
describe('lightning kart lucky draw teardown', () => {
  let game: Phaser.Game;
  let bridge: Bridge;
  let calls: ReturnType<typeof fakeCalls>;
  let destroyed: boolean;
  const clock = new SpecClock();
  const { until } = clock;

  beforeEach(async () => {
    ({ game, bridge, calls } = headlessGame());
    destroyed = false;
    bridge.set({ balance: 1000 });
    await clock.take(game);
  });

  afterEach(async () => {
    if (!destroyed) await clock.destroy(game);
  });

  /** Taps Draw 10, destroys the game, answers the call with `settle`, and reports what the scene would have touched, spied on. */
  async function destroyWhileDrawing(settle: (call: (typeof calls.drawCalls)[number]) => void): Promise<{ reveal: jasmine.Spy; lock: jasmine.Spy; render: jasmine.Spy }> {
    game.scene.start(SCENE.luckyDraw);
    await until(() => game.scene.isActive(SCENE.luckyDraw), 'Lucky Draw');
    const scene = game.scene.getScene(SCENE.luckyDraw);
    tap(buttonOf(scene, 'DRAW 10 · 900 GOLD'));
    expect(calls.drawCalls.length).toBe(1);
    const spies = {
      reveal: spyOn(scene as never, 'reveal'),
      lock: spyOn(scene as never, 'setDrawing'),
      render: spyOn(scene as never, 'render'),
    };
    destroyed = true;
    await clock.destroy(game);
    settle(calls.drawCalls[0]);
    bridge.set({ balance: 5 }); // the host puts the reply on the bridge too
    await new Promise(resolve => setTimeout(resolve, 20));
    return spies;
  }

  it('touches nothing when the draw succeeds after the game is destroyed', async () => {
    const { reveal, lock, render } = await destroyWhileDrawing(call => call.resolve([drawn('chr_ace', 'rare', true)]));
    expect(reveal).not.toHaveBeenCalled();
    expect(lock).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });

  it('touches nothing when the draw fails after the game is destroyed', async () => {
    const { reveal, lock, render } = await destroyWhileDrawing(call => call.reject('No answer came back.'));
    expect(reveal).not.toHaveBeenCalled();
    expect(lock).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });
});
