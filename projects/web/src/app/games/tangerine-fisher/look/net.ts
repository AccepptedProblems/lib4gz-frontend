import Phaser from 'phaser';
import { C } from '../constants';
import { Art } from './bake';
import { arcPts, Box, Ink, pairs, posed, Pt, round } from './ink';
import { LAYER } from './layers';

/**
 * The net the granddaughter casts over every fish in a net round. It starts over the whole
 * `area` and climbs toward the surface as one number, 0 to 1, grows; small moves show a right
 * answer (it slips down) and a repeated wrong one (it jumps up); when more than half are right
 * it is `safe` (it loosens); at the end it is `torn` (it falls apart and the fish are free) or
 * `pulled` (a sack hanging from the granddaughter's rope, its neck just under the waterline at the
 * area's right edge, its body in the water, swinging a little about the neck; a short taut rope to
 * `anchor`). A rope runs from the net to `anchor`.
 * The mesh is knotted black cord, thin: fish show through it. A scene moves the fish with the net by `lift`.
 */

export type NetOutcome = 'none' | 'torn' | 'pulled';

export interface Net {
  /** Add it directly to the scene at `LAYER.net`. Its children are in the scene's coordinates: the object itself stays at the origin. */
  readonly object: Phaser.GameObjects.Container;
  /** How far the net has risen from its place over the fish, in units: grows with `progress`, includes the accent in motion. */
  readonly lift: number;
  /** What the net covers now, in the scene's coordinates, the swing included: a pulled net is a bag wholly on the area's width, its neck at the waterline. */
  readonly box: Box;
  /** Where a pulled bag's fish go, as the bag hangs at rest: the scene packs them in here with `packFish`, and moves each by `carry`. Equals `box` for any other state. */
  readonly pack: Box;
  /** A pulled bag's swing about its neck, in radians: turn each fish by it. 0 with motion off. */
  readonly swing: number;
  /** Where a point of the resting bag (such as a `packFish` position) is now, swing included. */
  carry(at: Pt): Pt;
  /** 0 over the fish, 1 with its bottom edge at the waterline. */
  setProgress(progress: number): void;
  /** More than half are right: the net loosens (the scene stops raising `progress`). */
  setSafe(safe: boolean): void;
  setOutcome(outcome: NetOutcome): void;
  /** The end of the rope: the granddaughter's `hand`. */
  setAnchor(at: Pt): void;
  /** A right answer: a short slip down. */
  slip(): void;
  /** A repeated wrong answer: a short jump up. */
  jump(): void;
  /** Call every frame. With `motion` false there are no accents, no sway and the tear is shown at its end at once. */
  tick(timeMs: number, motion: boolean): void;
  destroy(): void;
}

/** A pulled bag's size in stage units, from its neck's knot to the bottom of its weights. */
export const BAG = { w: 480, h: 300 };
/** The size a fish is shown at inside a pulled bag: a plain fish about 48 long, the biggest about 84. */
export const PACK_SCALE = 0.5;
/** The gap between a pulled bag and the area's right edge. */
const BAG_MARGIN = 40;
/** How far under the waterline the neck's knot hangs. */
const NECK_DROP = 5;
/** The pack area inside the bag: its top below the knot, its height, and its width as a share of the bag's. */
const PACK = { top: 74, h: 190, w: 0.854 };
/** How far a pulled bag swings about its neck, at most, in radians. */
const SWING = 0.05;
/** The bridle's peak above the net's top edge, where the rope ends; the bag's is shorter. */
const APEX = 64;
const BAG_APEX = 18;
/** The bag's body, from just under the knot to just above its weights. */
const BODY_H = BAG.h - BAG_APEX - 10;
const CELL = 62;
const BAG_CELL = 40;
const { ink: INK, paper: PAPER, red: RED, yellow: ROPE, indigo: WEIGHT } = C.print;

type Variant = 'taut' | 'slack' | 'bag' | 'half-l' | 'half-r';

const hash = (n: number): number => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/** The jagged line the net tears along: x at height y, about the middle. */
const tearX = (y: number, H: number): number => Math.sin((y / H) * 9) * 34 + (hash(Math.floor(y / 38)) - 0.5) * 60;

