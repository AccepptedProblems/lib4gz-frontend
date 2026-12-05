import Phaser from 'phaser';
import { Bridge, GameData } from '../bridge';
import { finishedGame, quiz, room } from '../testing/fakes';
import { buttonsOf, headlessGame, tap, texts } from '../testing/scene';
import { SpecClock } from '../testing/spec-clock';
import { SCENE } from './keys';
import { HomeScene } from './home';
import { LobbyScene } from './lobby';

/** A button of Home's confirm box, by caption. */
function inBox(home: Phaser.Scene, caption: string): Phaser.GameObjects.Container {
  return buttonsOf(home, caption).find(b => (home as HomeScene).confirm!.objects.includes(b))!;
}

/** Walks the scenes through a fake bridge in a headless game. Scene activity only, no pixels. */
describe('tangerine fisher flow', () => {
  let game: Phaser.Game;
  let bridge: Bridge;
  let calls: ReturnType<typeof headlessGame>['calls'];
  const clock = new SpecClock();
  const { until, play } = clock;

  let destroyed = false;

  /** `before` sees the bridge before the first scene is created. */
  async function start(data: Partial<GameData>, before: (bridge: Bridge) => void = () => undefined): Promise<Phaser.Scene> {
    destroyed = false;
    ({ game, bridge, calls } = headlessGame(data));
    before(bridge);
    await clock.take(game);
    await until(() => game.scene.isActive(SCENE.home), 'Home');
    return game.scene.getScene(SCENE.home);
  }

  // reset here, not only in `start`: a spec that boots its own game (Boot's) must not inherit a destroyed flag
  afterEach(async () => {
    if (!destroyed) await clock.destroy(game);
    destroyed = false;
  });

  it('shows a teacher their quizzes and the latest six finished games, and Open room reaches the lobby', async () => {
    const finished = Array.from({ length: 8 }, (_, i) => finishedGame(i + 1, i === 0));
    const home = await start({ quizzes: [quiz(1, 3), quiz(2, 1)], finished });
    const shownTexts = texts(home);
    expect(shownTexts).toContain('Quiz 1');
    expect(shownTexts).toContain('3 questions');
    expect(shownTexts).toContain('1 question');
    expect(shownTexts).toContain('Finished 1');
    expect(shownTexts).toContain('Finished 6');
    expect(shownTexts).not.toContain('Finished 7');
    expect(shownTexts.some(t => t.includes('ended early'))).toBeTrue();
    expect(buttonsOf(home, 'Edit quizzes').length).toBe(1);

    const buttons = buttonsOf(home, 'Open room');
    expect(buttons.length).toBe(2);
    tap(buttons[1]);
    await play(100);
    expect(calls.opens.map(o => o.quizId)).toEqual(['fqz_2']);
    expect(game.scene.isActive(SCENE.lobby)).toBeFalse();
    calls.opens[0].resolve(room('usr_me'));
    await until(() => game.scene.isActive(SCENE.lobby), 'the lobby');
    const lobby = game.scene.getScene(SCENE.lobby) as LobbyScene;
    expect(lobby.room?.id).toBe('fgm_open');
    expect(texts(lobby)).toContain('Connecting…');
  });

  it('destroys what Home showed at each redraw: no button taken off the stage still takes presses, no texture piles up', async () => {
    const home = await start({ quizzes: [quiz(1), quiz(2)], finished: [finishedGame(1)] });
    const interactive = (): number => (home.input as unknown as { _list: unknown[] })._list.length;
    const before = { objects: home.children.list.length, interactive: interactive(), textures: game.textures.getTextureKeys().length };
    expect(before.interactive).toBeGreaterThan(0);
    for (let i = 0; i < 3; i++) {
      bridge.set({ finished: [finishedGame(1)] }); // the same screen, drawn again
      await play(48);
    }
    expect({ objects: home.children.list.length, interactive: interactive(), textures: game.textures.getTextureKeys().length }).toEqual(before);
  });

  it('shows the server\'s sentence when Open room is refused, and stays on Home', async () => {
    const home = await start({ quizzes: [quiz(1)] });
    tap(buttonsOf(home, 'Open room')[0]);
    await play(100);
    calls.opens[0].reject('Your course already has an open room.');
    await until(() => texts(home).includes('Your course already has an open room.'), 'the refusal');
    expect(game.scene.isActive(SCENE.home)).toBeTrue();
    expect(buttonsOf(home, 'Open room').length).toBe(1);
  });

  it('offers no Open room on a quiz with no questions, and says why', async () => {
    const home = await start({ quizzes: [quiz(1, 0)] });
    expect(buttonsOf(home, 'Open room').length).toBe(0);
    expect(texts(home)).toContain('Add questions first');
  });

  it('tells a teacher with no quiz so, and still offers Edit quizzes', async () => {
    const home = await start({});
    expect(texts(home).some(t => t.startsWith('No quiz yet'))).toBeTrue();
    expect(buttonsOf(home, 'Edit quizzes').length).toBe(1);
  });

  it('raises the editQuizzes intent', async () => {
    const home = await start({});
    let raised = 0;
    bridge.onIntent('editQuizzes', () => { raised++; });
    tap(buttonsOf(home, 'Edit quizzes')[0]);
    expect(raised).toBe(1);
  });

  it('shows a teacher the open room first, with Close room for its host, which asks once, and no Open room', async () => {
    const home = await start({ quizzes: [quiz(1)], room: room('usr_me', 'RUNNING') });
    expect(buttonsOf(home, 'Enter').length).toBe(1);
    expect(buttonsOf(home, 'Open room').length).toBe(0);
    expect(texts(home).some(t => t.includes('playing'))).toBeTrue();
    const close = buttonsOf(home, 'Close room');
    expect(close.length).toBe(1);
    tap(close[0]);
    await play(100);
    expect(texts(home)).toContain('Close the room for everyone?');
    expect(texts(home)).toContain('The game ends now for everyone, ranked as it stands.');
    // the question survives a redraw of Home
    bridge.set({ finished: [finishedGame(1)] });
    await play(50);
    expect(texts(home)).toContain('Close the room for everyone?');
    tap(inBox(home, 'Keep it open'));
    await play(100);
    expect(texts(home)).not.toContain('Close the room for everyone?');
    expect(calls.closes).toEqual([]);
    tap(buttonsOf(home, 'Close room')[0]);
    await play(100);
    tap(inBox(home, 'Close room'));
    await play(100);
    expect(calls.closes.map(c => c.roomId)).toEqual(['fgm_open']);
  });

  it('offers Close room to the host only', async () => {
    const home = await start({ quizzes: [quiz(1)], room: room('usr_other') });
    expect(buttonsOf(home, 'Enter').length).toBe(1);
    expect(buttonsOf(home, 'Close room').length).toBe(0);
  });

  it('shows a student "no room yet", then Join once a room appears, and Join reaches the lobby', async () => {
    const home = await start({ teaches: false });
    expect(texts(home)).toContain('No room yet. Your teacher opens one.');
    expect(buttonsOf(home, 'Join').length).toBe(0);
    expect(buttonsOf(home, 'Edit quizzes').length).toBe(0);

    bridge.set({ room: room('usr_teacher') });
    await play(50);
    expect(texts(home)).not.toContain('No room yet. Your teacher opens one.');
    expect(texts(home)).toContain('Quiz 1');
    const join = buttonsOf(home, 'Join');
    expect(join.length).toBe(1);
    tap(join[0]);
    await until(() => game.scene.isActive(SCENE.lobby), 'the lobby');
    expect((game.scene.getScene(SCENE.lobby) as LobbyScene).room?.hostId).toBe('usr_teacher');
  });

  it('Back on the lobby returns Home', async () => {
    await start({ teaches: false, room: room('usr_teacher') });
    tap(buttonsOf(game.scene.getScene(SCENE.home), 'Join')[0]);
    await until(() => game.scene.isActive(SCENE.lobby), 'the lobby');
    tap(buttonsOf(game.scene.getScene(SCENE.lobby), 'Back')[0]);
    await until(() => game.scene.isActive(SCENE.home), 'Home');
    expect(game.scene.isActive(SCENE.lobby)).toBeFalse();
  });

  it('Boot shows an error with Retry, and Retry raises the intent', async () => {
    ({ game, bridge, calls } = headlessGame({ loading: false, error: 'Could not load the game.' }));
    await clock.take(game);
    await until(() => game.scene.isActive(SCENE.boot), 'Boot');
    const boot = game.scene.getScene(SCENE.boot);
    expect(texts(boot)).toContain('Could not load the game.');
    let raised = 0;
    bridge.onIntent('retry', () => { raised++; });
    tap(buttonsOf(boot, 'Retry')[0]);
    expect(raised).toBe(1);
    bridge.set({ error: null });
    await until(() => game.scene.isActive(SCENE.home), 'Home');
    expect(game.scene.isActive(SCENE.boot)).toBeFalse();
  });

  it('pages the quizzes six at a time and opens a room on the eighth', async () => {
    const home = await start({ quizzes: Array.from({ length: 8 }, (_, i) => quiz(i + 1)) });
    expect(texts(home)).toContain('page 1 of 2');
    expect(texts(home)).toContain('Quiz 6');
    expect(texts(home)).not.toContain('Quiz 7');
    expect(buttonsOf(home, 'Open room').length).toBe(6);
    tap(buttonsOf(home, 'Next')[0]);
    expect(texts(home)).toContain('page 2 of 2');
    expect(texts(home)).toContain('Quiz 8');
    expect(texts(home)).not.toContain('Quiz 1');
    const buttons = buttonsOf(home, 'Open room');
    expect(buttons.length).toBe(2);
    tap(buttons[1]);
    await play(100);
    expect(calls.opens.map(o => o.quizId)).toEqual(['fqz_8']);
    calls.opens[0].resolve(room('usr_me'));
    await until(() => game.scene.isActive(SCENE.lobby), 'the lobby');
    expect(game.scene.isActive(SCENE.home)).toBeFalse();
  });

  it('shows no pager for six quizzes or fewer', async () => {
    const home = await start({ quizzes: [quiz(1), quiz(2)] });
    expect(buttonsOf(home, 'Next').length).toBe(0);
    expect(texts(home).some(t => t.startsWith('page '))).toBeFalse();
  });

  it('makes one call for two presses while a call is out, and switches Enter and Join off meanwhile', async () => {
    const home = await start({ quizzes: [quiz(1)] });
    const open = buttonsOf(home, 'Open room')[0];
    tap(open);
    tap(open);
    await play(100);
    expect(calls.opens.length).toBe(1);
    // a room the host put on the bridge while the call is out: Enter is there and does nothing
    bridge.set({ room: room('usr_other') });
    await play(50);
    const enter = buttonsOf(home, 'Enter')[0];
    tap(enter);
    await play(100);
    expect(game.scene.isActive(SCENE.lobby)).toBeFalse();
  });

  it('does nothing when a reply lands after the game was destroyed', async () => {
    const init = spyOn(LobbyScene.prototype, 'init');
    const home = await start({ quizzes: [quiz(1)] });
    const redraw = spyOn(home as unknown as { show(): void }, 'show').and.callThrough();
    tap(buttonsOf(home, 'Open room')[0]);
    await play(50);
    await clock.destroy(game);
    destroyed = true;
    redraw.calls.reset();
    const rejections: unknown[] = [];
    const onRejection = (e: PromiseRejectionEvent): void => { rejections.push(e.reason); e.preventDefault(); };
    window.addEventListener('unhandledrejection', onRejection);
    try {
      calls.opens[0].resolve(room('usr_me'));
      await new Promise(resolve => setTimeout(resolve, 50));
    } finally {
      window.removeEventListener('unhandledrejection', onRejection);
    }
    expect(redraw).not.toHaveBeenCalled();
    expect(init).not.toHaveBeenCalled();
    expect(rejections).toEqual([]);
  });

  it('does nothing when a reply from an earlier visit lands in a later one', async () => {
    const init = spyOn(LobbyScene.prototype, 'init');
    const home = await start({ quizzes: [quiz(1)] });
    tap(buttonsOf(home, 'Open room')[0]);
    await play(50);
    game.scene.start(SCENE.home); // leave and come back: a new visit
    await play(100);
    calls.opens[0].resolve(room('usr_me'));
    await play(100);
    expect(init).not.toHaveBeenCalled();
    expect(game.scene.isActive(SCENE.lobby)).toBeFalse();
    expect(game.scene.isActive(SCENE.home)).toBeTrue();
    expect(buttonsOf(home, 'Open room').length).toBe(1);
  });

  it('asks the host for the room and the finished games again when Home is created after the first time, not on the first', async () => {
    let asked = 0;
    let finished = 0;
    await start({ teaches: false, room: room('usr_teacher') }, b => {
      b.onIntent('refreshRoom', () => { asked++; });
      b.onIntent('refreshFinished', () => { finished++; });
    });
    expect(asked).toBe(0);
    expect(finished).toBe(0);
    tap(buttonsOf(game.scene.getScene(SCENE.home), 'Join')[0]);
    await until(() => game.scene.isActive(SCENE.lobby), 'the lobby');
    tap(buttonsOf(game.scene.getScene(SCENE.lobby), 'Back')[0]);
    await until(() => game.scene.isActive(SCENE.home), 'Home');
    expect(asked).toBe(1);
    expect(finished).toBe(1);
  });

  it('shows the room the host writes after a refresh, and drops one that is gone', async () => {
    const home = await start({ teaches: false, room: room('usr_teacher') });
    expect(buttonsOf(home, 'Join').length).toBe(1);
    bridge.set({ room: null });
    await play(50);
    expect(buttonsOf(home, 'Join').length).toBe(0);
    expect(texts(home)).toContain('No room yet. Your teacher opens one.');
  });

  it('asks for the room again after a refused Close room, and shows the refusal', async () => {
    let asked = 0;
    const home = await start({ quizzes: [quiz(1)], room: room('usr_me') }, b => b.onIntent('refreshRoom', () => { asked++; }));
    tap(buttonsOf(home, 'Close room')[0]);
    await play(50);
    tap(inBox(home, 'Close room'));
    await play(50);
    expect(asked).toBe(0);
    calls.closes[0].reject('Only the host can close the room.');
    await until(() => texts(home).includes('Only the host can close the room.'), 'the refusal');
    expect(asked).toBe(1);
  });
});
