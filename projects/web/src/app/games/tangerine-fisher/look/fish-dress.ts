import { C } from '../constants';
import { FishLook } from './fish-catalogue';
import { curl, Ink, pairs, Pt, round } from './ink';

/**
 * What each fish wears at each of its three sizes: 0 at the start, 1 at three in a row, 2 at six. Every size is cut on
 * its own at its true size, with lines of one thickness, never one drawing enlarged.
 */

export type Level = 0 | 1 | 2;
/** `tail` and `back` lie behind the body, `skin` stays inside its outline, `front` lies over it. */
export type Side = 'tail' | 'back' | 'skin' | 'front';

/** A fish's own space at its size: `P` a place on the body, `at` the same with an offset, `J` a place off the tail's root. */
export interface Frame {
  size: number;
  P: (u: number, v: number) => Pt;
  at: (u: number, v: number, dx: number, dy: number) => Pt;
  J: (dx: number, dy: number) => Pt;
}

const { ink: INK, paper: PAPER, white: WHITE, red: RED, yellow: YELLOW, green: GREEN, indigo: INDIGO, pink: PINK, leaf: LEAF } = C.print;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const line = (ink: Ink, pts: Pt[], w: number, color: number = INK): void => ink.cut(pts, w, color, { rough: 0.5 });
/** Straight-sided: every point doubled, which `spline` keeps as a corner. */
const sharp = (pts: Pt[]): Pt[] => pts.flatMap(p => [p, p]);

function flame(ink: Ink, at: Pt, w: number, h: number, lean: number, fill: number, inner: number): void {
  const pts = (k: number, d: number): Pt[] => pairs([
    [at.x - w * k, at.y - d], [at.x - w * 0.95 * k + lean * 0.25, at.y - h * 0.42 * k - d], [at.x + lean * k, at.y - h * k - d],
    [at.x + w * 0.35 * k + lean * 0.45, at.y - h * 0.5 * k - d], [at.x + w * k, at.y - d],
  ]);
  ink.print(pts(1, 0), fill, { lw: 2.6, off: 1.2 });
  ink.print(pts(0.52, 2), inner, { lw: 0, off: 0 });
}

function blossom(ink: Ink, at: Pt, r: number, fill: number = WHITE): void {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    ink.print(round(at.x + Math.cos(a) * r * 0.62, at.y + Math.sin(a) * r * 0.62, r * 0.46, r * 0.46, 7), fill, { lw: 1.7, off: 0.5 });
  }
  ink.print(round(at.x, at.y, r * 0.3, r * 0.3, 7), YELLOW, { lw: 1.5, off: 0 });
}

/** A leaf or a feather: `length` along `angle` from its foot. */
function leaf(ink: Ink, at: Pt, angle: number, length: number, width: number, fill: number = GREEN): void {
  const q = (k: number, v: number): Pt => ({ x: at.x + Math.cos(angle) * length * k - Math.sin(angle) * width * v, y: at.y + Math.sin(angle) * length * k + Math.cos(angle) * width * v });
  ink.print([q(0, 0), q(0.3, -0.9), q(0.68, -0.75), q(1, 0), q(0.68, 0.75), q(0.3, 0.9)], fill, { lw: 2.2, off: 1 });
  line(ink, [q(0.08, 0), q(0.5, 0.06), q(0.88, 0)], 1.3, fill === WHITE || fill === YELLOW ? INK : PAPER);
}

function bolt(ink: Ink, at: Pt, size: number, turn: number): void {
  const pts = [[2, -20], [-8, 2], [-1, 1], [-6, 20], [9, -4], [1, -3], [9, -20]].map(([x, y]) => ({
    x: at.x + (x * Math.cos(turn) - y * Math.sin(turn)) * size, y: at.y + (x * Math.sin(turn) + y * Math.cos(turn)) * size,
  }));
  ink.print(sharp(pts), YELLOW, { lw: 2.4, off: 1.4 });
}

/** A peacock's eye. */
function eyespot(ink: Ink, at: Pt, r: number): void {
  ink.print(round(at.x, at.y, r, r, 8), YELLOW, { lw: 1.6, off: 0 });
  ink.circle(at.x, at.y, r * 0.68, RED);
  ink.circle(at.x, at.y, r * 0.36, INK);
}

