import Phaser from 'phaser';
import { C } from '../constants';
import { arcPts, Box, curve, Ink, Pt, rrectPts } from './ink';

type Graphics = Phaser.GameObjects.Graphics;
const INK = C.fish.ink;
const WHITE = 0xffffff;

/** One angler's look: colours, proportions and what they wear. Origin of the drawing is the feet. */
export interface Design {
  name: string;
  /** Drawn at this share of the base size. */
  scale: number;
  legLen: number;
  torsoH: number;
  torsoW: number;
  headR: number;
  skin: number;
  hair: number;
  shirt: number;
  trim: number;
  /** What hangs from the waist. */
  below: 'trousers' | 'shorts' | 'skirt' | 'dress';
  belowColor: number;
  shoe: number;
  hat?: { kind: 'brim' | 'cap'; color: number; band: number };
  beard?: boolean;
  bun?: boolean;
  shawl?: number;
  pigtails?: number;
  glasses?: boolean;
  vest?: number;
}

export const DESIGNS: Design[] = [
  { name: 'Grandfather', scale: 1, legLen: 42, torsoH: 42, torsoW: 50, headR: 19, skin: 0xf0bf98, hair: 0xf4f4f4, shirt: 0x4f7cc4, trim: 0x3b5f9e, below: 'trousers', belowColor: 0x7a6248, shoe: 0x4a3426, hat: { kind: 'brim', color: 0xe8c76a, band: 0xc0392b }, beard: true, vest: 0x2f6f4e },
  { name: 'Grandmother', scale: 0.96, legLen: 40, torsoH: 40, torsoW: 44, headR: 18, skin: 0xf1c3a0, hair: 0xd7dae4, shirt: 0x6b7fc7, trim: 0x4b5fa6, below: 'skirt', belowColor: 0x6b7fc7, shoe: 0x5a3a52, bun: true, shawl: 0xd1496b, glasses: true },
  { name: 'Grandson', scale: 0.8, legLen: 34, torsoH: 38, torsoW: 40, headR: 19, skin: 0xe8b08a, hair: 0x5a3a25, shirt: 0xffd23f, trim: 0xe0a800, below: 'shorts', belowColor: 0x2d7fb8, shoe: 0xffffff, hat: { kind: 'cap', color: 0xe74c3c, band: 0xffffff } },
  { name: 'Granddaughter', scale: 0.78, legLen: 34, torsoH: 38, torsoW: 38, headR: 19, skin: 0xe8b08a, hair: 0x33231a, shirt: 0x14a89a, trim: 0x0c7c70, below: 'dress', belowColor: 0x14a89a, shoe: 0xd6336c, pigtails: 0xff6fa5 },
];

/** Where an arm's pieces are, in figure space: the shoulders (front view) and, for a rod, the hand. */
export function shoulders(d: Design, side: boolean): { free: Pt; rod: Pt } {
  const y = -(d.legLen + d.torsoH) + 9;
  return side ? { free: { x: 0, y }, rod: { x: 5, y } } : { free: { x: -d.torsoW / 2 + 3, y }, rod: { x: d.torsoW / 2 - 3, y } };
}
/** The grip of a held rod, from the rod shoulder. */
export const HAND = { x: 24, y: -4 };
/** The grip of a thrown rope, from the rod shoulder. */
export const THROW = { x: 38, y: -30 };
/** Where the other hand meets it, from the other shoulder. */
export const THROW_FREE = { x: 54, y: -28 };
export const ROD_LEN = 108;
/** The rod's rest angle above horizontal, in radians. */
export const ROD_UP = 0.6;

const eye = (ink: Ink, x: number, y: number, look: number): void => {
  ink.ellipse(x, y, 9, 10.5, WHITE, 1, 2);
  ink.circle(x + look * 2, y + 0.5, 3.2, INK);
  ink.circle(x + look * 2 + 1.2, y - 1, 1.1, WHITE);
};

