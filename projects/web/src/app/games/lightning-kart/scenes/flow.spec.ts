import Phaser from 'phaser';
import { RaceDrawResult } from '../../../shared/models';
import { Bridge, BRIDGE_KEY, DATA_CHANGED, FinishedRace, GameData, RaceSave } from '../bridge';
import { C } from '../engine/constants';
import { CHARACTERS, KARTS } from '../look/catalogue';
import { Picture } from '../look/sprite';
import { RaceOutcome, ScopeChoice } from './data';
import { GarageScene } from './garage';
import { STEPS } from './how-to-play';
import { SCENE } from './keys';
import { LuckyDrawScene } from './lucky-draw';
import { RaceScene } from './race';
import { ReadyScene } from './ready';
import { FIREWORK, ResultScene } from './result';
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
const FIRST_BURST_MS = C.ui.result.slideMs + C.ui.result.perfect.popMs / 2;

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

    tap(buttonOf(game.scene.getScene(SCENE.home), 'Race'));
    await until(() => game.scene.isActive(SCENE.ready), 'Choose a race');
    const ready = game.scene.getScene(SCENE.ready) as ReadyScene;
    expect(ready.chosen).withContext('the first scope that can race').toBe('course');
    expect(ready.choices().map(c => [c.scope, c.count])).toEqual([
      ['course', 2 * C.minQuestions - 1], ['mod_big', C.minQuestions], ['mod_small', C.minQuestions - 1],
    ]);
    ready.pick('mod_small');
    expect(ready.chosen).toBe('course');
    expect(scopes).toEqual(['course']);

    tap(buttonOf(ready, 'Big'));
    expect(ready.chosen).toBe('mod_big');
    expect(scopes).toEqual(['course', 'mod_big']);

    // Start deals the race for that scope, as many questions as the race has box rows, and
    // races only once the deal is in: its id and its questions in the server's order.
    const deals = calls.deals.length;
    tap(buttonOf(ready, 'Start'));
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

    // An answer through the choice's own checker reaches the host's answer call as the race id, the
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
    expect(texts(result)).not.toContain('best streak');

    result.goHome();
    await until(() => game.scene.isActive(SCENE.home), 'Home again');
  });
});

