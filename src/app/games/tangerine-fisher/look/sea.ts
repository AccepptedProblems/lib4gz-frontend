import Phaser from 'phaser';
import { C } from '../constants';
import { Art } from './bake';
import { Box, curve, Ink, Pt, spline } from './ink';
import { LAYER } from './layers';

/**
 * The sea of a game screen: sky and shore at the top, the waterline, water growing deeper
 * downward, a seabed with plants and rocks, soft light rays and a few slow bubbles. A scene adds
 * `object` directly (it sits at `LAYER.sea`, behind everything). Menus keep the plain `backdrop`
 * of `ui.ts`.
 */
export interface Sea {
  /** The whole sea, 1600 by 900 stage units from the origin; scale or move it to fit a tile. */
  readonly object: Phaser.GameObjects.Container;
  /** Call every frame. With `motion` false the rays and bubbles stand still. */
  tick(timeMs: number, motion: boolean): void;
  destroy(): void;
}

const { w: W, h: H } = C.ui.stage;
/** What the sea places by number: where the water begins and where the seabed starts. A game screen passes `C.sea`, which agrees with the swim area the server sends. */
export interface SeaNumbers { waterline: number; seabedY: number }
/** The shore and its trees are drawn for a waterline here and shifted by the difference. */
const DRAWN_AT = 190;
const INK = C.fish.ink;
const mix = (a: number, b: number, t: number): number => {
  const ca = Phaser.Display.Color.IntegerToRGB(a);
  const cb = Phaser.Display.Color.IntegerToRGB(b);
  return Phaser.Display.Color.GetColor(Math.round(ca.r + (cb.r - ca.r) * t), Math.round(ca.g + (cb.g - ca.g) * t), Math.round(ca.b + (cb.b - ca.b) * t));
};
/** The water's colours at the waterline and at the seabed: the fish are judged against both. */
export const WATER = { surface: 0x5fd6ea, deep: 0x1260a2 };
const wave = (x: number, amp: number, len: number, ph = 0): number => Math.sin((x / len) * Math.PI * 2 + ph) * amp;

function band(ink: Ink, y0: number, y1: number, c: number): void {
  ink.poly([{ x: 0, y: y0 }, { x: W, y: y0 }, { x: W, y: y1 + 1 }, { x: 0, y: y1 + 1 }], c);
}

function cloud(ink: Ink, x: number, y: number, k: number): void {
  for (const [dx, dy, r] of [[-30, 6, 20], [-8, -6, 26], [20, 0, 22], [42, 8, 15], [0, 10, 24]]) ink.circle(x + dx * k, y + dy * k, r * k, 0xffffff);
  ink.ellipse(x + 6 * k, y + 20 * k, 112 * k, 12 * k, 0xdff3ff);
}

function tree(ink: Ink, x: number, ground: number, k: number): void {
  ink.rrect(x - 7 * k, ground - 56 * k, 14 * k, 58 * k, 4, 0x8a5a33, 1, 3.5);
  ink.circle(x, ground - 84 * k, 34 * k, 0x3f9d4f, 1, 3.5);
  ink.circle(x - 22 * k, ground - 64 * k, 22 * k, 0x4fb35e, 1, 3.5);
  ink.circle(x + 22 * k, ground - 66 * k, 24 * k, 0x4fb35e, 1, 3.5);
  ink.circle(x - 6 * k, ground - 92 * k, 12 * k, 0x6fcf7a, 1, 0);
}

function seaweed(ink: Ink, x: number, base: number, len: number, ph: number, color: number): void {
  const mid = Array.from({ length: 7 }, (_, i) => ({ x: x + Math.sin(ph + i * 0.9) * 12 * (i / 6), y: base - (len * i) / 6 }));
  ink.tube(curve(mid, 4), 16, color, 0.35, 1, 3.5);
  const side = Array.from({ length: 5 }, (_, i) => ({ x: x + 6 + i * 6 + Math.sin(ph + i) * 4, y: base - len * 0.35 - i * len * 0.1 }));
  ink.tube(curve(side, 4), 10, color, 0.3, 1, 3);
}

function coral(ink: Ink, x: number, base: number, k: number, color: number): void {
  const stem = (x0: number, y0: number, x1: number, y1: number, w: number): void => ink.tube([{ x: x0, y: y0 }, { x: (x0 + x1) / 2 + 4, y: (y0 + y1) / 2 }, { x: x1, y: y1 }], w * k, color, 0.7, 1, 3.5);
  stem(x, base, x - 6 * k, base - 56 * k, 18);
  stem(x - 3 * k, base - 22 * k, x - 36 * k, base - 62 * k, 14);
  stem(x - 2 * k, base - 34 * k, x + 32 * k, base - 76 * k, 14);
  for (const [dx, dy] of [[-6, -62], [-36, -68], [32, -82]]) ink.circle(x + dx * k, base + dy * k, 8 * k, 0xffd6e5, 1, 3);
}

