import Phaser from 'phaser';
import { C } from '../constants';
import { Box, curve, Ink, pairs, Pt, round, rrectPts } from './ink';

type Graphics = Phaser.GameObjects.Graphics;
const { ink: INK, paper: PAPER, white: WHITE, red: RED, yellow: YELLOW, green: GREEN, indigo: INDIGO, pink: PINK } = C.print;
const SKIN = 0xf0c9a0;
const STRAW = 0xead09a;
const SHADE = 0xc79f5f;
const GREY = 0xcfc8ba;

/** One member of the family. They sit on the pier: the origin of every drawing is the seat, on the boards. */
export interface Design {
  name: string;
  /** Drawn at this share of the base size, and its head at this share of the body's: a child's is bigger. */
  scale: number;
  face: number;
  top: number;
  trim: number;
  legs: number;
  /** Sandals, or bare feet. */
  sandals: boolean;
  /** What the head wears, which tells the four apart. */
  head: 'turban' | 'leaf-hat' | 'tufts' | 'buns';
}

export const DESIGNS: Design[] = [
  { name: 'Grandfather', scale: 1, face: 0.95, top: INDIGO, trim: YELLOW, legs: WHITE, sandals: true, head: 'turban' },
  { name: 'Grandmother', scale: 0.97, face: 0.95, top: RED, trim: YELLOW, legs: INDIGO, sandals: true, head: 'leaf-hat' },
  { name: 'Grandson', scale: 0.86, face: 1.08, top: YELLOW, trim: RED, legs: GREEN, sandals: false, head: 'tufts' },
  { name: 'Granddaughter', scale: 0.86, face: 1.08, top: GREEN, trim: YELLOW, legs: RED, sandals: false, head: 'buns' },
];

/** The pegs the arms and the head turn on, from the seat. */
export const ROD_PEG: Pt = { x: 2, y: -35 };
export const FREE_PEG: Pt = { x: -13, y: -38 };
export const HEAD_PEG: Pt = { x: 1, y: -50 };
/** The grip of a held rod, from its peg. */
export const HAND: Pt = { x: 35, y: 5 };
/** The grip of a thrown rope, from the rod's peg. */
export const THROW: Pt = { x: 41, y: -27 };
/** The rod's tip, from its grip. */
export const ROD: Pt = { x: 107, y: -104 };

/** A small piece: a thin, even line, or its edge would look chewed. */
const SMALL = { lw: 2.2, off: 0.8, rough: 0.12 };

/** The two sides of a limb along `path`, each point with its half width: out along one, back along the other. */
function sides(path: readonly (readonly [x: number, y: number, half: number])[]): Pt[] {
  const near: Pt[] = [];
  const far: Pt[] = [];
  path.forEach(([x, y, half], i) => {
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(path.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / l) * half;
    const ny = ((b[0] - a[0]) / l) * half;
    near.push({ x: x + nx, y: y + ny });
    far.unshift({ x: x - nx, y: y - ny });
  });
  const cuff = [near[near.length - 1], far[0]];
  return [...near, cuff[0], cuff[1], ...far]; // the doubled ends make the cuff's corners
}

/** Legs over the pier's edge, a neck and a jacket. No head, no arms. */
export function drawBody(g: Graphics, d: Design): Box {
  const ink = new Ink(g);
  for (const [x, y] of [[9, -2], [0, 0]]) {
    const at = (list: number[][]): Pt[] => pairs(list.map(([px, py]) => [px + x, py + y]));
    ink.print(at([[19, 12], [27, 12], [31, 18], [39, 21], [40, 25], [30, 26.5], [19, 26], [18, 19]]), SKIN, SMALL);
    if (d.sandals) {
      ink.cut(at([[17, 27], [29, 28], [41, 26.5]]), 3.4, INK, { taper: false, rough: 0.1 });
      ink.cut(at([[27, 26], [31, 21.5], [34, 19.5]]), 2.4, INK, { taper: false });
    }
    ink.print(at([[-12, -14], [8, -18], [24, -18], [32, -13], [33, -4], [33, 14], [24, 16.5], [15, 14.5], [16.5, 2], [8, 1], [-12, 2]]), d.legs, { rough: 0.3 });
  }
  ink.print(pairs([[-5, -55], [7, -55], [8, -43], [1, -39], [-7, -43]]), SKIN, { ...SMALL, off: 0.4 });
  ink.print(pairs([[-7, -47], [-17, -41], [-21, -24], [-22, 0], [-20, 3], [-4, 3], [9, -2], [19, -10], [18, -24], [15, -39], [8, -47], [1, -42]]), d.top, { rough: 0.3 });
  ink.cut(pairs([[-19, -3], [-4, -2.5], [7, -7], [17, -14]]), 2.6, d.trim, { taper: false, rough: 0.15 });
  ink.cut(pairs([[-7, -47], [1, -41], [8, -47]]), 4.6, INK, { taper: false, rough: 0.1 });
  ink.cut(pairs([[-7, -47], [1, -41], [8, -47]]), 2.2, d.trim, { taper: false, rough: 0.1 });
  ink.cut(pairs([[1, -40], [5, -24], [8, -3]]), 1.8);
  for (const [x, y] of [[2.6, -34], [5, -24], [7, -14]]) ink.circle(x, y, 2.1, d.trim, 1, 1.3);
  return ink.box;
}

