import Phaser from 'phaser';
import { C } from '../constants';
import { LAYER } from './layers';

const P = C.round.ripple;

/** One ring as last drawn: where it is (stage units), its radius and alpha. */
export interface Ring {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly alpha: number;
}

export interface Ripples {
  /** A ring at stage point (`x`, `y`), born at the next tick. */
  add(x: number, y: number): void;
  /** Call every frame with the scene's time. Draws each ring and destroys the ones whose `C.round.rippleMs` is over. With `motion` false a ring does not widen. */
  tick(timeMs: number, motion: boolean): void;
  /** The rings alive. */
  readonly rings: readonly Ring[];
  /** Destroys every ring. Nothing is left: a ring owns no timer and no tween. */
  destroy(): void;
}

interface Live {
  g: Phaser.GameObjects.Graphics;
  x: number;
  y: number;
  born: number | null;
  radius: number;
  alpha: number;
  done: boolean;
}

/**
 * The ring a tap on open water leaves: an ink circle, with a second one of paper inside it, that widens and fades over `C.round.rippleMs` of the scene's time
 * (it only fades under reduced motion), then goes. Several may live at once. A scene makes one and ticks it from
 * `update`; the ring is at `LAYER.ripple`, over every fish and under every tag.
 */
export function createRipples(scene: Phaser.Scene): Ripples {
  let live: Live[] = [];
  return {
    add(x: number, y: number): void {
      live.push({ g: scene.add.graphics().setDepth(LAYER.ripple), x, y, born: null, radius: P.from, alpha: P.alpha, done: false });
    },
    tick(timeMs: number, motion: boolean): void {
      for (const r of live) {
        r.born ??= timeMs;
        const t = Math.max(0, (timeMs - r.born) / C.round.rippleMs);
        if (t >= 1) {
          r.g.destroy();
          r.done = true;
          continue;
        }
        r.radius = motion ? P.from + (P.to - P.from) * (1 - (1 - t) ** 2) : P.still;
        r.alpha = P.alpha * (1 - t);
        r.g.clear().lineStyle(P.width, P.color, r.alpha).strokeCircle(r.x, r.y, r.radius);
        r.g.lineStyle(P.width * 0.7, C.print.paper, r.alpha).strokeCircle(r.x, r.y, r.radius * 0.62);
      }
      live = live.filter(r => !r.done);
    },
    get rings(): readonly Ring[] {
      return live.map(({ x, y, radius, alpha }) => ({ x, y, radius, alpha }));
    },
    destroy(): void {
      for (const r of live) r.g.destroy();
      live = [];
    },
  };
}
