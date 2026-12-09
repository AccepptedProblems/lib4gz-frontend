/**
 * The eight fish as data. Everything is in fish space: the body's centre is the origin, the nose
 * points to +x, y grows down, and sizes are stage units of the plain fish (fatness 0); a fatter fish is all of it times `growth(fat)`. A point on the fish is an
 * `Anchor`: `[u, v, dx, dy]` is the spot `u` of the way from the nose to the tail joint (0 to 1) and
 * `v` of the way across the body (-1 the back, 0 the middle, 1 the belly), moved by `dx, dy`
 * times the fin scale. Because every part hangs off the body, a fatter body carries them along.
 */

export type Anchor = readonly [u: number, v: number, dx?: number, dy?: number];

/** A closed shape; `fill` names a colour of the fish. `inner` paints a lighter copy shrunk toward the root. */
export interface Part {
  fill: string;
  pts: Anchor[];
  /** A line from the first to the last of these, in this colour: the leaf's midrib. */
  rib?: [Anchor, Anchor, string];
  inner?: Inner | Inner[];
}

/** A copy of a part shrunk toward its root, in another colour: a lighter middle, or a rim. */
export interface Inner { scale: number; fill: string }

/** A band across the body from `a` to `b` along it and `v0` to `v1` across it, its edges leaning and bulging. */
export interface Band { kind: 'band'; fill: string; a: number; b: number; v0?: number; v1?: number; lean?: number; bulge?: number }
/** A smooth patch through points in (u, v). */
export interface Blob { kind: 'blob'; fill: string; pts: [number, number][] }
export interface Dots { kind: 'dots'; fill: string; r: number; pts: [number, number][] }
/** A line through points in (u, v). */
export interface Trace { kind: 'trace'; fill: string; w: number; pts: [number, number][] }
export type Mark = Band | Blob | Dots | Trace;

export interface FishLook {
  /** Stored on the server: never renamed. */
  id: string;
  /** Shown to people: may change. */
  name: string;
  colors: Record<string, number>;
  /** Body length (the same at every fatness before the growth) and half height at fatness 0 and at the top fatness (`C.fish.maxFatness`). */
  len: number;
  half: [number, number];
  /** The profile `u^a (1-u)^b` from nose to tail joint; `neck` is how thick the joint stays. */
  shape: { a: number; b: number; neck: number };
  /** 0 round, 1 a diamond: the angel. A diamond rounds out as the fish fattens. */
  diamond?: number;
  /** How far the belly hangs below the back at the top fatness. */
  drop: number;
  behind: Part[];
  tail: Part[];
  front: Part[];
  marks: Mark[];
  /** Eye place, and its radius at fatness 0 and at the top fatness. */
  eye: { u: number; v: number; r: [number, number] };
  mouth: 'smile' | 'o';
  /** Short spikes all round: the puffer. */
  spikes?: { len: number; every: number };
  /** Two barbels at the nose: the koi. */
  whiskers?: boolean;
  /** A thin light rim round the outline, so a dark fish stands out against deep water: the tang. */
  halo?: number;
}

const J = (dx: number, dy: number): Anchor => [1, 0, dx, dy];
/** A side fin rooted at (u, v) that sweeps back and down. */
const pectoral = (fill: string, u: number, v: number, k = 1): Part => ({
  fill,
  pts: [[u, v], [u, v, -9 * k, 1 * k], [u, v + 0.1, -17 * k, 9 * k], [u, v + 0.22, -9 * k, 10 * k], [u, v + 0.2, -1 * k, 4 * k]],
});

const ROOT_TOP: Anchor = [1, -1];
const ROOT_BOTTOM: Anchor = [1, 1];

