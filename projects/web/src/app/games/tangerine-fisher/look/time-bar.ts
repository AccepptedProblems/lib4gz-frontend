import Phaser from 'phaser';
import { C } from '../constants';

const B = C.round.timeBar;

export interface TimeBar {
  object: Phaser.GameObjects.Graphics;
  /** What it shows now. */
  readonly fraction: number;
  readonly color: number;
  /** Fills `fraction` (0 to 1) of the bar from its left end, in `color`. Draws only when something changed. */
  set(fraction: number, color: number): void;
}

/** The colour of the time left: green above a half, amber down to a quarter, red below. */
export function timeColor(fraction: number): number {
  return fraction > B.half ? B.green : fraction >= B.quarter ? B.amber : B.red;
}

/**
 * A bar along the top edge of a box whose top left is `x, y` and width `w`, inside its rounded corners. The scene sets
 * it every frame.
 */
export function timeBar(scene: Phaser.Scene, x: number, y: number, w: number): TimeBar {
  const g = scene.add.graphics();
  const left = x + C.ui.panel.radius;
  const full = w - 2 * C.ui.panel.radius;
  const top = y + B.top;
  let drawn = -1;
  let drawnColor = -1;
  const bar: TimeBar = {
    object: g,
    fraction: 1,
    color: B.green,
    set(fraction: number, color: number): void {
      const f = Math.min(Math.max(Number.isFinite(fraction) ? fraction : 0, 0), 1);
      (bar as { fraction: number }).fraction = f;
      (bar as { color: number }).color = color;
      const px = Math.round(full * f);
      if (px === drawn && color === drawnColor) return;
      drawn = px;
      drawnColor = color;
      g.clear().fillStyle(B.track, B.trackAlpha).fillRect(left, top, full, B.h);
      if (px > 0) g.fillStyle(color, 1).fillRect(left, top, px, B.h);
      g.lineStyle(2, B.track, 1).strokeRect(left, top, full, B.h);
    },
  };
  bar.set(1, B.green);
  return bar;
}