function plume(ink: Ink, foot: Pt, tip: Pt, r: number): void {
  const stem = [foot, { x: (foot.x + tip.x) / 2, y: (foot.y + tip.y) / 2 - 3 }, tip];
  ink.cut(stem, 4.4);
  ink.cut(stem, 1.8, GREEN);
  ink.print(round(tip.x, tip.y, r * 1.15, r * 1.15, 8), GREEN, { lw: 2.2, off: 0.8 });
  eyespot(ink, tip, r * 0.62);
}

/** One row of a peacock's fan, the outer feathers first so the middle one lies on top. */
function fan(ink: Ink, root: Pt, angles: number[], gap: number, length: number, spot: number, fill: number): void {
  const pt = (a: number, d: number): Pt => ({ x: root.x + Math.cos(a) * d, y: root.y + Math.sin(a) * d });
  for (const a of angles) {
    ink.print([pt(a, 14), pt(a - gap * 0.95, length * 0.55), pt(a - gap * 1.05, length * 0.86), pt(a, length), pt(a + gap * 1.05, length * 0.86), pt(a + gap * 0.95, length * 0.55)], fill, { lw: 2.4, off: 1 });
    line(ink, [pt(a, 20), pt(a, length * 0.5), pt(a, length * 0.72)], 1.5, PAPER);
    for (const k of [0.45, 0.57]) for (const d of [-1, 1]) line(ink, [pt(a, length * k), pt(a + d * gap * 0.3, length * (k + 0.045)), pt(a + d * gap * 0.62, length * (k + 0.08))], 1.2, PAPER);
    eyespot(ink, pt(a, length * 0.84), spot);
  }
}

type Dress = (ink: Ink, level: Level, side: Side, f: Frame) => void;

