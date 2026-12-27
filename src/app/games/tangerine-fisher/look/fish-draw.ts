import Phaser from 'phaser';
import { C } from '../constants';
import { Fin, FishLook, OnBody, V } from './fish-catalogue';
import { dress, Frame, Level } from './fish-dress';
import { Box, curl, curve, Ink, pairs, Pt, round, spline } from './ink';
import { swingAt } from './swim-wave';

type Graphics = Phaser.GameObjects.Graphics;

const { ink: INK, paper: PAPER, white: WHITE, red: RED, yellow: YELLOW, green: GREEN, indigo: INDIGO, pink: PINK, leaf: LEAF, foam: FOAM } = C.print;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The rainbow's plates, nose side first. A step of the rainbow moves them one place. */
const RAINBOW = [RED, YELLOW, GREEN, INDIGO, PINK, LEAF, WHITE, FOAM];
export const PHASES = RAINBOW.length;
/** How far out the player's own edge stands. */
export const EDGE = 12;

/** How a fish is drawn: `step` the rainbow's turn or null, `inked` after a jellyfish had it, `edge` its yellow outer edge alone. */
export interface FishStyle { step: number | null; inked: boolean; edge: boolean; bare: boolean }
export const PLAIN: FishStyle = { step: null, inked: false, edge: false, bare: false };

interface Shape extends Frame {
  look: FishLook;
  level: Level;
  /** Half the body's height at `u`, above and below. */
  half: (u: number, v: number) => number;
  length: number;
  body: Pt[];
}

export function hue(h: number, s = 0.85, v = 1): number {
  const c = Phaser.Display.Color.HSVToRGB(((h % 1) + 1) % 1, s, v) as Phaser.Types.Display.ColorObject;
  return Phaser.Display.Color.GetColor(c.r, c.g, c.b);
}

export function hueCss(h: number): string {
  return `#${hue(h).toString(16).padStart(6, '0')}`;
}

function shapeOf(look: FishLook, level: Level): Shape {
  const size = C.fish.sizes[level];
  const length = look.length * size;
  const tallest = lerp(look.half[0], look.half[1], level * 0.32) * size;
  const profile = (u: number): number => {
    const k = Math.max(0, Math.min(1, u));
    const oval = Math.max(0, Math.sin(Math.PI * k ** 0.74)) ** (look.tall ? 1.05 : 0.72);
    const e = Math.max(0, (k - 0.45) / 0.55);
    return tallest * Math.hypot(oval, look.neck * e * e * (3 - 2 * e));
  };
  const half = (u: number, v: number): number => profile(u) * (v > 0 ? 1.06 : 1);
  const P = (u: number, v: number): Pt => ({ x: (0.5 - u) * length, y: v * half(u, v) });
  const us = [0, 0.05, 0.14, 0.27, 0.42, 0.58, 0.74, 0.88, 1];
  return {
    look, level, size, length, half, P,
    at: (u, v, dx, dy) => { const p = P(u, v); return { x: p.x + dx, y: p.y + dy }; },
    J: (dx, dy) => ({ x: -length / 2 + dx * size, y: dy * size }),
    body: [...us.map(u => P(u, -1)), ...us.slice(1, -1).reverse().map(u => P(u, 1))],
  };
}

/** Where the tail turns, in the fish's space. */
export function jointOf(look: FishLook, level: Level): Pt {
  return { x: -lengthOf(look, level) * 0.42, y: 0 };
}

/** The body's length, nose to tail root. */
export const lengthOf = (look: FishLook, level: Level): number => look.length * C.fish.sizes[level];

/** Holds a drawing inside the body's outline: a point past the back or the belly stops there, under the key line. */
const insideBody = (s: Shape) => (p: Pt): Pt => {
  const x = Math.max(-s.length / 2, Math.min(s.length / 2, p.x));
  const u = 0.5 - x / s.length;
  return { x, y: Math.max(-s.half(u, -1), Math.min(s.half(u, 1), p.y)) };
};

const place = (s: Shape, p: V | OnBody): Pt => {
  if (p.length === 2) return s.J(p[0], p[1]);
  const q = s.P(p[0], p[1]);
  return { x: q.x + p[2] * s.size, y: q.y + p[3] * s.size };
};

