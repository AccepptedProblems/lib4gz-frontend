import { C } from '../constants';

/**
 * The eight fish, each as numbers: its proportions, its three flat colours and its fins. What each wears at a streak is
 * in `fish-dress.ts`. Units are the plain fish's own, facing right, the middle of its body at the origin.
 */

export type V = readonly [x: number, y: number];
/** A place on the body: `u` 0 at the nose to 1 at the tail's root, `v` -1 at the back to 1 at the belly, then an offset. */
export type OnBody = readonly [u: number, v: number, dx: number, dy: number];
/** A place off the tail's root. */
export type OffTail = V;

export type Fin =
  | { tail: true; root: readonly [OffTail | OnBody, OffTail | OnBody]; tips: readonly OffTail[]; rays: number }
  | { tail: false; root: readonly [OnBody, OnBody]; tips: readonly OnBody[]; rays: number };

export interface FishLook {
  id: string;
  name: string;
  /** The body, the fins, and the fins' edge from three in a row. */
  body: number;
  fin: number;
  fringe: number;
  /** Body length, and half its height at the start and as a full-grown fish would have it. */
  length: number;
  half: readonly [number, number];
  /** How thick the body still is at the tail's root. */
  neck: number;
  /** A body that rises to one high point, not a long oval. */
  tall?: boolean;
  /** How far its swimming wave swings, as a share of the others': less for a stiff one. */
  swing?: number;
  fins: readonly Fin[];
  /** How much of its fins' reach each size has: a small fish's are held in, a grown one's spread. */
  spread: readonly [number, number, number];
}

const { white: WHITE, red: RED, yellow: YELLOW, green: GREEN, indigo: INDIGO } = C.print;
const ROOT: readonly [OnBody, OnBody] = [[0.93, -1, 0, 0], [0.93, 1, 0, 0]];
const SPREAD = [1, 1.12, 1.26] as const;
const lobe = (s: 1 | -1): Fin => ({ tail: true, root: [[4, s * 5], [4, 0]], tips: [[-8, s * 14], [-24, s * 21], [-36, s * 14], [-29, s * 3]], rays: 4 });
const tail = (rays: number, ...tips: OffTail[]): Fin => ({ tail: true, root: ROOT, tips, rays });
const fin = (rays: number, a: OnBody, b: OnBody, ...tips: OnBody[]): Fin => ({ tail: false, root: [a, b], tips, rays });

