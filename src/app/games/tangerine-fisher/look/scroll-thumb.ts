import Phaser from 'phaser';
import { C } from '../constants';

const H = C.ui.home;

export interface ScrollThumb {
  /** Puts the thumb where a list scrolled by `scroll` stage units shows. */
  set(scroll: number): void;
}

/**
 * A thin rounded bar down the right edge of a scrolling list: `x` its left edge, `y` and `h` the view's top and height,
 * `content` the height of everything the list holds. Returns null when everything fits the view, so none shows.
 */
export function scrollThumb(scene: Phaser.Scene, x: number, y: number, h: number, content: number): ScrollThumb | null {
  if (content <= h) return null;
  const g = scene.add.graphics();
  const thumbH = Math.max(H.thumbMinH, (h * h) / content);
  const range = content - h;
  return {
    set(scroll: number): void {
      const at = y + (Math.min(Math.max(scroll, 0), range) / range) * (h - thumbH);
      g.clear().fillStyle(C.ui.colors.teal, H.thumbAlpha).fillRoundedRect(x, at, H.thumbW, thumbH, H.thumbW / 2);
    },
  };
}
