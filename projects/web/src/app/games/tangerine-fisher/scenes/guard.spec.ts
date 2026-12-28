import Phaser from 'phaser';
import { C } from '../constants';
import { brokenNotice, FakeDevice, headlessGame, takeStaleDrawings } from '../testing/scene';
import { SpecClock } from '../testing/spec-clock';
import { BootScene } from './boot';
import { BROKEN, BROKEN_NOTICE_CLASS, guarded, takeDrawingErrors } from './guard';
import { HomeScene } from './home';
import { SCENE } from './keys';
import { SidewaysScene } from './sideways';

// Top level, so it runs after every spec of the suite: an error that stopped a game fails the spec unless the spec
// threw on purpose and took it. And no step of a spec game may leave an Image on a removed texture or a Container that
// cannot be measured.
afterEach(() => {
  expect(takeDrawingErrors()).withContext('errors that stopped a game (see the console)').toBe(0);
  expect(takeStaleDrawings()).withContext('stale drawings found after a step').toEqual([]);
});

describe('tangerine fisher fail-stop', () => {
  const clock = new SpecClock();
  let game: Phaser.Game;
  let device: FakeDevice;
  let stops: number;
  let error: jasmine.Spy;

  /** A game whose spec may make something throw first (`before`); its stops counted by `BROKEN`. */
  async function boot(until: (() => boolean) | null = () => game.scene.isActive(SCENE.home)): Promise<void> {
    ({ game, device } = headlessGame({ quizzes: [] }));
    stops = 0;
    game.events.on(BROKEN, () => stops++);
    await clock.take(game);
    if (until) await clock.until(until, 'the game');
  }

  /** One notice, one `BROKEN`, one error, and the frame loop calls nothing more: no scene, no render. */
  async function stoppedForGood(): Promise<void> {
    expect(document.querySelectorAll(`.${BROKEN_NOTICE_CLASS}`).length).withContext('one notice').toBe(1);
    expect(stops).withContext('BROKEN, once').toBe(1);
    const update = spyOn(game.scene, 'update').and.callThrough();
    const render = spyOn(game.scene, 'render').and.callThrough();
    const preRender = spyOn(game.renderer, 'preRender').and.callThrough();
    await clock.play(200); // and nothing is thrown into the frame callback, or the clock would reject
    expect(update).withContext('no scene runs').not.toHaveBeenCalled();
    expect(render).withContext('nothing draws on the canvas').not.toHaveBeenCalled();
    expect(preRender).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(1);
    expect(takeDrawingErrors()).toBe(1);
  }

  beforeEach(() => {
    error = spyOn(console, 'error');
  });

  afterEach(async () => {
    const canvas = game.canvas;
    await clock.destroy(game); // a stopped game still finishes its destroy
    expect(brokenNotice()).withContext('the notice goes with the game').toBeNull();
    expect(canvas.inert).withContext('nothing stays inert').toBeFalse();
  });

  it('stops at the first throw: the notice covers the stage at once, its Reload focused and armed after a second', async () => {
    await boot();
    const home = game.scene.getScene(SCENE.home);
    const box = game.canvas.getBoundingClientRect();
    const [x, y] = [Math.max(box.left, 0) + 5, Math.max(box.top, 0) + 5];
    expect(document.elementFromPoint(x, y)).withContext('the canvas, before').toBe(game.canvas);
    const before = performance.now();
    home.time.delayedCall(0, () => { throw new Error('a timer broke'); });
    await clock.step();
    const after = performance.now();
    const notice = brokenNotice()!;
    expect(notice.parentElement).toBe(game.canvas.parentElement);
    expect(notice.getAttribute('role')).toBe('alertdialog');
    expect(notice.textContent).toContain('Reload the page, then join again');
    const reload = notice.querySelector('button')!;
    expect(reload.textContent).toBe('Reload');
    expect(document.activeElement).withContext('Enter and Space press it').toBe(reload);
    // over the canvas, and nothing under it reached by a tap, a press or Tab
    expect(notice.contains(document.elementFromPoint(x, y))).withContext('the notice, after').toBeTrue();
    expect(game.canvas.inert).toBeTrue();
    expect(game.input.enabled).toBeFalse();
    await stoppedForGood();
    // The code reads the click's `timeStamp`: an Enter or a lifted finger right after the stop is no reload. The notice
    // showed between `before` and `after`.
    const click = (timeStamp: number): void => {
      const e = new MouseEvent('click', { bubbles: true });
      Object.defineProperty(e, 'timeStamp', { value: timeStamp });
      reload.dispatchEvent(e);
    };
    // a key held from before the stop repeats: the browser clicks nothing for a keydown whose default was prevented
    const key = (repeat: boolean): KeyboardEvent => {
      const e = new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true });
      reload.dispatchEvent(e);
      return e;
    };
    expect(key(true).defaultPrevented).withContext('a held Enter').toBeTrue();
    expect(key(false).defaultPrevented).withContext('a fresh press').toBeFalse();
    reload.click(); // now
    click(before + 500);
    click(before + C.ui.reloadArmMs - 1);
    expect(device.reloads).withContext('not armed yet').toBe(0);
    click(after + C.ui.reloadArmMs + 100);
    expect(device.reloads).toBe(1);
  });

  it('stops at a throw in Home\'s redraw a tick after a call starts (its `settle`)', async () => {
    await boot();
    const home = game.scene.getScene(SCENE.home) as HomeScene;
    const show = spyOn(HomeScene.prototype as unknown as { show(): void }, 'show').and.throwError('a redraw broke');
    (home as unknown as { settle(call: Promise<unknown>, done: () => void, reread: boolean): void }).settle(new Promise(() => undefined), () => undefined, false);
    await clock.step();
    expect(show).toHaveBeenCalledTimes(1);
    await stoppedForGood();
  });

  it('stops at a throw in Home\'s create, which runs in the step (Boot starts it)', async () => {
    spyOn(HomeScene.prototype, 'create').and.throwError('Home broke');
    await boot(() => brokenNotice() !== null);
    await stoppedForGood();
  });

  it('stops at a throw in a render, and never draws on that canvas again', async () => {
    await boot();
    const home = game.scene.getScene(SCENE.home);
    const image = home.add.image(10, 10, '__WHITE');
    (image as unknown as { renderCanvas(): void }).renderCanvas = () => { throw new Error('a render broke'); };
    await clock.step();
    await stoppedForGood();
  });

  it('stops at a throw in Sideways\' update', async () => {
    await boot();
    // Phaser calls the `update` it found at create: the throw comes from what Sideways reads every frame
    device.portrait = () => { throw new Error('the cover broke'); };
    await clock.step();
    await stoppedForGood();
  });

  // Phaser runs the first scene's create and an `active` scene's on READY, outside the step: a throw that escaped
  // there would leave the game never running, and `boot` would time out.
  it('stops at a throw in Boot\'s create, run on READY', async () => {
    spyOn(BootScene.prototype as unknown as { render(): void }, 'render').and.throwError('Boot broke');
    await boot(null);
    await stoppedForGood();
  });

  it('stops at a throw in Sideways\' create, run on READY', async () => {
    spyOn(SidewaysScene.prototype, 'update').and.throwError('the cover broke'); // its create runs it once
    await boot(null);
    await stoppedForGood();
  });

  it('stops the loop when a destroy throws, logs it once, and raises no notice on a game that was not stopped', async () => {
    await boot();
    game.events.once(Phaser.Core.Events.DESTROY, () => { throw new Error('closing broke'); });
    await clock.destroy(game);
    const again = spyOn(game as unknown as { runDestroy(): void }, 'runDestroy').and.callThrough();
    for (let i = 0; i < 4; i++) game.step(16 * i, 16);
    expect(again).withContext('no step goes back into the destroy').not.toHaveBeenCalled();
    expect(game.loop.started).withContext('the frame loop stopped').toBeFalse();
    expect(brokenNotice()).toBeNull();
    expect(stops).toBe(0);
    expect(error).toHaveBeenCalledTimes(1);
    expect(takeDrawingErrors()).toBe(1);
    game.canvas.remove(); // a failed destroy leaves it
  });

  it('writes its line and Reload whole on a phone\'s small stage, 290 by 163, in the reading face', async () => {
    // the face the host registers (`public/fonts/`), taken away after: other specs measure text without it
    const face = await new FontFace(C.ui.read.family, `url(/fonts/${C.ui.read.files}-latin.woff2)`, { weight: '100 900' }).load();
    (document.fonts as unknown as Set<FontFace>).add(face);
    expect(document.fonts.check(`700 18px "${C.ui.read.family}"`)).withContext('the reading face loaded').toBeTrue();
    await boot();
    guarded(game.scene.getScene(SCENE.home), () => { throw new Error('boom'); });
    takeDrawingErrors();
    const notice = brokenNotice()!;
    const stage = document.createElement('div');
    Object.assign(stage.style, { position: 'relative', width: '290px', height: '163px' });
    document.body.appendChild(stage);
    stage.appendChild(notice);
    const box = stage.getBoundingClientRect();
    for (const part of [notice.querySelector('p')!, notice.querySelector('button')!]) {
      const r = part.getBoundingClientRect();
      expect(r.top >= box.top && r.bottom <= box.bottom && r.left >= box.left && r.right <= box.right)
        .withContext(`${part.tagName} inside the stage: ${JSON.stringify(r)} in ${JSON.stringify(box)}`).toBeTrue();
    }
    const font = getComputedStyle(notice.querySelector('p')!);
    expect([font.fontSize, font.fontFamily, font.fontWeight]).withContext('the notice\'s font, not the page\'s for a p')
      .toEqual(['18px', getComputedStyle(notice).fontFamily, '700']);
    expect(font.fontFamily.startsWith(`"${C.ui.read.family}"`)).toBeTrue();
    expect(notice.scrollHeight).toBeLessThanOrEqual(notice.clientHeight);
    stage.remove();
    (document.fonts as unknown as Set<FontFace>).delete(face);
  });
});
