import Phaser from 'phaser';
import { Art } from './bake';
import { arcPts, Box, curve, Ink } from './ink';
import { LAYER } from './layers';
import { WATER } from './sea';

/**
 * A jellyfish, and a school of them that drifts across the sea during a hook round to hide every
 * fish but the player's own. Its strips and the curtain behind them hide what lies under them;
 * hooks, tags and the player's own fish sit in front of the school by depth (`LAYER`), so it never
 * hides them.
 */

export const JELLY_COLOURWAYS = 3;

const COLOURS = [
  { body: 0xff8ac2, deep: 0xd94f96, pale: 0xffd0e6 },
  { body: 0x7fe8d4, deep: 0x2bb59a, pale: 0xcffcf0 },
  { body: 0xffd36a, deep: 0xf0922b, pale: 0xfff0b8 },
];
const INK = 0x1a2233;
const BELL_W = 60;
const BELL_H = 60;

function bellInto(ink: Ink, way: number): void {
  const c = COLOURS[way % JELLY_COLOURWAYS];
  const dome = arcPts(0, 0, BELL_W, BELL_H, Math.PI, 2 * Math.PI, 20);
  const rim = Array.from({ length: 13 }, (_, i) => ({ x: BELL_W - (i * BELL_W * 2) / 12, y: i % 2 ? 4 : 11 }));
  ink.poly([...dome, ...rim], c.body, 0.8, 4, INK, 0.95);
  ink.poly([...arcPts(-4, -4, BELL_W * 0.7, BELL_H * 0.66, Math.PI * 1.05, Math.PI * 1.85, 12), { x: BELL_W * 0.4, y: -8 }, { x: -BELL_W * 0.5, y: -8 }], c.pale, 0.45);
  for (const [x, y, r] of [[-30, -36, 6], [32, -34, 5], [0, -50, 4.5], [-6, -14, 4]]) ink.circle(x, y, r, c.deep, 0.5);
  for (const x of [-18, 18]) {
    ink.ellipse(x, -24, 11, 13, 0xffffff, 1, 2.5);
    ink.circle(x + 1, -23, 3.8, INK);
    ink.circle(x + 2.2, -25, 1.3, 0xffffff);
  }
  ink.line(arcPts(0, -17, 7, 5, 0.15 * Math.PI, 0.85 * Math.PI, 8), 3);
  ink.ellipse(-30, -16, 9, 5.5, 0xff6f8f, 0.5);
  ink.ellipse(30, -16, 9, 5.5, 0xff6f8f, 0.5);
}

function tailInto(ink: Ink, way: number): void {
  const c = COLOURS[way % JELLY_COLOURWAYS];
  const strand = (x: number, len: number, ph: number, w: number, fill: number): void => {
    ink.tube(curve(Array.from({ length: 6 }, (_, i) => ({ x: x + Math.sin(ph + i * 1.1) * 9 * (i / 5) + 0, y: 6 + (len * i) / 5 })), 4), w, fill, 0.35, 0.8, 3, 0.9);
  };
  for (const [x, len, ph] of [[-40, 78, 0], [-14, 100, 1.4], [14, 92, 2.8], [40, 74, 4.2]]) strand(x, len, ph, 9, c.body);
  strand(-4, 62, 0.8, 17, c.pale);
  strand(8, 54, 2.2, 15, c.pale);
}

const bellDraw = (g: Phaser.GameObjects.Graphics, way: number): Box => { const ink = new Ink(g); bellInto(ink, way); return ink.box; };
const tailDraw = (g: Phaser.GameObjects.Graphics, way: number): Box => { const ink = new Ink(g); tailInto(ink, way); return ink.box; };

export interface Jelly {
  /** Origin at the bell's rim: the bell above it, the tentacles below. About 120 wide and 160 tall at size 1. */
  readonly object: Phaser.GameObjects.Container;
  tick(timeMs: number, motion: boolean): void;
  destroy(): void;
}

