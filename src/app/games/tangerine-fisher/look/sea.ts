import Phaser from 'phaser';
import { C } from '../constants';
import { Art } from './bake';
import { Box, curl, Ink, pairs, Pt, round } from './ink';
import { LAYER } from './layers';

/**
 * The sea of a game screen as a Đông Hồ print: paper sky with a red sun, curled clouds and ridged hills, a red-lacquer
 * pier, flat water in three plates, and rainbow waves for the seabed. The wave boards under the pier and the rainbow
 * waves slide, as in a water puppet theatre. A scene adds `object` directly (it sits at `LAYER.sea`, behind everything).
 * Menus keep the plain `backdrop` of `ui.ts`.
 */
export interface Sea {
  /** The whole sea, 1600 by 900 stage units from the origin; scale or move it to fit a tile. */
  readonly object: Phaser.GameObjects.Container;
  /** Call every frame. With `motion` false the boards stand still. */
  tick(timeMs: number, motion: boolean): void;
  destroy(): void;
}

const { w: W, h: H } = C.ui.stage;
const { ink: INK, paper: PAPER, white: WHITE, red: RED, yellow: YELLOW, green: GREEN, indigo: INDIGO, foam: FOAM } = C.print;
/** What the sea places by number: where the water begins and where the rainbow waves start. A game screen passes `C.sea`, which agrees with the swim area the server sends. */
export interface SeaNumbers { waterline: number; seabedY: number }
/** The sky and the pier are drawn for a waterline here and shifted by the difference. */
const DRAWN_AT = 190;
/** The water's colours at the waterline and at the seabed: the fish are judged against both. */
export const WATER = { surface: C.print.water[0], deep: C.print.water[2] };

/** A steady run of numbers from 0 to 1: the print's specks fall the same way each time. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => pairs([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);

/** Shell-dusted paper: the pine-needle brush leaves fine level tracks. */
function sky(ink: Ink, bottom: number): void {
  const r = seeded(17);
  ink.poly(rect(0, 0, W, H), PAPER);
  for (let i = 0; i < 1100; i++) {
    const light = r() > 0.5;
    const x = r() * W;
    const y = 4 + r() * (bottom - 8);
    const end = Math.min(W, x + 40 + r() * 120);
    ink.segment({ x, y }, { x: end, y: y - 3 + r() * 6 }, 1 + r() * 2, light ? 0xfffdf0 : 0xbe965a, light ? 0.5 : 0.13);
  }
}

function cloud(ink: Ink, x: number, y: number, k: number, fill: number): void {
  const at = (list: number[][]): Pt[] => list.map(([dx, dy]) => ({ x: x + dx * k, y: y + dy * k }));
  ink.print(at([[-70, 14], [-62, -4], [-40, -8], [-30, -26], [-4, -30], [12, -14], [34, -20], [52, -4], [74, 2], [70, 15], [20, 18], [-30, 17]]), fill, { lw: 2.8 });
  ink.cut(curl(x - 14 * k, y - 9 * k, 14 * k, 1.5, 2.6), 2.2);
  ink.cut(curl(x + 40 * k, y - 2 * k, 10 * k, 1.4, 2.4), 2);
  ink.cut(curl(x - 48 * k, y + 4 * k, 8 * k, 1.3, 2.6), 2);
}

/** A hill with its ridges inside it. `s` -1 mirrors it. */
function hill(ink: Ink, x: number, w: number, h: number, fill: number, s: 1 | -1): void {
  const shape = (k: number): Pt[] =>
    [[-0.5, 0], [-0.4, -0.42], [-0.26, -0.6], [-0.16, -0.44], [-0.05, -0.86], [0.06, -1], [0.17, -0.7], [0.25, -0.5], [0.35, -0.66], [0.44, -0.4], [0.5, 0]]
      .map(([u, v]) => ({ x: x + u * w * k * s, y: 180 + v * h * k }));
  ink.print(shape(1), fill);
  for (const k of [0.78, 0.56, 0.34]) ink.cut(shape(k), 1.8, fill === INDIGO ? PAPER : INK);
}