const DRESS: Record<string, Dress> = {
  tangerine(ink, level, side, { P, at, size }) {
    if (side === 'skin' && level) for (const [u, v] of [[0.5, 0.55], [0.62, 0.1], [0.74, 0.5], [0.46, -0.55]]) { const p = P(u, v); line(ink, curl(p.x, p.y, 5.5, 1.2), 1.7); }
    if (side !== 'front') return;
    const top = at(0.4, -1, 0, 1);
    if (level < 2) {
      leaf(ink, top, -2.5, 20 * size, 5 * size);
      leaf(ink, top, -0.75, 17 * size, 5 * size);
      if (level === 1) blossom(ink, { x: top.x + 2, y: top.y - 2 }, 13);
      return;
    }
    for (let r = 0; r < 2; r++) for (let i = 0; i < 4 - r; i++) leaf(ink, P(0.86 - i * 0.125 - r * 0.05, -0.92 + r * 0.5), 2.5 - r * 0.3, 29, 9, i % 2 ? GREEN : LEAF);
    leaf(ink, { x: top.x - 26, y: top.y }, -2.35, 32, 9);
    for (const [u, r, fill] of [[0.6, 11, WHITE], [0.17, 11, WHITE], [0.49, 14, PINK], [0.27, 14, PINK], [0.38, 18, WHITE]]) blossom(ink, at(u, -1, 0, -3), r, fill);
    const fruit = P(0.71, -1);
    line(ink, [fruit, { x: fruit.x - 6, y: fruit.y - 14 }], 3);
    ink.print(round(fruit.x - 7, fruit.y - 21, 8.5), YELLOW, { lw: 2.4 });
  },
  clown(ink, level, side, { P, at }) {
    if (side === 'skin') {
      if (level === 2) for (let i = 0; i < 5; i++) for (let j = -2; j < 3; j++) {
        const x = P(0.53, 0).x - i * 13;
        const y = j * 22 + (i % 2) * 11;
        ink.print(sharp(pairs([[x, y - 10], [x + 6.5, y], [x, y + 10], [x - 6.5, y]])), (i + j) % 2 ? YELLOW : INDIGO, { lw: 1.6, off: 0 });
      }
      band(ink, P, 0.33, 0.055, WHITE);
      band(ink, P, 0.64, 0.06, WHITE);
      return;
    }
    if (side !== 'front' || !level) return;
    const n = level === 2 ? 9 : 6;
    const w = level === 2 ? 20 : 13;
    for (let i = 0; i < n; i++) {
      const v0 = -1.04 + (i * 2.08) / n;
      const v1 = v0 + 2.08 / n;
      const a = P(0.33, v0);
      const b = P(0.33, v1);
      const tip = { x: (a.x + b.x) / 2 - w - 1.8 * (1 - ((v0 + v1) / 2) ** 2), y: (a.y + b.y) / 2 };
      ink.print([a, { x: a.x - w / 2, y: a.y + 1 }, tip, { x: b.x - w / 2, y: b.y - 1 }, b, { x: (a.x + b.x) / 2 + 3, y: tip.y }], i % 2 ? YELLOW : level === 2 ? INDIGO : WHITE, { lw: 2.2, off: 0.8 });
      ink.print(round(tip.x, tip.y, 3.4, 3.4, 7), YELLOW, { lw: 1.6, off: 0 });
    }
    if (level < 2) return;
    const q = at(0.2, -1, 0, 4);
    const from = (list: number[][], s = 1): Pt[] => list.map(([x, y]) => ({ x: q.x + x * s, y: q.y + y }));
    for (const [s, fill] of [[-1, INDIGO], [1, RED]]) {
      ink.print(from([[-2, -2], [2, -24], [16, -40], [35, -31], [39, -17], [27, -19], [18, -1]], s), fill);
      ink.print(round(q.x + 39 * s, q.y - 11, 6), YELLOW, { lw: 2.2, off: 0 });
    }
    ink.print(from([[-22, -5], [0, -10], [22, -4], [21, 5], [0, 0], [-21, 5]]), YELLOW, { lw: 2.6 });
  },
  puffer(ink, level, side, { P, at }) {
    if (side === 'back') {
      const n = [11, 13, 15][level];
      const h = [7, 14, 23][level];
      for (let i = 0; i < n; i++) for (const v of [-1, 1]) {
        const u = 0.16 + (i * 0.74) / n;
        const q = P(u, v * 0.94);
        const lean = (0.5 - u) * 14;
        if (level === 0) { line(ink, pairs([[q.x, q.y], [q.x + lean * 0.1, q.y + v * 5], [q.x + lean * 0.2, q.y + v * (h + 3)]]), 2.4); continue; }
        const tip = { x: q.x + lean * level * 0.8, y: q.y + v * h };
        ink.print([{ x: q.x - 6, y: q.y }, { x: (q.x - 5 + tip.x) / 2, y: (q.y + tip.y) / 2 }, tip, { x: (q.x + 5 + tip.x) / 2, y: (q.y + tip.y) / 2 }, { x: q.x + 6, y: q.y }], level === 2 ? (i % 2 ? RED : YELLOW) : WHITE, { lw: 2.2, off: 1 });
      }
    }
    if (side === 'skin') {
      ink.print([P(0.02, 0.5), P(0.3, 0.3), P(0.6, 0.35), P(0.95, 0.5), under(P, 0.95), under(P, 0.5), under(P, 0.02)], WHITE, { lw: 2, off: 0 });
      for (let i = 0; i < 12 + level * 12; i++) {
        const q = P(0.4 + ((i * 0.137) % 0.54), -0.9 + ((i * 0.37) % 1.05));
        if (level === 2 && i % 3 === 0) ink.print(round(q.x, q.y, 5, 5, 7), RED, { lw: 1.5, off: 0 });
        else ink.print(round(q.x, q.y, 1.6 + level * 0.4, 1.6 + level * 0.4, 6), INK, { lw: 0, off: 0 });
      }
    }
    if (side === 'front' && level === 2) {
      const q = at(0.24, -1, 0, 5);
      const on = (x: number, y: number): Pt => ({ x: q.x + x * Math.cos(0.2) - y * Math.sin(0.2), y: q.y + x * Math.sin(0.2) + y * Math.cos(0.2) });
      ink.print(sharp([on(-24, 0), on(-29, -27), on(-14, -14), on(0, -34), on(14, -14), on(29, -27), on(24, 0)]), YELLOW, { lw: 3 });
      for (const [x, y] of [[-29, -29], [0, -37], [29, -29]]) { const p = on(x, y); ink.print(round(p.x, p.y, 5, 5, 7), RED, { lw: 2, off: 0 }); }
      for (const x of [-12, 0, 12]) { const p = on(x, -6); ink.print(round(p.x, p.y, 3.4, 3.4, 6), GREEN, { lw: 1.5, off: 0 }); }
    }
  },
  angel(ink, level, side, { P }) {
    if (side === 'skin') {
      band(ink, P, 0.42, 0.045, INDIGO);
      band(ink, P, 0.7, 0.045, INDIGO);
      if (level) band(ink, P, 0.56, 0.02, RED);
    }
    if (side === 'back' && level) {
      const q = P(0.2, -0.15);
      const r = level === 2 ? 55 : 36;
      const ray = (a: number, d: number): Pt => ({ x: q.x + Math.cos(a) * d, y: q.y + Math.sin(a) * d });
      if (level === 2) for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        ink.print([ray(a - 0.13, r), ray(a - 0.05, r + 10), ray(a + 0.1, r + 19), ray(a + 0.12, r + 7), ray(a + 0.13, r)], i % 2 ? YELLOW : RED, { lw: 1.8, off: 0.6 });
      }
      ink.print(round(q.x, q.y, r, r, 16), YELLOW, { lw: 2.8, off: 0 });
      ink.print(round(q.x, q.y, r - 7, r - 7, 16), level === 2 ? RED : PAPER, { lw: 1.8, off: 0 });
      if (level === 1) for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; line(ink, [ray(a, r + 4), ray(a, r + 11)], 2.6); }
    }
    if (side === 'front' && level === 2) {
      const b = P(0.42, -0.1);
      for (const [n, length, w, fill, a0] of [[6, 86, 9, INDIGO, 3.0], [5, 60, 9, WHITE, 3.05], [4, 36, 8.5, YELLOW, 3.1]]) {
        for (let i = 0; i < n; i++) leaf(ink, { x: b.x - 2, y: b.y + 6 - i * 3 }, a0 + i * 0.23, length - i * length * 0.06, w, fill);
      }
      ink.print(round(b.x, b.y - 2, 8.5), RED, { lw: 2.4, off: 0 });
      line(ink, curl(b.x, b.y - 2, 5, 1.2), 1.6, PAPER);
    }
  },
  tang(ink, level, side, { P }) {
    if (side === 'back' && level === 2) for (let i = 0; i < 6; i++) {
      const p = P(0.13 + i * 0.135, -0.92);
      bolt(ink, { x: p.x - 5, y: p.y - 22 + Math.abs(i - 2) * 2.5 }, 1.35 - Math.abs(i - 2) * 0.11, -0.34);
    }
    if (side === 'skin') {
      if (level === 0) ink.print([P(0.4, -0.8), P(0.6, -0.75), P(0.9, -0.2), P(0.62, 0.1), P(0.47, -0.2)], INK, { lw: 0 });
      if (level === 2) {
        ink.print([P(0.36, 0.55), P(0.55, 0.35), P(0.75, 0.5), P(1, 0.3), under(P, 1), under(P, 0.7), under(P, 0.36)], WHITE, { lw: 2.2, off: 0 });
        for (const u of [0.48, 0.64, 0.8]) { const p = P(u, 0.72); line(ink, curl(p.x, p.y, 7, 1.4), 1.8); }
      }
    }
    if (side === 'front' && level) {
      bolt(ink, P(0.68, -0.12), level === 2 ? 1.5 : 1.05, 0.25);
      if (level === 2) bolt(ink, P(0.46, -0.45), 0.8, 0.2);
    }
  },
  betta(ink, level, side, { P }) {
    if (side === 'back' && level) {
      const grown = level === 2;
      const n = grown ? 8 : 4;
      for (let i = 0; i < n; i++) {
        const p = P(grown ? 0.08 + i * 0.1 : 0.12 + i * 0.11, -0.86);
        flame(ink, { x: p.x, y: p.y + 3 }, grown ? 10 : 7, (grown ? 58 : 24) - Math.abs(i - n * 0.42) * (grown ? 5 : 4), grown ? -26 : -10, i % 2 ? YELLOW : RED, i % 2 ? RED : YELLOW);
      }
    }
    if (side === 'skin') {
      ink.print([P(0.55, -1.3), P(0.62, 0), P(0.55, 1.3), P(1.1, 1.3), P(1.1, -1.3)], INDIGO, { lw: 0 });
      if (level === 2) for (const [u, v] of [[0.45, -0.4], [0.6, 0.3], [0.72, -0.35]]) { const p = P(u, v); line(ink, curl(p.x, p.y, 8, 1.4), 2.2, YELLOW); }
    }
  },
  koi(ink, level, side, { P }) {
    if (side === 'back' && level === 2) {
      for (let i = 0; i < 9; i++) { const p = P(0.24 + i * 0.083, -0.88); flame(ink, { x: p.x, y: p.y + 4 }, 9, 34 - i * 2, -15, i % 2 ? YELLOW : GREEN, i % 2 ? RED : YELLOW); }
    }
    if (side === 'skin') {
      ink.print([P(0.02, -1.2), P(0.1, -0.2), P(0.24, -0.1), P(0.34, -0.5), P(0.34, -1.3)], RED, { lw: 0 });
      ink.print([P(0.48, -1.3), P(0.5, 0.1), P(0.66, 0.3), P(0.78, -0.2), P(0.76, -1.3)], RED, { lw: 0 });
    }
    if (side !== 'front') return;
    const m = P(0.015, 0.3);
    if (level === 0) {
      for (const k of [0, 5]) line(ink, pairs([[m.x - 2, m.y + 2], [m.x + 6, m.y + 6 + k], [m.x + 2 - k, m.y + 13 + k]]), 1.7);
      return;
    }
    for (const [a, b] of level === 2 ? [[34, -14], [27, 21]] : [[18, 13], [9, 20]]) {
      const whisker = pairs([[m.x - 3, m.y + 1], [m.x + a * 0.55, m.y + b * 0.1 + 5], [m.x + a, m.y + b], [m.x + a - 9, m.y + b + (b < 0 ? -11 : 11)]]);
      ink.cut(whisker, 5);
      ink.cut(whisker, 2, YELLOW);
    }
    if (level < 2) return;
    for (const [u, k] of [[0.27, 0.95], [0.16, 1.15]]) {
      const q = P(u, -0.86);
      const on = (list: number[][]): Pt[] => list.map(([x, y]) => ({ x: q.x + x * k, y: q.y + y * k }));
      const beam = on([[0, 3], [1, -17], [-7, -36], [-22, -50]]);
      const branch = on([[0, -22], [9, -34], [8, -47]]);
      for (const [pts, w] of [[beam, 13], [branch, 11]] as [Pt[], number][]) ink.cut(pts, w, INK, { rough: 0.15 });
      for (const [pts, w] of [[beam, 6.5], [branch, 5]] as [Pt[], number][]) ink.cut(pts, w, WHITE, { rough: 0.15 });
    }
    for (let i = 0; i < 3; i++) {
      const p = P(0.13 + i * 0.06, 0.82);
      ink.print(pairs([[p.x + 5, p.y], [p.x + 1, p.y + 13], [p.x - 9, p.y + 23], [p.x - 6, p.y + 9], [p.x - 5, p.y]]), WHITE, { lw: 2, off: 0.8 });
    }
    const nose = P(0, -0.12);
    ink.print(round(nose.x - 1, nose.y - 3, 7, 6, 8), RED, { lw: 2.4, off: 0.5 });
  },
  guppy(ink, level, side, { P, J }) {
    if (side === 'tail' && level) {
      const n = level === 2 ? 11 : 7;
      const wide = level === 2 ? 1.28 : 0.95;
      const length = level === 2 ? 124 : 84;
      const angles = Array.from({ length: n }, (_, i) => Math.PI + lerp(-wide, wide, i / (n - 1))).sort((a, b) => Math.abs(b - Math.PI) - Math.abs(a - Math.PI));
      const gap = wide / (n - 1);
      fan(ink, J(4, 0), angles, gap, length, level === 2 ? 9.5 : 8, GREEN);
      if (level === 2) fan(ink, J(4, 0), angles.slice(2).map(a => a + gap), gap, length * 0.74, 6.5, INDIGO);
    }
    if (side === 'back' && level) {
      const q = P(0.24, -0.8);
      if (level === 2) for (const k of [-1, 0, 1]) plume(ink, q, { x: q.x - 6 + k * 19, y: q.y - 38 + Math.abs(k) * 7 }, 9);
      else plume(ink, q, { x: q.x - 6, y: q.y - 20 }, 7);
    }
  },
};

/** Far below the body at `u`: a skin's shape stops at the belly there. */
const under = (P: Frame['P'], u: number): Pt => ({ x: P(u, 0).x, y: 200 });

/** An upright stripe round the body, centred at `u`. */
function band(ink: Ink, P: Frame['P'], u: number, w: number, fill: number): void {
  ink.print([P(u - w, -1.3), P(u - w + 0.05, 0), P(u - w, 1.3), P(u + w, 1.3), P(u + w + 0.05, 0), P(u + w, -1.3)], fill, { lw: 1.9, off: 0.5 });
}

/** Draws what `look` wears on one side of its body at `level`. */
export function dress(ink: Ink, look: FishLook, level: Level, side: Side, frame: Frame): void {
  DRESS[look.id](ink, level, side, frame);
}
