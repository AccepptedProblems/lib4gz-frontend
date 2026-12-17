import Phaser from 'phaser';
import { Bridge, FinishedList, GameData } from '../bridge';
import { C } from '../constants';
import { finishedGame, quiz, room } from '../testing/fakes';
import { buttonsOf, headlessGame, iconButtonsOf, mouse, mouseMove, tap, texts, wheel } from '../testing/scene';
import { SpecClock } from '../testing/spec-clock';
import { SCENE } from './keys';
import { Fades } from './fade';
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
  let sound: ReturnType<typeof headlessGame>['sound'];
  const clock = new SpecClock();
  const { until, play } = clock;
  /** Lets what just left the screen finish its fade (`C.ui.fadeMs` of the scene's time) and go; the server's clock stands still. */
  const faded = (): Promise<void> => play(C.ui.fadeMs);

  let destroyed = false;

  /** `before` sees the bridge before the first scene is created. */
  async function start(data: Partial<GameData>, before: (bridge: Bridge) => void = () => undefined): Promise<Phaser.Scene> {
    destroyed = false;
    ({ game, bridge, calls, sound } = headlessGame(data));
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

  it('stops the tune when Home opens, the lobby starts it, and Back to Home stops it again', async () => {
    const home = await start({ quizzes: [quiz(1, 3)] });
    expect(sound.stops).toBe(1);
    expect(sound.plays).toBe(0);
    tap(buttonsOf(home, 'Open room')[0]);
    await play(100);
    calls.opens[0].resolve(room('usr_me'));
    await until(() => game.scene.isActive(SCENE.lobby), 'the lobby');
    expect(sound.plays).toBe(1);
    expect(sound.stops).toBe(1);
    tap(buttonsOf(game.scene.getScene(SCENE.lobby), 'Back')[0]);
    await until(() => game.scene.isActive(SCENE.home), 'Home');
    expect(sound.stops).toBe(2);
    expect(sound.plays).toBe(1);
  });

  it('shows a teacher their quizzes and a page of finished games, and Open room reaches the lobby', async () => {
    const finished = Array.from({ length: 6 }, (_, i) => finishedGame(i + 1, i === 0));
    const home = await start({ quizzes: [quiz(1, 3), quiz(2, 1)], finished });
    const shownTexts = texts(home);
    expect(shownTexts).toContain('Quiz 1');
    expect(shownTexts).toContain('3 questions');
    expect(shownTexts).toContain('1 question');
    expect(shownTexts).toContain('Finished 1');
    expect(shownTexts).toContain('Finished 6');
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
    await faded();
    expect(texts(home)).not.toContain('Close the room for everyone?');
    expect(calls.closes).toEqual([]);
    tap(buttonsOf(home, 'Close room')[0]);
    await play(100);
    tap(inBox(home, 'Close room'));
    await play(100);
    expect(calls.closes.map(c => c.roomId)).toEqual(['fgm_open']);
  });

  it('fades the notice out over Home drawn again within its fade: drawn over every live object of its depth until it goes, then destroyed once', async () => {
    const home = await start({ quizzes: [quiz(1)], room: room('usr_me') });
    const said = 'Only the host can close the room.';
    tap(buttonsOf(home, 'Close room')[0]);
    await play(50);
    tap(inBox(home, 'Close room'));
    await play(50);
    calls.closes[0].reject(said);
    await until(() => texts(home).includes(said), 'the refusal');
    await faded();
    const notice = home.children.list.find((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.text === said)!;
    expect(notice.alpha).toBe(1);
    let destroyedTimes = 0;
    notice.on(Phaser.GameObjects.Events.DESTROY, () => destroyedTimes++);
    const fades = (home as unknown as { fades: Fades }).fades;
    /** Nothing that stays is drawn after `o` at its depth: the display list as the renderer sorts it. */
    const drawnOver = (o: Phaser.GameObjects.GameObject & { depth: number }): boolean => {
      home.children.queueDepthSort();
      home.children.depthSort();
      const list = home.children.list as (Phaser.GameObjects.GameObject & { depth: number })[];
      return list.slice(list.indexOf(o) + 1).every(x => x.depth > o.depth || fades.leaving(x));
    };
    // asked again, and Yes: the message is cleared and Home drawn again a tick later, so the notice starts to leave
    tap(buttonsOf(home, 'Close room')[0]);
    await play(50);
    tap(inBox(home, 'Close room'));
    await play(32);
    expect(fades.leaving(notice)).toBeTrue();
    // Home drawn again within the fade: a new backdrop at the notice's depth
    bridge.set({ finished: [finishedGame(1)] });
    expect(drawnOver(notice)).withContext('right after the redraw').toBeTrue();
    for (let t = 32; t < C.ui.fadeMs - 32; t += 32) {
      await play(32);
      expect(notice.scene).withContext(`${t} ms`).toBeDefined();
      expect(notice.alpha).toBeGreaterThan(0);
      expect(notice.alpha).toBeLessThan(1);
      expect(drawnOver(notice)).withContext(`${t} ms`).toBeTrue();
      if (t === 64) bridge.set({ finished: [finishedGame(2)] });
    }
    await faded();
    expect(notice.scene).toBeUndefined();
    expect(destroyedTimes).toBe(1);
    expect(texts(home)).not.toContain(said);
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

  it('dips a held Join and puts it back when the press is released elsewhere or leaves it; a plain press still joins', async () => {
    const home = await start({ teaches: false, room: room('usr_teacher', 'LOBBY') });
    await play(8);
    const join = buttonsOf(home, 'Join')[0];
    const text = join.list.find((c): c is Phaser.GameObjects.Text => c instanceof Phaser.GameObjects.Text)!;
    const hit = { ...join.input!.hitArea };
    const size = [join.width, join.height];
    const dip = C.ui.button.press.dip;
    expect(text.y).toBe(0);
    mouse(game, 'down', join.x, join.y);
    expect(text.y).toBe(dip);
    mouse(game, 'up', 5, 5);
    expect(text.y).withContext('released elsewhere').toBe(0);
    mouse(game, 'down', join.x, join.y);
    expect(text.y).toBe(dip);
    mouseMove(game, 5, 5, true);
    expect(text.y).withContext('the pointer left').toBe(0);
    mouse(game, 'up', 5, 5);
    await play(8);
    expect(game.scene.isActive(SCENE.lobby)).toBeFalse();
    expect([join.width, join.height, { ...join.input!.hitArea }]).toEqual([...size, hit]);
    mouse(game, 'down', join.x, join.y);
    mouse(game, 'up', join.x, join.y);
    await until(() => game.scene.isActive(SCENE.lobby), 'the lobby');
  });

  it('fires a Join pressed by one pointer on that pointer\'s release over it, whatever another pointer did meanwhile, and leaves no look stuck (the look is paint only)', async () => {
    const home = await start({ teaches: false, room: room('usr_teacher', 'LOBBY') });
    await play(8);
    const join = buttonsOf(home, 'Join')[0];
    const text = join.list.find((c): c is Phaser.GameObjects.Text => c instanceof Phaser.GameObjects.Text)!;
    const dip = C.ui.button.press.dip;
    const finger = { id: 1 } as Phaser.Input.Pointer;
    const mouseP = { id: 0 } as Phaser.Input.Pointer;
    join.emit('pointerdown', finger);
    expect(text.y).toBe(dip);
    // another pointer's release elsewhere changes the action's state not at all: the finger's release over the button fires
    home.input.emit(Phaser.Input.Events.POINTER_UP, mouseP, []);
    join.emit('pointerup', finger);
    expect(text.y).withContext('every pointer is up').toBe(0);
    await until(() => game.scene.isActive(SCENE.lobby), 'the lobby');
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

  const ONE = { page: 1, hasNext: false, busy: false, failed: false };
  const MORE: FinishedList = { hasMore: true, busy: false, failed: false, epoch: 0 };
  const games = (n: number, from = 1) => Array.from({ length: n }, (_, i) => finishedGame(from + i));

  /** Where the finished list shows with no room open: its view (x, y, w, h) and the first Ranking button's centre. */
  const LIST = { x: 840, y: 210, w: 700, h: 480 };
  const RANKING = { x: 1440, y: 210 + 36 };
  const OVER = { x: 1000, y: 400 };
  const view = (home: Phaser.Scene): { max: number; thumb: unknown; list: Phaser.GameObjects.Container } => (home as unknown as { view: { max: number; thumb: unknown; list: Phaser.GameObjects.Container } }).view;
  const scrolled = (home: Phaser.Scene): number => (home as unknown as { scroll: number }).scroll;
  /** Whether the list's text `line` is wholly inside the view (its middle between the view's top and bottom). */
  const inView = (home: Phaser.Scene, line: string): boolean => {
    const v = view(home);
    const t = v.list.list.find(o => (o as Phaser.GameObjects.Text).text === line) as Phaser.GameObjects.Text | undefined;
    if (!t) return false;
    const mid = v.list.y + t.y;
    return mid - t.height / 2 >= LIST.y && mid + t.height / 2 <= LIST.y + LIST.h;
  };

  describe('the quizzes\' icon pager', () => {
    it('shows no page text, no Previous or Next caption, and two icon buttons that fire the intents', async () => {
      const pressed: string[] = [];
      const home = await start({
        quizzes: Array.from({ length: 6 }, (_, i) => quiz(i + 1)), quizzesPage: { ...ONE, hasNext: true },
        finished: games(3), finishedList: MORE,
      }, b => b.onIntent('quizPage', move => pressed.push(move)));
      expect(texts(home).some(t => /page/i.test(t))).toBeFalse();
      expect(buttonsOf(home, 'Previous').length).toBe(0);
      expect(buttonsOf(home, 'Next').length).toBe(0);
      expect(buttonsOf(home, 'Open room').length).toBe(6);
      const [left] = iconButtonsOf(home, 'left');
      const [right] = iconButtonsOf(home, 'right');
      expect(iconButtonsOf(home, 'left').length).toBe(1);
      expect(iconButtonsOf(home, 'right').length).toBe(1);
      // Previous is off on page 1: it takes no hit and a press sent to it does nothing
      expect(left.input).toBeNull();
      tap(left);
      expect(pressed).toEqual([]);
      expect(right.input?.enabled).toBeTrue();
      expect(right.width).toBeGreaterThanOrEqual(40);
      // on the heading line, Previous left of Next
      expect(left.y).toBe(right.y);
      expect(left.x).toBeLessThan(right.x);
      tap(right);
      expect(pressed).toEqual(['next']);
    });

    it('turns Next off with no next page and fires Previous on a later page', async () => {
      const pressed: string[] = [];
      const home = await start({ quizzes: [quiz(7)], quizzesPage: { ...ONE, page: 2 } }, b => b.onIntent('quizPage', move => pressed.push(move)));
      expect(iconButtonsOf(home, 'right')[0].input).toBeNull();
      tap(iconButtonsOf(home, 'right')[0]);
      expect(pressed).toEqual([]);
      tap(iconButtonsOf(home, 'left')[0]);
      expect(pressed).toEqual(['previous']);
    });

    it('turns both off while the host reads the column, and says so when a press failed', async () => {
      const pressed: string[] = [];
      const busy = await start({ quizzes: [quiz(1)], quizzesPage: { ...ONE, page: 2, hasNext: true, busy: true } }, b => b.onIntent('quizPage', move => pressed.push(move)));
      tap(iconButtonsOf(busy, 'left')[0]);
      tap(iconButtonsOf(busy, 'right')[0]);
      expect(pressed).toEqual([]);
      expect(iconButtonsOf(busy, 'left')[0].input).toBeNull();
      expect(iconButtonsOf(busy, 'right')[0].input).toBeNull();
      bridge.set({ quizzesPage: { ...ONE, hasNext: true, failed: true } });
      await play(50);
      expect(texts(busy)).toContain('Could not load that page');
      tap(iconButtonsOf(busy, 'right')[0]);
      expect(pressed).toEqual(['next']);
    });

    it('shows no icons while the column has one page, and no page text on an empty later page', async () => {
      const home = await start({ quizzes: [quiz(1), quiz(2)] });
      expect(iconButtonsOf(home, 'left').length + iconButtonsOf(home, 'right').length).toBe(0);
      bridge.set({ quizzes: [], quizzesPage: { ...ONE, page: 2 } });
      await play(50);
      expect(texts(home).some(t => /page/i.test(t))).toBeFalse();
      expect(iconButtonsOf(home, 'left').length).toBe(1);
    });

    it('shows the page the host writes, and keeps no page of its own', async () => {
      const home = await start({ quizzes: Array.from({ length: 6 }, (_, i) => quiz(i + 1)), quizzesPage: { ...ONE, hasNext: true } }, b => {
        b.onIntent('quizPage', () => b.set({ quizzes: [quiz(7), quiz(8)], quizzesPage: { ...ONE, page: 2 } }));
      });
      tap(iconButtonsOf(home, 'right')[0]);
      await play(50);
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
  });

  describe('the finished games list', () => {
    it('is one list with no Previous or Next and no page text, clipped to its panel, with a thumb when the rows overflow', async () => {
      const home = await start({ finished: games(12), finishedList: MORE });
      expect(texts(home).some(t => /page/i.test(t))).toBeFalse();
      expect(buttonsOf(home, 'Previous').length + buttonsOf(home, 'Next').length).toBe(0);
      expect(buttonsOf(home, 'Ranking').length).toBe(12);
      expect(texts(home)).toContain('Finished 12');
      expect(view(home).list.mask).not.toBeNull();
      expect(view(home).max).toBe(12 * 80 - 8 - 480);
      expect(view(home).thumb).not.toBeNull();
    });

    it('needs no scrolling and shows no thumb when the rows fit', async () => {
      const home = await start({ finished: games(3) });
      expect(view(home).thumb).toBeNull();
      expect(view(home).max).toBe(0);
    });

    it('says so when there is no finished game', async () => {
      const home = await start({});
      expect(texts(home)).toContain('No finished game yet.');
    });

    it('scrolls by the wheel only over the list, clamped at both ends', async () => {
      const home = await start({ finished: games(12), finishedList: MORE });
      wheel(game, 300, 400, 100); // over the quizzes column
      wheel(game, OVER.x, LIST.y - 30, 100); // over the heading
      expect(scrolled(home)).toBe(0);
      wheel(game, OVER.x, OVER.y, 100);
      expect(scrolled(home)).toBe(100);
      expect(view(home).list.y).toBe(-100);
      wheel(game, OVER.x, OVER.y, -500);
      expect(scrolled(home)).toBe(0);
      wheel(game, OVER.x, OVER.y, 5000);
      expect(scrolled(home)).toBe(view(home).max);
    });

    it('asks for more once, near the end, and not again while the host reads', async () => {
      let asked = 0;
      const home = await start({ finished: games(12), finishedList: MORE }, b => b.onIntent('finishedMore', () => { asked++; }));
      wheel(game, OVER.x, OVER.y, 300);
      await play(50);
      expect(asked).toBe(0); // a screen and more from the end
      wheel(game, OVER.x, OVER.y, 100);
      wheel(game, OVER.x, OVER.y, 10); // before the first ask was heard
      await play(50);
      expect(asked).toBe(1);
      bridge.set({ finishedList: { ...MORE, busy: true } });
      await play(50);
      expect(texts(home)).toContain('Loading…');
      wheel(game, OVER.x, OVER.y, 100);
      await play(50);
      expect(asked).toBe(1);
      // the rows came: the view keeps its place, the line goes, and the list is no longer near its end
      bridge.set({ finished: games(24), finishedList: MORE });
      await play(50);
      expect(texts(home)).not.toContain('Loading…');
      expect(scrolled(home)).toBe(520);
      expect(view(home).list.y).toBe(-520);
      wheel(game, OVER.x, OVER.y, 10);
      await play(50);
      expect(asked).toBe(1);
    });

    it('scrolls to the closing line when the view is at the end, asks nothing more after a failure, and a further wheel asks once', async () => {
      let asked = 0;
      const home = await start({ finished: games(12), finishedList: MORE }, b => b.onIntent('finishedMore', () => { asked++; }));
      wheel(game, OVER.x, OVER.y, 5000);
      await play(50);
      expect(asked).toBe(1);
      bridge.set({ finishedList: { ...MORE, busy: true } });
      await play(50);
      expect(texts(home)).toContain('Loading…');
      expect(inView(home, 'Loading…')).toBeTrue();
      expect(scrolled(home)).toBe(view(home).max);
      bridge.set({ finishedList: { ...MORE, failed: true } });
      await play(50);
      expect(inView(home, 'Could not load more.')).toBeTrue();
      expect(asked).toBe(1); // moving the scroll in code asked nothing
      wheel(game, OVER.x, OVER.y, 40);
      await play(50);
      expect(asked).toBe(2);
    });

    it('does not move the scroll of a teacher reading higher up when the closing line appears', async () => {
      const home = await start({ finished: games(12), finishedList: MORE });
      wheel(game, OVER.x, OVER.y, 200);
      await play(50);
      bridge.set({ finishedList: { ...MORE, busy: true } });
      await play(50);
      expect(texts(home)).toContain('Loading…');
      expect(scrolled(home)).toBe(200);
      expect(inView(home, 'Loading…')).toBeFalse();
    });

    it('asks for no more when there are no more, and tries again after a failure on a further scroll down', async () => {
      let asked = 0;
      const home = await start({ finished: games(12) }, b => b.onIntent('finishedMore', () => { asked++; }));
      wheel(game, OVER.x, OVER.y, 5000);
      await play(50);
      expect(asked).toBe(0);
      bridge.set({ finishedList: { ...MORE, failed: true } });
      await play(50);
      expect(texts(home)).toContain('Could not load more.');
      expect(asked).toBe(0); // a redraw asks nothing: only a scroll does
      wheel(game, OVER.x, OVER.y, 40);
      await play(50);
      expect(asked).toBe(1);
      wheel(game, OVER.x, OVER.y, -40); // up is not a try
      await play(50);
      expect(asked).toBe(1);
    });

    it('scrolls by a drag and does not fire the Ranking button the drag began on, but fires one that was only pressed', async () => {
      const home = await start({ finished: games(12), finishedList: MORE });
      mouse(game, 'down', RANKING.x, RANKING.y);
      mouseMove(game, RANKING.x, RANKING.y - 5, true);
      mouse(game, 'up', RANKING.x, RANKING.y - 5);
      await play(50);
      expect(scrolled(home)).toBe(0); // under the threshold
      expect(calls.rankings.map(r => r.roomId)).toEqual(['fgm_1']);
      calls.rankings[0].reject('Not now.');
      await play(50);

      mouse(game, 'down', RANKING.x, RANKING.y + 100);
      mouseMove(game, RANKING.x, RANKING.y + 70, true);
      mouseMove(game, RANKING.x, RANKING.y + 40, true);
      expect(scrolled(home)).toBe(60);
      mouse(game, 'up', RANKING.x, RANKING.y + 40);
      await play(50);
      expect(scrolled(home)).toBe(60);
      expect(calls.rankings.length).toBe(1);

      // a drag that began on a Ranking button
      mouse(game, 'down', RANKING.x, RANKING.y - 60 + 80 * 1 + 0); // row 1's button, now at y 266 - 60
      mouseMove(game, RANKING.x, RANKING.y - 60 + 80 - 30, true);
      mouse(game, 'up', RANKING.x, RANKING.y - 60 + 80 - 30);
      await play(50);
      expect(scrolled(home)).toBe(90);
      expect(calls.rankings.length).toBe(1);
    });

    it('puts a Ranking button back to rest the moment its press becomes a drag, and shows it pressed before', async () => {
      const home = await start({ finished: games(12), finishedList: MORE });
      const ranking = buttonsOf(home, 'Ranking')[0];
      const text = ranking.list.find((c): c is Phaser.GameObjects.Text => c instanceof Phaser.GameObjects.Text)!;
      const dip = C.ui.button.press.dip;
      mouse(game, 'down', RANKING.x, RANKING.y);
      expect(text.y).withContext('held').toBe(dip);
      mouseMove(game, RANKING.x, RANKING.y - 5, true);
      expect(text.y).withContext('under the drag threshold').toBe(dip);
      mouseMove(game, RANKING.x, RANKING.y - 15, true); // past dragPx, still inside the button
      expect(scrolled(home)).toBeGreaterThan(0);
      expect(text.y).withContext('a drag').toBe(0);
      mouse(game, 'up', RANKING.x, RANKING.y - 15);
      await play(50);
      expect(text.y).toBe(0);
      expect(calls.rankings.length).toBe(0);
    });

    it('fires a Ranking button on a plain press in the view, and takes no press on one scrolled out of it', async () => {
      const home = await start({ finished: games(12), finishedList: MORE });
      // row 0's button, scrolled up under the heading: wholly out of the view
      wheel(game, OVER.x, OVER.y, 100);
      mouse(game, 'down', RANKING.x, RANKING.y - 100);
      mouse(game, 'up', RANKING.x, RANKING.y - 100);
      await play(50);
      expect(calls.rankings).toEqual([]);
      // a button the view cuts: the press on its cut half is refused, the press on its visible half is not
      wheel(game, OVER.x, OVER.y, -40); // scroll 60: row 0's button spans y 160 to 212, the view starts at 210
      expect(scrolled(home)).toBe(60);
      mouse(game, 'down', RANKING.x, 190);
      mouse(game, 'up', RANKING.x, 190);
      await play(50);
      expect(calls.rankings).toEqual([]);
      mouse(game, 'down', RANKING.x, 211);
      mouse(game, 'up', RANKING.x, 211);
      await play(50);
      expect(calls.rankings.map(r => r.roomId)).toEqual(['fgm_1']);
      // sent to a button with no pointer (a tap by hand), one out of the view does nothing either
      calls.rankings[0].reject('Not now.');
      await play(50);
      wheel(game, OVER.x, OVER.y, 300);
      tap(buttonsOf(home, 'Ranking')[0]);
      await play(50);
      expect(calls.rankings.length).toBe(1);
      tap(buttonsOf(home, 'Ranking')[6]);
      await play(50);
      expect(calls.rankings.map(r => r.roomId)).toEqual(['fgm_1', 'fgm_7']);
    });

    it('goes back to the top for new rows and for a new visit, and keeps its place when rows are added', async () => {
      const home = await start({ finished: games(12), finishedList: MORE });
      wheel(game, OVER.x, OVER.y, 200);
      bridge.set({ finished: games(24), finishedList: MORE });
      await play(50);
      expect(scrolled(home)).toBe(200);
      bridge.set({ finished: games(12), finishedList: { ...MORE, epoch: 1 } });
      await play(50);
      expect(scrolled(home)).toBe(0);
      expect(view(home).list.y).toBeCloseTo(0);
      wheel(game, OVER.x, OVER.y, 200);
      game.scene.start(SCENE.home);
      await play(100);
      expect(scrolled(game.scene.getScene(SCENE.home))).toBe(0);
    });

    it('follows the columns when a room is open: the view moves down with them', async () => {
      const home = await start({ finished: games(12), finishedList: MORE, room: room('usr_other') });
      const top = 250 + 70;
      wheel(game, OVER.x, 300, 100); // where the list is with no room: now over the heading
      expect(scrolled(home)).toBe(0);
      wheel(game, OVER.x, top + 100, 100);
      expect(scrolled(home)).toBe(100);
      mouse(game, 'down', RANKING.x, top + 36 + 80 - 100 + 0);
      mouse(game, 'up', RANKING.x, top + 36 + 80 - 100 + 0);
      await play(50);
      expect(calls.rankings.map(r => r.roomId)).toEqual(['fgm_2']);
    });

    it('takes its listeners off the scene\'s input when the scene stops, and has one set when it starts again', async () => {
      const home = await start({ finished: games(12), finishedList: MORE });
      const events = [Phaser.Input.Events.POINTER_DOWN, Phaser.Input.Events.POINTER_MOVE, Phaser.Input.Events.POINTER_UP, Phaser.Input.Events.POINTER_WHEEL];
      const counts = (): number[] => events.map(e => home.input.listenerCount(e));
      expect(counts()).toEqual([1, 1, 1, 1]);
      game.scene.start(SCENE.home);
      await play(100);
      expect(counts()).toEqual([1, 1, 1, 1]);
      game.scene.stop(SCENE.home);
      await play(100);
      expect(counts()).toEqual([0, 0, 0, 0]);
    });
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

  it('asks the host for the room and the first pages again when Home is created after the first time, not on the first', async () => {
    let asked = 0;
    let finished = 0;
    await start({ teaches: false, room: room('usr_teacher') }, b => {
      b.onIntent('refreshRoom', () => { asked++; });
      b.onIntent('refreshHome', () => { finished++; });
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