export const FISH: readonly FishLook[] = [
  {
    id: 'tangerine', name: 'Tangerine',
    colors: { body: 0xff8a1f, belly: 0xffb552, fin: 0xff9f3d, tail: 0xff9f3d, leaf: 0x35b34a, peel: 0xe0640a, pec: 0xf06a00, rib: 0x1f7a33 },
    len: 66, half: [19, 30], shape: { a: 0.5, b: 0.55, neck: 0.2 }, drop: 0.1,
    behind: [
      {
        fill: 'leaf', rib: [[0.48, -1, -1, -1], [0.48, -1, -5, -13], 'rib'],
        pts: [[0.48, -1, -5, -12], [0.48, -1, 3, -11], [0.48, -1, 6, -6], [0.48, -1, 3, 0], [0.48, -1, -5, 0], [0.48, -1, -9, -6], [0.48, -1, -9, -11]],
      },
      { fill: 'fin', pts: [[0.46, 1, 3, -3], [0.4, 1, -5, 3], [0.52, 1, -2, 4], [0.6, 1, 4, -2]] },
    ],
    tail: [{ fill: 'tail', pts: [ROOT_TOP, J(-8, -12), J(-19, -19), J(-27, -14), J(-27, -5), J(-21, 0), J(-27, 5), J(-27, 14), J(-19, 19), J(-8, 12), ROOT_BOTTOM] }],
    front: [pectoral('pec', 0.38, 0.1)],
    marks: [
      { kind: 'band', fill: 'belly', a: 0.04, b: 0.96, v0: 0.4, v1: 1 },
      { kind: 'dots', fill: 'peel', r: 1.9, pts: [[0.46, 0.05], [0.6, -0.38], [0.63, 0.3], [0.77, -0.08], [0.33, 0.52], [0.52, -0.62], [0.82, 0.38]] },
    ],
    eye: { u: 0.2, v: -0.22, r: [7.5, 9.5] },
    mouth: 'smile',
  },
  {
    id: 'clown', name: 'Clown',
    colors: { body: 0xff6a14, belly: 0xff8a2a, fin: 0xff8a2a, tail: 0xff8a2a, white: 0xffffff, pec: 0xe04e00, ink: 0x1a2233 },
    len: 74, half: [17, 29], shape: { a: 0.55, b: 0.6, neck: 0.3 }, drop: 0.1,
    behind: [
      { fill: 'fin', pts: [[0.26, -1], [0.3, -1, 1, -9], [0.46, -1, 3, -14], [0.64, -1, 0, -12], [0.8, -1, -4, -6], [0.84, -1]] },
      { fill: 'fin', pts: [[0.55, 1], [0.58, 1, -2, 6], [0.7, 1, -3, 7], [0.8, 1]] },
    ],
    tail: [{ fill: 'tail', pts: [ROOT_TOP, J(-7, -11), J(-18, -15), J(-26, -9), J(-28, 0), J(-26, 9), J(-18, 15), J(-7, 11), ROOT_BOTTOM] }],
    front: [pectoral('pec', 0.38, 0.12)],
    marks: [
      { kind: 'band', fill: 'ink', a: 0.215, b: 0.325, lean: 0.03, bulge: -0.015 },
      { kind: 'band', fill: 'white', a: 0.235, b: 0.305, lean: 0.03, bulge: -0.015 },
      { kind: 'band', fill: 'ink', a: 0.45, b: 0.63, bulge: 0.02 },
      { kind: 'band', fill: 'white', a: 0.475, b: 0.605, bulge: 0.02 },
      { kind: 'band', fill: 'ink', a: 0.775, b: 0.865, lean: -0.01 },
      { kind: 'band', fill: 'white', a: 0.795, b: 0.845, lean: -0.01 },
    ],
    eye: { u: 0.1, v: -0.2, r: [7, 9] },
    mouth: 'smile',
  },
  {
    id: 'puffer', name: 'Puffer',
    colors: { body: 0xf5cf5a, belly: 0xfff1bd, spike: 0xd9a63a, fin: 0xe9b948, tail: 0xe9b948, spot: 0xc48a1f, pec: 0xd9a63a },
    len: 66, half: [21, 30], shape: { a: 0.5, b: 0.5, neck: 0.4 }, drop: 0.03,
    spikes: { len: 10, every: 3 },
    behind: [{ fill: 'fin', pts: [[0.58, -1, 1, 0], [0.62, -1, 0, -6], [0.72, -1, -3, -5], [0.76, -1, 0, 0]] }],
    tail: [{ fill: 'tail', pts: [ROOT_TOP, J(-8, -10), J(-18, -13), J(-24, 0), J(-18, 13), J(-8, 10), ROOT_BOTTOM] }],
    front: [pectoral('pec', 0.4, 0.1, 0.7)],
    marks: [
      { kind: 'band', fill: 'belly', a: 0.05, b: 0.95, v0: 0.35, v1: 1 },
      { kind: 'dots', fill: 'spot', r: 2.2, pts: [[0.55, -0.55], [0.7, -0.35], [0.45, -0.3], [0.62, 0.0], [0.8, -0.12], [0.36, -0.7], [0.75, -0.65]] },
    ],
    eye: { u: 0.2, v: -0.18, r: [9, 11] },
    mouth: 'o',
  },
  {
    id: 'angel', name: 'Angel',
    colors: { body: 0xe3ecf2, belly: 0xf6fbff, stripe: 0x2b3a55, fin: 0xb9d3ea, tail: 0xb9d3ea },
    len: 50, half: [20, 28], shape: { a: 0.5, b: 0.5, neck: 0.15 }, diamond: 1, drop: 0.04,
    behind: [
      { fill: 'fin', pts: [[0.36, -1], [0.44, -1, -3, -8], [0.6, -1, -14, -12], [0.88, -1, -34, -14], [0.74, -1, -6, -6], [0.64, -1]] },
      { fill: 'fin', pts: [[0.38, 1], [0.46, 1, -3, 8], [0.62, 1, -14, 12], [0.88, 1, -34, 14], [0.74, 1, -6, 6], [0.66, 1]] },
      { fill: 'fin', pts: [[0.3, 1, 0, -2], [0.24, 1, -6, 10], [0.3, 1, 0, 15], [0.36, 1, 1, 9], [0.4, 1, 2, -2]] },
    ],
    tail: [{ fill: 'tail', pts: [ROOT_TOP, J(-8, -10), J(-20, -14), J(-27, -8), J(-18, 0), J(-27, 8), J(-20, 14), J(-8, 10), ROOT_BOTTOM] }],
    front: [],
    marks: [
      { kind: 'band', fill: 'stripe', a: 0.27, b: 0.35, lean: 0.03 },
      { kind: 'band', fill: 'stripe', a: 0.49, b: 0.57, lean: 0.03 },
      { kind: 'band', fill: 'stripe', a: 0.7, b: 0.77, lean: 0.03 },
    ],
    eye: { u: 0.17, v: -0.1, r: [6.5, 8.5] },
    mouth: 'smile',
  },
  {
    id: 'tang', name: 'Tang',
    colors: { body: 0x3b3d66, belly: 0x7a7fb8, fin: 0xff7a1c, rim: 0x3b3d66, white: 0xffffff, tail: 0x3b3d66, orange: 0xff7a1c, pec: 0x585c94 },
    len: 70, half: [21, 30], shape: { a: 0.5, b: 0.62, neck: 0.26 }, drop: 0.06,
    behind: [
      { fill: 'fin', pts: [[0.24, -1], [0.3, -1, 2, -7], [0.5, -1, 0, -11], [0.72, -1, -6, -8], [0.9, -1, -12, -2], [0.82, -1]], inner: [{ scale: 0.88, fill: 'white' }, { scale: 0.76, fill: 'rim' }] },
      { fill: 'fin', pts: [[0.45, 1], [0.54, 1, -2, 6], [0.74, 1, -8, 8], [0.9, 1, -10, 2], [0.8, 1]], inner: [{ scale: 0.88, fill: 'white' }, { scale: 0.76, fill: 'rim' }] },
    ],
    tail: [
      { fill: 'tail', pts: [ROOT_TOP, J(-9, -13), J(-20, -22), J(-30, -26), J(-25, -9), J(-19, 0), J(-25, 9), J(-30, 26), J(-20, 22), J(-9, 13), ROOT_BOTTOM] },
      { fill: 'orange', pts: [J(-12, -15), J(-17, -19), J(-17, 19), J(-12, 15)] },
    ],
    front: [pectoral('pec', 0.34, 0.1, 1.1)],
    marks: [
      { kind: 'band', fill: 'belly', a: 0.05, b: 0.95, v0: 0.5, v1: 1 },
      { kind: 'blob', fill: 'orange', pts: [[0.6, -0.02], [0.72, -0.28], [0.88, -0.34], [0.97, -0.1], [0.94, 0.18], [0.82, 0.3], [0.7, 0.16]] },
      { kind: 'trace', fill: 'white', w: 2, pts: [[0.31, -0.55], [0.35, -0.1], [0.33, 0.3], [0.27, 0.62]] },
    ],
    eye: { u: 0.14, v: -0.2, r: [7, 9] },
    mouth: 'smile',
    halo: 0xbcd4ff,
  },
  {
    id: 'betta', name: 'Betta',
    colors: { body: 0xe3329b, rear: 0x7b3fd8, fin: 0xff4fa8, finGlow: 0xffa3d4, tail: 0x5b4be0, glow: 0xb7a0ff, pec: 0xff7cc4 },
    len: 54, half: [14, 29], shape: { a: 0.5, b: 0.65, neck: 0.22 }, drop: 0.02,
    behind: [
      { fill: 'fin', pts: [[0.34, -1], [0.42, -1, -2, -6], [0.58, -1, -7, -8], [0.8, -1, -11, -9], [0.94, -1, -13, -5], [0.86, -1, -8, 0], [0.74, -1]], inner: { scale: 0.55, fill: 'finGlow' } },
      { fill: 'fin', pts: [[0.36, 1], [0.46, 1, -2, 8], [0.62, 1, -7, 9], [0.84, 1, -11, 10], [0.94, 1, -13, 6], [0.86, 1, -8, 1], [0.74, 1]], inner: { scale: 0.55, fill: 'finGlow' } },
    ],
    tail: [{ fill: 'tail', pts: [ROOT_TOP, J(-8, -11), J(-19, -19), J(-31, -23), J(-40, -18), J(-37, -9), J(-42, -2), J(-37, 5), J(-42, 12), J(-35, 20), J(-22, 22), J(-10, 13), ROOT_BOTTOM], inner: { scale: 0.58, fill: 'glow' } }],
    front: [pectoral('pec', 0.36, 0.14)],
    marks: [{ kind: 'band', fill: 'rear', a: 0.52, b: 1, lean: 0.06, bulge: 0.04 }],
    eye: { u: 0.17, v: -0.2, r: [6, 8.5] },
    mouth: 'smile',
  },
  {
    id: 'koi', name: 'Koi',
    colors: { body: 0xfff4e6, belly: 0xffe8cf, orange: 0xff7a1c, black: 0x24242c, pec: 0xff7a1c, fin: 0xffd9b0, tail: 0xffe2c0 },
    len: 76, half: [12, 29], shape: { a: 0.45, b: 0.6, neck: 0.3 }, drop: 0.06,
    whiskers: true,
    behind: [{ fill: 'fin', pts: [[0.36, -1], [0.4, -1, 0, -7], [0.58, -1, -3, -10], [0.74, -1, -6, -4], [0.8, -1]] }],
    tail: [{ fill: 'tail', pts: [ROOT_TOP, J(-7, -10), J(-17, -15), J(-24, -10), J(-20, 0), J(-24, 10), J(-17, 15), J(-7, 10), ROOT_BOTTOM] }],
    front: [pectoral('pec', 0.34, 0.12)],
    marks: [
      { kind: 'blob', fill: 'orange', pts: [[0.1, -0.5], [0.2, -0.98], [0.34, -0.92], [0.42, -0.45], [0.33, -0.02], [0.18, 0.05]] },
      { kind: 'blob', fill: 'black', pts: [[0.46, -0.85], [0.55, -0.99], [0.67, -0.88], [0.65, -0.4], [0.53, -0.3]] },
      { kind: 'blob', fill: 'orange', pts: [[0.6, 0.0], [0.7, -0.35], [0.86, -0.22], [0.92, 0.3], [0.8, 0.6], [0.66, 0.5]] },
      { kind: 'blob', fill: 'black', pts: [[0.76, -0.95], [0.85, -0.97], [0.9, -0.78], [0.8, -0.66]] },
    ],
    eye: { u: 0.14, v: -0.16, r: [6, 8.5] },
    mouth: 'smile',
  },
  {
    id: 'guppy', name: 'Guppy',
    colors: { body: 0x13b5a6, belly: 0x7ae8dc, spot: 0x0b7a70, fin: 0x0e8f84, a: 0xffd23f, b: 0xff5a9c, pec: 0xffd23f },
    len: 44, half: [12, 28], shape: { a: 0.5, b: 0.6, neck: 0.3 }, drop: 0.08,
    behind: [{ fill: 'a', pts: [[0.4, -1], [0.5, -1, 0, -10], [0.68, -1, -8, -6], [0.74, -1]] }],
    tail: [
      { fill: 'a', inner: { scale: 0.6, fill: 'b' }, pts: [ROOT_TOP, J(-5, -9), J(-15, -19), J(-27, -22), J(-37, -20), J(-40, -10), J(-39, 0), J(0, 0)] },
      { fill: 'b', inner: { scale: 0.6, fill: 'a' }, pts: [J(0, 0), J(-39, 0), J(-40, 10), J(-37, 20), J(-27, 22), J(-15, 19), J(-5, 9), ROOT_BOTTOM] },
    ],
    front: [pectoral('pec', 0.36, 0.14, 0.9)],
    marks: [
      { kind: 'band', fill: 'belly', a: 0.05, b: 0.95, v0: 0.4, v1: 1 },
      { kind: 'dots', fill: 'spot', r: 1.8, pts: [[0.5, -0.4], [0.62, 0.05], [0.4, 0.1], [0.74, -0.3], [0.56, -0.7]] },
    ],
    eye: { u: 0.2, v: -0.2, r: [6.5, 8.5] },
    mouth: 'smile',
  },
];

/** The id a player starts with, and what an unknown id draws. */
export const DEFAULT_FISH = 'tangerine';

/** The look for `id`; an unknown id gives the tangerine. */
export function lookOf(id: string): FishLook {
  return FISH.find(f => f.id === id) ?? FISH[0];
}