function drawFin(ink: Ink, s: Shape, fin: Fin, style: FishStyle): void {
  const { look, level } = s;
  const spread = look.spread[level];
  const [a, b] = fin.root.map(p => place(s, p));
  const tips = (fin.tips as readonly (V | OnBody)[]).map(p => place(s, p));
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const from = (p: Pt, k: number): Pt => ({ x: mid.x + (p.x - mid.x) * k, y: mid.y + (p.y - mid.y) * k });
  const pts = (k: number, root: number): Pt[] => [from(a, root), ...tips.map(p => from(p, k)), from(b, root)];
  const fill = style.inked ? INK : look.fin;
  const line = fill === INDIGO || fill === INK ? PAPER : INK;
  ink.print(pts(spread, 1), level && !style.inked ? look.fringe : fill, { lw: 2.9 });
  if (level) ink.print(pts(spread * (level === 2 ? 0.7 : 0.8), 0.96), fill, { lw: 1.8, off: 0 });
  if (fin.tail && style.step !== null) rainbow(ink, pts(spread, 1), style.step);
  const edge = curve(tips, 6);
  const n = Math.max(3, Math.round(fin.rays * 0.9));
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    const tip = edge[Math.round(k * (edge.length - 1))];
    const root = { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) };
    const reach = spread * (level ? 0.72 : 0.86);
    ink.cut([root, from({ x: lerp(root.x, tip.x, 0.5), y: lerp(root.y, tip.y, 0.45) }, reach), from(tip, reach)], 1.6, line);
    if (level === 2) { const dot = from(tip, spread * 0.86); ink.circle(dot.x, dot.y, 2.1, look.fringe === RED && !style.inked ? PAPER : line); }
  }
}

/** Upright plates of colour across a fin. */
function rainbow(ink: Ink, pts: Pt[], step: number): void {
  const outline = spline(pts, 7);
  const x0 = Math.min(...outline.map(p => p.x));
  const x1 = Math.max(...outline.map(p => p.x));
  const w = (x1 - x0) / PHASES;
  for (let i = 0; i < PHASES; i++) {
    const strip = between(outline, x1 - (i + 1) * w, x1 - i * w);
    if (strip.length > 2) ink.poly(strip, RAINBOW[(i + step) % PHASES]);
  }
  ink.cut(pts, 2.9, INK, { closed: true, rough: 0.45 });
}

/** A polygon's part with `x0 <= x <= x1`. */
function between(pts: Pt[], x0: number, x1: number): Pt[] {
  const clip = (poly: Pt[], x: number, side: 1 | -1): Pt[] => poly.flatMap((p, i) => {
    const q = poly[(i + poly.length - 1) % poly.length];
    const inP = (p.x - x) * side >= 0;
    const inQ = (q.x - x) * side >= 0;
    const cross = { x, y: q.y + ((p.y - q.y) * (x - q.x)) / (p.x - q.x || 1) };
    return inP === inQ ? (inP ? [p] : []) : inP ? [cross, p] : [cross];
  });
  return clip(clip(pts, x0, 1), x1, -1);
}

/** A few scale marks at the start, then rows, then patterned mail. */
function drawScales(ink: Ink, s: Shape): void {
  const { look, level, length } = s;
  if (['angel', 'clown', 'puffer'].includes(look.id) || (look.id === 'tangerine' && level === 2)) return;
  const line = look.id === 'tang' || look.id === 'betta' ? PAPER : INK;
  const x0 = s.P(0.4, 0).x;
  for (let i = 0; i < Math.ceil((length * 0.56) / 9); i++) {
    for (let j = -7; j < 8; j++) {
      const x = x0 - i * 9;
      const y = j * 9.5 + (i % 2) * 4.75;
      const room = s.half(0.5 - x / length, y);
      if (Math.abs(y) > room - 3 || (look.id === 'tang' && level === 2 && y > room * 0.3)) continue;
      if (level === 0 && (i % 2 || Math.abs(y) > room * 0.62)) continue;
      if (level === 2 && (i + j) % 2 === 0) ink.poly(pairs([[x, y - 4.4], [x - 4, y - 3], [x - 5.6, y], [x - 4, y + 3], [x, y + 4.4]]), look.fringe);
      ink.cut(pairs([[x, y - 4.6], [x - 5.8, y], [x, y + 4.6]]), level ? 1.5 : 1.7, line);
      if (level === 2) ink.circle(x - 1.6, y, 1.1, line);
    }
  }
}

