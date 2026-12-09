import Phaser from 'phaser';
import { C } from '../constants';
import { Anchor, Band, FishLook, Inner, Mark } from './fish-catalogue';
import { Box, Ink, Pt, spline } from './ink';

type Graphics = Phaser.GameObjects.Graphics;
export type { Box, Pt };

const F = C.fish;
const INK = F.ink;
const WHITE = 0xffffff;
const SLIME_EDGE = 0x1f9a2e;
/** The goo is a bright shape over the fish: a little see-through, never a tint. */
const GOO_ALPHA = 0.62;
/** How many times the plain fish a fish of fatness `fat` is drawn, in length and height. */
export function growth(fat: number): number {
  return 1 + F.grow * fat;
}
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A colour of the wheel, `h` 0 to 1: the rainbow's. */
export function hue(h: number, s = 0.85, v = 1): number {
  const k = (n: number): number => (n + (((h % 1) + 1) % 1) * 6) % 6;
  const f = (n: number): number => Math.round((v - v * s * Math.max(0, Math.min(k(n), 4 - k(n), 1))) * 255);
  return (f(5) << 16) | (f(3) << 8) | f(1);
}

export function hueCss(h: number): string {
  return `#${hue(h).toString(16).padStart(6, '0')}`;
}

/** The geometry of one fish at one fatness. */
export interface Shape {
  look: FishLook;
  /** 0 to 1. */
  t: number;
  len: number;
  /** `growth(fat)`: every length of the fish, fins and tail too, is its plain size times this. */
  G: number;
  /** The fins and the tail scale with the fish. */
  fin: number;
  /** The tail joint. */
  J: Pt;
  /** The body's outline, clockwise from the nose. */
  outline: Pt[];
  /** `u` of each outline point. */
  outlineU: number[];
  P(u: number, v: number): Pt;
  at(a: Anchor): Pt;
}

const US = Array.from({ length: 25 }, (_, i) => (1 - Math.cos((Math.PI * i) / 24)) / 2);
const shapes = new Map<string, Shape>();

/** The shape of `look` at fatness `fat` (0 to `C.fish.maxFatness`). Memoised: a shape never changes. */
export function shapeOf(look: FishLook, fat: number): Shape {
  const key = `${look.id}:${fat}`;
  let s = shapes.get(key);
  if (!s) shapes.set(key, (s = buildShape(look, fat)));
  return s;
}

function buildShape(look: FishLook, fat: number): Shape {
  const t = Math.max(0, Math.min(1, fat / C.fish.maxFatness));
  const G = growth(fat);
  const len = look.len * G;
  const half = lerp(look.half[0], look.half[1], t) * G;
  const { a, b, neck } = look.shape;
  const peak = (a / (a + b)) ** a * (b / (a + b)) ** b;
  const hh = (u: number): number => {
    const inside = u > 0 && u < 1;
    let base = inside ? (u ** a * (1 - u) ** b) / peak : 0;
    if (look.diamond) {
      const tent = (u < 0.45 ? u / 0.45 : (1 - u) / 0.55) ** 0.85;
      base = lerp(base, tent, look.diamond);
    }
    base = lerp(base, Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)), t);
    return half * (base * (1 - neck * u * u) + neck * u * u);
  };
  const clampU = (u: number): number => Math.max(0, Math.min(1, u));
  const P = (u: number, v: number): Pt => {
    const c = clampU(u);
    const h = hh(c);
    return { x: len / 2 - c * len, y: look.drop * t * h + v * h };
  };
  const fin = G;
  const at = (an: Anchor): Pt => {
    const p = P(an[0], an[1]);
    return { x: p.x + (an[2] ?? 0) * fin, y: p.y + (an[3] ?? 0) * fin };
  };
  const top = US.map(u => P(u, -1));
  const bottom = US.map(u => P(u, 1)).reverse().slice(0, -1);
  return {
    look, t, len, G, fin, P, at, J: P(1, 0),
    outline: [...top, ...bottom],
    outlineU: [...US, ...[...US].reverse().slice(0, -1)],
  };
}

const colour = (look: FishLook, key: string): number => look.colors[key] ?? 0xff00ff;