/** A pulled bag's width at `t`, 0 at its neck to 1 at its bottom, as a share of its widest: a cinched neck, broad shoulders, a slight belly, a rounded bottom. */
function bagWidth(t: number): number {
  const v = Math.min(1, Math.max(0, t));
  let w = 0.1;
  if (v >= 0.07 && v < 0.22) w = 0.1 + 0.82 * Math.sin((Math.PI / 2) * ((v - 0.07) / 0.15));
  else if (v >= 0.22) w = 0.92 + 0.08 * Math.sin(Math.PI * Math.min(1, (v - 0.22) / 0.56));
  return v > 0.8 ? w * Math.sqrt(1 - ((v - 0.8) / 0.2) ** 2 * 0.35) : w;
}

/** The half width of a bag `w` wide at `y` below its knot. */
export function bagHalf(y: number, w: number = BAG.w): number {
  return y < BAG_APEX ? 0 : (w / 2) * bagWidth((y - BAG_APEX) / BODY_H);
}

/** A twisted rope `width` thick through `pts`: its black edge, its colour, and a cut across it every so often. */
function twist(ink: Ink, pts: Pt[], width: number): void {
  if (pts.length < 2) return;
  ink.cut(pts, width, INK, { taper: false, rough: 0.2 });
  ink.cut(pts, width * 0.58, ROPE, { taper: false, rough: 0.2 });
  const step = width * 1.9;
  let left = step / 2;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const d = Math.hypot(pts[i].x - a.x, pts[i].y - a.y) || 1;
    const u = { x: (pts[i].x - a.x) / d, y: (pts[i].y - a.y) / d };
    for (; left < d; left += step) {
      const at = (along: number, out: number): Pt => ({ x: a.x + u.x * (left + along) - u.y * out, y: a.y + u.y * (left + along) + u.x * out });
      ink.segment(at(-width * 0.22, -width * 0.36), at(width * 0.22, width * 0.36), width * 0.17, INK);
    }
    left -= d;
  }
}

function float(ink: Ink, x: number, y: number, red: boolean): void {
  ink.print(round(x, y, 14, 13), red ? RED : PAPER, { lw: 3.4, off: 1.5 });
  ink.cut(pairs([[x - 11, y], [x + 11, y]]), 7, red ? PAPER : RED, { taper: false, rough: 0.15 });
}