function plant(ink: Ink, x: number, base: number, h: number, s: 1 | -1): void {
  for (const [d, k] of [[-13, 0.72], [14, 0.84], [0, 1]]) {
    const stem = pairs([[x, base], [x + d * 1.6 * s, base - h * k * 0.4], [x + d * 0.4 * s, base - h * k * 0.72], [x + (d * 2 + 10) * s, base - h * k]]);
    ink.cut(stem, 15);
    ink.cut(stem, 8.5, GREEN);
    ink.cut(curl(stem[3].x + 9 * s, stem[3].y + 4, 13, 1.4, Math.PI, s), 5.5);
  }
}

/** The backdrop, drawn once and baked. Its box is the stage. */
export function drawSea(g: Phaser.GameObjects.Graphics, S: SeaNumbers): Box {
  const stage: Box = { left: 0, right: W, top: 0, bottom: H };
  const ink = new Ink(g).within(stage);
  const lift = S.waterline - DRAWN_AT;
  sky(ink, S.waterline);
  ink.place(0, lift);
  ink.print(round(745, 104, 62, 62, 16), RED, { lw: 4 });
  ink.cut(round(745, 104, 74, 74, 18), 2.2, INK, { closed: true });
  cloud(ink, 610, 52, 0.8, YELLOW);
  cloud(ink, 905, 62, 0.9, WHITE);
  cloud(ink, 250, 40, 0.7, WHITE);
  cloud(ink, 1240, 38, 0.8, YELLOW);
  hill(ink, 385, 210, 88, GREEN, 1);
  hill(ink, 1010, 230, 98, INDIGO, -1);
  hill(ink, 1310, 180, 70, GREEN, 1);
  hill(ink, 20, 190, 90, INDIGO, 1);
  hill(ink, 1560, 200, 104, RED, -1);
  ink.place();
  // flat water in three plates, deeper and deeper, each with its wave line
  const depth = H - S.waterline;
  C.print.water.forEach((fill, i) => {
    const y = i === 0 ? S.waterline : S.waterline + depth * [0, 0.32, 0.56][i];
    const edge = Array.from({ length: 22 }, (_, j) => ({ x: -40 + j * 80, y: y + (i === 0 ? 0 : j % 2 ? 10 : -10) }));
    const top = i === 0 ? edge : cutLine(edge);
    ink.poly([...top, { x: W, y: H }, { x: 0, y: H }], fill);
    if (i === 0) return;
    ink.cut(edge, 2.6, INK, { taper: false });
    ink.cut(edge.map(p => ({ x: p.x + 16, y: p.y + 11 })), 1.4, INK, { taper: false });
  });
  for (let i = 0; i < 34; i++) {
    const x = (i * 397) % (W - 80);
    const y = S.waterline + 140 + ((i * 151) % Math.max(1, S.seabedY - S.waterline - 170));
    for (const d of [0, 7]) ink.cut(pairs([[0, 0], [16, -6], [32, 0], [48, -6], [62, 0]]).map(p => ({ x: x + d + p.x, y: y + d + p.y })), 1.5, INK, { alpha: 0.42 });
  }
  for (const [x, h, s] of [[70, 230, 1], [1530, 260, -1], [445, 130, 1], [1165, 140, -1], [805, 100, 1]] as [number, number, 1 | -1][]) plant(ink, x, S.seabedY + 40, h, s);
  // the pier: yellow posts under red-lacquer boards
  ink.place(0, lift);
  for (const x of [50, 410, 800, 1130, 1490]) ink.print(pairs([[x - 10, 176], [x + 10, 176], [x + 11, 262], [x - 11, 262]]), YELLOW);
  ink.poly(rect(0, 168, W, 184), RED);
  for (const y of [167.5, 184.5]) ink.cut(pairs([[-20, y], [400, y - 1], [800, y], [1200, y - 1], [W + 20, y]]), 3.4, INK, { taper: false });
  for (let x = 18; x < W; x += 56) ink.cut(pairs([[x, 172], [x + 7, 176], [x, 180], [x - 7, 176]]), 1.6, YELLOW, { closed: true });
  ink.place();
  specks(ink);
  // the block's own border
  ink.frame(rect(3.5, 3.5, W - 3.5, H - 3.5), 7, INK);
  ink.frame(rect(12, 12, W - 12, H - 12), 1.8, INK);
  return stage;
}