function bandPoints(s: Shape, m: Band): Pt[] {
  const v0 = m.v0 ?? -1;
  const v1 = m.v1 ?? 1;
  const lean = m.lean ?? 0;
  const bulge = m.bulge ?? 0;
  const lead = (v: number): number => m.a + lean * v + bulge * (1 - v * v);
  const trail = (v: number): number => m.b + lean * v + bulge * (1 - v * v);
  const kU = Math.max(4, Math.ceil((m.b - m.a) * 24));
  const kV = 8;
  const pts: Pt[] = [];
  for (let i = 0; i <= kU; i++) pts.push(s.P(lerp(lead(v0), trail(v0), i / kU), v0));
  for (let j = 1; j <= kV; j++) { const v = lerp(v0, v1, j / kV); pts.push(s.P(trail(v), v)); }
  for (let i = kU - 1; i >= 0; i--) pts.push(s.P(lerp(lead(v1), trail(v1), i / kU), v1));
  for (let j = kV - 1; j >= 1; j--) { const v = lerp(v0, v1, j / kV); pts.push(s.P(lead(v), v)); }
  return pts;
}

function drawMark(ink: Ink, s: Shape, m: Mark): void {
  const fill = colour(s.look, m.fill);
  if (m.kind === 'band') ink.poly(bandPoints(s, m), fill);
  else if (m.kind === 'blob') ink.poly(spline(m.pts.map(([u, v]) => s.P(u, v))), fill);
  else if (m.kind === 'trace') ink.line(m.pts.map(([u, v]) => s.P(u, v)), m.w * s.G, fill);
  else for (const [u, v] of m.pts) { const p = s.P(u, v); ink.circle(p.x, p.y, m.r * s.G, fill); }
}

/** Outward unit normals of a closed outline. */
function normals(pts: Pt[]): Pt[] {
  return pts.map((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length];
    const b = pts[(i + 1) % pts.length];
    const tx = b.x - a.x;
    const ty = b.y - a.y;
    const l = Math.hypot(tx, ty) || 1;
    let n = { x: ty / l, y: -tx / l };
    if (n.x * p.x + n.y * (p.y - 0) < 0) n = { x: -n.x, y: -n.y };
    return n;
  });
}

function drawSpikes(ink: Ink, s: Shape): void {
  const sp = s.look.spikes;
  if (!sp) return;
  const ns = normals(s.outline);
  const len = sp.len * s.G;
  let walked = 0;
  const gap = 14 * s.G;
  const fill = colour(s.look, 'spike');
  for (let i = 1; i < s.outline.length; i++) {
    walked += Math.hypot(s.outline[i].x - s.outline[i - 1].x, s.outline[i].y - s.outline[i - 1].y);
    if (walked < gap) continue;
    walked = 0;
    if (s.outlineU[i] < 0.14 || s.outlineU[i] > 0.97) continue;
    const p = s.outline[i];
    const n = ns[i];
    const w = 4.2 * s.G;
    const back = 3 * s.G;
    ink.poly([{ x: p.x - n.y * w - n.x * back, y: p.y + n.x * w - n.y * back }, { x: p.x + n.x * len, y: p.y + n.y * len }, { x: p.x + n.y * w - n.x * back, y: p.y - n.x * w - n.y * back }], fill, 1, 2.5);
  }
}

function drawEye(ink: Ink, s: Shape): void {
  const e = s.P(s.look.eye.u, s.look.eye.v);
  const r = lerp(s.look.eye.r[0], s.look.eye.r[1], s.t) * s.G;
  ink.ellipse(e.x, e.y, r * 2, r * 2.15, WHITE, 1, 2.5);
  ink.circle(e.x + r * 0.2, e.y + r * 0.05, r * 0.6, INK);
  ink.circle(e.x + r * 0.42, e.y - r * 0.2, r * 0.22, WHITE);
}

function drawFace(ink: Ink, s: Shape): void {
  const look = s.look;
  const cheek = s.P(look.eye.u + 0.1, look.eye.v + 0.62);
  ink.ellipse(cheek.x, cheek.y, lerp(8, 12, s.t) * s.G, lerp(5, 7.5, s.t) * s.G, 0xff6f8f, 0.55);
  drawEye(ink, s);
  const m = s.P(0.02, 0.3);
  const k = s.G;
  if (look.mouth === 'o') ink.ellipse(m.x - k, m.y, 5 * k, 7 * k, INK);
  else ink.line([{ x: m.x - 9 * k, y: m.y + k }, { x: m.x - 5 * k, y: m.y + 4 * k }, { x: m.x - k, y: m.y + 3 * k }, { x: m.x + 1.5 * k, y: m.y - 0.5 * k }], 2.6);
  if (look.whiskers) {
    const n = s.P(0.0, 0.25);
    ink.line([{ x: n.x - k, y: n.y + k }, { x: n.x + 7 * k, y: n.y + 5 * k }, { x: n.x + 13 * k, y: n.y + 4 * k }], 2.4 * k);
    ink.line([{ x: n.x - k, y: n.y + 4 * k }, { x: n.x + 5 * k, y: n.y + 12 * k }, { x: n.x + 11 * k, y: n.y + 14 * k }], 2.4 * k);
  }
}