/** One jellyfish in colourway 0, 1 or 2, drawn `size` times its base size. */
export function createJelly(scene: Phaser.Scene, colourway: number, size = 1): Jelly {
  const way = Math.max(0, Math.floor(colourway) || 0) % JELLY_COLOURWAYS;
  const bell = new Art(scene);
  const tail = new Art(scene);
  bell.show(`jelly-bell:${way}`, g => bellDraw(g, way));
  tail.show(`jelly-tail:${way}`, g => tailDraw(g, way));
  const object = scene.make.container({}, false).add([tail.node, bell.node]).setScale(size);
  const phase = way * 2.1 + size * 3;
  let destroyed = false;
  return {
    object,
    tick(t, motion) {
      if (destroyed) return;
      bell.node.setScale(bell.unit * (motion ? 1 + 0.05 * Math.sin(t / 420 + phase) : 1), bell.unit * (motion ? 1 - 0.07 * Math.sin(t / 420 + phase) : 1));
      tail.node.setRotation(motion ? Math.sin(t / 600 + phase) * 0.09 : 0).setScale(tail.unit, tail.unit * (motion ? 1 + 0.05 * Math.sin(t / 420 + phase + 1.5) : 1));
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      object.destroy();
    },
  };
}

export interface School {
  /** The whole school. Add it directly to the scene; it sits at `LAYER.school`. */
  readonly object: Phaser.GameObjects.Container;
  /** How many jellyfish it draws. A new school is hidden until `show`. */
  readonly count: number;
  /** The area the school covers when it is shown, in the scene's coordinates. */
  readonly cover: Box;
  /** What every jellyfish covers now, bell and tentacles, in the scene's coordinates: its top is never above the waterline. The curtain behind them is not counted. */
  readonly bounds: Box;
  /** Starts the school's arrival: it fades in, and with motion on it also drifts in from the left. Shown in place and full when never ticked. */
  show(): void;
  /** Hides it at once. */
  hide(): void;
  /** Call every frame. With `motion` off the school fades in in place and nothing moves. */
  tick(timeMs: number, motion: boolean): void;
  destroy(): void;
}

/** How long the arrival takes. */
export const SCHOOL_FADE_MS = 700;
export const SCHOOL = {
  pitchX: 130,
  pitchY: 100,
  /** Jellyfish reach this far past the area on each side so the drift never uncovers an edge. */
  bleed: 220,
  /** How far a strip sways, sideways and up and down, on top of the whole school's drift. */
  swayX: 14,
  swayY: 10,
  drift: 90,
  /** A bell's top above its rim at size 1, the outline included. */
  bellTop: 63,
  /** Clear water between the waterline and the highest bell's top, at the top of its sway. */
  edge: 4,
  /** A strip's vertical breath: its height varies by this share about its bells' rim line. */
  breath: 0.02,
  /** What the breath can lift a bell's top above its place: the share of the tallest reach from the row's line. */
  breathReach: 3,
};
/** Strips are baked at most this many pixels per stage unit: they are wide, and soft shapes need no more. */
const STRIP_PX = 0.75;
/** The curtain is soft and wide: a small texture stretched over the sea. */
const CURTAIN_PX = 0.18;

export interface Cell { x: number; y: number; size: number; way: number }
export interface Strip { /** The strip's origin, in the scene's coordinates. */ x: number; y: number; cells: Cell[] }

/**
 * Where every jellyfish of a school over `area` sits, in rows: each row is one strip. The top
 * row hangs under the waterline: no bell, at the top of its sway, reaches above it.
 */