/** The head on its peg (the origin). `turned` looks to +x, where the plain one looks at the viewer. */
export function drawHead(g: Graphics, d: Design, turned: boolean): Box {
  const k = d.face;
  const ink = new Ink(g).place(-HEAD_PEG.x, -HEAD_PEG.y * k - (1 - k) * 2, k);
  const x = turned ? 6 : 1;
  const old = d.head === 'turban' || d.head === 'leaf-hat';
  const eyes = turned ? [x - 7, x + 6] : [x - 7.5, x + 7.5];
  if (d.head === 'leaf-hat') {
    ink.print(round(1, -76, 33, 8), SHADE, { lw: 2.6, off: 0, rough: 0.15 });
    ink.print(round(-15, -57, 7, 6), GREY, SMALL);
  }
  if (d.head !== 'leaf-hat') for (const [ex, ey] of [[-17.5, -67], [19.5, -67]]) ink.print(round(ex, ey, 4, 5), SKIN, SMALL);
  ink.print(pairs([[-16.5, -72], [-14, -83], [1, -89], [16, -83], [18.5, -72], [17.5, -62], [11, -54], [1, -51.5], [-9, -54], [-15.5, -62]]), SKIN, { lw: 2.8, off: 0.8, rough: 0.2 });
  for (const c of [eyes[0] - 3.5, eyes[1] + (turned ? 1.5 : 3.5)]) ink.circle(c, -61.5, 3.7, PINK);
  for (const c of eyes) {
    ink.cut(pairs([[c - 3.8, -75.6], [c, -77.4], [c + 3.8, -75.6]]), d.head === 'turban' ? 2.8 : 1.5, d.head === 'turban' ? WHITE : INK);
    ink.circle(c, -68, old ? 2.3 : 2.8, INK);
    ink.circle(c + 0.9, -69, old ? 0.8 : 1, WHITE);
    ink.cut(pairs([[c - 3.8, -69.5], [c, -72], [c + 3.8, -69.5]]), 1.7);
  }
  ink.cut(pairs([[x + (turned ? 1 : 0), -66], [x + (turned ? 2.6 : 1.6), -62.6], [x - 0.6, -62.2]]), 1.4);
  if (old) for (const s of turned ? [-1] : [-1, 1]) for (const y of [-68.5, -66.5]) ink.cut(pairs([[x + s * 12.6, y], [x + s * 14.8, y + (y + 67.5) * 1.2]]), 1, INK, { taper: false });
  if (d.head === 'leaf-hat') ink.cut(pairs([[x - 4, -58.4], [x, -56.2], [x + 4, -58.4]]), 2, RED);
  if (!old) {
    ink.poly(curve(pairs([[x - 4.6, -59], [x, -58], [x + 4.6, -59], [x + 3, -55.6], [x, -54.4], [x - 3, -55.6], [x - 4.6, -59]])), RED);
    ink.cut(pairs([[x - 5.6, -59.6], [x, -57.8], [x + 5.6, -59.6]]), 1.5);
  }
  switch (d.head) {
    case 'turban':
      ink.print(pairs([[x - 9, -57], [x, -55], [x + 9, -57], [x + 9, -46], [x + 4, -35], [x + 1, -28], [x - 4, -36], [x - 9, -46]]), WHITE, { lw: 2.4, off: 0.4, rough: 0.2 });
      for (const [a, b] of [[-4, -1], [0, 1], [4, 2.5]]) ink.cut(pairs([[x + a, -51], [x + a * 0.9, -44], [x + b, -37]]), 1.2);
      for (const s of [-1, 1]) ink.print(pairs([[x, -61], [x + s * 6, -60.5], [x + s * 11, -55.5], [x + s * 5, -56], [x, -58]]), WHITE, { ...SMALL, lw: 1.6, off: 0 });
      ink.print(pairs([[-19, -76], [-19, -86], [-9, -93], [1, -95], [11, -93], [21, -86], [21, -76], [11, -80.5], [1, -82], [-9, -80.5]]), INDIGO, { rough: 0.25 });
      ink.cut(pairs([[-18, -82], [-6, -88], [4, -88], [19, -81]]), 1.7, PAPER);
      ink.cut(pairs([[-12, -90], [1, -84.5], [16, -86]]), 1.7, PAPER);
      break;
    case 'leaf-hat':
      for (const s of [-1, 1]) ink.print(pairs([[1, -84], [1 + s * 11, -80], [1 + s * 14, -70], [1 + s * 15, -61], [1 + s * 18.5, -66], [1 + s * 18.5, -80]]), GREY, { ...SMALL, lw: 1.8, off: 0 });
      for (const s of [-1, 1]) ink.cut(pairs([[1 + s * 19, -76], [1 + s * 14.5, -58], [1 + s * 3, -50.5]]), 1.8, RED, { taper: false });
      ink.print(pairs([[-1, -107.5], [3, -107.5], [20, -91], [35, -76.5], [18, -81], [1, -82.5], [-16, -81], [-33, -76.5], [-18, -91]]), STRAW, { rough: 0.25 });
      for (const [a, b] of [[-19, -81], [-7, -83], [9, -83], [21, -81]]) ink.cut(pairs([[1, -105], [a, b]]), 1.1, SHADE);
      ink.cut(pairs([[-11, -95.5], [1, -97.5], [13, -95.5]]), 1.5);
      ink.cut(pairs([[-22, -85.5], [1, -89.5], [24, -85.5]]), 1.5);
      break;
    case 'tufts':
      ink.print(pairs([[-3, -90], [-7, -98], [-3, -104], [1, -100], [6, -106], [8, -98], [5, -90]]), INK, { lw: 0, off: 0 });
      ink.print(pairs([[-19, -68], [-19, -82], [-10, -91], [1, -93], [12, -91], [21, -82], [21, -68], [16.5, -74], [13, -82], [7, -80.5], [1, -84], [-5, -80.5], [-11, -82], [-14.5, -74]]), INK, { lw: 0, off: 0 });
      ink.print(round(1, -92, 6, 2.8), RED, { ...SMALL, lw: 1.6, off: 0.3 });
      break;
    case 'buns':
      for (const s of [-1, 1]) {
        ink.print(round(1 + s * 16.5, -93, 8.2, 7.8), INK, { lw: 0, off: 0 });
        ink.cut(pairs([[1 + s * 13, -96], [1 + s * 17, -97.5], [1 + s * 20.5, -94]]), 1.3, PAPER);
      }
      ink.print(pairs([[-20, -56], [-20.5, -72], [-16, -86], [1, -92.5], [18, -86], [22.5, -72], [22, -56], [17.5, -58], [16.5, -69], [14, -79.5], [7, -81], [1, -80.5], [-5, -81], [-12, -79.5], [-14.5, -69], [-15.5, -58]]), INK, { lw: 0, off: 0 });
      for (const s of [-1, 1]) ink.print(round(1 + s * 13.5, -87, 4.8, 3), RED, { ...SMALL, lw: 1.6, off: 0.3 });
  }
  return ink.box;
}