/** Fin points to a closed curve. */
function partPts(s: Shape, pts: Anchor[], origin?: Pt): Pt[] {
  return spline(pts.map(a => {
    const p = s.at(a);
    return origin ? { x: p.x - origin.x, y: p.y - origin.y } : p;
  }));
}

function drawParts(ink: Ink, s: Shape, parts: FishLook['behind']): void {
  for (const part of parts) {
    const pts = partPts(s, part.pts);
    ink.poly(pts, colour(s.look, part.fill), 1, 3);
    drawInners(ink, pts, s.look, part.inner);
    if (part.rib) {
      const [from, to, key] = part.rib;
      const a = s.at(from);
      const b = s.at(to);
      ink.segment(a, b, 1.6, colour(s.look, key));
    }
  }
}

function drawInners(ink: Ink, pts: Pt[], look: FishLook, inner: Inner | Inner[] | undefined): void {
  for (const i of inner === undefined ? [] : Array.isArray(inner) ? inner : [inner]) drawInner(ink, pts, look, i, Array.isArray(inner) ? 1 : 0.7);
}

function drawInner(ink: Ink, pts: Pt[], look: FishLook, inner: Inner, alpha: number): void {
  const root = { x: (pts[0].x + pts[pts.length - 1].x) / 2, y: (pts[0].y + pts[pts.length - 1].y) / 2 };
  ink.poly(pts.map(p => ({ x: root.x + (p.x - root.x) * inner.scale, y: root.y + (p.y - root.y) * inner.scale })), colour(look, inner.fill), alpha);
}

/**
 * Everything but the tail: fins behind, spikes, body, marks, face, front fins. Returns what it
 * covers, in fish space.
 */
export function drawBody(g: Graphics, look: FishLook, fat: number): Box {
  const s = shapeOf(look, fat);
  const ink = new Ink(g);
  drawSpikes(ink, s);
  drawParts(ink, s, look.behind);
  if (look.halo !== undefined) ink.frame(s.outline, 7, look.halo, 0.9);
  ink.poly(s.outline, colour(look, 'body'));
  for (const m of look.marks) drawMark(ink, s, m);
  ink.outline(s.outline, 4);
  drawFace(ink, s);
  drawParts(ink, s, look.front);
  return ink.box;
}

/** Clips a polygon to `x0 <= x <= x1`. */
function slab(pts: Pt[], x0: number, x1: number): Pt[] {
  const clip = (poly: Pt[], inside: (p: Pt) => boolean, cut: (a: Pt, b: Pt) => Pt): Pt[] => {
    const out: Pt[] = [];
    poly.forEach((p, i) => {
      const prev = poly[(i + poly.length - 1) % poly.length];
      if (inside(p)) {
        if (!inside(prev)) out.push(cut(prev, p));
        out.push(p);
      } else if (inside(prev)) out.push(cut(prev, p));
    });
    return out;
  };
  const at = (x: number) => (a: Pt, b: Pt): Pt => ({ x, y: a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x) });
  return clip(clip(pts, p => p.x >= x0, at(x0)), p => p.x <= x1, at(x1));
}

/** The width of the line round a tail. */
const TAIL_LINE = 3;
const STRIPS = 8;
/** The rainbow's baked turns: a step is one band. */
export const PHASES = STRIPS;

export interface TailStyle {
  /** The rainbow's turn, 0 to 1, or null for the tail's own colour. */
  phase: number | null;
  slimed: boolean;
}

/**
 * The tail, drawn about the tail joint (the Graphics sits there and turns about it). Returns
 * what it covers about the joint. A rainbow tail is `STRIPS` bands of colour: the Canvas
 * renderer ignores gradient fills.
 */