/** Drawn about the top middle of the net (the half variants about their top outer corner). */
function drawNet(g: Phaser.GameObjects.Graphics, W: number, H: number, variant: Variant): Box {
  const ink = new Ink(g);
  const bag = variant === 'bag';
  if (bag) ink.place(0, BAG_APEX); // the drawing's origin is the knot the rope is tied to
  const slack = variant === 'slack';
  const half = variant === 'half-l' || variant === 'half-r';
  const cell = bag ? BAG_CELL : slack ? CELL * 1.25 : CELL;
  const thick = bag ? 0.5 : 1;
  const nx = Math.ceil(W / (cell / 2));
  const ny = Math.ceil(H / (cell / 2));
  const warp = (x: number, y: number): Pt => {
    if (bag) return { x: x * bagWidth(y / H), y };
    if (slack) return { x: x + Math.sin(y / 41 + x / 90) * 9, y: y + Math.sin(x / 57) * 14 + (y / H) * 18 };
    return { x, y };
  };
  const at = (i: number, j: number): Pt => warp(-W / 2 + (i * cell) / 2, bag ? Math.min(H, (j * cell) / 2) : (j * cell) / 2);
  const keep = (a: Pt, b: Pt): boolean => {
    if (!half) return true;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const t = tearX(mid.y, H);
    const gap = 14;
    return variant === 'half-l' ? Math.max(a.x, b.x) < t - gap : Math.min(a.x, b.x) > t + gap;
  };
  const segs: [Pt, Pt][] = [];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j <= ny; j++) {
      if ((i + j) % 2) continue;
      const a = at(i, j);
      if (j + 1 <= ny) { const b = at(i + 1, j + 1); if (keep(a, b)) segs.push([a, b]); }
      if (j - 1 >= 0) { const b = at(i + 1, j - 1); if (keep(a, b)) segs.push([a, b]); }
    }
  }
  if (bag) ink.poly([...Array.from({ length: 13 }, (_, j) => warp(-W / 2, (j * H) / 12)), ...Array.from({ length: 13 }, (_, j) => warp(W / 2, H - (j * H) / 12))], PAPER, 0.18);
  segs.forEach(([a, b], i) => ink.segment(a, b, (2.2 + 1.4 * hash(i)) * (bag ? 0.8 : 1), INK));
  // knots
  for (let i = 0; i <= nx; i += 2) for (let j = 0; j <= ny; j += 2) {
    if ((i + j) % 2) continue;
    const p = at(i, j);
    if (!half || (variant === 'half-l' ? p.x < tearX(p.y, H) - 14 : p.x > tearX(p.y, H) + 14)) ink.poly(pairs([[0, -7], [6, 0], [0, 7], [-6, 0]]).map(q => ({ x: p.x + q.x * thick, y: p.y + q.y * thick })), INK);
  }
  // the rim: a top rope with floats, a weighted bottom
  const top = (x: number): Pt => warp(x, 0);
  const topPts = Array.from({ length: 21 }, (_, i) => top(-W / 2 + (i * W) / 20));
  if (!bag) twist(ink, !half ? topPts : topPts.filter(p => (variant === 'half-l' ? p.x < tearX(0, H) - 14 : p.x > tearX(0, H) + 14)), 16);
  if (!bag) {
    for (let i = 0; i <= 6; i++) {
      const p = top(-W / 2 + (i * W) / 6);
      if (half && (variant === 'half-l' ? p.x > tearX(0, H) - 24 : p.x < tearX(0, H) + 24)) continue;
      float(ink, p.x, p.y - 12, i % 2 === 0);
    }
  }
  const sideL: Pt[] = Array.from({ length: 9 }, (_, j) => warp(-W / 2, (j * H) / 8));
  const sideR: Pt[] = Array.from({ length: 9 }, (_, j) => warp(W / 2, (j * H) / 8));
  const bottom: Pt[] = Array.from({ length: 21 }, (_, i) => warp(-W / 2 + (i * W) / 20, H));
  const edges: Pt[][] = [];
  if (!half) edges.push(sideL, sideR, bottom);
  else if (variant === 'half-l') edges.push(sideL, bottom.filter(p => p.x < tearX(H, H) - 14));
  else edges.push(sideR, bottom.filter(p => p.x > tearX(H, H) + 14));
  for (const e of edges) twist(ink, e, bag ? 8 : 11);
  if (!bag) for (let i = 1; i < 6; i++) {
    const p = warp(-W / 2 + (i * W) / 6, H);
    if (half && (variant === 'half-l' ? p.x > tearX(H, H) - 20 : p.x < tearX(H, H) + 20)) continue;
    ink.print(round(p.x, p.y + 6, 9, 9), WEIGHT, { lw: 3, off: 1 });
  }
  // the bridle up to the rope's end
  if (bag) {
    // the cinched neck: a wrapped band, then two loops up to the knot the rope is tied to
    const neck = warp(W / 2, H * 0.07).x;
    ink.rrect(-neck - 7, H * 0.07 - 8, 2 * neck + 14, 16, 6, RED, 1, 3.5, INK);
    for (let i = -2; i <= 2; i++) ink.segment({ x: i * (neck * 0.4) - 3, y: H * 0.07 - 6 }, { x: i * (neck * 0.4) + 3, y: H * 0.07 + 6 }, 2, INK);
    for (const s of [-1, 1]) twist(ink, [{ x: s * neck, y: H * 0.07 - 6 }, { x: s * 6, y: -BAG_APEX * 0.7 }, { x: 0, y: -BAG_APEX }], 8);
    ink.print(round(0, -BAG_APEX, 9, 9), ROPE, { lw: 3.5, off: 0 });
    // weights at the bottom
    for (const dx of [-14, 0, 14]) ink.print(round(dx, H + 4, 6.5, 6.5), WEIGHT, { lw: 2.6, off: 0.8 });
  } else if (!half) {
    twist(ink, [top(-W / 2), { x: -W / 4, y: -APEX * 0.62 }, { x: 0, y: -APEX }], 7);
    twist(ink, [top(W / 2), { x: W / 4, y: -APEX * 0.62 }, { x: 0, y: -APEX }], 7);
    ink.print(round(0, -APEX, 10, 10), ROPE, { lw: 3.5, off: 0 });
  } else {
    const s = variant === 'half-l' ? -1 : 1;
    twist(ink, [top((s * W) / 2), { x: (s * W) / 4, y: -APEX * 0.5 }], 7);
  }
  return ink.box;
}