/** The body: legs, clothes, head, face, hat. No arms and no rod. `view` 0 faces the viewer, 1 is turned to +x. */
export function drawFigure(g: Graphics, d: Design, view: 0 | 1): Box {
  const ink = new Ink(g);
  const side = view === 1;
  const top = -(d.legLen + d.torsoH);
  const cy = top - d.headR + 7;
  const hx = side ? 3 : 0;
  const tw = side ? d.torsoW * 0.72 : d.torsoW;
  const tx = side ? -2 : 0;

  // back hair, tails and bun sit behind the head
  if (d.pigtails !== undefined) {
    const xs = side ? [-d.headR + 1] : [-d.headR - 5, d.headR + 5];
    for (const x of xs) {
      ink.poly(curve([{ x: hx + x * 0.6, y: cy - 2 }, { x: hx + x, y: cy + 8 }, { x: hx + x * 1.1, y: cy + 22 }], 5).concat(curve([{ x: hx + x * 1.1 + 8, y: cy + 22 }, { x: hx + x + 8, y: cy + 8 }, { x: hx + x * 0.6 + 6, y: cy - 2 }], 5)), d.hair, 1, 3);
      ink.circle(hx + x * 1.1 + 4, cy + 11, 4.5, d.pigtails, 1, 2.5);
    }
  }
  if (d.bun) ink.circle(hx + (side ? -d.headR * 0.8 : 0), cy - d.headR - (side ? 3 : 7), d.headR * 0.5, d.hair, 1, 3);
  if (d.pigtails !== undefined || d.bun) ink.circle(hx - (side ? 3 : 0), cy - 2, d.headR + 2.5, d.hair, 1, 3);

  // legs
  const legGap = 9;
  // in profile the far leg is a step behind the near one
  const legX = side ? [-10, 3] : [-legGap - 6, legGap - 6];
  const hem = -d.legLen * 0.42;
  for (const x of legX) {
    const w = side ? 13 : 12;
    const top0 = -d.legLen + 6;
    if (d.below === 'trousers') ink.rrect(x, top0, w, d.legLen - 8, 5, d.belowColor, 1, 3.5);
    else {
      ink.rrect(x + 1, top0, w - 2, d.legLen - 8, 5, d.skin, 1, 3.5);
      if (d.below === 'shorts') ink.rrect(x - 1, top0 - 2, w + 2, 20, 5, d.belowColor, 1, 3.5);
    }
  }
  for (const x of legX) ink.ellipse(x + (side ? 10 : 6), -4, side ? 26 : 20, 10, d.shoe, 1, 3);

  // clothes
  const left = tx - tw / 2;
  if (d.below === 'skirt' || d.below === 'dress') {
    const w = tw + (d.below === 'dress' ? 32 : 24);
    ink.poly([{ x: left + 2, y: top + 8 }, { x: left + tw - 2, y: top + 8 }, { x: tx + w / 2, y: hem }, { x: tx - w / 2, y: hem }], d.belowColor, 1, 3.5);
    if (d.below === 'dress') for (const [x, y] of [[-8, hem - 8], [6, hem - 17], [-1, hem - 4], [12, hem - 7]]) ink.circle(tx + x, y, 2.4, WHITE);
  }
  ink.rrect(left, top, tw, d.torsoH * (d.below === 'dress' ? 0.62 : 1), 12, d.shirt, 1, 3.5);
  if (d.vest !== undefined) {
    if (side) ink.rrect(left + 2, top + 2, tw - 4, d.torsoH - 4, 9, d.vest, 1, 3);
    else { ink.rrect(left + 2, top + 2, 12, d.torsoH - 4, 6, d.vest, 1, 3); ink.rrect(left + tw - 14, top + 2, 12, d.torsoH - 4, 6, d.vest, 1, 3); }
  }
  if (d.below === 'trousers' || d.below === 'shorts') ink.rrect(left, top + d.torsoH - 10, tw, 8, 3, d.trim, 1, 3);
  if (d.shawl !== undefined) {
    const sw = tw + 18;
    ink.poly([{ x: tx - sw / 2, y: top + 2 }, { x: tx + sw / 2, y: top + 2 }, { x: tx + 8, y: top + 34 }, { x: tx - 8, y: top + 34 }], d.shawl, 1, 3.5);
    for (let i = 0; i < 5; i++) ink.segment({ x: tx - 10 + i * 5, y: top + 32 - Math.abs(i - 2) * 2 }, { x: tx - 10 + i * 5, y: top + 40 - Math.abs(i - 2) * 2 }, 2, d.shawl);
  }
  ink.rrect(hx - 6, top - 5, 12, 10, 4, d.skin, 1, 3);

  // head
  ink.circle(hx, cy, d.headR, d.skin, 1, 3.5);
  if (side) ink.circle(hx + d.headR, cy + 3, 4, d.skin, 1, 3);
  const eyes = side ? [hx + d.headR * 0.5] : [hx - d.headR * 0.4, hx + d.headR * 0.4];
  for (const x of eyes) eye(ink, x, cy - 1, side ? 1.3 : 0);
  if (d.glasses) for (const x of eyes) ink.circle(x, cy - 1, 7.5, WHITE, 0.2, 2.2);
  const mx = hx + (side ? d.headR * 0.45 : 0);
  ink.line(arcPts(mx, cy + 5, 6, 4, 0.15 * Math.PI, 0.85 * Math.PI, 8), 2.6);
  ink.ellipse(hx + (side ? d.headR * 0.2 : -d.headR * 0.62), cy + 5, 7, 4.5, 0xff6f8f, 0.55);
  if (!side) ink.ellipse(hx + d.headR * 0.62, cy + 5, 7, 4.5, 0xff6f8f, 0.55);
  if (d.beard) {
    ink.poly(curve([{ x: hx - d.headR + 1, y: cy + 3 }, { x: hx - d.headR * 0.7, y: cy + d.headR + 3 }, { x: hx, y: cy + d.headR + 28 }, { x: hx + d.headR * 0.7, y: cy + d.headR + 3 }, { x: hx + d.headR - 1, y: cy + 3 }, { x: hx + d.headR * 0.5, y: cy + 8 }, { x: hx, y: cy + 11 }, { x: hx - d.headR * 0.5, y: cy + 8 }], 5), d.hair, 1, 3.5);
    ink.ellipse(hx, cy + 11, 14, 6, d.hair, 1, 2.5);
    for (const x of eyes) ink.line([{ x: x - 6, y: cy - 10 }, { x: x + 5, y: cy - 12 }], 3.5, d.hair);
  }
  if (!d.hat && !d.bun && d.pigtails === undefined) ink.ellipse(hx, cy - d.headR + 3, d.headR * 1.4, 8, d.hair, 1, 3);
  if (d.pigtails !== undefined) ink.poly(curve([{ x: hx - d.headR, y: cy - 2 }, { x: hx - d.headR * 0.5, y: cy - d.headR + 1 }, { x: hx + d.headR * 0.5, y: cy - d.headR + 1 }, { x: hx + d.headR, y: cy - 2 }, { x: hx + d.headR * 0.4, y: cy - 9 }, { x: hx - d.headR * 0.4, y: cy - 9 }], 5), d.hair, 1, 3);
  if (d.bun) ink.poly(curve([{ x: hx - d.headR, y: cy - 1 }, { x: hx - d.headR * 0.5, y: cy - d.headR + 1 }, { x: hx + d.headR * 0.5, y: cy - d.headR + 1 }, { x: hx + d.headR, y: cy - 1 }, { x: hx + d.headR * 0.3, y: cy - 9 }, { x: hx - d.headR * 0.3, y: cy - 9 }], 5), d.hair, 1, 3);

  // hat
  const h = d.hat;
  if (h && h.kind === 'brim') {
    const ty = cy - d.headR * 0.55;
    ink.poly(rrectPts(hx - d.headR * 0.95, ty - 21, d.headR * 1.9, 24, 11), h.color, 1, 3.5);
    ink.rrect(hx - d.headR * 0.95, ty - 6, d.headR * 1.9, 7, 2, h.band, 1, 2.5);
    ink.ellipse(hx + (side ? 4 : 0), ty + 2, d.headR * 3.4, 12, h.color, 1, 3.5);
    ink.rrect(hx - d.headR * 0.95, ty - 6, d.headR * 1.9, 7, 2, h.band, 1, 2.5);
  } else if (h) {
    const ty = cy - d.headR * 0.45;
    ink.poly([...arcPts(hx, ty, d.headR * 1.02, d.headR * 0.95, Math.PI, 2 * Math.PI, 14)], h.color, 1, 3.5);
    ink.rrect(hx - d.headR * 1.02, ty - 3, d.headR * 2.04, 6, 3, h.band, 1, 2.5);
    ink.ellipse(hx + (side ? d.headR * 1.1 : 0), ty + (side ? 2 : 5), side ? 20 : d.headR * 1.5, side ? 6 : 8, h.color, 1, 3);
  }
  return ink.box;
}

