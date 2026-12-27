import Phaser from 'phaser';

/** How often, in real time, stepping lets the browser's other work through (Karma's socket among it). */
const YIELD_MS = 20;

/** One trip round the browser's task queue: unlike `setTimeout(0)`, never held back 4 ms when nested. */
function nextTask(): Promise<void> {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

/**
 * For specs only: steps a headless Phaser game by hand, so a spec never waits on
 * requestAnimationFrame. `take` waits for the boot, sleeps the game's loop and steps once;
 * `until` and `play` step by `stepMs` of game time. A wait belongs to the game it started on:
 * once that game is destroyed the wait rejects, naming itself.
 *
 * Stepping costs little real time: `play` lets the browser through only every `YIELD_MS`. `until` goes round the
 * task queue after each step, since what it waits for may come from outside the game (an image decoded, a font
 * loaded); it gives up only when both its game time and as much real time have passed.
 */
export class SpecClock {
  private game: Phaser.Game | null = null;
  private time = 0;
  private yielded = 0;

  constructor(readonly stepMs = 16) {}

  readonly take = async (game: Phaser.Game): Promise<void> => {
    if (this.game !== null && this.game !== game) throw new Error('the spec clock still holds a game: destroy it (clock.destroy) before the next one boots');
    const started = performance.now();
    while (!game.isRunning) {
      if (performance.now() - started > 8000) throw new Error('timed out waiting for the game to boot');
      await new Promise(resolve => setTimeout(resolve, 2));
    }
    game.loop.sleep();
    this.game = game;
    this.time = game.loop.now;
    await this.step();
  };

  readonly step = async (): Promise<void> => {
    const game = this.current('a step');
    if (game.loop.running) game.loop.sleep();
    this.time += this.stepMs;
    game.loop.now = this.time; // as a real frame does: `game.getTime()` reads it
    if (game.config.renderType === Phaser.HEADLESS) game.headlessStep(this.time, this.stepMs);
    else game.step(this.time, this.stepMs);
    if (performance.now() - this.yielded >= YIELD_MS) await this.breathe();
    this.current('a step', game);
  };

  readonly until = async (check: () => boolean, what: string, timeoutMs = 4000): Promise<void> => {
    const game = this.current(`the wait for ${what}`);
    const started = performance.now();
    for (let t = 0; !check();) {
      if (t < timeoutMs) {
        await this.step();
        t += this.stepMs;
        await this.breathe();
      } else if (performance.now() - started >= timeoutMs) {
        throw new Error(`timed out waiting for ${what}`);
      } else {
        await new Promise(resolve => setTimeout(resolve, 16));
      }
      this.current(`the wait for ${what}`, game);
    }
  };

  /** `ms` of game time. */
  readonly play = async (ms: number): Promise<void> => {
    const game = this.current(`play(${ms})`);
    for (let t = 0; t < ms; t += this.stepMs) {
      await this.step();
      this.current(`play(${ms})`, game);
    }
  };

  private async breathe(): Promise<void> {
    await nextTask();
    this.yielded = performance.now();
  }

  private current(what: string, expected?: Phaser.Game): Phaser.Game {
    if (!this.game || (expected && this.game !== expected)) {
      throw new Error(`the spec clock moved on: ${what} belongs to a destroyed game (its spec ended or timed out while it ran)`);
    }
    return this.game;
  }

  readonly destroy = async (game: Phaser.Game): Promise<void> => {
    game.destroy(true);
    if (this.game !== game) return;
    try {
      await this.step();
    } finally {
      this.game = null;
    }
  };
}