/** The curve through a wave's points. */
const cutLine = (edge: Pt[]): Pt[] => Array.from({ length: (edge.length - 1) * 8 + 1 }, (_, i) => {
  const at = i / 8;
  const j = Math.min(edge.length - 2, Math.floor(at));
  const k = (1 - Math.cos((at - j) * Math.PI)) / 2;
  return { x: edge[j].x + (edge[j + 1].x - edge[j].x) * (at - j), y: edge[j].y + (edge[j + 1].y - edge[j].y) * k };
});

/** Paper that the plates did not reach: small specks over the whole print. */
function specks(ink: Ink): void {
  const r = seeded(41);
  for (let i = 0; i < 2600; i++) {
    const x = r() * (W - 4);
    const y = r() * (H - 4);
    ink.poly(rect(x, y, x + 0.8 + r() * 2.4, y + 0.8 + r() * 1.6), PAPER, 0.25 + r() * 0.5);
  }
}

/** A row of nested arches, `step` apart: a puppet theatre's wave board. `foot` is its lower edge at `x`. */
interface Board { width: number; step: number; radius: number; rise: number; fills: readonly number[]; foot: (x: number) => number }

function drawBoard(g: Phaser.GameObjects.Graphics, B: Board): Box {
  const ink = new Ink(g);
  for (let x = B.step / 2; x < B.width; x += B.step) {
    B.fills.forEach((fill, i) => {
      const r = B.radius * (1 - i / B.fills.length);
      const top = B.radius - r + 6;
      const foot = [1, 0.5, 0, -0.5, -1].map(u => ({ x: x + u * r, y: B.foot(x + u * r) }));
      const side = (s: 1 | -1): Pt[] => pairs([[x + s * r, top + r * 0.45 + B.rise], [x + s * r * 0.66, top + r * 0.14]]);
      // the two feet are doubled: a repeated point is a corner
      ink.print([...side(-1), { x, y: top }, ...side(1).reverse(), foot[0], ...foot, foot[4]], fill, { lw: i ? 2 : 3.2, off: 1.2 });
    });
  }
  return ink.box;
}

const NEAR: Board = { width: 1776, step: 74, radius: 44, rise: 8, fills: [INDIGO, PAPER, INDIGO, PAPER], foot: x => 56 - 7 * Math.cos(((x - 37) / 74) * Math.PI * 2) };
const FAR: Board = { width: 1776, step: 74, radius: 44, rise: 6, fills: [FOAM, PAPER, FOAM], foot: () => 58 };
const BED: Board = { width: 1924, step: 148, radius: 88, rise: 16, fills: [RED, PAPER, YELLOW, PAPER, GREEN, PAPER, INDIGO], foot: () => 150 };

/** Each board's top against the waterline or the seabed, how far it slides each way, its pace (radians a second) and its phase. */
const SLIDES = [
  { board: FAR, key: 'sea-board-far', dy: -18, slide: 26, pace: 0.9, phase: 0, bed: false },
  { board: NEAR, key: 'sea-board-near', dy: -2, slide: 26, pace: 0.9, phase: Math.PI, bed: false },
  { board: BED, key: 'sea-bed', dy: 0, slide: 30, pace: 0.7, phase: 0, bed: true },
];

export function createSea(scene: Phaser.Scene, S: SeaNumbers): Sea {
  const back = new Art(scene);
  back.show(`sea-back:${S.waterline}:${S.seabedY}`, g => drawSea(g, S));
  back.keep();
  const boards = SLIDES.map(b => {
    const art = new Art(scene);
    art.show(b.key, g => drawBoard(g, b.board));
    art.keep();
    return art;
  });
  const object = scene.make.container({}, false).add([back.node, ...boards.map(b => b.node)]).setDepth(LAYER.sea);
  let destroyed = false;
  const place = (t: number, motion: boolean): void => {
    boards.forEach((b, i) => {
      const { board, dy, slide, pace, phase, bed } = SLIDES[i];
      const x = (W - board.width) / 2 + (motion ? Math.sin((t / 1000) * pace + phase) * slide : 0);
      b.node.setPosition(x, (bed ? S.seabedY : S.waterline) + dy);
    });
  };
  place(0, false);
  return {
    object,
    tick: (t, motion) => { if (!destroyed) place(t, motion); },
    destroy: () => { if (!destroyed) { destroyed = true; object.destroy(); } },
  };
}
