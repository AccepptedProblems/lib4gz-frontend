import Phaser from 'phaser';
import { GameData } from '../bridge';
import { C } from '../constants';
import { joined, question, roster, rosterRow, swim } from '../engine/fakes';
import { NET } from '../engine/numbers';
import { slotPoint } from '../engine/swim';
import { BrowserMessage, CLOSE } from '../engine/wire';
import { FISH_IDS, fishName } from '../look/fish';
import { LAYER } from '../look/layers';
import { quiz, room } from '../testing/fakes';
import { brokenNotice, buttonsOf, HeadlessGame, headlessGame, iconButtonsOf, mouse, pressReload, shown, tap, texts } from '../testing/scene';
import { SpecClock } from '../testing/spec-clock';
import { SCENE } from './keys';
import { takeDrawingErrors } from './guard';
import { LobbyScene } from './lobby';
import { RoundScene } from './round';

const L = C.lobby;

/**
 * The lobby on headless Phaser, its visit on the engine's fake network and fake clock: no real socket, no real
 * time. `h.live.time` drives the connection; the spec clock drives the game's frames.
 */
describe('tangerine fisher lobby', () => {
  let h: HeadlessGame;
  let destroyed = false;
  const clock = new SpecClock();
  const { until, play } = clock;
  /** Lets what just left the screen finish its fade (`C.ui.fadeMs` of the scene's time) and go; the server's clock stands still. */
  const faded = (): Promise<void> => play(C.ui.fadeMs);

  const lobby = (): LobbyScene => h.game.scene.getScene(SCENE.lobby) as LobbyScene;
  const active = (key: string): boolean => h.game.scene.isActive(key);
  const sent = (t: BrowserMessage['t'], socket = h.live.net.last): BrowserMessage[] => socket.sent.filter(m => m.t === t);
  const sees = (text: string): boolean => texts(lobby()).some(t => t.includes(text));

  async function start(data: Partial<GameData>, width?: number): Promise<void> {
    destroyed = false;
    h = headlessGame(data, width);
    await clock.take(h.game);
    await until(() => active(SCENE.home), 'Home');
  }

  /** Moves the network's clock on, then lets the game draw what came of it. */
  async function advance(ms: number): Promise<void> {
    await h.live.time.advance(ms);
    await play(48);
  }

  /** A teacher opens a room on a quiz and reaches the lobby; the token is given and the socket asked for. */
  async function teacherOpens(): Promise<void> {
    await start({ quizzes: [quiz(1)] });
    tap(buttonsOf(h.game.scene.getScene(SCENE.home), 'Open room')[0]);
    await play(48);
    h.calls.opens[0].resolve(room('usr_me'));
    await until(() => active(SCENE.lobby), 'the lobby');
    await advance(0);
  }

  /** A student joins the open room from Home. */
  async function studentJoins(state: 'LOBBY' | 'RUNNING' = 'LOBBY', width?: number): Promise<void> {
    await start({ teaches: false, room: room('usr_teacher', state) }, width);
    tap(buttonsOf(h.game.scene.getScene(SCENE.home), 'Join')[0]);
    await until(() => active(SCENE.lobby), 'the lobby');
    await advance(0);
  }

  /** The socket opens and the server lets the person in. */
  async function joinedAs(message: ReturnType<typeof joined>): Promise<void> {
    h.live.net.last.open();
    h.live.net.last.say(message);
    await play(48);
  }

  async function say(message: object): Promise<void> {
    h.live.net.last.say(message);
    await play(48);
  }

  /** The picker's card of fish `id`, in the order the picker shows them. */
  function card(id: string): Phaser.GameObjects.Container {
    const cards = shown(lobby()).filter((o): o is Phaser.GameObjects.Container =>
      o instanceof Phaser.GameObjects.Container && !!o.input && o.width === L.picker.card && o.height === L.picker.card);
    expect(cards.length).toBe(FISH_IDS.length);
    return cards[FISH_IDS.indexOf(id)];
  }

  /** Where the scene shows the fish of `id`, in stage units. */
  function fishAt(id: string): { x: number; y: number } {
    const fish = lobby().view!.fishOf(id)!;
    return { x: fish.object.x, y: fish.object.y };
  }

  afterEach(async () => {
    if (!destroyed) await clock.destroy(h.game);
    expect(h.live.net.violations).toEqual([]);
  });

  it('takes a teacher from Open room through waking up, the class joining and Watch or Play, to a started game on the same visit', async () => {
    await teacherOpens();
    expect(sees('Connecting…')).toBeTrue();
    expect(h.live.net.sockets.length).toBe(1);
    await advance(NET.wakeHintMs - 1);
    expect(sees('Waking up')).toBeFalse();
    await advance(1);
    expect(sees('Waking up…')).toBeTrue();
    expect(sees('The first game after a quiet spell can take about 20 seconds.')).toBeTrue();
    h.live.net.last.open();
    await play(48);
    expect(sees('Signing in…')).toBeTrue();
    expect(sent('auth')).toEqual([{ t: 'auth', token: 'tok', choose: true }]);

    h.live.net.last.say(joined('usr_me', {}, { host: 'usr_me', hostPlays: false }));
    await say(roster());
    const visit = lobby().visit!;
    expect(sees('0 of 30 in')).toBeTrue();
    expect(sees('You are watching')).toBeTrue();
    expect(sees('Start needs a player in the room.')).toBeTrue();
    expect(buttonsOf(lobby(), 'Start')[0].input?.enabled).toBeFalse();
    expect(buttonsOf(lobby(), 'Close room').length).toBe(1);
    expect(sees('Pick your fish')).toBeFalse(); // a host who watches has no fish and no picker

    await say(roster(rosterRow('usr_ana', 0, 'koi'), rosterRow('usr_bo', 1, 'puffer', false)));
    expect(sees('2 of 30 in  ·  1 away')).toBeTrue();
    expect(sees('ana,  bo')).toBeTrue();
    expect(fishAt('usr_ana')).toEqual(slotPoint(0));
    expect(lobby().view!.fishOf('usr_bo')!.object.alpha).toBe(L.awayAlpha);
    expect(lobby().view!.fishOf('usr_me')).toBeUndefined();
    expect(buttonsOf(lobby(), 'Start')[0].input?.enabled).toBeTrue();

    tap(buttonsOf(lobby(), 'Play instead')[0]);
    await advance(0);
    expect(sent('mode')).toEqual([{ t: 'mode', plays: true }]);
    expect(sees('You are watching')).toBeTrue(); // the state, not the tap
    expect(buttonsOf(lobby(), 'Switching…').length).toBe(1);
    await say(roster(rosterRow('usr_ana', 0, 'koi'), rosterRow('usr_bo', 1, 'puffer', false), rosterRow('usr_me', 2)));
    expect(sees('You are playing')).toBeTrue();
    expect(buttonsOf(lobby(), 'Switching…').length).toBe(1); // the server has answered, the button holds
    await play(L.modeHoldMs);
    expect(buttonsOf(lobby(), 'Watch instead').length).toBe(1);
    expect(lobby().view!.fishOf('usr_me')).toBeDefined();
    expect(sees('Your fish: Tangerine')).toBeTrue();

    tap(buttonsOf(lobby(), 'Start')[0]);
    await advance(0);
    expect(sent('start').length).toBe(1);
    // Start lands in the countdown: the break with `first`, then each fish's swim as it stands, and then question 1
    const end = visit.live.serverNow() + 3800;
    await say({ t: 'break', until: end, rainbow: null, slimed: [], first: true });
    await say(swim('usr_ana', slotPoint(0), slotPoint(0), 1_000_000));
    await until(() => active(SCENE.round), 'the round');
    const round = h.game.scene.getScene(SCENE.round) as RoundScene;
    expect(round.visit).toBe(visit);
    expect(h.live.visits.current).toBe(visit);
    expect(texts(round)).toContain('3');
    expect(texts(round).some(t => t.startsWith('Next question in'))).toBeFalse();
    await advance(end - visit.live.serverNow() - 500);
    expect(texts(round)).toContain("Let's go!");
    await say(question(1, { opensAt: end + 5000 }));
    expect(h.live.net.sockets.length).toBe(1);
    expect(h.live.net.last.clientClosed).toBeNull();
    expect(texts(round)).toContain('Question 1 of 5');
    await faded();
    expect(texts(round)).not.toContain("Let's go!");
  });

  it('keeps a press on Start through a redraw: a player joining while it is held does not lose the tap', async () => {
    await teacherOpens();
    await joinedAs(joined('usr_me', {}, { host: 'usr_me', hostPlays: false }));
    await say(roster(rosterRow('usr_ana', 0, 'koi')));
    const startAt = (): [number, number] => {
      const b = buttonsOf(lobby(), 'Start')[0].getBounds();
      return [b.centerX, b.centerY];
    };

    // Down in the sea, a player joins (every widget drawn again), up on Start: no tap
    mouse(h.game, 'down', 800, 120);
    await say(roster(rosterRow('usr_ana', 0, 'koi'), rosterRow('usr_bo', 1, 'puffer')));
    mouse(h.game, 'up', ...startAt());
    await advance(0);
    expect(sent('start')).toEqual([]);

    // Down on Start, another joins, up on the new Start: the game starts
    const before = buttonsOf(lobby(), 'Start')[0];
    mouse(h.game, 'down', ...startAt());
    expect(lobby().input.hitTestPointer(h.game.input.activePointer)).toContain(before); // the press itself landed on Start
    await say(roster(rosterRow('usr_ana', 0, 'koi'), rosterRow('usr_bo', 1, 'puffer'), rosterRow('usr_cy', 2, 'clown')));
    expect(buttonsOf(lobby(), 'Start')[0]).not.toBe(before);
    mouse(h.game, 'up', ...startAt());
    await advance(0);
    expect(sent('start').length).toBe(1);
  });

  it('takes a press on Start in the very frame that drew it again', async () => {
    await teacherOpens();
    await joinedAs(joined('usr_me', {}, { host: 'usr_me', hostPlays: false }));
    await say(roster(rosterRow('usr_ana', 0, 'koi')));
    const old = buttonsOf(lobby(), 'Start')[0];
    h.live.net.last.say(roster(rosterRow('usr_ana', 0, 'koi'), rosterRow('usr_bo', 1, 'puffer')));
    await play(16); // one frame: a player joined, every widget drawn again
    const fresh = buttonsOf(lobby(), 'Start')[0];
    expect(fresh).not.toBe(old);
    const at = fresh.getBounds();
    mouse(h.game, 'down', at.centerX, at.centerY);
    mouse(h.game, 'up', at.centerX, at.centerY);
    await advance(0);
    expect(sent('start').length).toBe(1);
  });

  describe('the mode button holds after a press', () => {
    /** The host watches, a press on Play instead is sent, and the server answers `answerAfter` ms of game time later. */
    async function pressPlay(answerAfter: number): Promise<void> {
      await teacherOpens();
      await joinedAs(joined('usr_me', {}, { host: 'usr_me', hostPlays: false }));
      await say(roster(rosterRow('usr_ana', 0, 'koi')));
      tap(buttonsOf(lobby(), 'Play instead')[0]);
      await advance(0);
      expect(sent('mode')).toEqual([{ t: 'mode', plays: true }]);
      await play(answerAfter);
    }
    const answered = (): object => roster(rosterRow('usr_ana', 0, 'koi'), rosterRow('usr_me', 1));

    it('a second press 40 ms after the first sends no second mode, and the host stays in the new mode', async () => {
      await pressPlay(15);
      h.live.net.last.say(answered());
      await play(25);
      expect(sees('You are playing')).toBeTrue(); // the new mode shows at once, the hold only keeps the button
      const b = buttonsOf(lobby(), 'Switching…');
      expect(b.length).toBe(1);
      expect(b[0].input?.enabled).toBeFalse();
      tap(b[0]);
      await advance(0);
      expect(sent('mode')).withContext('a double click switched twice').toEqual([{ t: 'mode', plays: true }]);
      await play(L.modeHoldMs);
      expect(sees('You are playing')).toBeTrue();
      expect(buttonsOf(lobby(), 'Watch instead').length).toBe(1);
    });

    it('reads Switching… until modeHoldMs after the press, and the new label after', async () => {
      await pressPlay(15);
      h.live.net.last.say(answered());
      await play(L.modeHoldMs - 100);
      expect(buttonsOf(lobby(), 'Switching…').length).toBe(1);
      await play(200);
      expect(buttonsOf(lobby(), 'Switching…').length).toBe(0);
      expect(buttonsOf(lobby(), 'Watch instead').length).toBe(1);
      expect(buttonsOf(lobby(), 'Watch instead')[0].input?.enabled).toBeTrue();
    });

    it('a refusal frees the button at once', async () => {
      await pressPlay(15);
      await say({ t: 'refused', reason: 'Not now.' });
      expect(buttonsOf(lobby(), 'Switching…').length).toBe(0);
      expect(buttonsOf(lobby(), 'Play instead')[0].input?.enabled).toBeTrue();
    });

    it('with no answer the button frees after pendingMs', async () => {
      await pressPlay(L.pendingMs - 200);
      expect(buttonsOf(lobby(), 'Switching…').length).toBe(1);
      await play(400);
      expect(buttonsOf(lobby(), 'Switching…').length).toBe(0);
      expect(buttonsOf(lobby(), 'Play instead').length).toBe(1);
    });
  });

  it('never turns a held Play instead into Watch instead: the mode changed elsewhere while it was held sends nothing', async () => {
    await teacherOpens();
    await joinedAs(joined('usr_me', {}, { host: 'usr_me', hostPlays: false }));
    await say(roster(rosterRow('usr_ana', 0, 'koi')));
    const b = buttonsOf(lobby(), 'Play instead')[0].getBounds();
    mouse(h.game, 'down', b.centerX, b.centerY);
    // the host plays now, switched in another tab: the button under the finger is drawn again as Watch instead
    await say(roster(rosterRow('usr_ana', 0, 'koi'), rosterRow('usr_me', 1)));
    expect(buttonsOf(lobby(), 'Watch instead').length).toBe(1);
    mouse(h.game, 'up', b.centerX, b.centerY);
    await advance(0);
    expect(sent('mode')).withContext('a Play instead press became Watch instead').toEqual([]);
  });

  it('plays the tune when the lobby opens, and the speaker button in its corner switches all sound: its icon follows the switch, clear of every other button', async () => {
    await teacherOpens();
    expect(h.sound.plays).toBe(1);
    await joinedAs(joined('usr_me', {}, { host: 'usr_me', hostPlays: false }));
    expect(iconButtonsOf(lobby(), 'sound-off').length).toBe(0);
    const speaker = iconButtonsOf(lobby(), 'sound-on');
    expect(speaker.length).toBe(1);
    const box = speaker[0].getBounds();
    expect(box.width).withContext('tap box width').toBeGreaterThanOrEqual(L.touch);
    expect(box.height).withContext('tap box height').toBeGreaterThanOrEqual(L.touch);
    expect([speaker[0].width, speaker[0].height]).toEqual([box.width, box.height]);
    expect(Phaser.Geom.Rectangle.ContainsRect(new Phaser.Geom.Rectangle(0, 0, C.ui.stage.w, C.ui.stage.h), box)).withContext('on the stage').toBeTrue();
    for (const caption of ['Back', 'Close room', 'Start', 'Play instead']) {
      for (const b of buttonsOf(lobby(), caption)) {
        expect(Phaser.Geom.Intersects.RectangleToRectangle(box, b.getBounds())).withContext(`clear of ${caption}`).toBeFalse();
      }
    }
    for (const t of shown(lobby()).filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text)) {
      expect(Phaser.Geom.Intersects.RectangleToRectangle(box, t.getBounds())).withContext(`clear of "${t.text}"`).toBeFalse();
    }
    tap(speaker[0]);
    await play(8);
    expect(h.sound.enabled).toBeFalse();
    expect(iconButtonsOf(lobby(), 'sound-on').length).toBe(0);
    expect(iconButtonsOf(lobby(), 'sound-off').length).toBe(1);
    tap(iconButtonsOf(lobby(), 'sound-off')[0]);
    await play(8);
    expect(h.sound.enabled).toBeTrue();
    expect(iconButtonsOf(lobby(), 'sound-on').length).toBe(1);
  });

  /** Forgets every sound heard so far: a spec asks what one action made. */
  const quiet = (): void => { h.sound.fxs.length = 0; h.sound.fxOn.length = 0; };

  it('sounds a pick once per fish picked: a tap on another fish picks, a tap on the fish already being chosen or already yours with nothing pending does not, a tap back to yours does; a card makes no press', async () => {
    await studentJoins('LOBBY', 800);
    expect(h.sound.fxs).withContext('Home\'s Join is a button').toEqual(['press']);
    await joinedAs(joined('usr_me', {}, { host: 'usr_teacher', hostPlays: false }));
    await say(roster(rosterRow('usr_me', 0, 'tangerine')));
    quiet();
    tap(card('tangerine'));
    await play(48);
    expect(h.sound.fxs).withContext('my own fish, nothing pending').toEqual([]);
    tap(card('koi'));
    await play(48);
    expect(h.sound.fxs).toEqual(['pick']);
    tap(card('koi'));
    await play(48);
    expect(h.sound.fxs).withContext('koi is being chosen already').toEqual(['pick']);
    tap(card('tangerine'));
    await play(48);
    expect(h.sound.fxs).withContext('back to mine takes the pending choice away').toEqual(['pick', 'pick']);
    expect(sees('choosing')).toBeFalse();
  });

  it('sounds a tap on the lobby\'s water once when the engine took it, and nothing for the shore or a tap on the picker', async () => {
    await studentJoins('LOBBY', 800);
    await joinedAs(joined('usr_me', {}, { host: 'usr_teacher', hostPlays: false }));
    await say(roster(rosterRow('usr_me', 0, 'tangerine')));
    quiet();
    lobby().input.emit(Phaser.Input.Events.POINTER_DOWN, { x: 400, y: 300 }, []);
    await advance(NET.tapGapMs);
    expect(sent('tap').length).toBe(1);
    expect(h.sound.fxs).toEqual(['tap']);
    lobby().input.emit(Phaser.Input.Events.POINTER_DOWN, { x: 100, y: 50 }, []);
    lobby().input.emit(Phaser.Input.Events.POINTER_DOWN, { x: 400, y: 300 }, [card('clown')]);
    await advance(NET.tapGapMs);
    expect(sent('tap').length).toBe(1);
    expect(h.sound.fxs).toEqual(['tap']);
  });

  it('sounds one press for each plain button: Start, Close room and the confirm\'s Keep it open, Back', async () => {
    await teacherOpens();
    await joinedAs(joined('usr_me', {}, { host: 'usr_me', hostPlays: false }));
    await say(roster(rosterRow('usr_ana', 0, 'koi')));
    quiet();
    tap(buttonsOf(lobby(), 'Close room')[0]);
    await play(48);
    expect(h.sound.fxs).toEqual(['press']);
    tap(buttonsOf(lobby(), 'Keep it open')[0]);
    await play(48);
    expect(h.sound.fxs).toEqual(['press', 'press']);
    tap(buttonsOf(lobby(), 'Start')[0]);
    await advance(0);
    expect(sent('start').length).toBe(1);
    expect(h.sound.fxs).toEqual(['press', 'press', 'press']);
    tap(buttonsOf(lobby(), 'Back')[0]);
    await until(() => active(SCENE.home), 'Home');
    expect(h.sound.fxs).withContext('a button that changes the scene still sounds').toEqual(['press', 'press', 'press', 'press']);
  });

  it('sounds the speaker when it switches sound on and when it switches it off, the sound being on or off at the moment of the call: on is heard, off is not', async () => {
    await teacherOpens();
    await joinedAs(joined('usr_me', {}, { host: 'usr_me', hostPlays: false }));
    quiet();
    tap(iconButtonsOf(lobby(), 'sound-on')[0]);
    await play(8);
    expect(h.sound.fxs).toEqual(['press']);
    expect(h.sound.fxOn).withContext('switched off: the call finds the sound off').toEqual([false]);
    tap(iconButtonsOf(lobby(), 'sound-off')[0]);
    await play(8);
    expect(h.sound.fxs).toEqual(['press', 'press']);
    expect(h.sound.fxOn).withContext('switched on: the call finds it on').toEqual([false, true]);
  });

  it('stops the game at the first throw in the lobby: the notice at once, and Start sends nothing', async () => {
    const error = spyOn(console, 'error');
    await teacherOpens();
    await joinedAs(joined('usr_me', {}, { host: 'usr_me', hostPlays: false }));
    await say(roster(rosterRow('usr_ana', 0, 'koi')));
    const start = buttonsOf(lobby(), 'Start')[0].getBounds();
    spyOn(LobbyScene.prototype as unknown as { redraw(): void }, 'redraw').and.throwError('the lobby broke');
    await say(roster(rosterRow('usr_ana', 0, 'koi'), rosterRow('usr_bo', 1, 'betta')));
    expect(brokenNotice()).not.toBeNull();
    mouse(h.game, 'down', start.centerX, start.centerY);
    mouse(h.game, 'up', start.centerX, start.centerY);
    await advance(0);
    expect(sent('start')).toEqual([]);
    pressReload();
    expect(h.device.reloads).toBe(1);
    expect(takeDrawingErrors()).toBe(1);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('takes a student from Join through the picker and a swim to the game the teacher starts', async () => {
    await studentJoins('LOBBY', 800); // a half-size canvas: taps go through the camera
    await joinedAs(joined('usr_me', {}, { host: 'usr_teacher', hostPlays: false }));
    await say(roster(rosterRow('usr_me', 0, 'tangerine')));
    const visit = lobby().visit!;
    expect(sees('Waiting for your teacher to start')).toBeTrue();
    expect(sees('Your fish: Tangerine')).toBeTrue();
    expect(buttonsOf(lobby(), 'Start').length).toBe(0);
    expect(fishAt('usr_me')).toEqual(slotPoint(0));

    // The picker: one look once the choice settles, marked yours only when the roster says so.
    tap(card('koi'));
    await play(48);
    expect(sees('Your fish: Tangerine  ·  choosing Koi…')).toBeTrue();
    await advance(NET.lookSettleMs - 1);
    expect(sent('look')).toEqual([]);
    await advance(1);
    expect(sent('look')).toEqual([{ t: 'look', id: 'koi' }]);
    expect(sees('Your fish: Tangerine  ·  choosing Koi…')).toBeTrue();
    await say(roster(rosterRow('usr_me', 0, 'koi')));
    expect(sees('Your fish: Koi')).toBeTrue();
    expect(sees('choosing')).toBeFalse();
    await advance(NET.recheckMs * 3);
    expect(sent('look').length).toBe(1);

    // The water: one tap in sea units; the fish moves on the server's swim, not before.
    lobby().input.emit(Phaser.Input.Events.POINTER_DOWN, { x: 400, y: 300 }, []);
    await advance(0);
    expect(sent('tap')).toEqual([{ t: 'tap', x: 800, y: 600 }]);
    await advance(500);
    expect(fishAt('usr_me')).toEqual(slotPoint(0));
    const from = slotPoint(0);
    await say(swim('usr_me', from, { x: 800, y: 600 }, visit.live.serverNow()));
    await advance(500);
    const half = fishAt('usr_me');
    expect(half.x).toBeGreaterThan(from.x);
    expect(half.x).toBeLessThan(800);
    await advance(1500);
    expect(fishAt('usr_me')).toEqual({ x: 800, y: 600 });
    expect(sent('tap').length).toBe(1);

    // A tap on the picker is no tap on the water.
    lobby().input.emit(Phaser.Input.Events.POINTER_DOWN, { x: 400, y: 300 }, [card('clown')]);
    await advance(NET.tapGapMs);
    expect(sent('tap').length).toBe(1);

    // Off the centre, through the half-size camera: both axes scale.
    lobby().input.emit(Phaser.Input.Events.POINTER_DOWN, { x: 100, y: 400 }, []);
    await advance(NET.tapGapMs);
    expect(sent('tap')[1]).toEqual({ t: 'tap', x: 200, y: 800 });

    // On the shore, above the waterline: no tap.
    lobby().input.emit(Phaser.Input.Events.POINTER_DOWN, { x: 100, y: 50 }, []);
    await advance(NET.tapGapMs);
    expect(sent('tap').length).toBe(2);

    await say(question(1));
    await until(() => active(SCENE.round), 'the round');
    expect((h.game.scene.getScene(SCENE.round) as RoundScene).visit).toBe(visit);
    expect(h.live.net.sockets.length).toBe(1);
  });

  it('puts a ring where a tap on the water was taken, none for a tap the engine drops, on the shore or on the picker, and leaves nothing when the game goes', async () => {
    await teacherOpens();
    const water = (x: number, y: number, over: unknown[] = []): void => { lobby().input.emit(Phaser.Input.Events.POINTER_DOWN, { x, y }, over); };
    // not in the room yet: the engine drops the tap, so no ring
    water(400, 300);
    await play(2);
    expect(sent('tap')).toEqual([]);
    expect(lobby().ripples!.rings).toEqual([]);
    h.live.net.last.open();
    h.live.net.last.say(joined('usr_me', {}, { host: 'usr_me', hostPlays: false }));
    await say(roster(rosterRow('usr_me', 0, 'koi')));
    water(400, 300);
    await play(1);
    expect(sent('tap').length).toBe(1);
    expect(lobby().ripples!.rings).toEqual([{ x: 400, y: 300, radius: C.round.ripple.from, alpha: C.round.ripple.alpha }]);
    const g = lobby().children.list.filter(o => o instanceof Phaser.GameObjects.Graphics && o.depth === LAYER.ripple);
    expect(g.length).toBe(1);
    // the ring ends on its own
    await play(C.round.rippleMs + 100);
    expect(lobby().ripples!.rings).toEqual([]);
    // the shore and the picker take no tap: no ring
    await advance(NET.tapGapMs);
    water(100, 50);
    water(400, 300, [card('clown')]);
    await play(2);
    expect(lobby().ripples!.rings).toEqual([]);
    // several at once
    for (const x of [100, 200, 300]) {
      await h.live.time.advance(NET.tapGapMs);
      water(x, 400);
      await play(2);
    }
    expect(lobby().ripples!.rings.map(r => r.x)).toEqual([100, 200, 300]);
    const scene = lobby();
    await clock.destroy(h.game);
    destroyed = true;
    expect(scene.ripples).toBeNull();
  });

  it('shows a refused Start\'s reason as a toast, once, and keeps a pending fish that is not its own', async () => {
    await teacherOpens();
    await joinedAs(joined('usr_me', {}, { host: 'usr_me', hostPlays: true }));
    await say(roster(rosterRow('usr_me', 0)));
    tap(buttonsOf(lobby(), 'Start')[0]);
    await advance(0);
    tap(card('koi'));
    await play(48);
    await say({ t: 'refused', reason: 'The quiz has no questions.' });
    expect(sees('choosing Koi…')).toBeTrue();
    expect(texts(lobby()).filter(t => t === 'The quiz has no questions.').length).toBe(1);
    await play(L.toast.ms + 100);
    await faded();
    expect(sees('The quiz has no questions.')).toBeFalse();
    await say(roster(rosterRow('usr_me', 0, 'clown')));
    expect(sees('The quiz has no questions.')).toBeFalse();
    expect(active(SCENE.lobby)).toBeTrue();
  });

  it('clears a pending fish at once when the refusal is the look\'s own', async () => {
    await studentJoins();
    await joinedAs(joined('usr_me', {}, { host: 'usr_teacher' }));
    await say(roster(rosterRow('usr_me', 0)));
    tap(card('koi'));
    await advance(NET.lookSettleMs);
    expect(sent('look')).toEqual([{ t: 'look', id: 'koi' }]);
    expect(lobby().choosing?.id).toBe('koi');
    await say({ t: 'refused', reason: 'That fish is not in this room.' });
    expect(sees('That fish is not in this room.')).toBeTrue();
    expect(lobby().choosing).toBeNull();
    expect(sees('choosing Koi…')).toBeFalse();
  });

  it('asks once before Close room, and a room closed in the lobby lands everyone on Home with "The room was closed."', async () => {
    await teacherOpens();
    await joinedAs(joined('usr_me', {}, { host: 'usr_me', hostPlays: false }));
    await say(roster(rosterRow('usr_ana', 0)));
    const ask = (): Phaser.GameObjects.Container => buttonsOf(lobby(), 'Close room').find(b => !lobby().confirm?.objects.includes(b))!;
    const inBox = (caption: string): Phaser.GameObjects.Container =>
      buttonsOf(lobby(), caption).find(b => lobby().confirm!.objects.includes(b))!;
    tap(ask());
    await play(48);
    expect(sees('Close the room for everyone?')).toBeTrue();
    tap(inBox('Keep it open'));
    await play(48);
    expect(lobby().confirm).toBeNull();
    await advance(0);
    expect(sent('end')).toEqual([]);
    tap(ask());
    await play(48);
    tap(inBox('Close room'));
    await play(48);
    await advance(0);
    expect(sent('end').length).toBe(1);

    // the server closes the room's connections; the course has no room any more
    h.bridge.set({ room: room('usr_me') });
    h.bridge.onIntent('refreshRoom', () => h.bridge.set({ room: null }));
    h.live.net.last.drop(CLOSE.roomClosed);
    await advance(0);
    await until(() => active(SCENE.home), 'Home');
    expect(texts(h.game.scene.getScene(SCENE.home))).toContain('The room was closed.');
    expect(h.live.visits.current?.isClosed ?? true).toBeTrue();
  });

  describe('each final state says what happened and offers what helps', () => {
    it('unreachable: Try again starts a new wake window on the same visit', async () => {
      await studentJoins();
      await advance(NET.wakeWindowMs);
      expect(sees('The game server did not answer.')).toBeTrue();
      expect(sees('Check your connection and try again.')).toBeTrue();
      expect(buttonsOf(lobby(), 'Back').length).toBe(1);
      const visit = lobby().visit;
      tap(buttonsOf(lobby(), 'Try again')[0]);
      await advance(0);
      expect(sees('Connecting…')).toBeTrue();
      expect(lobby().visit).toBe(visit);
      expect(h.live.net.sockets.length).toBe(2);
    });

    it('other-tab: Play here takes the room back with a new visit', async () => {
      await studentJoins();
      await joinedAs(joined('usr_me'));
      h.live.net.last.drop(CLOSE.takenOver);
      await play(48);
      expect(sees('You are playing in another tab.')).toBeTrue();
      const first = lobby().visit!;
      tap(buttonsOf(lobby(), 'Play here')[0]);
      await play(48);
      await advance(0);
      expect(first.isClosed).toBeTrue();
      expect(lobby().visit).not.toBe(first);
      expect(h.live.net.sockets.length).toBe(2);
      expect(sees('Connecting…')).toBeTrue();
    });

    it('refused: the server\'s reason', async () => {
      await studentJoins();
      h.live.net.last.open();
      h.live.net.last.drop(CLOSE.refused, 'The room is full.');
      await play(48);
      expect(sees('The room is full.')).toBeTrue();
      expect(buttonsOf(lobby(), 'Back').length).toBe(1);
    });

    it('room-closed: the room was closed, read again through the host, and the lobby goes Home saying so', async () => {
      await studentJoins();
      let asked = 0;
      h.bridge.onIntent('refreshRoom', () => { asked++; h.bridge.set({ room: null }); });
      await joinedAs(joined('usr_me'));
      h.live.net.last.drop(CLOSE.roomClosed);
      await advance(0);
      await until(() => active(SCENE.home), 'Home');
      expect(asked).toBeGreaterThanOrEqual(1);
      expect(texts(h.game.scene.getScene(SCENE.home))).toContain('The room was closed.');
      expect(h.live.timers()).toBe(0);
    });

    it('room-closed is not said while the course still has this room: the connection comes back', async () => {
      await studentJoins();
      h.bridge.onIntent('refreshRoom', () => h.bridge.set({ room: room('usr_teacher') }));
      await joinedAs(joined('usr_me'));
      h.live.net.last.drop(CLOSE.roomClosed);
      await advance(0);
      expect(sees('Reconnecting…')).toBeTrue();
      await advance(NET.backoffBaseMs);
      expect(h.live.net.sockets.length).toBe(2);
    });

    it('room-closed when the course opened another room meanwhile: only this room counts as open', async () => {
      await studentJoins();
      h.bridge.onIntent('refreshRoom', () => h.bridge.set({ room: { ...room('usr_teacher'), id: 'fgm_other' } }));
      await joinedAs(joined('usr_me'));
      h.live.net.last.drop(CLOSE.roomClosed);
      await advance(0);
      await until(() => active(SCENE.home), 'Home');
      expect(texts(h.game.scene.getScene(SCENE.home))).toContain('The room was closed.');
      await h.live.time.advance(NET.backoffBaseMs * 4);
      expect(h.live.net.sockets.length).toBe(1);
    });

    it('not-understood: reload the page', async () => {
      await studentJoins();
      await joinedAs(joined('usr_me'));
      h.live.net.last.drop(CLOSE.notUnderstood);
      await play(48);
      expect(sees('This page is out of date.')).toBeTrue();
      expect(sees('Reload the page to play.')).toBeTrue();
    });

    it('signed-out: Sign in raises the intent the host answers with the sign-in page', async () => {
      await start({ teaches: false, room: room('usr_teacher') });
      h.calls.liveToken = () => Promise.resolve({ kind: 'signed-out' });
      let raised = 0;
      h.bridge.onIntent('signIn', () => { raised++; });
      tap(buttonsOf(h.game.scene.getScene(SCENE.home), 'Join')[0]);
      await until(() => active(SCENE.lobby), 'the lobby');
      await advance(0);
      expect(sees('You are signed out.')).toBeTrue();
      expect(h.live.net.sockets.length).toBe(0);
      tap(buttonsOf(lobby(), 'Sign in')[0]);
      expect(raised).toBe(1);
    });

    it('left: the visit was closed under the lobby, and the eight looks it held are let go', async () => {
      await studentJoins();
      await joinedAs(joined('usr_me'));
      const held = lobby().heldLooks;
      expect(held.length).toBe(FISH_IDS.length);
      expect(held.every(o => o.scene !== undefined)).toBeTrue();
      h.live.visits.end();
      await play(48);
      expect(held.every(o => o.scene === undefined)).toBeTrue();
      expect(active(SCENE.lobby)).toBeTrue();
      expect(sees('You left the room.')).toBeTrue();
      expect(buttonsOf(lobby(), 'Back').length).toBe(1);
    });

    it('reconnecting, and a tab shown again reconnects at once', async () => {
      await studentJoins();
      await joinedAs(joined('usr_me'));
      h.live.net.last.drop(CLOSE.broken);
      await play(48);
      expect(sees('Reconnecting…')).toBeTrue();
      h.live.show();
      await advance(0);
      expect(h.live.net.sockets.length).toBe(2);
    });
  });

  it('Back closes the connection, leaves no timer, and a second visit opens one new connection', async () => {
    await studentJoins();
    await joinedAs(joined('usr_me'));
    await say(roster(rosterRow('usr_me', 0)));
    const first = h.live.net.last;
    expect(h.live.timers()).toBeGreaterThan(0);
    expect(h.live.listeners()).toBe(1);
    tap(buttonsOf(lobby(), 'Back')[0]);
    await until(() => active(SCENE.home), 'Home');
    expect(first.clientClosed).toBe(1000);
    expect(h.live.timers()).toBe(0);
    expect(h.live.listeners()).toBe(0);
    expect(h.live.visits.current).toBeNull();
    await advance(NET.wakeWindowMs);
    expect(h.live.net.sockets.length).toBe(1);

    tap(buttonsOf(h.game.scene.getScene(SCENE.home), 'Join')[0]);
    await until(() => active(SCENE.lobby), 'the lobby');
    await advance(0);
    expect(h.live.net.sockets.length).toBe(2);
    expect(first.clientClosed).toBe(1000);
  });

  it('never holds two connections: a new visit closes the one in hand, however the lobby was left', async () => {
    await studentJoins();
    await joinedAs(joined('usr_me'));
    const first = h.live.net.last;
    const visit = lobby().visit!;
    h.game.scene.start(SCENE.home, { fresh: false }); // a way out that is not Back
    await until(() => active(SCENE.home), 'Home');
    tap(buttonsOf(h.game.scene.getScene(SCENE.home), 'Join')[0]);
    await until(() => active(SCENE.lobby), 'the lobby');
    await advance(0);
    expect(visit.isClosed).toBeTrue();
    expect(first.clientClosed).toBe(1000);
    expect(h.live.net.sockets.length).toBe(2);
    // the violations check in afterEach: never two sockets at once
  });

  it('closes the connection when the game is destroyed mid-lobby, as when the person leaves the page', async () => {
    await studentJoins();
    await joinedAs(joined('usr_me'));
    await say(roster(rosterRow('usr_me', 0)));
    const socket = h.live.net.last;
    await clock.destroy(h.game);
    destroyed = true;
    expect(socket.clientClosed).toBe(1000);
    expect(h.live.timers()).toBe(0);
    expect(h.live.listeners()).toBe(0);
    expect(h.live.visits.current).toBeNull();
    await h.live.time.advance(NET.wakeWindowMs);
    expect(h.live.net.sockets.length).toBe(1);
  });

  describe('the fish screen of a person who joins a running game', () => {
    /** The socket opens and the server asks this newcomer to pick a fish (`choose`) in place of joined. */
    async function asked(look: unknown = 'koi'): Promise<void> {
      h.live.net.last.open();
      h.live.net.last.say({ t: 'choose', look });
      await play(48);
    }
    const join = (): Phaser.GameObjects.Container => buttonsOf(lobby(), 'Join game')[0];
    const centre = (b: Phaser.GameObjects.Container): [number, number] => {
      const r = b.getBounds();
      return [r.centerX, r.centerY];
    };
    const kinds = (): string[] => [...new Set(h.live.net.frames.map(f => f.m.t))];
    const lateQuestion = (): ReturnType<typeof question> => ({ ...question(3, { opensAt: 990_000 }), member: false });

    it('shows the eight fish with theirs marked, Join game and Back, nothing of the lobby; a tap marks another here only; Join sends it once; the round follows on the same visit', async () => {
      await studentJoins('RUNNING');
      await asked('koi');
      card('koi'); // eight cards
      expect(sees(`Your fish: ${fishName('koi')}`)).toBeTrue();
      expect(buttonsOf(lobby(), 'Join game').length).toBe(1);
      expect(join().input?.enabled).toBeTrue();
      expect(buttonsOf(lobby(), 'Back').length).toBe(1);
      for (const none of ['Start', 'Close room', 'Watch instead', 'Play instead']) expect(buttonsOf(lobby(), none).length).withContext(none).toBe(0);
      expect(sees('of 30 in')).toBeFalse();
      expect(sees('Waiting for your teacher')).toBeFalse();
      expect(sees('The game has started')).toBeTrue();

      tap(card('clown'));
      await play(48);
      expect(sees(`Your fish: ${fishName('clown')}`)).toBeTrue();
      tap(card('betta'));
      await play(48);
      tap(card('clown'));
      await play(48);
      // a tap on the water goes nowhere before the join either
      lobby().input.emit(Phaser.Input.Events.POINTER_DOWN, { x: 800, y: 700 }, []);
      await advance(NET.lookSettleMs + NET.recheckMs * 3);
      expect(kinds()).withContext('nothing but auth and pings before enter').toEqual(['auth', 'ping']);

      const pressed = join();
      tap(pressed);
      tap(pressed); // twice before anything is drawn again
      await advance(0);
      expect(sent('enter')).toEqual([{ t: 'enter', look: 'clown' }]);
      expect(sees('Signing in…')).toBeTrue();
      await faded();
      expect(buttonsOf(lobby(), 'Join game').length).toBe(0);
      tap(pressed);
      await advance(1000);
      expect(sent('enter').length).toBe(1);
      expect(kinds()).toEqual(['auth', 'ping', 'enter']);

      const visit = lobby().visit!;
      await say(joined('usr_me', { phase: 'question', question: lateQuestion() }, { host: 'usr_teacher' }));
      await say(roster(rosterRow('usr_ana', 0), rosterRow('usr_me', 1, 'clown')));
      await until(() => active(SCENE.round), 'the round');
      const round = h.game.scene.getScene(SCENE.round) as RoundScene;
      expect(round.visit).toBe(visit);
      expect(h.live.net.sockets.length).toBe(1);
      expect(texts(round)).toContain('You can answer the next question.');
    });

    it('sounds a pick when the marked fish changes and nothing when the marked fish is tapped again; Join game is a plain press', async () => {
      await studentJoins('RUNNING');
      await asked('koi');
      quiet();
      tap(card('koi'));
      await play(48);
      expect(h.sound.fxs).withContext('koi is marked already').toEqual([]);
      tap(card('clown'));
      await play(48);
      expect(h.sound.fxs).toEqual(['pick']);
      tap(card('clown'));
      await play(48);
      expect(h.sound.fxs).toEqual(['pick']);
      tap(card('betta'));
      await play(48);
      expect(h.sound.fxs).toEqual(['pick', 'pick']);
      tap(join());
      await advance(0);
      expect(sent('enter')).toEqual([{ t: 'enter', look: 'betta' }]);
      expect(h.sound.fxs).toEqual(['pick', 'pick', 'press']);
    });

    it('keeps the speaker in its corner on the fish screen: it switches all sound there too', async () => {
      await studentJoins('RUNNING');
      await asked('koi');
      expect(h.sound.plays).toBe(1);
      const speaker = iconButtonsOf(lobby(), 'sound-on');
      expect(speaker.length).toBe(1);
      expect(speaker[0].getBounds().width).withContext('tap box').toBeGreaterThanOrEqual(L.touch);
      expect(speaker[0].getBounds().height).toBeGreaterThanOrEqual(L.touch);
      expect(Phaser.Geom.Intersects.RectangleToRectangle(speaker[0].getBounds(), buttonsOf(lobby(), 'Back')[0].getBounds())).toBeFalse();
      for (const t of shown(lobby()).filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text)) {
        expect(Phaser.Geom.Intersects.RectangleToRectangle(speaker[0].getBounds(), t.getBounds())).withContext(`clear of "${t.text}"`).toBeFalse();
      }
      tap(speaker[0]);
      await play(8);
      expect(h.sound.enabled).toBeFalse();
      expect(iconButtonsOf(lobby(), 'sound-off').length).toBe(1);
      expect(buttonsOf(lobby(), 'Join game').length).withContext('the fish screen stands').toBe(1);
    });

    it('keeps a press on Join game through a redraw, with the fish marked last', async () => {
      await studentJoins('RUNNING');
      await asked('koi');
      const before = join();
      mouse(h.game, 'down', ...centre(before));
      expect(lobby().input.hitTestPointer(h.game.input.activePointer)).toContain(before);
      tap(card('angel')); // the screen is drawn again while Join is held
      await play(48);
      expect(join()).not.toBe(before);
      mouse(h.game, 'up', ...centre(join()));
      await advance(0);
      expect(sent('enter')).toEqual([{ t: 'enter', look: 'angel' }]);
    });

    it('takes a press on Join game in the very frame that drew it, and only once', async () => {
      await studentJoins('RUNNING');
      await asked('koi');
      const old = join();
      tap(card('puffer'));
      await play(16);
      const fresh = join();
      expect(fresh).not.toBe(old);
      mouse(h.game, 'down', ...centre(fresh));
      mouse(h.game, 'up', ...centre(fresh));
      mouse(h.game, 'down', ...centre(fresh));
      mouse(h.game, 'up', ...centre(fresh));
      await advance(0);
      expect(sent('enter')).toEqual([{ t: 'enter', look: 'puffer' }]);
    });

    it('keeps the fish marked here through a drop and the server asking again', async () => {
      await studentJoins('RUNNING');
      await asked('koi');
      tap(card('clown'));
      await play(48);
      h.live.net.last.drop(CLOSE.broken);
      await play(48);
      expect(sees('Reconnecting…')).toBeTrue();
      await faded();
      expect(buttonsOf(lobby(), 'Join game').length).toBe(0);
      await advance(NET.backoffBaseMs);
      expect(h.live.net.sockets.length).toBe(2);
      await asked('koi');
      expect(sees(`Your fish: ${fishName('clown')}`)).toBeTrue();
      tap(join());
      await advance(0);
      expect(sent('enter')).toEqual([{ t: 'enter', look: 'clown' }]);
      expect(h.live.net.frames.filter(f => f.m.t === 'enter').length).toBe(1);
    });

    it('says a refusal after Join as any refusal: a full room', async () => {
      await studentJoins('RUNNING');
      await asked();
      tap(join());
      await advance(0);
      h.live.net.last.drop(CLOSE.refused, 'The room is full.');
      await play(48);
      expect(sees('The room is full.')).toBeTrue();
      expect(buttonsOf(lobby(), 'Back').length).toBe(1);
      expect(buttonsOf(lobby(), 'Join game').length).toBe(0);
      await advance(NET.backoffCeilingMs);
      expect(h.live.net.sockets.length).toBe(1);
    });

    it('says the game ended when it ends while the person chooses, and a room closed takes them Home', async () => {
      await studentJoins('RUNNING');
      await asked();
      h.live.net.last.drop(CLOSE.refused, 'This game has ended.');
      await play(48);
      expect(sees('This game has ended.')).toBeTrue();
      expect(active(SCENE.lobby)).toBeTrue();
      await clock.destroy(h.game);

      await studentJoins('RUNNING');
      h.bridge.onIntent('refreshRoom', () => h.bridge.set({ room: null }));
      await asked();
      h.live.net.last.drop(CLOSE.roomClosed, 'The room closed.');
      await advance(0);
      await until(() => active(SCENE.home), 'Home');
      expect(texts(h.game.scene.getScene(SCENE.home))).toContain('The room was closed.');
      expect(h.live.timers()).toBe(0);
    });

    it('says another tab took over, with Play here', async () => {
      await studentJoins('RUNNING');
      await asked();
      h.live.net.last.drop(CLOSE.takenOver);
      await play(48);
      expect(sees('You are playing in another tab.')).toBeTrue();
      expect(buttonsOf(lobby(), 'Play here').length).toBe(1);
    });

    it('takes no press on Join game under the Sideways cover, and nothing changes when the tab is hidden and shown again', async () => {
      await studentJoins('RUNNING');
      await asked();
      h.device.upright = true;
      await play(48);
      const [x, y] = centre(join());
      mouse(h.game, 'down', x, y);
      mouse(h.game, 'up', x, y);
      await advance(0);
      expect(sent('enter')).toEqual([]);
      h.device.upright = false;
      h.live.show();
      await advance(0);
      expect(h.live.net.sockets.length).toBe(1);
      expect(sees(`Your fish: ${fishName('koi')}`)).toBeTrue();
      tap(join());
      await advance(0);
      expect(sent('enter')).toEqual([{ t: 'enter', look: 'koi' }]);
    });

    it('marks nothing and keeps Join off for a fish it does not know, until one is tapped; a choose it cannot read leaves it signing in', async () => {
      await studentJoins('RUNNING');
      await asked('shark');
      expect(sees('Pick your fish')).toBeTrue();
      expect(join().input?.enabled).toBeFalse();
      tap(join());
      await advance(0);
      expect(sent('enter')).toEqual([]);
      tap(card('guppy'));
      await play(48);
      expect(join().input?.enabled).toBeTrue();
      tap(join());
      await advance(0);
      expect(sent('enter')).toEqual([{ t: 'enter', look: 'guppy' }]);
      await clock.destroy(h.game);

      await studentJoins('RUNNING');
      await asked(7);
      expect(sees('Signing in…')).toBeTrue();
      expect(buttonsOf(lobby(), 'Join game').length).toBe(0);
      expect(lobby().visit!.live.ignored).toBe(1);
    });

    it('leaves no socket, timer or listener behind on Back, and a new visit opens one new connection', async () => {
      await studentJoins('RUNNING');
      await asked();
      const first = h.live.net.last;
      expect(h.live.timers()).toBeGreaterThan(0);
      tap(buttonsOf(lobby(), 'Back')[0]);
      await until(() => active(SCENE.home), 'Home');
      expect(first.clientClosed).toBe(1000);
      expect(h.live.timers()).toBe(0);
      expect(h.live.listeners()).toBe(0);
      expect(h.live.visits.current).toBeNull();
      await advance(NET.wakeWindowMs);
      expect(h.live.net.sockets.length).toBe(1);
      expect(sent('enter', first)).toEqual([]);

      tap(buttonsOf(h.game.scene.getScene(SCENE.home), 'Join')[0]);
      await until(() => active(SCENE.lobby), 'the lobby');
      await advance(0);
      expect(h.live.net.sockets.length).toBe(2);
      await asked();
      expect(sees(`Your fish: ${fishName('koi')}`)).toBeTrue();
    });

    it('forgets the fish marked here when the visit ends: Back, then Join again, marks the server\'s look', async () => {
      await studentJoins('RUNNING');
      await asked('koi');
      tap(card('clown'));
      await play(48);
      expect(sees(`Your fish: ${fishName('clown')}`)).toBeTrue();
      tap(buttonsOf(lobby(), 'Back')[0]);
      await until(() => active(SCENE.home), 'Home');
      tap(buttonsOf(h.game.scene.getScene(SCENE.home), 'Join')[0]);
      await until(() => active(SCENE.lobby), 'the lobby');
      await advance(0);
      await asked('koi');
      expect(lobby().picked).toBeNull();
      expect(sees(`Your fish: ${fishName('koi')}`)).toBeTrue();
      tap(join());
      await advance(0);
      expect(sent('enter')).toEqual([{ t: 'enter', look: 'koi' }]);
    });

    it('leaves no socket, timer or listener behind when the game is destroyed on the fish screen, Join pressed or not', async () => {
      for (const pressed of [false, true]) {
        await studentJoins('RUNNING');
        await asked();
        if (pressed) {
          tap(join());
          await advance(0);
        }
        const socket = h.live.net.last;
        await clock.destroy(h.game);
        expect(socket.clientClosed).toBe(1000);
        expect(h.live.timers()).toBe(0);
        expect(h.live.listeners()).toBe(0);
        expect(h.live.visits.current).toBeNull();
        await h.live.time.advance(NET.wakeWindowMs);
        expect(h.live.net.sockets.length).toBe(1);
      }
      destroyed = true;
    });
  });

  it('takes a person who joins a running game straight to the round, and Quit there closes the visit', async () => {
    await studentJoins('RUNNING');
    await joinedAs(joined('usr_me', { phase: 'question', question: question(3, { opensAt: 990_000 }) }));
    await until(() => active(SCENE.round), 'the round');
    const round = h.game.scene.getScene(SCENE.round) as RoundScene;
    expect(texts(round)).toContain('Question 3 of 5');
    const socket = h.live.net.last;
    tap(shown(round).find(o => o.name === 'gear')!);
    await play(16);
    tap(buttonsOf(round, 'Quit')[0]);
    await until(() => active(SCENE.home), 'Home');
    expect(socket.clientClosed).toBe(1000);
    expect(h.live.timers()).toBe(0);
  });

  it('takes a watching host who enters a running game straight to the round', async () => {
    await start({ quizzes: [quiz(1)], room: room('usr_me', 'RUNNING') });
    tap(buttonsOf(h.game.scene.getScene(SCENE.home), 'Enter')[0]);
    await until(() => active(SCENE.lobby), 'the lobby');
    await advance(0);
    await joinedAs(joined('usr_me', { phase: 'reveal', question: question(2) }, { host: 'usr_me', hostPlays: false }));
    await until(() => active(SCENE.round), 'the round');
    expect(texts(h.game.scene.getScene(SCENE.round))).toContain('Question 2 of 5');
  });
});