function rock(ink: Ink, x: number, y: number, w: number, h: number, c: number): void {
  const pts: Pt[] = spline([{ x: x - w / 2, y }, { x: x - w * 0.42, y: y - h * 0.7 }, { x: x - w * 0.1, y: y - h }, { x: x + w * 0.3, y: y - h * 0.85 }, { x: x + w / 2, y }, { x, y: y + h * 0.1 }], 4);
  ink.poly(pts, c, 1, 4);
  ink.ellipse(x - w * 0.12, y - h * 0.68, w * 0.3, h * 0.16, 0xffffff, 0.35);
}

/** The backdrop, drawn once and baked. Its box is the stage, the outline strokes at the edges aside. */
export function drawSea(g: Phaser.GameObjects.Graphics, S: SeaNumbers): Box {
  const ink = new Ink(g);
  const line = S.waterline;
  const lift = line - DRAWN_AT;
  // sky
  for (let i = 0; i < 12; i++) band(ink, (i * (150 + lift)) / 12, ((i + 1) * (150 + lift)) / 12, mix(0x6fcff2, 0xd2f2ff, i / 11));
  ink.place(0, lift);
  ink.circle(1440, 64, 54, 0xfff3a0, 0.35);
  ink.circle(1440, 64, 38, 0xffd23f, 1, 3.5);
  cloud(ink, 330, 52, 1.1);
  cloud(ink, 820, 34, 0.8);
  cloud(ink, 1130, 70, 0.9);
  // far hills: an open curve over the stage's width, so nothing spills past its edges
  ink.poly([...curve([{ x: 0, y: 150 }, { x: 160, y: 96 }, { x: 360, y: 150 }, { x: 600, y: 150 }, { x: 760, y: 104 }, { x: 960, y: 150 }, { x: 1180, y: 150 }, { x: 1330, y: 100 }, { x: 1500, y: 150 }, { x: W, y: 150 }], 8), { x: W, y: 170 }, { x: 0, y: 170 }], 0x7ccf8a, 1, 3.5);
  tree(ink, 70, 150, 1.0);
  tree(ink, 1540, 150, 1.1);
  tree(ink, 1020, 146, 0.7);
  ink.place();
  // water, in bands from light to deep: the deepest is a deep blue, light enough for the dark tang to stand out
  const bands = 40;
  for (let i = 0; i < bands; i++) band(ink, line + ((H - line) * i) / bands, line + ((H - line) * (i + 1)) / bands, mix(WATER.surface, WATER.deep, Math.pow(i / (bands - 1), 0.85)));
  // the waterline: a foam wave
  const foam: Pt[] = Array.from({ length: 81 }, (_, i) => ({ x: (i * W) / 80, y: line + wave((i * W) / 80, 4, 140) }));
  ink.line(foam, 9, 0xffffff, 0.95);
  ink.line(foam.map(p => ({ x: p.x, y: p.y + 12 })), 4, 0xffffff, 0.35);
  // the bank, over the water's top edge
  ink.place(0, lift);
  const edge: Pt[] = Array.from({ length: 41 }, (_, i) => ({ x: (i * W) / 40, y: DRAWN_AT + 6 + wave((i * W) / 40, 5, 220, 1) }));
  ink.poly([{ x: 0, y: 140 }, ...Array.from({ length: 41 }, (_, i) => ({ x: (i * W) / 40, y: 140 + wave((i * W) / 40, 4, 180) })), { x: W, y: 140 }, ...edge.slice().reverse()], 0x9b6a3c, 1, 4);
  ink.poly([{ x: 0, y: 140 }, ...Array.from({ length: 41 }, (_, i) => ({ x: (i * W) / 40, y: 140 + wave((i * W) / 40, 4, 180) })), ...Array.from({ length: 41 }, (_, i) => ({ x: W - (i * W) / 40, y: 174 + wave(W - (i * W) / 40, 3, 150) }))], 0x58b85c, 1, 4);
  for (let x = 40; x < W; x += 90) ink.line([{ x, y: 150 + (x % 7) }, { x: x + 4, y: 142 + (x % 5) }], 3, 0x2f8a46);
  for (const [x, y, c] of [[260, 156, 0xff6f8f], [700, 160, 0xffd23f], [1180, 158, 0xffffff], [1430, 160, 0xff6f8f], [510, 158, 0xffffff], [880, 154, 0xff6f8f]] as [number, number, number][]) { ink.circle(x, y, 5, c, 1, 2); }
  ink.place();
  for (const x of [120, 480, 860, 1240, 1500]) ink.ellipse(x, line + 2, 34, 12, 0x7b7f8a, 1, 3);
  // seabed
  const bed: Pt[] = Array.from({ length: 41 }, (_, i) => ({ x: (i * W) / 40, y: S.seabedY + wave((i * W) / 40, 12, 400, 0.6) }));
  ink.poly([...bed, { x: W, y: H }, { x: 0, y: H }], 0xe8c98a, 1, 4);
  ink.poly([{ x: 0, y: S.seabedY + 52 }, ...Array.from({ length: 41 }, (_, i) => ({ x: (i * W) / 40, y: S.seabedY + 50 + wave((i * W) / 40, 8, 300, 2) })), { x: W, y: H }, { x: 0, y: H }], 0xd2ac6c);
  for (const [x, len, ph, c] of [[70, 110, 0, 0x2f9e5a], [105, 80, 1.5, 0x3fb86a], [1010, 120, 2.6, 0x2f9e5a], [1530, 100, 1, 0x3fb86a], [1560, 70, 3, 0x2f9e5a], [470, 90, 4, 0x3fb86a]] as [number, number, number, number][]) seaweed(ink, x, S.seabedY + 20, len, ph, c);
  coral(ink, 240, S.seabedY + 26, 1.1, 0xff7aa8);
  coral(ink, 1290, S.seabedY + 26, 1.3, 0xff9a4d);
  rock(ink, 640, S.seabedY + 26, 110, 56, 0x8a94a6);
  rock(ink, 700, S.seabedY + 30, 70, 38, 0x707a8e);
  rock(ink, 1160, S.seabedY + 30, 130, 60, 0x8a94a6);
  rock(ink, 380, S.seabedY + 44, 80, 34, 0x707a8e);
  ink.circle(880, S.seabedY + 42, 10, 0xffffff, 1, 3);
  return { left: 0, right: W, top: 0, bottom: H };
}

