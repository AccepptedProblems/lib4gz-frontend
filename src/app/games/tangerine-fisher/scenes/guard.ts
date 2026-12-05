import Phaser from 'phaser';
import { C } from '../constants';
import { deviceOf } from '../device';

/**
 * Fail-stop. A throw in Phaser's step would leave the browser's frame callback without asking for the next frame: a
 * dead screen with no word. `catchSteps` wraps the game's step, so the first throw anywhere in it (a scene's `create` or
 * `update`, a time event, a render) stops the game on this page, for good: the step does nothing more but a pending
 * destroy (a throw mid-render may leave the canvas unbalanced, so nothing draws on it again), the canvas takes no tap,
 * press or key, `BROKEN` is raised on the game's events (the round takes its typing bar away), and a notice covers the
 * stage with a Reload button, focused. A destroy that throws (stopped game or not) stops the loop, is logged once and
 * takes the notice away: Phaser would throw again on every step and never raise DESTROY. A reload rejoins the game from the server's snapshot. The connection is left
 * alone, and nothing reloads by itself: an error that comes back every time would loop. A `create` Phaser runs outside
 * the step (the first scene's and an `active` one's, on the game's READY) goes through `guarded`, to the same stop.
 *
 * Not covered: a throw in a button's or the canvas's input handler (it runs inside the DOM event and is only logged;
 * Phaser's input is not wrapped), in a bridge, socket or promise callback, or in the typing bar's DOM handlers.
 */

/** The class of the notice's element, for specs. */
export const BROKEN_NOTICE_CLASS = 'fisher-broken';
/** The game event raised once, when the game stops. */
export const BROKEN = 'fisher-broken';

const broken = new WeakSet<Phaser.Game>();
/** Games whose destroy threw: Phaser would throw the same way on every later step. */
const dead = new WeakSet<Phaser.Game>();
/** What a stopped game's DESTROY undoes: the notice and `inert`. */
const cleanups = new WeakMap<Phaser.Game, () => void>();
let caught = 0;

/**
 * Wraps `game.step`, which the loop calls once a frame: call it right after `new Phaser.Game`, before the textures are
 * ready, since `Game.start` binds `game.step` into the loop then (Phaser 3.90.0).
 */
export function catchSteps(game: Phaser.Game): void {
  const step = game.step.bind(game);
  game.step = (time: number, delta: number): void => {
    // a stopped game only finishes its destroy, which runs from the step (`pendingDestroy`, kept private by the typings)
    const destroying = (game as unknown as { pendingDestroy: boolean }).pendingDestroy;
    if (dead.has(game) || (broken.has(game) && !destroying)) return;
    try {
      step(time, delta);
    } catch (e) {
      if (!destroying) return fail(game, e);
      // The page is leaving the game (stopped or not): no notice now. Its DESTROY never comes, so undo what it would.
      dead.add(game);
      game.loop.stop();
      caught++;
      console.error('Tangerine Fisher: closing the game failed.', e);
      cleanups.get(game)?.();
    }
  };
}

/** Runs a scene's `create` that Phaser calls outside the step; a throw stops the game as one in the step would. */
export function guarded(scene: Phaser.Scene, run: () => void): void {
  const game = scene.sys.game;
  if (broken.has(game)) return;
  try {
    run();
  } catch (e) {
    fail(game, e);
  }
}

function fail(game: Phaser.Game, e: unknown): void {
  if (broken.has(game)) return;
  caught++;
  console.error('Tangerine Fisher: the game stopped after an error; reloading the page carries on.', e);
  stop(game);
}

function stop(game: Phaser.Game): void {
  broken.add(game);
  game.input.enabled = false; // every scene's pointer input
  if (game.input.keyboard) game.input.keyboard.enabled = false;
  game.events.emit(BROKEN);
  const host = game.canvas?.parentElement;
  if (!host) return;
  const doc = host.ownerDocument;
  const notice = doc.createElement('div');
  notice.className = BROKEN_NOTICE_CLASS;
  notice.setAttribute('role', 'alertdialog');
  notice.setAttribute('aria-label', 'The game stopped');
  Object.assign(notice.style, {
    position: 'absolute', inset: '0', zIndex: '20', display: 'flex', flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', gap: '16px', padding: '16px', boxSizing: 'border-box', background: 'rgba(16, 24, 40, 0.88)',
    color: '#ffffff', fontFamily: '"Open Sans", Arial, sans-serif', fontSize: '18px', fontWeight: '700', textAlign: 'center',
  } satisfies Partial<CSSStyleDeclaration>);
  const line = doc.createElement('p');
  Object.assign(line.style, { margin: '0', font: 'inherit' }); // never the page's own font for a `p`
  line.textContent = 'Something went wrong on this screen. Reload the page, then join again: your points are kept.';
  const button = doc.createElement('button');
  button.type = 'button';
  button.textContent = 'Reload';
  Object.assign(button.style, {
    font: 'inherit', padding: '10px 28px', border: '0', borderRadius: '10px', background: `#${C.ui.colors.tangerine.toString(16).padStart(6, '0')}`, color: C.ui.colors.text,
    cursor: 'pointer',
  } satisfies Partial<CSSStyleDeclaration>);
  // An event's `timeStamp` and this page's `performance.now()` count from the same time origin, the document's.
  const shownAt = (doc.defaultView ?? window).performance.now();
  button.addEventListener('click', e => {
    if (e.timeStamp - shownAt >= C.ui.reloadArmMs) deviceOf(game).reload();
  });
  // a key held from before the stop repeats a click every few ms, and one past the arm time would reload
  button.addEventListener('keydown', e => {
    if (e.repeat) e.preventDefault();
  });
  notice.append(line, button);
  // nothing under the notice is reached by Tab either
  const covered = Array.from(host.children).filter((el): el is HTMLElement => el instanceof HTMLElement && !el.inert);
  covered.forEach(el => (el.inert = true));
  host.appendChild(notice);
  button.focus();
  const cleanup = (): void => {
    notice.remove();
    covered.forEach(el => (el.inert = false));
  };
  cleanups.set(game, cleanup);
  game.events.once(Phaser.Core.Events.DESTROY, cleanup);
}

/** For specs: how many errors stopped a game since the last call, which starts the count again. */
export function takeDrawingErrors(): number {
  const n = caught;
  caught = 0;
  return n;
}