/** A rope `len` long from its origin straight down. */
function ropeDraw(g: Phaser.GameObjects.Graphics, len: number): Box {
  const ink = new Ink(g);
  twist(ink, [{ x: 0, y: 0 }, { x: 0, y: len / 2 }, { x: 0, y: len }], 11);
  return ink.box;
}

/** The pulled rope is baked this long and stretched a little to the real distance. */
const ROPE_LEN = 120;

const ease = (t: number): number => 1 - (1 - t) * (1 - t);

export function createNet(scene: Phaser.Scene, area: Box, waterline: number): Net {
  const W = area.right - area.left;
  const H = area.bottom - area.top;
  const cx = (area.left + area.right) / 2;
  const mesh = new Art(scene);
  const left = new Art(scene);
  const right = new Art(scene);
  const rope = new Art(scene);
  let ropeKey = '';
  const ropeFor = (pulled: boolean): void => {
    const key = pulled ? 'net-rope:pulled' : 'net-rope';
    if (key !== ropeKey) { ropeKey = key; rope.show(key, g => ropeDraw(g, pulled ? ROPE_LEN : 64)); }
  };
  const object = scene.make.container({}, false).add([rope.node, mesh.node, left.node, right.node]).setDepth(LAYER.net);
  const travel = Math.max(0, area.bottom - waterline);
  let progress = 0;
  let safe = false;
  let outcome: NetOutcome = 'none';
  let anchor: Pt = { x: cx, y: 0 };
  let accent = 0;
  let accentDy = 0;
  let accentAt: number | null = null;
  let tearAt: number | null | undefined = undefined;
  let destroyed = false;
  let lift = 0;
  let box: Box = { ...area };
  let pack: Box = { ...area };
  let swing = 0;
  let neck: Pt = { x: 0, y: 0 };
  let time = 0;
  let animated = false;
  let pending = false;
  let meshKey = '';
  let halfKey = '';

  const layout = (): void => {
    const bagged = outcome === 'pulled';
    const bagW = Math.min(BAG.w, W);
    const bagX = area.right - BAG_MARGIN - bagW / 2;
    neck = { x: bagX, y: waterline + NECK_DROP };
    let top = area.top;
    if (bagged) {
      lift = area.top - neck.y;
    } else {
      lift = progress * travel;
      top = area.top - lift;
    }
    const accentNow = accentAt === null || !animated ? 0 : accentDy * (1 - ease(Math.min(1, (time - accentAt) / 480)));
    if (!bagged) top += accentNow;
    accent = bagged ? 0 : accentNow;
    swing = bagged && animated ? Math.sin(posed(time) / 700) * SWING : 0;
    const sway = animated && !bagged ? Math.sin(posed(time) / 520) * (safe ? 10 : 3) : 0;
    const torn = outcome === 'torn';
    const mx = cx;
    ropeFor(bagged);
    if (torn) {
      if (meshKey) { mesh.hide(); meshKey = ''; }
      const drop = !animated ? 1 : tearAt === undefined || tearAt === null ? 0 : Math.min(1, (time - tearAt) / 1300);
      if (!halfKey) {
        halfKey = 'on';
        left.show(`net-half:l:${W}:${H}`, g => drawNet(g, W, H, 'half-l'), 0.8);
        right.show(`net-half:r:${W}:${H}`, g => drawNet(g, W, H, 'half-r'), 0.8);
      }
      left.node.setVisible(true).setPosition(cx, top + drop * 90).setRotation(drop * 0.5).setAlpha(1 - 0.55 * drop).setScale(left.unit);
      right.node.setVisible(true).setPosition(cx, top + drop * 120).setRotation(-drop * 0.45).setAlpha(1 - 0.55 * drop).setScale(right.unit);
      box = { left: area.left, right: area.right, top, bottom: top + H + 140 };
      pack = box;
    } else {
      if (halfKey) { left.hide(); right.hide(); halfKey = ''; }
      const v: Variant = bagged ? 'bag' : safe ? 'slack' : 'taut';
      const w = bagged ? bagW : W;
      const h = bagged ? BODY_H : H;
      const key = `net:${v}:${w}:${h}`;
      if (key !== meshKey) { meshKey = key; mesh.show(key, g => drawNet(g, w, h, v), 0.8); }
      if (bagged) {
        mesh.node.setVisible(true).setPosition(neck.x, neck.y).setRotation(swing).setAlpha(1).setScale(mesh.unit);
        // the bag's own outline, turned by the swing
        const corners = Array.from({ length: 31 }, (_, i) => { const y = (i * BAG.h) / 30; const hw = bagHalf(y, w); return [turn({ x: -hw, y }), turn({ x: hw, y })]; }).flat();
        box = { left: Math.min(...corners.map(p => p.x)), right: Math.max(...corners.map(p => p.x)), top: Math.min(...corners.map(p => p.y)), bottom: Math.max(...corners.map(p => p.y)) };
        const pw = PACK.w * w;
        pack = { left: neck.x - pw / 2, right: neck.x + pw / 2, top: neck.y + PACK.top, bottom: neck.y + PACK.top + PACK.h };
      } else {
        mesh.node.setVisible(true).setPosition(mx + sway, top).setRotation(0).setAlpha(1).setScale(mesh.unit);
        box = { left: mx - w / 2, right: mx + w / 2, top, bottom: top + h };
        pack = box;
      }
    }
    // the rope, from the anchor to the bridle's peak (the knot, for a bag)
    const apex = bagged ? neck : { x: mx + (torn ? 0 : sway), y: top - APEX };
    const dx = apex.x - anchor.x;
    const dy = apex.y - anchor.y;
    const len = Math.hypot(dx, dy);
    const base = bagged ? ROPE_LEN : 64;
    rope.node.setPosition(anchor.x, anchor.y).setRotation(Math.atan2(-dx, dy)).setScale(rope.unit, (rope.unit * Math.max(len, 0.01)) / base).setVisible(len > 0.5 && !torn);
  };
  /** A point of the resting bag (below its neck) turned by the swing about the neck. */
  const turn = (p: Pt): Pt => ({ x: neck.x + p.x * Math.cos(swing) - p.y * Math.sin(swing), y: neck.y + p.x * Math.sin(swing) + p.y * Math.cos(swing) });
  layout();

  return {
    object,
    get lift() { return lift + (outcome === 'pulled' ? 0 : -accent); },
    get box() { return box; },
    get pack() { return pack; },
    get swing() { return swing; },
    carry(at) { return turn({ x: at.x - neck.x, y: at.y - neck.y }); },
    setProgress(p) { if (!destroyed) { progress = Math.max(0, Math.min(1, p || 0)); layout(); } },
    setSafe(s) { if (!destroyed) { safe = s; layout(); } },
    setOutcome(o) { if (!destroyed) { if (o === 'torn' && outcome !== 'torn') tearAt = null; outcome = o; layout(); } },
    setAnchor(at) { if (!destroyed) { anchor = { ...at }; layout(); } },
    slip() { if (!destroyed) { accentDy = 26; accentAt = null; pending = true; } },
    jump() { if (!destroyed) { accentDy = -30; accentAt = null; pending = true; } },
    tick(t, motion) {
      if (destroyed) return;
      animated = motion;
      time = t;
      if (pending) { pending = false; accentAt = motion ? t : null; }
      if (tearAt === null) tearAt = t;
      layout();
    },
    destroy() { if (!destroyed) { destroyed = true; object.destroy(); } },
  };
}