/** Round and young, then ringed, then a folk mask's with its brow. */
function drawFace(ink: Ink, s: Shape, inked: boolean): void {
  const { look, level, P } = s;
  const line = look.body === INDIGO || inked ? PAPER : INK;
  const e = P(0.165, -0.2);
  const r = 6.6 * [1, 1.2, 1.4][level];
  ink.print(round(e.x, e.y, r), WHITE, { lw: 2.5, off: 0.4 });
  if (level) ink.circle(e.x + 0.6, e.y, r * 0.68, level === 2 ? RED : YELLOW, 1);
  ink.circle(e.x + 0.9, e.y, r * (level ? 0.38 : 0.5), INK);
  const m = P(0.015, 0.3);
  if (level < 2) {
    ink.cut(pairs([[e.x - 8, e.y - r], [e.x, e.y - r - 4], [e.x + 8, e.y - r]]), 1.8, line);
    ink.cut(pairs([[m.x + 2, m.y], [m.x - 4, m.y + 3], [m.x - 9, m.y]]), 2.1, line);
    return;
  }
  const brow = pairs([[e.x - r - 9, e.y - r * 1.35], [e.x - r * 0.4, e.y - r * 1.42], [e.x + r + 2, e.y - r * 0.72]]);
  ink.cut(brow, 6.4, line);
  ink.cut(curl(brow[0].x + 1, brow[0].y - 4, 5, 1.1, 1.57, -1), 2.2, line);
  ink.cut(pairs([[m.x + 3, m.y - 2], [m.x - 6, m.y + 5], [m.x - 16, m.y + 1]]), 3, line);
  ink.cut(pairs([[m.x, m.y + 6], [m.x - 6, m.y + 8], [m.x - 11, m.y + 6]]), 1.6, line);
}

/** The jellyfish's ink: poured over the back, running down in drops past the belly. */
function drawInked(ink: Ink, s: Shape): void {
  const { P, size } = s;
  ink.inside(insideBody(s));
  ink.poly(spline([P(-0.05, -1.4), P(0, -0.1), P(0.14, 0.34), P(0.24, 0.02), P(0.36, 0.5), P(0.48, 0.12), P(0.6, 0.62), P(0.72, 0.18), P(0.86, 0.6), P(1.05, 0.3), P(1.05, -1.4), ...[0.85, 0.65, 0.45, 0.25, 0.1].map(u => P(u, -1.4))], 7), INK);
  ink.inside(null);
  for (const [u, h] of [[0.36, 17], [0.6, 24], [0.86, 13]]) {
    const p = P(u, 0.9);
    ink.poly(spline(pairs([[p.x - 3.4 * size, p.y - 6], [p.x - 2 * size, p.y + h * 0.5 * size], [p.x - 3.6 * size, p.y + h * size], [p.x, p.y + (h + 4) * size], [p.x + 3.6 * size, p.y + h * size], [p.x + 2 * size, p.y + h * 0.5 * size], [p.x + 3.4 * size, p.y - 6]]), 7), INK);
  }
  const shine = P(0.52, -0.62);
  ink.cut(pairs([[shine.x + 13 * size, shine.y + 2], [shine.x, shine.y - 2 * size], [shine.x - 13 * size, shine.y + 2]]), 3, PAPER);
}

const inkFor = (g: Graphics, style: FishStyle): Ink => (style.edge ? new Ink(g).flat(YELLOW, EDGE) : new Ink(g));