/** Start's deal through the fake bridge, in a game of its own so the walk above still boots to Home whatever the order. */
describe('lightning kart deal', () => {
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

  /** Ready alone, the big scope chosen. */
  async function ready(): Promise<ReadyScene> {
    for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
    game.scene.start(SCENE.ready, (game.scene.getScene(SCENE.ready) as ReadyScene).choices().find(c => c.scope === 'mod_big'));
    await until(() => game.scene.isActive(SCENE.ready), 'Ready');
    return game.scene.getScene(SCENE.ready) as ReadyScene;
  }

  it('shows the server\'s text when the deal fails, a fixed line for anything else, and Start deals again', async () => {
    const scene = await ready();
    const inside = scene as unknown as { note: Phaser.GameObjects.Text | null; start: Phaser.GameObjects.Container; back: Phaser.GameObjects.Container };
    const deals = calls.deals.length;
    scene.startRace();
    await play(200);
    calls.deals[deals].reject('You need an active enrollment in this course to race');
    await until(() => inside.note !== null, 'the note');
    expect(inside.note!.text.replace(/\n/g, ' ')).toBe('You need an active enrollment in this course to race');
    expect([inside.start.input?.enabled, inside.back.input?.enabled]).toEqual([true, true]);
    expect(game.scene.isActive(SCENE.ready)).toBeTrue();

    scene.startRace();
    await play(200);
    expect(calls.deals.length).toBe(deals + 2);
    calls.deals[deals + 1].reject(new Error('a stack trace nobody should read'));
    await until(() => inside.note !== null, 'the second note');
    expect(inside.note!.text.replace(/\n/g, ' ')).toBe('Something went wrong. Press Start to try again.');

    // A long text fits beside Start, under the board.
    scene.startRace();
    await play(200);
    calls.deals[deals + 2].reject('A very long reason from the server that goes on and on. '.repeat(4));
    await until(() => inside.note !== null, 'the long note');
    const box = inside.note!.getBounds();
    expect(box.right).toBeLessThanOrEqual(areaOf(inside.start).left);
    expect(box.top).toBeGreaterThanOrEqual(C.ui.board.y + C.ui.board.h);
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
    tap(buttonOf(scene, 'Back'));
    await until(() => game.scene.isActive(SCENE.home), 'Home');
    expect(first.signal.aborted).toBeTrue();
    first.resolve(dealtRace('rce_late', 3));
    await play(300);
    expect(game.scene.isActive(SCENE.race)).toBeFalse();
    expect(game.scene.isActive(SCENE.home)).toBeTrue();

    // Then a new load whose deal is still out when an old one answers.
    scene = await ready();
    scene.startRace();
    await play(200);
    tap(buttonOf(scene, 'Back'));
    await until(() => game.scene.isActive(SCENE.home), 'Home again');
    const second = calls.deals[deals + 1];
    expect(second.signal.aborted).toBeTrue();
    scene = await ready();
    scene.startRace();
    await play(200);
    second.resolve(dealtRace('rce_old', 3));
    await play(300);
    expect(game.scene.isActive(SCENE.race)).toBeFalse();
    expect(buttonOf(scene, 'Back').input?.enabled).withContext('the old reply left this deal\'s Back alone').toBeTrue();
    calls.deals[deals + 2].resolve(dealtRace('rce_new', 3));
    await until(() => game.scene.isActive(SCENE.race), 'Race');
    expect(raceOf(game.scene.getScene(SCENE.race) as RaceScene).raceId).toBe('rce_new');
  });

  it('deals a new race for Race again, through the loading, and stays on Ready with the note when that deal fails', async () => {
    for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
    const choice = (game.scene.getScene(SCENE.ready) as ReadyScene).choices().find(c => c.scope === 'mod_big')!;
    const outcome: RaceOutcome = { choice, raceId: 'rce_done', finishMs: 60000, correctCount: 1, wrongCount: 0, missed: [], bestStreak: 1, before: null };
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

  it('deals nothing by itself when Choose a race is opened after a Race again', async () => {
    for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
    const choice = (game.scene.getScene(SCENE.ready) as ReadyScene).choices().find(c => c.scope === 'mod_big')!;
    const deals = calls.deals.length;
    game.scene.start(SCENE.ready, { ...choice, again: true });
    await until(() => calls.deals.length === deals + 1, 'the deal of Race again');
    calls.deals[deals].reject('no');
    await play(100);
    game.scene.stop(SCENE.ready);
    game.scene.start(SCENE.home);
    await until(() => game.scene.isActive(SCENE.home), 'Home');
    tap(buttonOf(game.scene.getScene(SCENE.home), 'Race'));
    await until(() => game.scene.isActive(SCENE.ready), 'Choose a race');
    await play(300);
    expect(calls.deals.length).toBe(deals + 1);
  });

  it('keeps a press on Start through a redraw in the middle of it', async () => {
    const scene = await ready();
    const start = buttonOf(scene, 'Start');
    const deals = calls.deals.length;
    start.emit('pointerdown');
    bridge.set({ balance: 121 });
    start.emit('pointerup');
    await until(() => calls.deals.length === deals + 1, 'the deal');
  });

  it('takes no other scope while a race loads', async () => {
    const scene = await ready();
    scene.startRace();
    await play(200);
    tap(buttonOf(scene, 'Whole course'));
    scene.pick('course');
    expect(scene.chosen).toBe('mod_big');
  });
});

/** A game on Phaser's canvas renderer, as a browser without WebGL gets: Start deals nothing. */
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

  it('says so beside Start and deals no race', async () => {
    await until(() => game.scene.isActive(SCENE.home), 'Home');
    for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
    game.scene.start(SCENE.ready, {});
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
      choice: CHOICE, raceId: 'rce_r', finishMs: 60000, correctCount: 0, wrongCount: 0, missed: [], bestStreak: 0, before: null, ...o,
    };
    game.scene.start(SCENE.result, outcome);
    await until(() => game.scene.isActive(SCENE.result), 'Result');
    return game.scene.getScene(SCENE.result) as ResultScene;
  }

  it('shows the best streak from two in a row, and nothing below', async () => {
    let result = await showResult({ correctCount: 3, wrongCount: 1, missed: [card(1)], bestStreak: 3 });
    expect(texts(result)).toContain('best streak');
    expect(texts(result)).toContain('×3');

    result = await showResult({ correctCount: 1, wrongCount: 1, missed: [card(1)], bestStreak: 1 });
    expect(texts(result)).not.toContain('best streak');
    expect(texts(result).some(t => t.startsWith('×'))).toBeFalse();
  });

  it('shows Perfect! with fireworks that end only when every question asked was right', async () => {
    let result = await showResult({ correctCount: 4, wrongCount: 0, bestStreak: 4 });
    expect(texts(result)).toContain('Perfect!');
    expect(texts(result)).toContain('You got every question right.');
    expect(fireworks(result)).toBeGreaterThan(0);
    await until(() => fireworks(result) === 0, 'the fireworks to end');
    expect(texts(result)).toContain('Perfect!');

    result = await showResult({ correctCount: 4, wrongCount: 1, missed: [card(1)], bestStreak: 4 });
    expect(texts(result)).not.toContain('Perfect!');
    expect(fireworks(result)).toBe(0);

    // No question answered is no perfect race.
    result = await showResult({});
    expect(texts(result)).not.toContain('Perfect!');
  });

  /** The right answers the list shows: the green texts. */
  const answers = (scene: Phaser.Scene): string[] => shown(scene)
    .filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.style.color === C.ui.colors.good)
    .map(t => t.text);

  /** The saved result the finish replies with, the server's counts and key (null except at the first wrong numbers). */
  const saved = (o: { correctCount: number; wrongCount: number; answerKey: (number | null)[]; gold?: number; goldLimitReached?: boolean }, raceId = 'rce_r'): RaceSave => ({
    raceId, state: 'saved',
    result: { id: 'rrs_1', userId: 'usr_me', courseId: 'crs_1', moduleId: 'mod_big', finishMs: 60000, seed: 7, createdAt: 0, gold: 0, goldLimitReached: false, ...o },
  });

  it('shows the time at once, saving until the reply, then the server\'s counts and the missed list with the key\'s right options', async () => {
    // Missed: question 2 and question 5 (a timeout); its key puts the right option at 2 and 0.
    const missed = [card(2), card(5)];
    const result = await showResult({ correctCount: 3, wrongCount: 2, missed }, { raceId: 'rce_r', state: 'saving' });
    expect(texts(result)).toEqual(jasmine.arrayContaining(['Finished', '1:00.0']));
    expect(texts(result)).toContain('Saving your time…');
    expect(texts(result)).toContain('Q2?');
    expect(answers(result)).toEqual([]); // no key yet

    // The server counted one more wrong (a voided answer it did get, question 4), and its key names the right options.
    bridge.set({ save: saved({ correctCount: 3, wrongCount: 3, answerKey: [null, null, 2, null, 1, 0] }) });
    expect(texts(result)).toContain('3 of 6');
    expect(texts(result)).not.toContain('Saving your time…');
    expect(texts(result)).toEqual(jasmine.arrayContaining(['Q2?', 'Q5?']));
    expect(answers(result)).toEqual(['c', 'a']);

    // Three wrong on the server, two listed: one line says why.
    expect(texts(result)).toContain(UNSEEN_ONE);

    // A save for another race changes nothing on screen.
    const shownNow = texts(result);
    bridge.set({ save: saved({ correctCount: 9, wrongCount: 0, answerKey: Array<null>(9).fill(null) }, 'rce_other') });
    expect(texts(result)).toEqual(shownNow);
  });

  it('shows the gold a race earned once the save replies, never while it saves', async () => {
    const result = await showResult({ correctCount: 3, wrongCount: 1, missed: [card(1)] }, { raceId: 'rce_r', state: 'saving' });
    expect(texts(result).some(t => /gold|^\+/i.test(t))).toBeFalse();
    bridge.set({ save: saved({ correctCount: 3, wrongCount: 1, answerKey: [null, RIGHT], gold: 85 }) });
    expect(texts(result)).toEqual(jasmine.arrayContaining(['+85', 'gold']));
  });

  it('says the daily gold limit is reached', async () => {
    const result = await showResult({ correctCount: 3, wrongCount: 1, missed: [card(1)] }, { raceId: 'rce_r', state: 'saving' });
    bridge.set({ save: saved({ correctCount: 3, wrongCount: 1, answerKey: [null, RIGHT], gold: 0, goldLimitReached: true }) });
    expect(texts(result)).toEqual(jasmine.arrayContaining(['+0', 'daily gold limit reached']));
  });

  it('shows no gold line on a save with no result (a finish already saved)', async () => {
    const result = await showResult({ correctCount: 3, wrongCount: 1, missed: [card(1)] }, { raceId: 'rce_r', state: 'saved', result: null });
    expect(texts(result)).toEqual(jasmine.arrayContaining(['3 of 4', 'Your time is saved.']));
    expect(texts(result).some(t => /gold|^\+/i.test(t))).toBeFalse();
  });

  it('shows no gold line after a failed save, nor after Retry while it saves again', async () => {
    const result = await showResult({ correctCount: 3, wrongCount: 1, missed: [card(1)] }, { raceId: 'rce_r', state: 'saving' });
    bridge.set({ save: { raceId: 'rce_r', state: 'failed', error: 'Could not save your time.', retry: true } });
    expect(texts(result).some(t => /gold|^\+/i.test(t))).toBeFalse();
    bridge.set({ save: { raceId: 'rce_r', state: 'saving' } });
    expect(texts(result).some(t => /gold|^\+/i.test(t))).toBeFalse();
  });

  it('shows a missed question\'s right option only where the key has an entry for it', async () => {
    // Question 3's entry is null: the server did not record it wrong (a race running while it went live).
    const result = await showResult({ correctCount: 2, wrongCount: 2, missed: [card(1), card(3)] }, { raceId: 'rce_r', state: 'saving' });
    bridge.set({ save: saved({ correctCount: 2, wrongCount: 2, answerKey: [null, RIGHT, null, null] }) });

    expect(texts(result)).toEqual(jasmine.arrayContaining(['Q1?', 'Q3?']));
    expect(answers(result)).toEqual(['b']);
  });

  it('shows long questions and long right answers whole in the list, and scrolls to the end of the last one', async () => {
    const long = 'The writer treats one small cause as the only reason people moved, and leaves out jobs, schools and family. '.repeat(2).slice(0, 200).trim();
    const question = 'Read the passage about the old bridge and choose the sentence that says why the town moved. '.repeat(11).slice(0, 1000).trim();
    for (const right of [long, long.toUpperCase(), 'W'.repeat(200)]) {
      const missed = [1, 2, 3, 4].map(seq => ({ ...card(seq), content: question, options: ['a', right, 'c'] }));
      const result = await showResult({ correctCount: 3, wrongCount: 4, missed }, { raceId: 'rce_r', state: 'saving' });
      bridge.set({ save: saved({ correctCount: 3, wrongCount: 4, answerKey: [null, RIGHT, RIGHT, RIGHT, RIGHT] }) });
      await play(1000); // the sheet sliding in
      expect(answers(result)).toEqual([right, right, right, right]);
      expect(texts(result).filter(t => t === question).length).toBe(4);
      const list = C.ui.result.list;
      result.scrollTo(1e6);
      const ends = shown(result).filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && (o.text === right || o.text === question)).map(o => o.getBounds());
      expect(Math.max(...ends.map(b => b.bottom))).toBeLessThanOrEqual(list.bottom - 5);
      ends.forEach(box => {
        expect(box.left).toBeGreaterThanOrEqual(list.x);
        expect(box.right).toBeLessThanOrEqual(list.x + list.w);
      });
      result.scrollTo(-50);
      expect(textOf(result, question)!.getBounds().top).withContext('back at the top').toBeGreaterThan(list.y + 40);
    }
  });

  it('says how the time stands against the best one, and the places gained once the board has it', async () => {
    const mine = { userId: 'usr_me', name: 'Me', finishMs: 60000, correctCount: 3, createdAt: 0 };
    const other = (i: number): typeof mine => ({ ...mine, userId: `usr_${i}`, name: `Racer ${i}`, finishMs: 50000 + i * 4000 });
    const board = bridge.data.leaderboard;
    try {
      let result = await showResult({ correctCount: 3, wrongCount: 1, missed: [card(1)], before: { bestMs: 57800, rank: 2 } });
      expect(texts(result)).toEqual(jasmine.arrayContaining(['Finished', '2.2 seconds behind your best']));

      result = await showResult({ correctCount: 3, wrongCount: 1, missed: [card(1)], before: { bestMs: 64500, rank: 5 } }, { raceId: 'rce_r', state: 'saving' });
      expect(texts(result)).toEqual(jasmine.arrayContaining(['New best time', '4.5 seconds faster']));
      bridge.set({ leaderboard: { rows: [other(1), other(2), mine, other(3), other(4)], mine } as unknown as GameData['leaderboard'], save: saved({ correctCount: 3, wrongCount: 1, answerKey: [null, RIGHT] }) });
      expect(texts(result)).toContain('4.5 seconds faster, 5th to 3rd');
      expect(texts(result).filter(t => t === 'You' || t.startsWith('Racer'))).toEqual(['Racer 2', 'You', 'Racer 3']);
    } finally {
      bridge.set({ leaderboard: board });
    }
  });

  it('drops Perfect! and its fireworks when the server counted a wrong answer the game never showed, and says why', async () => {
    const result = await showResult({ correctCount: 4, wrongCount: 0, bestStreak: 4 }, { raceId: 'rce_r', state: 'saving' });
    expect(texts(result)).toContain('Perfect!');
    await play(FIRST_BURST_MS + 2 * clock.stepMs); // the fireworks going off
    expect(fireworks(result)).toBeGreaterThan(0);
    expect(texts(result)).not.toContain(UNSEEN_ONE);

    bridge.set({ save: saved({ correctCount: 4, wrongCount: 1, answerKey: [null, null, null, null, 1] }) });
    expect(texts(result)).not.toContain('Perfect!');
    expect(fireworks(result)).toBe(0);
    expect(texts(result)).toContain('4 of 5');
    expect(texts(result)).toContain(UNSEEN_ONE);
    expect(texts(result)).not.toContain('You got every question right.');
    await play(C.ui.result.perfect.sparkMs + C.ui.result.perfect.bursts * C.ui.result.perfect.burstGapMs); // nothing left to redraw a destroyed burst
    expect(result.tweens.getTweens().length).toBe(0);

    // A server that agrees keeps Perfect!.
    const kept = await showResult({ correctCount: 4, wrongCount: 0, bestStreak: 4 }, { raceId: 'rce_r', state: 'saving' });
    bridge.set({ save: saved({ correctCount: 4, wrongCount: 0, answerKey: [null, null, null, null] }) });
    expect(texts(kept)).toContain('Perfect!');
  });

  it('shows a failed save with the game\'s own counts and Retry, which sends the finish again; a retry found saved says so', async () => {
    const finishes: FinishedRace[] = [];
    const off = bridge.onIntent('finished', race => finishes.push(race));
    const result = await showResult({ finishMs: 123456, correctCount: 2, wrongCount: 1, missed: [card(0)] },
      { raceId: 'rce_r', state: 'failed', error: 'Could not save your time.', retry: true });
    expect(texts(result)).toContain('2 of 3');
    expect(texts(result)).toContain('Could not save your time.');
    tap(buttonOf(result, 'Retry'));
    expect(finishes).toEqual([{ scope: 'mod_big', raceId: 'rce_r', finishMs: 123456 }]);

    bridge.set({ save: { raceId: 'rce_r', state: 'saving' } });
    expect(texts(result)).toContain('Saving your time…');
    expect(texts(result)).not.toContain('Retry');
    bridge.set({ save: { raceId: 'rce_r', state: 'saved', result: null } }); // the retry's 409: saved before, no reply to show
    expect(texts(result)).toEqual(jasmine.arrayContaining(['2 of 3', 'Your time is saved.']));
    expect(texts(result)).toContain('Q0?');
    expect(texts(result)).not.toContain('Retry');
    off();
  });

  it('offers no Retry for a finish the server refused, and fits a long refusal on its card beside Retry', async () => {
    let result = await showResult({ correctCount: 2, wrongCount: 1, missed: [card(0)] },
      { raceId: 'rce_r', state: 'failed', error: 'That finish time is faster than your right answers allow.', retry: false });
    expect(texts(result)).toContain('That finish time is faster than your right answers allow.');
    expect(texts(result)).not.toContain('Retry');

    const long = 'A very long reason from the server that goes on and on about the race. '.repeat(6);
    result = await showResult({ correctCount: 2, wrongCount: 1, missed: [card(0)] }, { raceId: 'rce_r', state: 'failed', error: long, retry: true });
    await play(C.ui.result.slideMs + 100); // the sheet in place
    const note = shown(result).find((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.text.startsWith('A very long'))!;
    const box = note.getBounds();
    expect(note.text.endsWith('…')).toBeTrue();
    const { y, h } = C.ui.result.board;
    expect(box.right).toBeLessThanOrEqual(areaOf(buttonOf(result, 'Retry')).left);
    expect(box.top).toBeGreaterThanOrEqual(y);
    expect(box.bottom).toBeLessThanOrEqual(y + h);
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

  it('keeps Perfect! still and sets off no fireworks under reduced motion', async () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    const result = await showResult({ correctCount: 4, wrongCount: 0, bestStreak: 4 });
    const word = shown(result).find((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.text === 'Perfect!');
    expect(word).toBeDefined();
    const banner = word!.parentContainer;
    expect([banner.scale, banner.alpha]).toEqual([1, 1]);
    await play(FIRST_BURST_MS + 2 * clock.stepMs); // past where the first burst would go off
    expect(fireworks(result)).toBe(0);
    expect([banner.scale, banner.alpha]).toEqual([1, 1]);
  });
});

/** Presses and releases `target` as a pointer would; one that takes no taps gets none. */
function tap(target: Phaser.GameObjects.GameObject): void {
  if (!target.input?.enabled) return;
  target.emit('pointerdown');
  target.emit('pointerup');
}

/** The button, card or tab in `scene` that goes by `name`. */
function buttonOf(scene: Phaser.Scene, name: string): Phaser.GameObjects.Container {
  const found = shown(scene).find((o): o is Phaser.GameObjects.Container => o instanceof Phaser.GameObjects.Container && o.name === name);
  expect(found).withContext(name).toBeDefined();
  return found!;
}

/** The area something with a size takes on the stage, about its middle. */
function areaOf(target: Phaser.GameObjects.Container): Phaser.Geom.Rectangle {
  const { tx, ty } = target.getWorldTransformMatrix();
  return new Phaser.Geom.Rectangle(tx - target.width / 2, ty - target.height / 2, target.width, target.height);
}

/** The Text in `scene` that reads `text`, if any. */
function textOf(scene: Phaser.Scene, text: string): Phaser.GameObjects.Text | undefined {
  return shown(scene).find((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.text === text);
}

/** The texts straight on a card. */
function wordsOf(target: Phaser.GameObjects.Container): Phaser.GameObjects.Text[] {
  return target.list.filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text);
}

/** Every part stands whole on the stage and touches no other. */
function expectApart(parts: [string, Phaser.Geom.Rectangle][]): void {
  const stage = new Phaser.Geom.Rectangle(0, 0, C.ui.stage.w, C.ui.stage.h);
  for (const [name, area] of parts) expect(Phaser.Geom.Rectangle.ContainsRect(stage, area)).withContext(`${name} on the stage`).toBeTrue();
  parts.forEach(([a, ra], i) => parts.slice(i + 1).forEach(([b, rb]) => {
    expect(Phaser.Geom.Intersects.RectangleToRectangle(ra, rb)).withContext(`${a} against ${b}`).toBeFalse();
  }));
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

/** The racer picture on Home or in the Garage, by the name of what it draws. */
function racerOf(scene: Phaser.Scene): string {
  return (scene as unknown as { racer: Picture }).racer.drawing;
}

/** Home, How to play and Choose a race, in a game of their own. */
describe('lightning kart menus', () => {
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

  const captionOf = (card: Phaser.GameObjects.Container): string => wordsOf(card)[0].text;

  it('offers a teacher Add questions on a scope short of a race, its long name cut before it, and sends the scope; a student sees it locked', async () => {
    try {
      bridge.set({ teaches: true, modules: [...bridge.data.modules, { id: 'mod_long', title: 'A module with a very long title that cannot possibly fit on one row of the board' }] });
      const teacher = await show(SCENE.ready) as ReadyScene;
      const added: string[] = [];
      const off = bridge.onIntent('addQuestions', s => added.push(s));
      expect(wordsOf(buttonOf(teacher, 'Small')).map(t => t.text)).toEqual(['Small', '1 more question to open', 'Add questions']);
      const long = shown(teacher).find((o): o is Phaser.GameObjects.Container => o instanceof Phaser.GameObjects.Container && o.name.startsWith('A module'))!;
      expect(captionOf(long).endsWith('…')).toBeTrue();
      const [name, , add] = wordsOf(long).map(t => t.getBounds());
      expect(name.right).toBeLessThan(add.left);

      tap(buttonOf(teacher, 'Small'));
      expect(added).toEqual(['mod_small']);
      expect(game.scene.isActive(SCENE.ready)).toBeTrue();
      expect(teacher.chosen).toBe('course');
      teacher.addQuestions('mod_big'); // it can race already
      expect(added).toEqual(['mod_small']);

      bridge.set({ teaches: false });
      const student = await show(SCENE.ready) as ReadyScene;
      expect(texts(student)).not.toContain('Add questions');
      expect(texts(student)).toContain('1 more question to open');
      expect(buttonOf(student, 'Small').input).toBeFalsy();
      student.addQuestions('mod_small');
      expect(added).toEqual(['mod_small']);
      off();
    } finally {
      bridge.set({ teaches: false, modules: bridge.data.modules.filter(m => m.id !== 'mod_long') });
    }
  });

  it('counts 0 for a module the counts leave out, and refuses it', async () => {
    try {
      bridge.set({ modules: [...bridge.data.modules, { id: 'mod_none', title: 'Nothing' }] });
      const ready = await show(SCENE.ready) as ReadyScene;
      expect(ready.choices().find(c => c.scope === 'mod_none')!.count).toBe(0);
      expect(wordsOf(buttonOf(ready, 'Nothing')).map(t => t.text)).toEqual(['Nothing', `${C.minQuestions} more questions to open`]);
      ready.pick('mod_none');
      expect(ready.chosen).toBe('course');
    } finally {
      bridge.set({ modules: bridge.data.modules.filter(m => m.id !== 'mod_none') });
    }
  });

  it('pages a long list of modules, every card on the stage and clear of the board, the pager and Start', async () => {
    const { counts, modules } = bridge.data;
    try {
      const many = Array.from({ length: 11 }, (_, i) => ({ id: `mod_${i}`, title: `Module ${i + 1}` }));
      bridge.set({ modules: many, counts: { total: 99, modules: many.map(m => ({ moduleId: m.id, count: C.minQuestions })) } });
      const ready = await show(SCENE.ready) as ReadyScene;
      const names = ['Whole course', ...many.map(m => m.title)];
      const seen: string[] = [];
      for (let page = 1; page <= 3; page++) {
        const cards = (ready as unknown as { cards: Phaser.GameObjects.Container[] }).cards;
        seen.push(...cards.map(c => c.name));
        expectApart([
          ...cards.map((c): [string, Phaser.Geom.Rectangle] => [c.name, areaOf(c)]),
          ['board', new Phaser.Geom.Rectangle(C.ui.board.x, C.ui.board.y, C.ui.board.w, C.ui.board.h)],
          ['pager', textOf(ready, `Page ${page} of 3`)!.getBounds()],
          ...['Back', 'Previous page', 'Next page', 'Start'].map((n): [string, Phaser.Geom.Rectangle] => [n, areaOf(buttonOf(ready, n))]),
        ]);
        tap(buttonOf(ready, 'Next page'));
      }
      expect(seen).toEqual(names);
      // A load that fails gives the pager back as it was: still nothing after the last page.
      ready.startRace();
      await until(() => calls.deals.length > 0, 'the deal');
      calls.deals[calls.deals.length - 1].reject('No race this time.');
      await until(() => texts(ready).includes('No race this time.'), 'the note');
      expect(['Previous page', 'Next page'].map(n => buttonOf(ready, n).input?.enabled)).toEqual([true, false]);
      ready.pick('mod_9');
      expect((await show(SCENE.ready) as ReadyScene).chosen).toBe('course');
    } finally {
      bridge.set({ counts, modules });
    }
  });

  it('says why when no scope can race, with Start off', async () => {
    const { counts } = bridge.data;
    try {
      bridge.set({ counts: { total: 0, modules: [] } });
      const ready = await show(SCENE.ready) as ReadyScene;
      expect(ready.chosen).toBeNull();
      expect(textOf(ready, 'No race is open yet. Your teacher has to add more questions.')).toBeDefined();
      expect(buttonOf(ready, 'Start').input?.enabled).toBeFalse();
    } finally {
      bridge.set({ counts });
    }
  });

  it('walks Home to How to play and back, every step whole on its card and none over another', async () => {
    const home = await show(SCENE.home);
    for (const name of ['Race', 'Garage', 'Lucky Draw', 'How to play']) expect(buttonOf(home, name)).toBeDefined();

    const rules = await goTo(buttonOf(home, 'How to play'), SCENE.howToPlay);
    for (const step of STEPS) expect(texts(rules)).toEqual(jasmine.arrayContaining([step.title, step.text]));
    expect(texts(rules).some(t => t.endsWith('…'))).toBeFalse();
    expectApart(shown(rules)
      .filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text)
      .map(t => [t.text, t.getBounds()]));
    await goTo(buttonOf(rules, 'Back'), SCENE.home);
  });

  it('shows the player\'s racer, gold and name, follows a look change, and opens the Garage from the name', async () => {
    try {
      bridge.set({ look: { characterId: 'chr_bolt', kartId: 'krt_classic' }, balance: 1234 });
      const home = await show(SCENE.home);
      expect(racerOf(home)).toBe('side-chr_bolt-krt_classic');
      expect(texts(home)).toEqual(jasmine.arrayContaining(['1,234', 'Me']));
      expectApart(['Race', 'Garage', 'Lucky Draw', 'How to play', 'Player'].map(n => [n, areaOf(buttonOf(home, n))]));
      bridge.set({ look: { characterId: 'chr_pip', kartId: 'krt_tank' }, balance: 5 });
      expect(racerOf(home)).toBe('side-chr_pip-krt_tank');
      expect(texts(home)).toContain('5');
      await goTo(buttonOf(home, 'Player'), SCENE.garage);
    } finally {
      bridge.set({ look: { characterId: 'chr_bolt', kartId: 'krt_classic' }, balance: 120 });
    }
  });

  it('leaves no bridge listener and no object behind over round trips', async () => {
    let home = await show(SCENE.home);
    const trips: number[][] = [];
    for (let trip = 0; trip < 4; trip++) {
      const seen = [listeners(bridge), home.children.list.length];
      for (const [name, key] of [['How to play', SCENE.howToPlay], ['Garage', SCENE.garage], ['Race', SCENE.ready]] as const) {
        const next = await goTo(buttonOf(home, name), key);
        seen.push(listeners(bridge), next.children.list.length);
        home = await goTo(buttonOf(next, 'Back'), SCENE.home);
      }
      trips.push(seen);
    }
    trips.forEach((seen, i) => expect(seen).withContext(`trip ${i + 1}`).toEqual(trips[0]));
  });

  it('holds no keyboard key or listener on any menu', async () => {
    for (const key of [SCENE.home, SCENE.howToPlay, SCENE.garage, SCENE.luckyDraw, SCENE.ready]) {
      expect(keyboardUse(await show(key))).withContext(key).toEqual([0, 0, 0]);
    }
  });
});

/** The Garage in a game of its own: a tap on an owned item saves it at once, a tap on a locked one only shows it. */
describe('lightning kart garage', () => {
  let game: Phaser.Game;
  let bridge: Bridge;
  let calls: ReturnType<typeof fakeCalls>;
  const clock = new SpecClock();
  const { until, play } = clock;
  const SAVED = { characterId: 'chr_bolt', kartId: 'krt_rocket' };

  beforeAll(async () => {
    ({ game, bridge, calls } = headlessGame());
    await clock.take(game);
  });

  afterAll(async () => {
    await clock.destroy(game);
  });

  beforeEach(() => {
    calls.saves.length = 0;
    bridge.set({ look: SAVED, balance: 120, owned: STARTERS });
  });

  async function show(): Promise<GarageScene> {
    for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
    game.scene.start(SCENE.garage);
    await until(() => game.scene.isActive(SCENE.garage), 'Garage');
    return game.scene.getScene(SCENE.garage) as GarageScene;
  }

  /** The three lines under the racer: the driver, the kart, the note. */
  const lines = (garage: GarageScene): string[] => {
    const { character, kart, note } = (garage as unknown as { names: Record<'character' | 'kart' | 'note', Phaser.GameObjects.Text> }).names;
    return [character.text, kart.text, note.text];
  };
  /** The cells in order, and last the tile to Lucky Draw. */
  const cells = (garage: GarageScene): Phaser.GameObjects.Container[] =>
    (garage as unknown as { grid: Phaser.GameObjects.Container }).grid.list as Phaser.GameObjects.Container[];
  const driving = (garage: GarageScene): string[] => cells(garage).filter(c => wordsOf(c).some(t => t.text === 'Driving')).map(c => c.name);

  it('shows the saved driver in the saved kart, the gold and every driver, follows the bridge, and bobs until left', async () => {
    const garage = await show();
    expect(lines(garage)).toEqual(['Zuri', 'in the Rocket kart', '']);
    expect(racerOf(garage)).toBe('side-chr_bolt-krt_rocket');
    expect(texts(garage)).toContain('120');
    expect(cells(garage).map(c => c.name)).toEqual([...CHARACTERS.map(c => c.name), 'Lucky Draw']);
    expect(driving(garage)).toEqual(['Zuri']);
    expect(garage.tweens.getTweens().length).toBe(1);

    bridge.set({ balance: 345, look: { characterId: 'chr_gone', kartId: 'krt_gone' } });
    expect(texts(garage)).toContain('345');
    expect(lines(garage)).toEqual(['Zuri', 'in the Classic kart', '']);

    tap(buttonOf(garage, 'Back'));
    await until(() => game.scene.isActive(SCENE.home), 'Home');
    expect(garage.tweens.getTweens().length).toBe(0);
  });

  it('keeps the racer still under reduced motion', async () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    expect((await show()).tweens.getTweens().length).toBe(0);
  });

  it('lays out the 16 drivers and the 15 karts clear of the racer, the tabs, the gold and Back, each name and tier whole in its cell', async () => {
    const garage = await show();
    const { cell, x, kartW } = C.ui.garage;
    for (const [tab, items] of [['Drivers', CHARACTERS], ['Karts', KARTS]] as const) {
      tap(buttonOf(garage, tab));
      const all = cells(garage);
      expect(all.length).toBe(items.length + 1);
      expectApart([
        ...all.map((c): [string, Phaser.Geom.Rectangle] => [c.name, areaOf(c)]),
        ['the racer', new Phaser.Geom.Rectangle(x - kartW / 2 - 40, 90, kartW + 80, 330)],
        ['its names', new Phaser.Geom.Rectangle(40, 445, 344, 90)],
        ['Back', areaOf(buttonOf(garage, 'Back'))],
        ['the tabs', Phaser.Geom.Rectangle.Union(areaOf(buttonOf(garage, 'Drivers')), areaOf(buttonOf(garage, 'Karts')))],
        ['the gold', textOf(garage, '120')!.getBounds()],
      ]);
      items.forEach((item, i) => {
        const [name, tier] = wordsOf(all[i]);
        const chosen = item.id === SAVED.characterId || item.id === SAVED.kartId;
        expect(name.text).toBe(item.name);
        expect(tier.text).toBe(chosen ? 'Driving' : item.tier[0].toUpperCase() + item.tier.slice(1));
        const area = areaOf(all[i]);
        for (const t of [name, tier]) expect(Phaser.Geom.Rectangle.ContainsRect(area, t.getBounds())).withContext(`${item.name}: ${t.text}`).toBeTrue();
        expect(area.width).toBe(cell.w);
      });
    }
  });

  it('saves an owned item the moment it is tapped, the other half of the look kept', async () => {
    const garage = await show();
    tap(buttonOf(garage, 'Noor'));
    expect(calls.saves.map(s => s.look)).toEqual([{ characterId: 'chr_rex', kartId: 'krt_rocket' }]);
    expect(driving(garage)).toEqual(['Noor']);
    expect(racerOf(garage)).toBe('side-chr_rex-krt_rocket');
    bridge.set({ look: calls.saves[0].look });
    calls.saves[0].resolve();
    await play(50);

    tap(buttonOf(garage, 'Karts'));
    tap(buttonOf(garage, 'Tank'));
    expect(calls.saves[1].look).toEqual({ characterId: 'chr_rex', kartId: 'krt_tank' });
    tap(buttonOf(garage, 'Tank')); // already it
    expect(calls.saves.length).toBe(2);
    calls.saves[1].resolve();
  });

  it('saves the last of several quick taps after the one still out, and nothing between', async () => {
    const garage = await show();
    tap(buttonOf(garage, 'Otto'));
    tap(buttonOf(garage, 'Skip'));
    tap(buttonOf(garage, 'Noor'));
    expect(calls.saves.map(s => s.look.characterId)).toEqual(['chr_nova']);
    bridge.set({ look: calls.saves[0].look }); // the host's own echo does not undo the later taps
    expect(driving(garage)).toEqual(['Noor']);
    calls.saves[0].resolve();
    await until(() => calls.saves.length === 2, 'the second save');
    expect(calls.saves[1].look.characterId).toBe('chr_rex');
    bridge.set({ look: calls.saves[1].look });
    calls.saves[1].resolve();
    await play(50);
    expect(calls.saves.length).toBe(2);
    expect(driving(garage)).toEqual(['Noor']);
  });

  it('puts the saved look back and says why when a save fails, whole lines on the stage, and saves again on the next tap', async () => {
    const garage = await show();
    tap(buttonOf(garage, 'Otto'));
    calls.saves[0].reject('You need an active enrollment in this course.');
    await until(() => lines(garage)[2] !== '', 'the failure');
    expect(lines(garage)).toEqual(['Zuri', 'in the Rocket kart', 'You need an active enrollment in this course.']);
    expect(driving(garage)).toEqual(['Zuri']);
    const note = textOf(garage, 'You need an active enrollment in this course.')!;
    expect(note.getBounds().bottom).toBeLessThanOrEqual(C.ui.stage.h);
    tap(buttonOf(garage, 'Otto'));
    expect(calls.saves.length).toBe(2);
    expect(lines(garage)[2]).toBe('');
    calls.saves[1].resolve();
  });

  it('only shows a locked item, saying how to win it, and never saves it', async () => {
    bridge.set({ owned: [...STARTERS, 'chr_ember'] });
    const garage = await show();
    const locked = (name: string): boolean => buttonOf(garage, name).list.length === 6; // two more parts: the padlock and its disc
    expect(CHARACTERS.filter(c => locked(c.name)).map(c => c.id)).toEqual(CHARACTERS.filter(c => c.tier !== 'starter' && c.id !== 'chr_ember').map(c => c.id));

    tap(buttonOf(garage, 'Bao'));
    expect(lines(garage)).toEqual(['Bao', 'in the Rocket kart', 'Bao is rare. Win it in Lucky Draw.']);
    expect(racerOf(garage)).toBe('side-chr_ace-krt_rocket');
    expect(driving(garage)).withContext('still the saved driver').toEqual(['Zuri']);
    expect(calls.saves).toEqual([]);

    tap(buttonOf(garage, 'Karts'));
    expect(lines(garage)).withContext('the tab clears it').toEqual(['Zuri', 'in the Rocket kart', '']);
    tap(buttonOf(garage, 'Boneshaker'));
    expect(lines(garage)[2]).toBe('Boneshaker is legendary. Win it in Lucky Draw.');
    expect(calls.saves).toEqual([]);

    tap(buttonOf(garage, 'Drivers'));
    tap(buttonOf(garage, 'Max'));
    expect(calls.saves.map(s => s.look.characterId)).toEqual(['chr_ember']);
    calls.saves[0].resolve();
  });

  it('leads to Lucky Draw from its last tile, which counts what is left to win', async () => {
    let garage = await show();
    expect(texts(garage)).toContain('Win the other 12');
    bridge.set({ owned: [...STARTERS, ...CHARACTERS.map(c => c.id)] });
    expect(texts(garage)).toContain('You have every driver');
    const seen: number[] = [];
    for (let trip = 0; trip < 3; trip++) {
      tap(buttonOf(garage, 'Lucky Draw'));
      await until(() => game.scene.isActive(SCENE.luckyDraw), 'Lucky Draw');
      tap(buttonOf(game.scene.getScene(SCENE.luckyDraw), 'Back'));
      await until(() => game.scene.isActive(SCENE.garage), 'Garage');
      garage = game.scene.getScene(SCENE.garage) as GarageScene;
      seen.push(listeners(bridge));
    }
    expect(seen).toEqual([seen[0], seen[0], seen[0]]);
  });
});

