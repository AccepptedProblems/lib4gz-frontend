import Phaser from 'phaser';
import { C } from '../constants';

/**
 * The drawing kit every drawing under `look/` uses: shapes as point lists, drawn through a
 * recorder that keeps the box of everything drawn. It draws with the few Graphics calls that the
 * specs' recording stand-in understands.
 */

export type Pt = { x: number; y: number };
export interface Box { left: number; right: number; top: number; bottom: number }

const INK = C.fish.ink;

/** A closed Catmull-Rom curve through `pts`. A repeated point makes a corner. */
export function spline(pts: Pt[], per = 4): Pt[] {
  const n = pts.length;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  return out;
}

/** An open Catmull-Rom curve through `pts`: the end points stay. */
export function curve(pts: Pt[], per = 6): Pt[] {
  const n = pts.length;
  const out: Pt[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  out.push(pts[n - 1]);
  return out;
}

/** The points of an arc of an ellipse, `a0` to `a1` in radians (0 is +x, y grows down). */
export function arcPts(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 20): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
  });
}

/** A rounded rectangle as a closed point list. `x, y` is the top left. */
export function rrectPts(x: number, y: number, w: number, h: number, r: number): Pt[] {
  const k = Math.min(r, w / 2, h / 2);
  const q = Math.PI / 2;
  return [
    ...arcPts(x + w - k, y + k, k, k, -q, 0, 5),
    ...arcPts(x + w - k, y + h - k, k, k, 0, q, 5),
    ...arcPts(x + k, y + h - k, k, k, q, 2 * q, 5),
    ...arcPts(x + k, y + k, k, k, 2 * q, 3 * q, 5),
  ];
}

/** The ribbon of constant width round an open centre line, as a closed point list. `taper` shrinks the width to that share at the end. */
export function ribbonPts(center: Pt[], width: number, taper = 1): Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  center.forEach((p, i) => {
    const a = center[Math.max(0, i - 1)];
    const b = center[Math.min(center.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / l;
    const ny = (b.x - a.x) / l;
    const w = (width / 2) * (1 - (1 - taper) * (i / Math.max(1, center.length - 1)));
    left.push({ x: p.x + nx * w, y: p.y + ny * w });
    right.push({ x: p.x - nx * w, y: p.y - ny * w });
  });
  return [...left, ...right.reverse()];
}

export const union = (a: Box, b: Box): Box => ({ left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) });
export const offset = (b: Box, dx: number, dy: number): Box => ({ left: b.left + dx, right: b.right + dx, top: b.top + dy, bottom: b.bottom + dy });

/** A recorder of what is drawn: the box of everything, with line widths. */
export class Ink {
  box: Box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  /** Where `place` put the origin, and the scale of everything drawn after it. */
  private ox = 0;
  private oy = 0;
  private k = 1;

  constructor(readonly g: Phaser.GameObjects.Graphics) {}

  /** Everything drawn after this is scaled by `k` about the origin and moved to `(x, y)`: a drawing set inside a bigger one, such as a jellyfish in a strip. Line widths scale too. */
  place(x = 0, y = 0, k = 1): this {
    this.ox = x;
    this.oy = y;
    this.k = k;
    return this;
  }

  private pt(p: Pt): Pt {
    return { x: this.ox + p.x * this.k, y: this.oy + p.y * this.k };
  }

  private pts(p: Pt[]): Pt[] {
    return this.k === 1 && this.ox === 0 && this.oy === 0 ? p : p.map(q => this.pt(q));
  }

  private grow(xs: number[], ys: number[], pad: number): void {
    this.box.left = Math.min(this.box.left, ...xs.map(x => x - pad));
    this.box.right = Math.max(this.box.right, ...xs.map(x => x + pad));
    this.box.top = Math.min(this.box.top, ...ys.map(y => y - pad));
    this.box.bottom = Math.max(this.box.bottom, ...ys.map(y => y + pad));
  }

