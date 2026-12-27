import Phaser from 'phaser';
import { C } from '../engine/constants';

type Graphics = Phaser.GameObjects.Graphics;
type Pt = { x: number; y: number };

const COLORS = C.ui.colors;
const WHITE = COLORS.white;
const LINE = COLORS.line;
const BURST = C.ui.splash.burst;
const BOLT = [[2, -7], [-4, 1], [0, 1], [-2, 7], [4, -1], [0, -1]];

/** A bubble of water centred at `cx`, `cy`, radius `r`: a thin film, a white rim and a highlight, so what is inside still shows. */
export function drawBubble(g: Graphics, cx: number, cy: number, r: number): void {
  const w = Math.max(2, 0.05 * r);
  g.fillStyle(COLORS.water, 0.2).fillCircle(cx, cy, r);
  g.lineStyle(w, WHITE, 1).strokeCircle(cx, cy, r - w / 2);
  g.lineStyle(1.8 * w, WHITE, 0.9).beginPath().arc(cx, cy, 0.8 * r, 1.12 * Math.PI, 1.42 * Math.PI).strokePath();
}

/** The bubble breaking at `cx`, `cy`, `t` 0..1 through it, `r` across: the water swells and thins out as drops fly and a few white lines spray up. */
export function drawBurst(g: Graphics, cx: number, cy: number, r: number, t: number): void {
  const k = 1 - t;
  g.fillStyle(COLORS.water, 0.5 * k).fillCircle(cx, cy, r * (0.55 + 0.5 * t));
  for (let i = 0; i < BURST.lines; i++) {
    const a = -Math.PI / 2 + (i - (BURST.lines - 1) / 2) * BURST.fan;
    g.lineStyle(BURST.lineW * r, WHITE, Math.max(0, 1 - 2 * t));
    g.lineBetween(cx + Math.cos(a) * r * (0.9 + 0.6 * t), cy + Math.sin(a) * r * (0.9 + 0.6 * t), cx + Math.cos(a) * r * (1.3 + 0.9 * t), cy + Math.sin(a) * r * (1.3 + 0.9 * t));
  }
  drawPop(g, cx, cy, r, t, COLORS.water, BURST.drops);
}

/** A landing of radius `r` at `cx`, `cy`, `t` 0..1 through it: a white rim spreads and fades as drops of `colour` fly out. */
export function drawPop(g: Graphics, cx: number, cy: number, r: number, t: number, colour: number = COLORS.water, drops = 6): void {
  const k = 1 - t;
  g.lineStyle(0.16 * r * k + 1, WHITE, k).strokeCircle(cx, cy, r * (1 + 0.6 * t));
  g.fillStyle(colour, k).lineStyle(0.07 * r, LINE, k);
  for (let i = 0; i < drops; i++) {
    const a = (i / drops) * 2 * Math.PI + 0.3;
    const d = r * (0.9 + 1.2 * t);
    const dr = 0.2 * r * (0.5 + 0.5 * k);
    g.fillCircle(cx + Math.cos(a) * d, cy + Math.sin(a) * d, dr);
    g.strokeCircle(cx + Math.cos(a) * d, cy + Math.sin(a) * d, dr);
  }
}

/** A bottle of water centred at `cx`, `cy`, `h` tall: a white cap, a body shaded down its right side, a label with a bolt. */
export function drawBottle(g: Graphics, cx: number, cy: number, h: number): void {
  const lw = 0.06 * h;
  const w = 0.44 * h;
  g.fillStyle(LINE, 1).fillRoundedRect(cx - 0.15 * h - lw, cy - 0.5 * h - lw, 0.3 * h + 2 * lw, 0.2 * h + lw, 0.06 * h);
  g.fillRoundedRect(cx - w / 2 - lw, cy - 0.38 * h - lw, w + 2 * lw, 0.88 * h + 2 * lw, 0.16 * h);
  g.fillStyle(WHITE, 1).fillRoundedRect(cx - 0.15 * h, cy - 0.5 * h, 0.3 * h, 0.1 * h, 0.03 * h);
  g.fillStyle(0x1187b3, 1).fillRoundedRect(cx - w / 2, cy - 0.38 * h, w, 0.88 * h, 0.12 * h);
  g.fillStyle(COLORS.water, 1).fillRoundedRect(cx - w / 2, cy - 0.38 * h, 0.72 * w, 0.88 * h, 0.12 * h);
  g.fillStyle(WHITE, 1).fillRect(cx - w / 2, cy - 0.1 * h, w, 0.34 * h);
  const bolt: Pt[] = BOLT.map(([x, y]) => ({ x: cx + (x / 7) * 0.13 * h, y: cy + 0.07 * h + (y / 7) * 0.13 * h }));
  g.fillStyle(COLORS.gold, 1).fillPoints(bolt, true);
  g.fillStyle(WHITE, 0.6).fillRoundedRect(cx - w / 2 + 0.06 * h, cy - 0.31 * h, 0.06 * h, 0.17 * h, 0.03 * h);
}