/** The game destroyed while a save is out: the late reply, either way, touches nothing. */
describe('lightning kart garage teardown', () => {
  for (const [how, settle] of [
    ['succeeds', (save: { resolve(): void }) => save.resolve()],
    ['fails', (save: { reject(reason: unknown): void }) => save.reject('Could not save your look.')],
  ] as const) {
    it(`touches nothing when the save ${how} after the game is destroyed`, async () => {
      const { game, calls } = headlessGame();
      const clock = new SpecClock();
      await clock.take(game);
      game.scene.start(SCENE.garage);
      await clock.until(() => game.scene.isActive(SCENE.garage), 'Garage');
      const garage = game.scene.getScene(SCENE.garage);
      tap(buttonOf(garage, 'Otto'));
      tap(buttonOf(garage, 'Skip')); // waits for the first save
      expect(calls.saves.length).toBe(1);
      const render = spyOn(garage as never, 'render');
      await clock.destroy(game);
      settle(calls.saves[0]);
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(render).not.toHaveBeenCalled();
      expect(calls.saves.length).toBe(1);
    });
  }
});

const drawn = (itemId: string, tier: 'common' | 'rare' | 'legendary', isNew: boolean, refund = 0): RaceDrawResult => ({ itemId, tier, isNew, refund });
const TEN = ['ace', 'ember', 'frost', 'luna', 'coral', 'bones', 'mika', 'dash', 'moss', 'blaze'];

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

  async function show(): Promise<LuckyDrawScene> {
    for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
    game.scene.start(SCENE.luckyDraw);
    await until(() => game.scene.isActive(SCENE.luckyDraw), 'Lucky Draw');
    return game.scene.getScene(SCENE.luckyDraw) as LuckyDrawScene;
  }

  const inside = (scene: Phaser.Scene): Record<'cards' | 'prizes', Phaser.GameObjects.Container[]> & { hint: Phaser.GameObjects.Text } => scene as never;
  const cardsOf = (scene: Phaser.Scene): Phaser.GameObjects.Container[] => inside(scene).cards;
  const cardTexts = (card: Phaser.GameObjects.Container): string[] => wordsOf(card).map(t => t.text);

  /** What the host does on a draw: the bridge takes the reply's balance, owned ids and draws left, then the promise resolves. */
  function reply(results: RaceDrawResult[], balance: number, owned: string[], left = { untilRare: 10, untilLegendary: 89 }, kind: 'character' | 'kart' = 'character'): void {
    bridge.set({ balance, owned: [...new Set([...bridge.data.owned, ...owned])], draws: { ...bridge.data.draws, [kind]: left } });
    calls.drawCalls[calls.drawCalls.length - 1].resolve(results);
  }

  it('opens with the gold, the chances, the draws left, what is won, the best prizes and both draws', async () => {
    const scene = await show();
    expect(texts(scene)).toEqual(jasmine.arrayContaining([
      '1,000', 'Legendary', '0.6%', 'Rare', '5.1%', 'Common', '94.3%', 'Rare or better in 10 draws', 'Legendary in 90 draws', '0 of 12 drivers won',
      'Win new drivers. One you already have turns into gold.',
    ]));
    expect(inside(scene).prizes.map(c => c.name)).toEqual(['Bones', 'Boom', 'Tuft', 'Bao']);
    expect(cardTexts(inside(scene).prizes[0])).toEqual(['Bones', 'Legendary', 'Not won yet']);
    expect(wordsOf(buttonOf(scene, 'Draw 1')).map(t => t.text)).toEqual(['Draw 1', '100']);
    expect(wordsOf(buttonOf(scene, 'Draw 10')).map(t => t.text)).toEqual(['Draw 10', '900']);
    expect(cardsOf(scene)).toEqual([]);
  });

  it('draws one, locks everything while it is out, then shows the reply\'s gold and draws left and reveals the result as new', async () => {
    const scene = await show();
    tap(buttonOf(scene, 'Draw 1'));
    expect(calls.drawCalls.map(c => [c.kind, c.count])).toEqual([['character', 1]]);
    expect(inside(scene).hint.text).toBe('Drawing…');
    expect(inside(scene).prizes).toEqual([]);
    for (const name of ['Drawing…', 'Draw 10', 'Karts', 'Back']) expect(buttonOf(scene, name).input?.enabled).withContext(name).toBeFalse();
    scene.draw(1);
    scene.draw(10);
    expect(calls.drawCalls.length).toBe(1);

    reply([drawn('chr_ace', 'rare', true)], 900, ['chr_ace']);
    await until(() => cardsOf(scene).length === 1, 'the reveal');
    expect(texts(scene)).toEqual(jasmine.arrayContaining(['900', '1 of 12 drivers won', 'Rare or better in 10 draws', 'Legendary in 89 draws']));
    expect(cardTexts(cardsOf(scene)[0])).toEqual(['Bao', 'Rare', 'New']);
    expect(inside(scene).hint.visible).toBeFalse();
    tap(buttonOf(scene, 'Draw 1'));
    expect(calls.drawCalls.length).toBe(2);
    expect(cardsOf(scene)).withContext('the old reveal is cleared by the next draw').toEqual([]);
    calls.drawCalls[1].reject('x');
    await until(() => texts(scene).includes('x'), 'the failure');
  });

  it('draws ten and reveals every result in the order drawn, each marked new or turned into gold with the amount', async () => {
    const scene = await show();
    tap(buttonOf(scene, 'Draw 10'));
    expect(calls.drawCalls.map(c => [c.kind, c.count])).toEqual([['character', 10]]);
    const results = [
      drawn('chr_ace', 'rare', true), drawn('chr_ember', 'common', false, 10), drawn('chr_frost', 'common', true), drawn('chr_luna', 'common', true), drawn('chr_coral', 'common', true),
      drawn('chr_bones', 'legendary', true), drawn('chr_mika', 'rare', false, 50), drawn('chr_dash', 'common', true), drawn('chr_moss', 'common', true), drawn('chr_blaze', 'common', true),
    ];
    reply(results, 160, results.filter(r => r.isNew).map(r => r.itemId), { untilRare: 10, untilLegendary: 90 });
    await until(() => cardsOf(scene).length === 10, 'ten cards');
    const cards = cardsOf(scene);
    expect(cards.map(c => cardTexts(c)[0])).toEqual(['Bao', 'Max', 'Kai', 'Jet', 'Nan', 'Bones', 'Tuft', 'Hop', 'Zip', 'Mai']);
    expect(cards.map(c => cardTexts(c)[1])).toEqual(['Rare', 'Common', 'Common', 'Common', 'Common', 'Legendary', 'Rare', 'Common', 'Common', 'Common']);
    expect(cards.map(c => cardTexts(c)[2])).toEqual(['New', '+10, owned', 'New', 'New', 'New', 'New', '+50, owned', 'New', 'New', 'New']);
    await clock.play(C.ui.lucky.reveal.stepMs * 9 + C.ui.lucky.reveal.popMs + 400);
    const { y, h, dy } = C.ui.lucky.card;
    expect(cards.map(c => c.y)).toEqual([...Array(5).fill(y + h / 2), ...Array(5).fill(y + dy + h / 2)]);
    expect(cards.map(c => c.alpha)).toEqual(Array(10).fill(1));
    expect(scene.tweens.getTweens().length).toBe(0);
  });

  it('lays the panel, ten results, the note, both draws, the gold and Back out without touching, each card\'s lines whole inside it', async () => {
    const scene = await show();
    tap(buttonOf(scene, 'Karts'));
    tap(buttonOf(scene, 'Draw 10'));
    const karts = ['boneshaker', 'boneshaker', 'hotrod', 'tubby', 'bumble', 'sunny', 'mint', 'grape', 'comet', 'inferno'];
    reply(karts.map((n, i) => drawn(`krt_${n}`, i < 2 ? 'legendary' : 'common', i % 2 === 0, i % 2 ? 150 : 0)), 100, [], undefined, 'kart');
    await until(() => cardsOf(scene).length === 10, 'ten cards');
    await clock.play(2000);
    expectApart([
      ['panel', new Phaser.Geom.Rectangle(C.ui.pad, 102, 240, 306)], ['Back', areaOf(buttonOf(scene, 'Back'))], ['gold', textOf(scene, '100')!.getBounds()],
      ['Draw 1', areaOf(buttonOf(scene, 'Draw 1'))], ['Draw 10', areaOf(buttonOf(scene, 'Draw 10 needs 800 more gold'))],
      ...cardsOf(scene).map((c, i): [string, Phaser.Geom.Rectangle] => [`card ${i}`, new Phaser.Geom.Rectangle(c.x - C.ui.lucky.card.w / 2, c.y - C.ui.lucky.card.h / 2, C.ui.lucky.card.w, C.ui.lucky.card.h)]),
    ]);
    cardsOf(scene).forEach((c, i) => {
      const card = new Phaser.Geom.Rectangle(c.x - C.ui.lucky.card.w / 2 + 3, c.y - C.ui.lucky.card.h / 2, C.ui.lucky.card.w - 6, C.ui.lucky.card.h - 5);
      for (const t of wordsOf(c)) expect(Phaser.Geom.Rectangle.ContainsRect(card, t.getBounds())).withContext(`card ${i}: ${t.text}`).toBeTrue();
    });
    expect(cardTexts(cardsOf(scene)[1])).toEqual(['Boneshaker', 'Legendary', '+150, owned']);
  });

  it('opens an item a draw granted in the Garage', async () => {
    const scene = await show();
    tap(buttonOf(scene, 'Draw 1'));
    reply([drawn('chr_ace', 'rare', true)], 900, ['chr_ace']);
    await until(() => cardsOf(scene).length === 1, 'the reveal');
    tap(buttonOf(scene, 'Back'));
    await until(() => game.scene.isActive(SCENE.garage), 'Garage');
    calls.saves.length = 0;
    tap(buttonOf(game.scene.getScene(SCENE.garage), 'Bao'));
    expect(calls.saves.map(sv => sv.look.characterId)).toEqual(['chr_ace']);
    calls.saves[0].resolve();
  });

  it('says how much gold is missing, and sends nothing for a draw the gold does not reach', async () => {
    bridge.set({ balance: 50 });
    const scene = await show();
    tap(buttonOf(scene, 'Draw 1 needs 50 more gold'));
    scene.draw(1);
    bridge.set({ balance: 500 });
    tap(buttonOf(scene, 'Draw 10 needs 400 more gold'));
    scene.draw(10);
    expect(calls.drawCalls).toEqual([]);
    tap(buttonOf(scene, 'Draw 1'));
    expect(calls.drawCalls.length).toBe(1);
  });

  it('follows the tab: Karts shows its own counts and prizes, and a switch clears the reveal', async () => {
    bridge.set({ draws: { character: { untilRare: 3, untilLegendary: 40 }, kart: { untilRare: 7, untilLegendary: 70 } }, owned: [...STARTERS, 'krt_sunny', 'krt_mint'] });
    const scene = await show();
    expect(texts(scene)).toEqual(jasmine.arrayContaining(['Rare or better in 3 draws', 'Legendary in 40 draws']));
    tap(buttonOf(scene, 'Draw 1'));
    reply([drawn('chr_ace', 'rare', true)], 900, ['chr_ace'], { untilRare: 1, untilLegendary: 39 });
    await until(() => cardsOf(scene).length === 1, 'the reveal');
    expect(texts(scene)).toEqual(jasmine.arrayContaining(['Rare or better on the next draw', 'Legendary in 39 draws']));
    tap(buttonOf(scene, 'Karts'));
    expect(cardsOf(scene)).toEqual([]);
    expect(texts(scene)).toEqual(jasmine.arrayContaining(['Rare or better in 7 draws', 'Legendary in 70 draws', '2 of 12 karts won']));
    expect(inside(scene).prizes.map(c => c.name)).toEqual(['Boneshaker', 'Tubby', 'Hot Rod', 'Bumble']);
    tap(buttonOf(scene, 'Draw 1'));
    expect(calls.drawCalls.map(c => c.kind)).toEqual(['character', 'kart']);
    calls.drawCalls[1].reject('later');
    await until(() => texts(scene).includes('later'), 'the failure');
  });

  it('says on a completed tab that every draw turns into gold, and still draws', async () => {
    const complete = 'You have them all. Every draw here turns into gold.';
    bridge.set({ owned: [...STARTERS, ...CHARACTERS.map(c => c.id)] });
    const scene = await show();
    expect(texts(scene)).toEqual(jasmine.arrayContaining([complete, '12 of 12 drivers won']));
    tap(buttonOf(scene, 'Draw 1'));
    reply([drawn('chr_ember', 'common', false, 10)], 910, []);
    await until(() => cardsOf(scene).length === 1, 'the reveal');
    expect(cardTexts(cardsOf(scene)[0])).toEqual(['Max', 'Common', '+10, owned']);
    tap(buttonOf(scene, 'Karts'));
    expect(texts(scene)).not.toContain(complete);
  });

  it('says why a draw failed, in the host\'s text beside the buttons, and draws again only on a tap', async () => {
    const said = 'No answer came back, so the draw may have gone through. Check your gold and items.';
    const scene = await show();
    tap(buttonOf(scene, 'Draw 1'));
    calls.drawCalls[0].reject(said);
    await until(() => texts(scene).includes(said), 'the failure');
    const box = textOf(scene, said)!.getBounds();
    expect(box.right).toBeLessThanOrEqual(areaOf(buttonOf(scene, 'Draw 10')).left);
    expect(box.bottom).toBeLessThanOrEqual(C.ui.stage.h);
    expect(inside(scene).prizes.length).toBe(4);
    await clock.play(300);
    expect(calls.drawCalls.length).toBe(1);
    tap(buttonOf(scene, 'Draw 1'));
    expect(calls.drawCalls.length).toBe(2);
    expect(texts(scene)).withContext('the line goes with the next draw').not.toContain(said);
    calls.drawCalls[1].reject('again');
    await until(() => texts(scene).includes('again'), 'the second failure');
  });

  it('shows the results at once, with no tween, under reduced motion', async () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    const scene = await show();
    tap(buttonOf(scene, 'Draw 10'));
    reply(TEN.map(n => drawn(`chr_${n}`, 'common', true)), 100, []);
    await until(() => cardsOf(scene).length === 10, 'ten cards');
    expect(cardsOf(scene).map(c => c.alpha)).toEqual(Array(10).fill(1));
    expect(scene.tweens.getTweens().length).toBe(0);
  });

  it('reveals with a tween per card otherwise, and stops them when a tab is chosen mid-reveal', async () => {
    const scene = await show();
    tap(buttonOf(scene, 'Draw 10'));
    reply(TEN.map(n => drawn(`chr_${n}`, 'common', true)), 100, []);
    await until(() => cardsOf(scene).length === 10, 'ten cards');
    expect(scene.tweens.getTweens().length).toBe(10);
    expect(cardsOf(scene)[9].alpha).toBe(0);
    tap(buttonOf(scene, 'Karts'));
    await clock.play(300); // the cleared cards' tweens must not run on destroyed objects
    expect(scene.tweens.getTweens().length).toBe(0);
    expect(cardsOf(scene)).toEqual([]);
  });
});