export function layoutSchool(area: Box, waterline: number): Strip[] {
  const x0 = area.left - SCHOOL.bleed;
  const cols = Math.ceil((area.right - area.left + 2 * SCHOOL.bleed) / SCHOOL.pitchX) + 1;
  const first = Math.max(area.top, waterline) + 90;
  const rows = Math.ceil((area.bottom - first) / SCHOOL.pitchY) + 1;
  let seed = 7;
  const rand = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const out: Strip[] = [];
  for (let r = 0; r < rows; r++) {
    const y = first + r * SCHOOL.pitchY;
    const cells: Cell[] = [];
    for (let c = 0; c < cols; c++) {
      const size = 0.95 + rand() * 0.5;
      const jx = (rand() - 0.5) * 40;
      const jy = (rand() - 0.5) * 30;
      const lowest = waterline + SCHOOL.edge + SCHOOL.swayY + SCHOOL.breathReach + SCHOOL.bellTop * size;
      cells.push({ x: x0 + c * SCHOOL.pitchX + (r % 2) * (SCHOOL.pitchX / 2) + jx, y: Math.max(y + jy, lowest), size, way: (c + 2 * r) % JELLY_COLOURWAYS });
    }
    out.push({ x: x0, y, cells });
  }
  return out;
}

/** Where the curtain lies: from just under the waterline to the bottom of the area, and the drift's bleed to each side. */
export function curtainBox(area: Box, waterline: number): Box {
  return { left: area.left - SCHOOL.bleed, right: area.right + SCHOOL.bleed, top: waterline + 2, bottom: area.bottom + SCHOOL.swayY + 10 };
}

/** The deep water of the curtain, in bands, and the faint shapes of more jellyfish in it: an opaque shoal, not a grey wall. */
function curtainDraw(g: Phaser.GameObjects.Graphics, area: Box, waterline: number): Box {
  const ink = new Ink(g);
  const b = curtainBox(area, waterline);
  const top = Phaser.Display.Color.ValueToColor(mixWater(0.5));
  const bottom = Phaser.Display.Color.ValueToColor(0x0a3f78);
  // one opaque sheet first, so the seams between the bands (edges that fall between texels) never let anything through
  ink.poly([{ x: b.left, y: b.top }, { x: b.right, y: b.top }, { x: b.right, y: b.bottom }, { x: b.left, y: b.bottom }], mixWater(0.8));
  const bands = 12;
  for (let i = 0; i < bands; i++) {
    const y0 = b.top + ((b.bottom - b.top) * i) / bands;
    const y1 = b.top + ((b.bottom - b.top) * (i + 1)) / bands;
    const c = Phaser.Display.Color.Interpolate.ColorWithColor(top, bottom, bands - 1, i);
    ink.poly([{ x: b.left, y: y0 }, { x: b.right, y: y0 }, { x: b.right, y: y1 + 1 }, { x: b.left, y: y1 + 1 }], Phaser.Display.Color.GetColor(c.r, c.g, c.b));
  }
  // an invisible frame a few units outside the water, so the baked texture's outermost pixels stay empty at this low resolution
  ink.poly([{ x: b.left - 8, y: b.top - 8 }, { x: b.right + 8, y: b.top - 8 }, { x: b.right + 8, y: b.bottom + 8 }, { x: b.left - 8, y: b.bottom + 8 }], 0xffffff, 0);
  for (const row of layoutSchool(area, waterline)) {
    for (const c of row.cells) {
      const way = (c.way + 1) % JELLY_COLOURWAYS;
      const k = c.size * 1.1;
      const x = c.x + SCHOOL.pitchX / 2;
      const y = c.y + SCHOOL.pitchY / 2;
      if (x - BELL_W * k < b.left || x + BELL_W * k > b.right || y + 8 * k > b.bottom) continue; // the curtain's own edge stays the box
      ink.place(x, y, k);
      ink.poly([...arcPts(0, 0, BELL_W, BELL_H, Math.PI, 2 * Math.PI, 12), { x: BELL_W, y: 8 }, { x: -BELL_W, y: 8 }], COLOURS[way].deep, 0.3);
      const reach = Math.min(80, (b.bottom - y) / k);
      for (const dx of [-32, -8, 16, 38]) ink.segment({ x: dx, y: 8 }, { x: dx + 6, y: reach }, 7, COLOURS[way].deep, 0.22);
    }
  }
  return ink.box;
}