/** One fish to pack: its growth (`sizeOf(streak)`, 1 to 1.75) and whether it is the player's own. */
export interface PackItem { size: number; mine?: boolean }
export interface Packed { x: number; y: number; scale: number }

/** A plain fish's length and height at its own size, in stage units, as the packing counts them. */
const PLAIN = { w: 96, h: 78 };
const COLS = 9;
const ROWS = 5;

/**
 * Where each fish of a pulled bag goes: in rows on a grid over `pack` (`Net.pack`), every fish at
 * `PACK_SCALE`, a fish of growth g taking about g by g cells so a big one is not crowded out and
 * the rest overlap a little. Big fish take the top rows, the biggest of the others the top middle, the player's
 * own fish the bottom middle, where it is seen. Every centre is inside `pack`; more fish than cells reuse cells. Positions are
 * in the coordinates of `pack`, the bag at rest: move each by `Net.carry`.
 */
export function packFish(items: readonly PackItem[], pack: Box): Packed[] {
  const cw = (pack.right - pack.left) / COLS;
  const ch = (pack.bottom - pack.top) / ROWS;
  const used = Array.from({ length: ROWS }, () => Array<boolean>(COLS).fill(false));
  const out: Packed[] = new Array(items.length);
  const span = (it: PackItem): { c: number; r: number } => ({
    c: Math.min(COLS, Math.max(1, Math.ceil((PLAIN.w * PACK_SCALE * it.size * 0.9) / cw))),
    r: Math.min(ROWS, Math.max(1, Math.ceil((PLAIN.h * PACK_SCALE * it.size * 0.9) / ch))),
  });
  const free = (c0: number, r0: number, c: number, r: number): boolean => {
    for (let y = r0; y < r0 + r; y++) for (let x = c0; x < c0 + c; x++) if (used[y][x]) return false;
    return true;
  };
  const put = (i: number, c0: number, r0: number, c: number, r: number): void => {
    for (let y = r0; y < r0 + r; y++) for (let x = c0; x < c0 + c; x++) used[y][x] = true;
    out[i] = { x: pack.left + (c0 + c / 2) * cw, y: pack.top + (r0 + r / 2) * ch, scale: PACK_SCALE };
  };
  const order = items.map((_, i) => i).sort((a, b) => Number(!!items[b].mine) - Number(!!items[a].mine) || items[b].size - items[a].size || a - b);
  const prize = order.find(i => !items[i].mine && items[i].size > 1);
  let spare = 0; // overflow: reuse the cells in turn
  for (const i of order) {
    const it = items[i];
    const { c, r } = span(it);
    let at: { c: number; r: number } | null = null;
    if (it.mine) {
      // the front: the bottom row, as near the middle as it fits
      const c0 = Math.round((COLS - c) / 2);
      if (free(c0, ROWS - r, c, r)) at = { c: c0, r: ROWS - r };
    }
    // the prize, the biggest fish of the others: the top row, as near the middle as it fits
    if (i === prize) {
      const c0 = Math.round((COLS - c) / 2);
      if (free(c0, 0, c, r)) at = { c: c0, r: 0 };
    }
    for (let y = 0; y + r <= ROWS && !at; y++) for (let x = 0; x + c <= COLS && !at; x++) if (free(x, y, c, r)) at = { c: x, r: y };
    if (at) put(i, at.c, at.r, c, r);
    else {
      const n = spare++ % (COLS * ROWS);
      out[i] = { x: pack.left + ((n % COLS) + 0.5) * cw, y: pack.top + (Math.floor(n / COLS) + 0.5) * ch, scale: PACK_SCALE };
    }
  }
  return out;
}