export function drawTail(g: Graphics, look: FishLook, fat: number, style: TailStyle): Box {
  const s = shapeOf(look, fat);
  const ink = new Ink(g);
  const lobes = look.tail.map(part => ({ part, pts: partPts(s, part.pts, s.J) }));
  if (style.phase === null) {
    for (const { part, pts } of lobes) {
      ink.poly(pts, colour(look, part.fill), 1, TAIL_LINE);
      drawInners(ink, pts, look, part.inner);
    }
  } else {
    const xs = lobes.flatMap(l => l.pts.map(p => p.x));
    const x0 = Math.min(...xs);
    const w = (Math.max(...xs) - x0) / STRIPS;
    for (let i = 0; i < STRIPS; i++) {
      const fill = hue(i / STRIPS + style.phase);
      for (const { pts } of lobes) {
        const piece = slab(pts, x0 + i * w, x0 + (i + 1) * w + 0.7);
        if (piece.length > 2) ink.poly(piece, fill);
      }
    }
    for (const { pts } of lobes) ink.outline(pts, 3);
  }
  if (style.slimed) {
    // the tail keeps its own colour; a drip or two hangs from its lower edge
    const all = lobes.flatMap(l => l.pts);
    const k = s.G;
    for (const [dx, len] of [[-9, 13], [-22, 10]]) {
      const x = dx * k;
      const near = all.filter(p => Math.abs(p.x - x) < 5 * k);
      if (near.length) drip(ink, x, Math.max(...near.map(p => p.y)) - 2 * k, len * k, k);
    }
  }
  return ink.box;
}

/**
 * How high the tail reaches above the tail joint's own height at its highest, with the tail turned
 * by `turn` or `-turn` about the joint (up is -y). Walks the tail's real outline,
 * not its box, whose corners reach higher than any point of the tail.
 */
export function tailRise(look: FishLook, fat: number, turn: number): number {
  const s = shapeOf(look, fat);
  let top = Infinity;
  for (const part of look.tail) {
    for (const p of partPts(s, part.pts, s.J)) {
      for (const a of [-turn, turn]) top = Math.min(top, p.x * Math.sin(a) + p.y * Math.cos(a) - TAIL_LINE / 2);
    }
  }
  return top;
}

function drip(ink: Ink, x: number, y: number, len: number, k: number): void {
  ink.ellipse(x, y + len / 2, 7 * k, len, F.slime, GOO_ALPHA);
  ink.circle(x, y + len, 5 * k, F.slime, GOO_ALPHA);
  ink.circle(x - 1.6 * k, y + len - 1.5 * k, 1.5 * k, WHITE, 0.85);
}

/**
 * The slime over the body: a bright green shape over the body and the fins that sit on it, with
 * thick gloss and drips. The eye is drawn again on top, so the fish still looks out of it.
 */
export function drawSlime(g: Graphics, look: FishLook, fat: number): Box {
  const s = shapeOf(look, fat);
  const ink = new Ink(g);
  const k = s.G;
  const ns = normals(s.outline);
  for (const part of look.front) ink.poly(partPts(s, part.pts), F.slime, GOO_ALPHA, 2.5, SLIME_EDGE, 0.9);
  ink.poly(s.outline.map((p, i) => ({ x: p.x + ns[i].x * 3.5 * k, y: p.y + ns[i].y * 3.5 * k })), F.slime, GOO_ALPHA, 3, SLIME_EDGE, 0.95);
  for (const [u, r] of [[0.4, 6], [0.62, 7], [0.8, 5]]) {
    const p = s.P(u, -1);
    ink.circle(p.x, p.y - k, r * k, F.slime, GOO_ALPHA, 0);
  }
  for (const [u, len] of [[0.26, 14], [0.46, 22], [0.64, 13], [0.82, 18]]) {
    const p = s.P(u, 1);
    drip(ink, p.x, p.y + 3 * k, len * k, k);
  }
  const hl = s.P(0.5, -0.6);
  ink.ellipse(hl.x, hl.y, 24 * k, 8 * k, WHITE, 0.8);
  const hl2 = s.P(0.7, -0.4);
  ink.ellipse(hl2.x, hl2.y, 9 * k, 5 * k, WHITE, 0.8);
  const hl3 = s.P(0.36, 0.5);
  ink.circle(hl3.x, hl3.y, 3 * k, WHITE, 0.75);
  drawEye(ink, s);
  return ink.box;
}