const mixWater = (t: number): number => {
  const a = Phaser.Display.Color.IntegerToRGB(WATER.surface);
  const d = Phaser.Display.Color.IntegerToRGB(WATER.deep);
  return Phaser.Display.Color.GetColor(Math.round(a.r + (d.r - a.r) * t), Math.round(a.g + (d.g - a.g) * t), Math.round(a.b + (d.b - a.b) * t));
};

/**
 * A school thick enough to be a curtain over `area` (the swim area, which the server sends),
 * wholly under `waterline`, drifting from side to side. Each row of jellyfish is one baked
 * strip, so the school costs one Image per row, not two per jellyfish.
 */
export function createSchool(scene: Phaser.Scene, area: Box, waterline: number): School {
  const strips = layoutSchool(area, waterline);
  const curtain = new Art(scene);
  curtain.show(`jelly-curtain:${area.left}:${area.right}:${area.top}:${area.bottom}:${waterline}`, g => curtainDraw(g, area, waterline), CURTAIN_PX);
  curtain.node.setScale(curtain.unit);
  const arts = strips.map(() => new Art(scene));
  const boxes = strips.map((s, r) => arts[r].show(`jelly-school:${r}:${area.left}:${area.right}:${area.top}:${area.bottom}:${waterline}`, g => {
    const ink = new Ink(g);
    for (const c of s.cells) {
      ink.place(c.x - s.x, c.y - s.y, c.size);
      tailInto(ink, c.way);
      bellInto(ink, c.way);
    }
    return ink.box;
  }, STRIP_PX));
  arts.forEach((a, r) => a.node.setScale(a.unit).setPosition(strips[r].x, strips[r].y));
  const object = scene.make.container({}, false).add([curtain.node, ...arts.map(a => a.node)]).setDepth(LAYER.school).setVisible(false);
  let shownAt: number | null | undefined = null; // null hidden, undefined shown and not yet ticked
  let destroyed = false;
  const sway = (t: number, motion: boolean): void => {
    arts.forEach((a, r) => {
      a.node.setPosition(strips[r].x + (motion ? Math.sin(t / 1300 + r * 2.3) * SCHOOL.swayX : 0), strips[r].y + (motion ? Math.sin(t / 900 + r * 1.7) * SCHOOL.swayY : 0));
      a.node.setScale(a.unit, a.unit * (motion ? 1 + SCHOOL.breath * Math.sin(t / 700 + r * 1.9) : 1)); // about the row's rim line, which is the strip's origin
    });
  };
  const school: School = {
    object,
    count: strips.reduce((n, s) => n + s.cells.length, 0),
    cover: area,
    get bounds(): Box {
      let b: Box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
      arts.forEach((a, r) => {
        // a box is in stage units about its strip's origin
        const k = a.node.scaleY / a.unit; // the breath
        b = { left: Math.min(b.left, a.node.x + boxes[r].left), right: Math.max(b.right, a.node.x + boxes[r].right), top: Math.min(b.top, a.node.y + boxes[r].top * k), bottom: Math.max(b.bottom, a.node.y + boxes[r].bottom * k) };
      });
      return { left: b.left + object.x, right: b.right + object.x, top: b.top + object.y, bottom: b.bottom + object.y };
    },
    show() { shownAt = undefined; sway(0, false); object.setAlpha(1).setVisible(true).setX(0); },
    hide() { shownAt = null; object.setVisible(false); },
    tick(t, motion) {
      if (destroyed || shownAt === null) return;
      if (shownAt === undefined) { shownAt = t; object.setVisible(true); }
      const arrive = Math.min(1, (t - shownAt) / SCHOOL_FADE_MS);
      object.setAlpha(arrive);
      object.x = motion ? -((1 - arrive) ** 2) * 320 + Math.sin(t / 4200) * SCHOOL.drift : 0;
      sway(t, motion);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      object.destroy(); // takes its strips with it
    },
  };
  return school;
}