export type ArmKind = 'rest' | 'up' | 'hold' | 'throw' | 'throwFree';

/** An arm's middle line with its half widths, from the shoulder to the cuff; where its hand is, and which way the hand points. */
const ARMS: Record<ArmKind, { path: [number, number, number][]; hand: Pt; turn: number; open?: boolean }> = {
  rest: { path: [[0, 0, 6.5], [-2, 11, 6.5], [3, 20.5, 6.5], [11, 23, 6], [20, 22, 6]], hand: { x: 26, y: 22.5 }, turn: 0.2, open: true },
  up: { path: [[2, 2, 7], [-9, 0, 7], [-20, -9, 7], [-26, -22, 6.5], [-29, -33, 7]], hand: { x: -31, y: -41 }, turn: -1.85, open: true },
  hold: { path: [[6, -3, 6], [12, 2, 6], [20, 4.5, 6], [28, 4.5, 6]], hand: HAND, turn: -0.2 },
  throw: { path: [[2, -3, 6.5], [13, -6, 6.5], [25, -14, 6], [35, -22, 6.5]], hand: THROW, turn: -0.65 },
  throwFree: { path: [[0, 0, 6.5], [12, 3, 7], [26, 1, 6.5], [38, -4, 6.5]], hand: { x: 45, y: -7 }, turn: -0.4, open: true },
};