/** One light ray: a tall wedge, soft white. The origin is its top middle. */
function drawRay(g: Phaser.GameObjects.Graphics): Box {
  const ink = new Ink(g);
  ink.poly([{ x: -16, y: 0 }, { x: 16, y: 0 }, { x: 90, y: 620 }, { x: -90, y: 620 }], 0xffffff, 0.1);
  ink.poly([{ x: -8, y: 0 }, { x: 8, y: 0 }, { x: 40, y: 620 }, { x: -40, y: 620 }], 0xffffff, 0.1);
  return ink.box;
}

function drawBubble(g: Phaser.GameObjects.Graphics): Box {
  const ink = new Ink(g);
  ink.circle(0, 0, 14, 0xffffff, 0.16, 0);
  ink.ring(0, 0, 14, 3, 0xffffff, 0.7);
  ink.circle(-5, -5, 3.5, 0xffffff, 0.85);
  return ink.box;
}

const BUBBLES: [x: number, size: number, speed: number, phase: number][] = [
  [140, 0.9, 38, 0], [330, 0.6, 30, 220], [520, 1.1, 44, 400], [700, 0.7, 34, 90], [880, 1.0, 40, 520], [1060, 0.6, 28, 300],
  [1210, 1.2, 46, 140], [1380, 0.8, 32, 460], [1500, 0.7, 36, 60], [960, 0.5, 26, 600],
];
const RAYS: [x: number, tilt: number, scale: number][] = [[260, 0.16, 1], [640, 0.1, 1.2], [1020, 0.2, 0.9], [1360, 0.12, 1.1]];

export function createSea(scene: Phaser.Scene, S: SeaNumbers): Sea {
  /** Bubbles rise between the seabed and just under the waterline. */
  const RISE = S.seabedY - 60 - (S.waterline + 30);
  const back = new Art(scene);
  const rays = RAYS.map(() => new Art(scene));
  const bubbles = BUBBLES.map(() => new Art(scene));
  back.show(`sea-back:${S.waterline}:${S.seabedY}`, g => drawSea(g, S));
  rays.forEach((r, i) => { r.show('sea-ray', drawRay); r.node.setPosition(RAYS[i][0], S.waterline).setRotation(RAYS[i][1]).setScale(r.unit * RAYS[i][2]); });
  bubbles.forEach(b => b.show('sea-bubble', drawBubble));
  const object = scene.make.container({}, false).add([back.node, ...rays.map(r => r.node), ...bubbles.map(b => b.node)]).setDepth(LAYER.sea);
  let destroyed = false;
  const place = (t: number, motion: boolean): void => {
    bubbles.forEach((b, i) => {
      const [x, size, speed, phase] = BUBBLES[i];
      const rise = motion ? (t / 1000 * speed + phase) % RISE : phase % RISE;
      b.node.setPosition(x + (motion ? Math.sin(t / 900 + i) * 8 : 0), S.seabedY - 60 - rise).setScale(b.unit * size);
    });
    rays.forEach((r, i) => {
      const [, tilt, k] = RAYS[i];
      r.node.setRotation(tilt + (motion ? Math.sin(t / 2600 + i * 1.3) * 0.03 : 0)).setAlpha(motion ? 0.75 + 0.25 * Math.sin(t / 1900 + i * 2) : 1).setScale(r.unit * k);
    });
  };
  place(0, false);
  return {
    object,
    tick: (t, motion) => { if (!destroyed) place(t, motion); },
    destroy: () => { if (!destroyed) { destroyed = true; object.destroy(); } },
  };
}