export type ArmKind = 'down' | 'up' | 'hold' | 'throw' | 'throwFree';

/** An arm drawn from its shoulder (the origin). */
export function drawArm(g: Graphics, d: Design, kind: ArmKind): Box {
  const ink = new Ink(g);
  const end: Record<ArmKind, Pt> = { down: { x: 3, y: 30 }, up: { x: -15, y: -44 }, hold: HAND, throw: THROW, throwFree: THROW_FREE };
  const e = end[kind];
  const mid = kind === 'down' ? { x: 5, y: 14 } : kind === 'up' ? { x: -13, y: -20 } : { x: e.x * 0.5, y: e.y * 0.5 + 8 };
  ink.tube(curve([{ x: 0, y: 0 }, mid, e], 6), 12, d.shirt, 0.85, 1, 3.5);
  if (kind === 'throw') {
    // a coil of rope in the hand
    for (const [dx, dy, r] of [[4, 8, 12], [2, 5, 9.5], [0, 2, 7]]) { ink.ring(e.x + dx, e.y + dy, r, 5.5, INK); ink.ring(e.x + dx, e.y + dy, r, 2.8, 0xc9a15a); }
  }
  ink.circle(e.x, e.y, 6.5, d.skin, 1, 3);
  return ink.box;
}

/** A fishing rod pointing along +x from its grip (the origin), a little bowed, with a reel. */
export function drawRod(g: Graphics): Box {
  const ink = new Ink(g);
  const pts: Pt[] = [{ x: -10, y: 2 }, { x: 40, y: -2 }, { x: ROD_LEN * 0.8, y: 4 }, { x: ROD_LEN, y: 14 }];
  const body = curve(pts, 8);
  ink.line(body, 8, INK);
  ink.line(body, 4, 0xb7824a);
  ink.circle(6, 10, 7, 0xc9d3dd, 1, 3);
  ink.circle(ROD_LEN, 14, 3.5, 0xffd23f, 1, 2);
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
  ink.poly([{ x: bx - 9, y: -BUBBLE.gap - 2 }, { x: bx + 9, y: -BUBBLE.gap - 2 }, { x: 0, y: 0 }], WHITE, 1, 3.5);
  ink.rrect(dx - BUBBLE.w / 2, -BUBBLE.gap - BUBBLE.h, BUBBLE.w, BUBBLE.h, 18, WHITE, 1, 3.5);
  ink.rrect(bx - 8, -BUBBLE.gap - 4, 16, 6, 1, WHITE);
  return ink.box;
}
