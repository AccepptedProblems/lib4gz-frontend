import Phaser from 'phaser';
import { C } from './constants';
import { watchFit } from './fit';
import { SpecClock } from './testing/spec-clock';

/** The host's scale config on a real renderer, in a stage element the spec resizes. */
describe('tangerine fisher canvas fit', () => {
  const clock = new SpecClock();
  let game: Phaser.Game;
  let parent: HTMLDivElement;
  let stop: () => void = () => undefined;

  function size(w: number, h: number): void {
    parent.style.width = `${w}px`;
    parent.style.height = `${h}px`;
  }

  const shown = (): number => Math.round(game.scale.displaySize.width);

  beforeEach(async () => {
    parent = document.createElement('div');
    parent.style.position = 'relative';
    size(800, 450);
    document.body.appendChild(parent);
    game = new Phaser.Game({
      type: Phaser.CANVAS, transparent: true, audio: { noAudio: true }, banner: false, parent,
      width: C.ui.stage.w, height: C.ui.stage.h,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, expandParent: false },
    });
    await clock.take(game);
  });

  afterEach(async () => {
    stop();
    stop = () => undefined;
    await clock.destroy(game);
    parent.remove();
  });

  it('shows why: Phaser alone, refreshed as a turn of the phone refreshes it, keeps the canvas a size behind for good', async () => {
    expect(shown()).toBe(800);
    size(520, 292.5);
    game.scale.refresh(); // what Phaser's own orientationchange listener does
    await clock.play(1200); // more than two of its half-second checks
    expect(game.scale.parentSize.width).toBe(520);
    expect(shown()).withContext('Phaser read the new parent but kept the old fit').toBe(800);
  });

  /** Two of the browser's frames, the game's loop asleep: a resize observer has answered, and Phaser's own check has not run. */
  const settle = (): Promise<void> => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

  it('refits nothing once stopped: the observer lets go', async () => {
    const refresh = spyOn(game.scale, 'refresh').and.callThrough();
    watchFit(parent, game)(); // started and stopped at once
    size(640, 360);
    await settle();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('refits the canvas at once on every resize of its parent, after a turn of the phone too', async () => {
    stop = watchFit(parent, game);
    size(520, 292.5);
    game.scale.refresh(); // the turn, as Phaser handles it: a size behind
    await settle();
    expect(shown()).toBe(520);
    size(640, 360);
    await settle();
    expect(shown()).toBe(640);
    size(400, 225);
    await settle();
    expect(shown()).toBe(400);
    expect(Math.round(game.canvas.getBoundingClientRect().width)).toBe(400);
  });
});