export const FISH: readonly FishLook[] = [
  {
    id: 'tangerine', name: 'Tangerine', body: YELLOW, fin: RED, fringe: YELLOW, length: 68, half: [22, 32], neck: 0.2, spread: SPREAD,
    fins: [lobe(-1), lobe(1), fin(3, [0.42, 1, 0, -3], [0.62, 1, 0, -3], [0.46, 1, -3, 8], [0.62, 1, -7, 9])],
  },
  {
    id: 'clown', name: 'Clown', body: RED, fin: YELLOW, fringe: RED, length: 74, half: [19, 30], neck: 0.32, spread: SPREAD,
    fins: [
      tail(6, [-10, -14], [-24, -16], [-31, 0], [-24, 16], [-10, 14]),
      fin(7, [0.24, -1, 0, 3], [0.84, -1, 0, 2], [0.32, -1, 0, -10], [0.45, -1, -1, -12], [0.57, -1, -1, -8], [0.7, -1, -4, -13], [0.82, -1, -7, -7]),
      fin(4, [0.55, 1, 0, -3], [0.84, 1, 0, -2], [0.6, 1, -4, 9], [0.76, 1, -8, 10]),
    ],
  },
  {
    id: 'puffer', name: 'Puffer', body: YELLOW, fin: GREEN, fringe: YELLOW, length: 66, half: [25, 32], neck: 0.26, spread: SPREAD,
    fins: [tail(5, [-10, -10], [-23, -12], [-26, 0], [-23, 12], [-10, 10]), fin(3, [0.62, -1, 0, 3], [0.78, -1, 0, 2], [0.66, -1, -5, -9], [0.76, -1, -10, -7])],
  },
  {
    id: 'angel', name: 'Angel', body: WHITE, fin: INDIGO, fringe: RED, length: 56, half: [25, 31], neck: 0.2, tall: true, swing: 0.5, spread: [0.75, 1.05, 1.26],
    fins: [
      tail(6, [-9, -12], [-27, -17], [-20, 0], [-27, 17], [-9, 12]),
      fin(6, [0.34, -1, 0, 5], [0.86, -1, 0, 2], [0.42, -1, -2, -15], [0.6, -1, -14, -27], [0.85, -1, -34, -30], [0.72, -1, -12, -12], [0.82, -1, -8, -5]),
      fin(6, [0.36, 1, 0, -5], [0.86, 1, 0, -2], [0.44, 1, -2, 14], [0.6, 1, -14, 25], [0.85, 1, -34, 28], [0.72, 1, -12, 11], [0.82, 1, -8, 5]),
    ],
  },
  {
    id: 'tang', name: 'Tang', body: INDIGO, fin: YELLOW, fringe: RED, length: 72, half: [21, 31], neck: 0.24, spread: SPREAD,
    fins: [
      tail(6, [-9, -14], [-29, -23], [-20, 0], [-29, 23], [-9, 14]),
      fin(8, [0.2, -1, 0, 3], [0.92, -1, 0, 1], [0.32, -1, 0, -7], [0.56, -1, -2, -10], [0.82, -1, -8, -9]),
      fin(6, [0.44, 1, 0, -3], [0.92, 1, 0, -1], [0.54, 1, -2, 7], [0.8, 1, -8, 9]),
    ],
  },
  {
    id: 'betta', name: 'Betta', body: RED, fin: INDIGO, fringe: YELLOW, length: 60, half: [15, 29], neck: 0.34, spread: [0.78, 1, 1.16],
    fins: [
      tail(12, [-6, -20], [-24, -35], [-48, -36], [-57, -20], [-50, -8], [-62, 4], [-52, 17], [-54, 33], [-34, 40], [-16, 28], [-5, 16]),
      fin(7, [0.32, -1, 0, 3], [0.84, -1, 0, 2], [0.34, -1, -1, -12], [0.52, -1, -7, -23], [0.78, -1, -18, -24], [0.88, -1, -14, -9]),
      fin(8, [0.34, 1, 0, -3], [0.88, 1, 0, -2], [0.36, 1, -3, 14], [0.56, 1, -11, 29], [0.82, 1, -22, 31], [0.92, 1, -16, 12]),
    ],
  },
  {
    id: 'koi', name: 'Koi', body: WHITE, fin: RED, fringe: YELLOW, length: 82, half: [15, 30], neck: 0.3, spread: SPREAD,
    fins: [
      tail(8, [-9, -11], [-28, -19], [-34, -13], [-20, 0], [-34, 13], [-28, 19], [-9, 11]),
      fin(6, [0.32, -1, 0, 3], [0.68, -1, 0, 3], [0.38, -1, -3, -12], [0.54, -1, -8, -13], [0.68, -1, -11, -6]),
      fin(3, [0.62, 1, 0, -2], [0.78, 1, 0, -2], [0.66, 1, -7, 9], [0.78, 1, -11, 8]),
    ],
  },
  {
    id: 'guppy', name: 'Guppy', body: GREEN, fin: YELLOW, fringe: RED, length: 52, half: [13, 28], neck: 0.34, spread: [1, 0.95, 0.8],
    fins: [
      tail(9, [-5, -13], [-18, -26], [-38, -28], [-47, -13], [-49, 0], [-47, 13], [-38, 28], [-18, 26], [-5, 13]),
      fin(4, [0.36, -1, 0, 3], [0.66, -1, 0, 2], [0.4, -1, -4, -14], [0.62, -1, -15, -15]),
    ],
  },
];

/** The id a player starts with, and what an unknown id draws. */
export const DEFAULT_FISH = 'tangerine';

/** The look for `id`; an unknown id gives the tangerine. */
export function lookOf(id: string): FishLook {
  return FISH.find(f => f.id === id) ?? FISH[0];
}