/** Everything but the tail, about the middle of the body. */
export function drawBody(g: Graphics, look: FishLook, level: Level, style: FishStyle): Box {
  const s = shapeOf(look, level);
  const ink = inkFor(g, style);
  const maned = ['tang', 'betta', 'koi'].includes(look.id);
  if (!maned) dress(ink, look, level, 'back', s);
  for (const fin of look.fins) if (!fin.tail) drawFin(ink, s, fin, style);
  if (maned) dress(ink, look, level, 'back', s);
  ink.print(s.body, look.body, { lw: 0 });
  ink.inside(insideBody(s));
  dress(ink, look, level, 'skin', s);
  if (!style.bare) drawScales(ink, s);
  ink.inside(null);
  ink.cut(s.body, 3.5, INK, { closed: true, rough: 0.45 });
  const line = look.body === INDIGO ? PAPER : INK;
  ink.cut([s.P(0.3, -0.78), s.P(0.375, 0), s.P(0.3, 0.82)], 2.8, line);
  if (level) ink.cut([s.P(0.33, -0.66), s.P(0.4, 0), s.P(0.33, 0.7)], 1.6, line);
  if (level === 2 && look.id !== 'clown') { const c = s.P(0.255, 0.42); ink.cut(curl(c.x, c.y, 7, 1.4), 1.9, line); }
  if (style.inked) drawInked(ink, s);
  drawPectoral(ink, s, style.inked);
  dress(ink, look, level, 'front', s);
  drawFace(ink, s, style.inked);
  return ink.box;
}

function drawPectoral(ink: Ink, s: Shape, inked: boolean): void {
  const { look, level, size } = s;
  const c = s.P(0.43, 0.32);
  const k = size * (1 + level * 0.12);
  const on = (list: number[][]): Pt[] => list.map(([x, y]) => ({ x: c.x + x * k, y: c.y + y * k }));
  const fill = inked ? INK : look.fin === look.body ? WHITE : look.fin;
  const line = fill === INDIGO || fill === INK ? PAPER : INK;
  ink.print(on([[0, 0], [-9, -5], [-21, 1], [-19, 8], [-7, 9]]), fill, { lw: 2.4, off: 1 });
  for (let i = 0; i < 2 + level; i++) { const y = (i * 6) / (1 + level); ink.cut(on([[-6, y], [-17, 1 + y]]), 1.4, line); }
}

/** The tail about its joint, where the fish places it. */
export function drawTail(g: Graphics, look: FishLook, level: Level, style: FishStyle): Box {
  const s = shapeOf(look, level);
  const j = jointOf(look, level);
  const ink = inkFor(g, style).place(-j.x, -j.y);
  dress(ink, look, level, 'tail', s);
  for (const fin of look.fins) if (fin.tail) drawFin(ink, s, fin, style);
  return ink.box;
}

/** The farthest a fish reaches as it swims, about its own middle. */
export type Reach = Box;
const reaches = new Map<string, Reach>();

/** What a fish covers through the whole wave of a fast swim. Measured once. */
export function reachOf(look: FishLook, level: Level, inked: boolean): Reach {
  const key = `${look.id}:${level}:${inked}`;
  const known = reaches.get(key);
  if (known) return known;
  // the highest and the lowest point of every quarter unit of its length: no other can reach farther
  const ends = new Map<number, [top: Pt, bottom: Pt]>();
  const traced = (draw: (g: Graphics) => Box, dx: number): void => {
    const take = (list: Pt[]): void => {
      for (const q of list) {
        const p = { x: q.x + dx, y: q.y };
        const at = Math.round(p.x * 4);
        const pair = ends.get(at);
        if (!pair) ends.set(at, [p, p]);
        else if (p.y < pair[0].y) pair[0] = p;
        else if (p.y > pair[1].y) pair[1] = p;
      }
    };
    const quiet: Record<string, (...a: never[]) => unknown> = {
      fillStyle: () => quiet, lineStyle: () => quiet,
      fillPoints: (list: Pt[]) => { take(list); return quiet; }, strokePoints: (list: Pt[]) => { take(list); return quiet; },
      fillCircle: (x: number, y: number, r: number) => { take(round(x, y, r * 1.06)); return quiet; }, strokeCircle: (x: number, y: number, r: number) => { take(round(x, y, r * 1.06)); return quiet; },
    };
    draw(quiet as unknown as Graphics);
  };
  const style = { ...PLAIN, inked };
  traced(g => drawBody(g, look, level, style), 0);
  traced(g => drawTail(g, look, level, style), jointOf(look, level).x);
  const reach: Reach = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const pair of ends.values()) for (const p of pair) {
    const swing = swingAt(p.x, lengthOf(look, level), look.swing ?? 1);
    reach.left = Math.min(reach.left, p.x); reach.right = Math.max(reach.right, p.x);
    reach.top = Math.min(reach.top, p.y - swing); reach.bottom = Math.max(reach.bottom, p.y + swing);
  }
  reaches.set(key, reach);
  return reach;
}