/** The game destroyed while a draw is out: the late reply, either way, touches nothing. */
describe('lightning kart lucky draw teardown', () => {
  for (const [how, settle] of [
    ['succeeds', (call: { resolve(results: RaceDrawResult[]): void }) => call.resolve([drawn('chr_ace', 'rare', true)])],
    ['fails', (call: { reject(reason: unknown): void }) => call.reject('No answer came back.')],
  ] as const) {
    it(`touches nothing when the draw ${how} after the game is destroyed`, async () => {
      const { game, bridge, calls } = headlessGame();
      const clock = new SpecClock();
      bridge.set({ balance: 1000 });
      await clock.take(game);
      game.scene.start(SCENE.luckyDraw);
      await clock.until(() => game.scene.isActive(SCENE.luckyDraw), 'Lucky Draw');
      const scene = game.scene.getScene(SCENE.luckyDraw);
      tap(buttonOf(scene, 'Draw 10'));
      expect(calls.drawCalls.length).toBe(1);
      const spies = ['reveal', 'setDrawing', 'render'].map(method => spyOn(scene as never, method as never) as jasmine.Spy);
      await clock.destroy(game);
      settle(calls.drawCalls[0]);
      bridge.set({ balance: 5 }); // the host puts the reply on the bridge too
      await new Promise(resolve => setTimeout(resolve, 20));
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    });
  }
});
