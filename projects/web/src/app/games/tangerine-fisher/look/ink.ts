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

/** How long one pose shows, in ms, and the start of the pose that shows at `ms`: a print's parts move in steps. */
export const POSE_MS = 1000 / C.fish.posesPerSecond;
export const posed = (ms: number): number => Math.floor(ms / POSE_MS) * POSE_MS;

/** `[x, y]` pairs as points. */
export const pairs = (list: readonly (readonly number[])[]): Pt[] => list.map(([x, y]) => ({ x, y }));

/** A printed label's outline: a rectangle whose corners step in by `n`. `x, y` is the top left. */
export function labelPts(x: number, y: number, w: number, h: number, n: number): Pt[] {
  const r = x + w;
  const b = y + h;
  return pairs([[x + n, y], [r - n, y], [r - n, y + n], [r, y + n], [r, b - n], [r - n, b - n], [r - n, b], [x + n, b], [x + n, b - n], [x, b - n], [x, y + n], [x + n, y + n]]);
}

/** An ellipse as a few points for `Ink.print` to smooth. */
export const round = (x: number, y: number, rx: number, ry = rx, n = 10): Pt[] => arcPts(x, y, rx, ry, 0, Math.PI * 2, n).slice(0, n);

/** A curl from its outside in: clouds, plants, cheeks. */
export const curl = (x: number, y: number, r: number, turns = 1.6, a0 = 0, dir: 1 | -1 = 1): Pt[] =>
  Array.from({ length: 16 }, (_, i) => {
    const k = i / 15;
    const a = a0 + dir * k * turns * Math.PI * 2;
    return { x: x + Math.cos(a) * r * (1 - k * 0.86), y: y + Math.sin(a) * r * (1 - k * 0.86) };
  });

/** How a knife cuts a line: `rough` is how much its width swells, `taper` thins its ends (default: an open line's). */
export interface Cut { closed?: boolean; rough?: number; taper?: boolean; alpha?: number }

/** A line of uneven width through `pts`, as a closed point list. `seed` tells one line's swelling from another's. */
export function cutPts(pts: Pt[], width: number, seed: number, { closed = false, rough = 0.4, taper = !closed }: Cut = {}): Pt[] {
  const s = closed ? spline(pts, 7) : curve(pts, 7);
  if (closed) s.push(s[0]);
  const n = s.length;
  const left: Pt[] = [];
  const right: Pt[] = [];
  s.forEach((p, i) => {
    const a = i === 0 ? (closed ? s[n - 2] : p) : s[i - 1];
    const b = i === n - 1 ? (closed ? s[1] : p) : s[i + 1];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // a closed line's swelling fades out over its last points, so it meets its own start
    const swell = rough * (Math.sin(i * 0.7 + seed) * 0.6 + Math.sin(i * 1.9 + seed * 2.3) * 0.4) * (closed ? Math.min(1, i / 4, (n - 1 - i) / 4) : 1);
    const end = taper ? Math.min(1, 0.2 + Math.min(i, n - 1 - i) / (n * 0.2)) : 1;
    const w = (width / 2) * (1 + swell) * end;
    left.push({ x: p.x - ((b.y - a.y) / l) * w, y: p.y + ((b.x - a.x) / l) * w });
    right.push({ x: p.x + ((b.y - a.y) / l) * w, y: p.y - ((b.x - a.x) / l) * w });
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
  /** Lines cut so far: each swells in its own way, and the same drawing comes out the same every time. */
  private cuts = 0;
  private hold: ((p: Pt) => Pt) | null = null;
  private single: { color: number; lw: number } | null = null;

  constructor(readonly g: Phaser.GameObjects.Graphics) {}

  /** Everything drawn after this is scaled by `k` about the origin and moved to `(x, y)`: a drawing set inside a bigger one, such as a head in a portrait. Line widths scale too. */
  place(x = 0, y = 0, k = 1): this {
    this.ox = x;
    this.oy = y;
    this.k = k;
    return this;
  }

  /** Every shape drawn after this stops at the edges of `box`, for a print that runs off its paper. */
  within(box: Box): this {
    return this.inside(q => ({ x: Math.min(box.right, Math.max(box.left, q.x)), y: Math.min(box.bottom, Math.max(box.top, q.y)) }));
  }

  /** Every shape drawn after this has its points moved by `hold`, which keeps them inside some outline; null lets them go. */
  inside(hold: ((p: Pt) => Pt) | null): this {
    this.hold = hold;
    return this;
  }

  /** Every shape drawn after this is one flat colour with a line `lw` wide round it: a drawing's silhouette, a little larger. */
  flat(color: number, lw: number): this {
    this.single = { color, lw };
    return this;
  }

  private pt(p: Pt): Pt {
    return { x: this.ox + p.x * this.k, y: this.oy + p.y * this.k };
  }

  private pts(p: Pt[]): Pt[] {
    const placed = this.k === 1 && this.ox === 0 && this.oy === 0 ? p : p.map(q => this.pt(q));
    return this.hold ? placed.map(this.hold) : placed;
  }

  private grow(xs: number[], ys: number[], pad: number): void {
    this.box.left = Math.min(this.box.left, ...xs.map(x => x - pad));
    this.box.right = Math.max(this.box.right, ...xs.map(x => x + pad));
    this.box.top = Math.min(this.box.top, ...ys.map(y => y - pad));
    this.box.bottom = Math.max(this.box.bottom, ...ys.map(y => y + pad));
  }

  poly(pts: Pt[], fill: number, alpha = 1, lw = 0, line = INK, lineAlpha = 1): void {
    if (this.single) {
      fill = line = this.single.color;
      lw = this.single.lw;
    }
    const p = this.pts(pts);
    lw *= this.k;
    this.g.fillStyle(fill, alpha).fillPoints(p, true);
    if (lw > 0) this.g.lineStyle(lw, line, lineAlpha).strokePoints(p, true);
    this.grow(p.map(q => q.x), p.map(q => q.y), lw / 2);
  }

  circle(x: number, y: number, r: number, fill: number, alpha = 1, lw = 0): void {
    if (this.single) {
      fill = this.single.color;
      r += this.single.lw / 2;
    }
    const c = this.pt({ x, y });
    r *= this.k;
    lw *= this.k;
    this.g.fillStyle(fill, alpha).fillCircle(c.x, c.y, r);
    if (lw > 0) this.g.lineStyle(lw, INK, 1).strokeCircle(c.x, c.y, r);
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

  /** A key line cut in wood: through `pts`, of uneven width. */
  cut(pts: Pt[], width: number, color: number = C.print.ink, how: Cut = {}): void {
    this.poly(cutPts(pts, width, ++this.cuts, how), color, how.alpha ?? 1);
  }

  /** A shape as Đông Hồ prints it: its flat colour first, `off` out of register, then its key line. `lw` 0 leaves the colour alone. */
  print(pts: Pt[], fill: number, { lw = 3.2, off = 2, rough = 0.45 }: { lw?: number; off?: number; rough?: number } = {}): void {
    this.poly(spline(pts, 7).map(p => ({ x: p.x + off, y: p.y + off * 0.7 })), fill);
    if (lw > 0) this.cut(pts, lw, C.print.ink, { closed: true, rough });
  }
}