export interface Mark {
  /** The ring round the player's own fish in a pulled bag, at `LAYER.mark`. Add it directly to the scene. */
  readonly object: Art['node'];
  /** Rings a fish of growth `size` shown at `scale`, centred at (x, y). Keeps the pulse `tick` set: call it before or after `tick`. */
  place(x: number, y: number, size: number, scale: number): void;
  tick(timeMs: number, motion: boolean): void;
  destroy(): void;
}

/** A yellow ring, for the player's own fish among the others in a bag. */
export function createMark(scene: Phaser.Scene): Mark {
  const art = new Art(scene);
  art.show('net-mark', g => {
    const ink = new Ink(g);
    const ring = round(0, 0, 66, 54, 14);
    ink.poly(arcPts(0, 0, 66, 54, 0, 2 * Math.PI, 28), ROPE, 0.25);
    ink.cut(ring, 13, INK, { closed: true });
    ink.cut(ring, 7.5, ROPE, { closed: true, rough: 0.25 });
    return ink.box;
  });
  art.node.setDepth(LAYER.mark);
  let base = 1;
  let pulse = 1;
  let destroyed = false;
  const apply = (): void => { art.node.setScale(base * pulse); };
  return {
    object: art.node,
    // `tick` keeps the pulse and `place` the size and position, so a scene may call them in either order
    place(x, y, size, scale) { if (!destroyed) { base = art.unit * size * scale; art.node.setPosition(x, y); apply(); } },
    tick(t, motion) { if (!destroyed) { pulse = motion ? 1 + 0.06 * Math.sin(t / 260) : 1; apply(); } },
    destroy() { if (!destroyed) { destroyed = true; art.node.destroy(); } },
  };
}