  poly(pts: Pt[], fill: number, alpha = 1, lw = 0, line = INK, lineAlpha = 1): void {
    const p = this.pts(pts);
    lw *= this.k;
    this.g.fillStyle(fill, alpha).fillPoints(p, true);
    if (lw > 0) this.g.lineStyle(lw, line, lineAlpha).strokePoints(p, true);
    this.grow(p.map(q => q.x), p.map(q => q.y), lw / 2);
  }

  outline(pts: Pt[], lw: number): void {
    const p = this.pts(pts);
    lw *= this.k;
    this.g.lineStyle(lw, INK, 1).strokePoints(p, true);
    this.grow(p.map(q => q.x), p.map(q => q.y), lw / 2);
  }

  circle(x: number, y: number, r: number, fill: number, alpha = 1, lw = 0): void {
    const c = this.pt({ x, y });
    r *= this.k;
    lw *= this.k;
    this.g.fillStyle(fill, alpha).fillCircle(c.x, c.y, r);
    if (lw > 0) this.g.lineStyle(lw, INK, 1).strokeCircle(c.x, c.y, r);
    this.grow([c.x - r, c.x + r], [c.y - r, c.y + r], lw / 2);
  }

  ellipse(x: number, y: number, w: number, h: number, fill: number, alpha = 1, lw = 0): void {
    const c = this.pt({ x, y });
    w *= this.k;
    h *= this.k;
    lw *= this.k;
    this.g.fillStyle(fill, alpha).fillEllipse(c.x, c.y, w, h);
    if (lw > 0) this.g.lineStyle(lw, INK, 1).strokeEllipse(c.x, c.y, w, h);
    this.grow([c.x - w / 2, c.x + w / 2], [c.y - h / 2, c.y + h / 2], lw / 2);
  }

  /** A circle's edge alone, in any colour. */
  ring(x: number, y: number, r: number, lw: number, color: number, alpha = 1): void {
    const c = this.pt({ x, y });
    r *= this.k;
    lw *= this.k;
    this.g.lineStyle(lw, color, alpha).strokeCircle(c.x, c.y, r);
    this.grow([c.x - r, c.x + r], [c.y - r, c.y + r], lw / 2);
  }

  /** A closed outline alone, in any colour. */
  frame(pts: Pt[], lw: number, color: number, alpha = 1): void {
    const p = this.pts(pts);
    lw *= this.k;
    this.g.lineStyle(lw, color, alpha).strokePoints(p, true);
    this.grow(p.map(q => q.x), p.map(q => q.y), lw / 2);
  }

  /** A straight line. */
  segment(a: Pt, b: Pt, lw: number, color: number, alpha = 1): void {
    const p = this.pt(a);
    const q = this.pt(b);
    lw *= this.k;
    this.g.lineStyle(lw, color, alpha).lineBetween(p.x, p.y, q.x, q.y);
    this.grow([p.x, q.x], [p.y, q.y], lw / 2);
  }

  /** An open line. */
  line(pts: Pt[], lw: number, color = INK, alpha = 1): void {
    const p = this.pts(pts);
    lw *= this.k;
    this.g.lineStyle(lw, color, alpha).strokePoints(p, false);
    this.grow(p.map(q => q.x), p.map(q => q.y), lw / 2);
  }

  /** A rounded rectangle. `x, y` is the top left. */
  rrect(x: number, y: number, w: number, h: number, r: number, fill: number, alpha = 1, lw = 0, line = INK, lineAlpha = 1): void {
    this.poly(rrectPts(x, y, w, h, r), fill, alpha, lw, line, lineAlpha);
  }

  /** A thick open stroke with ink edges: a fat line drawn as a ribbon. */
  tube(center: Pt[], width: number, fill: number, taper = 1, alpha = 1, lw = 3, lineAlpha = 1): void {
    this.poly(ribbonPts(center, width, taper), fill, alpha, lw, INK, lineAlpha);
  }
}