/** A hand at its middle, pointing `turn` radians from +x: a fist round something, or open with its thumb out. */
function drawHand(ink: Ink, at: Pt, turn: number, open: boolean): void {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const put = (list: number[][]): Pt[] => list.map(([x, y]) => ({ x: at.x + x * c - y * s, y: at.y + x * s + y * c }));
  if (open) {
    ink.print(put([[-6, -4], [1, -5], [8, -4], [10, -0.5], [8, 3.5], [1, 4.5], [-6, 4]]), SKIN, SMALL);
    ink.print(put([[-3, -3], [-1, -7.5], [2.5, -9], [3.5, -6], [2, -2.5]]), SKIN, { ...SMALL, lw: 1.8 });
    ink.cut(put([[4, -1.6], [8.4, -1.4]]), 1.1);
    ink.cut(put([[4, 1.3], [8.2, 1.4]]), 1.1);
  } else {
    ink.print(put([[-6, -4.5], [0, -6.5], [5.5, -5], [7, 0], [5.5, 5], [0, 6], [-6, 4.5]]), SKIN, SMALL);
    for (const y of [-2, 1.6]) ink.cut(put([[1.4, y], [6, y]]), 1.1);
  }
}

/** An arm drawn from its peg (the origin). The one that throws holds a coil of the net's rope. */
export function drawArm(g: Graphics, d: Design, kind: ArmKind): Box {
  const ink = new Ink(g);
  const { path, hand, turn, open = false } = ARMS[kind];
  if (kind === 'throw') {
    for (const [dx, dy, r] of [[4, 8, 13], [2, 5, 9.5], [0, 2, 6]]) {
      const loop = round(hand.x + dx, hand.y + dy, r);
      ink.cut(loop, 5, INK, { closed: true, rough: 0.12 });
      ink.cut(loop, 2.2, YELLOW, { closed: true, rough: 0.12 });
    }
  }
  drawHand(ink, hand, turn, open);
  // no line across the shoulder: the sleeve grows out of the jacket
  const sleeve = sides(path);
  ink.poly(curve(sleeve, 7).map(p => ({ x: p.x + 0.8, y: p.y + 0.5 })), d.top);
  ink.cut(sleeve, 3, INK, { rough: 0.25 });
  const [a, b] = [path[path.length - 2], path[path.length - 1]];
  const back = 4.2 / Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [cx, cy] = [b[0] + (a[0] - b[0]) * back, b[1] + (a[1] - b[1]) * back];
  const [nx, ny] = [((a[1] - b[1]) * back * 4.6) / 4.2, ((b[0] - a[0]) * back * 4.6) / 4.2];
  ink.cut([{ x: cx + nx, y: cy + ny }, { x: cx - nx, y: cy - ny }], 2.4, d.trim, { taper: false, rough: 0.1 });
  return ink.box;
}

/** A bamboo rod from its grip (the origin) to its tip at `ROD`, a little bowed, with its joints. */
export function drawRod(g: Graphics): Box {
  const ink = new Ink(g);
  const pole = pairs([[-12, 9], [0, 0], [ROD.x * 0.55, ROD.y * 0.72], [ROD.x, ROD.y]]);
  ink.cut(pole, 7.5, INK, { rough: 0.2 });
  ink.cut(pole, 3.4, YELLOW, { rough: 0.2 });
  for (const [x, y] of [[20, -30], [40, -55], [66, -79]]) ink.cut(pairs([[x - 3, y - 3.5], [x + 3, y + 3.5]]), 2, INK, { taper: false });
  return ink.box;
}

/** The bubble's body: this wide and this tall, its bottom edge `BUBBLE.gap` above the tail tip. */
export const BUBBLE = { w: 52, h: 46, gap: 12 };

/**
 * A speech bubble with its tail's tip at the origin; the "?" is a Text on top. The body stands
 * `dx` to the side of the tip (0: straight above it, the tail down), the tail leaning to it.
 */
export function drawBubble(g: Graphics, dx = 0): Box {
  const ink = new Ink(g);
  const bx = Math.max(-16, Math.min(16, dx * 0.45));
  ink.poly(pairs([[bx - 9, -BUBBLE.gap - 2], [bx + 9, -BUBBLE.gap - 2], [0, 0]]), WHITE, 1, 3.2, INK);
  ink.poly(rrectPts(dx - BUBBLE.w / 2, -BUBBLE.gap - BUBBLE.h, BUBBLE.w, BUBBLE.h, 18), WHITE, 1, 3.2, INK);
  ink.rrect(bx - 7, -BUBBLE.gap - 5, 14, 7, 1, WHITE);
  return ink.box;
}
