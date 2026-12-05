import Phaser from 'phaser';
import { Art } from './bake';
import { arcPts, Box, curve, Ink, Pt, spline } from './ink';
import { LAYER } from './layers';

/**
 * The see-through octopus that swallows a fish that gave no answer, holds it, and spits it out
 * in the next round. A scene puts the fish at `belly` and below the octopus in depth (the
 * octopus sits at `LAYER.octopus`, over every fish, and the fish shows through its mantle; one
 * that holds the player's own fish sits at `LAYER.ownOctopus`). To spit, the scene puts the
 * fish at `spit.at`, turned along `spit.dir`.
 */

export type OctopusPose =
  /** Swimming in, arms trailing, eyes wide. */
  | 'arriving'
  /** Holding the fish: the arms curled up around it, calm eyes. */
  | 'holding'
  /** Spitting it out: mantle squeezed, mouth open, arms flung out, a few motion marks. */
  | 'spitting';

export interface Octopus {
  /** Add it directly to the scene at `LAYER.octopus`. Origin: the mantle's middle. Scaled by the growth. */
  readonly object: Phaser.GameObjects.Container;
  /** Where the held fish's position goes, in the scene's coordinates, as of the last `setPosition` or `setGrowth`. */
  readonly belly: Pt;
  /**
   * Where the mouth is, in the scene's coordinates, the unit direction a spat fish leaves in
   * (down and a little right) and the angle a fish facing right is turned by to leave that way.
   * Valid in every pose, meant for `spitting`.
   */
  readonly spit: { at: Pt; dir: Pt; angle: number };
  /** Where the middle of a leaving fish of `growth` (default: the octopus's own) goes: 44 units times the growth along `spit.dir` from the mouth, so it is half out of it. Turn the fish by `spit.angle`. */
  leaving(growth?: number): Pt;
  setPose(pose: OctopusPose): void;
  /** The held fish's size, 1 to 3 (`sizeOf(streak)` of `fish.ts`): the octopus is drawn that many times its base size, so the fish fits inside. */
  setGrowth(growth: number): void;
  setPosition(x: number, y: number): void;
  tick(timeMs: number, motion: boolean): void;
  destroy(): void;
}

/** The mantle's half width and half height at size 1: a plain fish with its fins fits inside. */
export const BELL = { rx: 92, ry: 112 };
const INK = 0x1a2233;
const SKIN = 0x9b6bff;
const SPOT = 0xc9a6ff;
const SUCKER = 0xf0e4ff;
/** The held fish's centre sits this far below the mantle's middle, at size 1: high in the mantle, clear of the eyes. */
const BELLY_DY = -22;
/** The mouth, under the eyes where the arms meet, at size 1. */
const MOUTH: Pt = { x: 0, y: 90 };
/** How far along `DIR`, times the growth, the middle of a leaving fish stands from the mouth. */
const LEAVE = 44;
/** The open mouth's half width across the way out and half depth along it, at size 1. */
const MOUTH_W = 42;
const MOUTH_D = 23;
const DIR = { x: 0.64, y: Math.sqrt(1 - 0.64 ** 2) };

function mantleDraw(g: Phaser.GameObjects.Graphics, pose: OctopusPose): Box {
  const ink = new Ink(g);
  const squeeze = pose === 'spitting';
  const rx = BELL.rx * (squeeze ? 0.9 : 1);
  const ry = BELL.ry * (squeeze ? 1.02 : 1);
  const half: Pt[] = [{ x: 0, y: -ry }, { x: rx * 0.5, y: -ry * 0.92 }, { x: rx * 0.9, y: -ry * 0.55 }, { x: rx * 0.99, y: 0 }, { x: rx * 0.9, y: ry * 0.45 }, { x: rx * 0.68, y: ry * 0.73 }, { x: rx * 0.36, y: ry * 0.88 }, { x: 0, y: ry * 0.92 }];
  const shape = spline([...half, ...half.slice(1, -1).reverse().map(p => ({ x: -p.x, y: p.y }))], 5);
  ink.poly(shape, SKIN, 0.22, 5, INK, 0.9);
  ink.poly(arcPts(-6, -ry * 0.2, rx * 0.78, ry * 0.72, Math.PI * 1.05, Math.PI * 1.9, 14), 0xffffff, 0.18);
  ink.ellipse(-rx * 0.42, -ry * 0.62, 30, 12, 0xffffff, 0.55);
  for (const [x, y, r] of [[-60, -34, 8], [58, -54, 6.5], [22, -86, 5.5], [-30, -90, 5], [64, 2, 5], [-50, 16, 4.5]]) ink.circle(x, y, r, SPOT, 0.55);
  // the eyes sit low, near the base of the mantle
  const ey = ry * 0.5;
  for (const x of [-31, 31]) {
    if (pose === 'spitting') {
      ink.line([{ x: x - 9, y: ey - 8 }, { x: x + 5, y: ey }, { x: x - 9, y: ey + 8 }].map(p => ({ x: x < 0 ? p.x : 2 * x - p.x, y: p.y })), 4.5);
    } else if (pose === 'holding') {
      ink.ellipse(x, ey, 26, 24, 0xffffff, 1, 3);
      ink.circle(x, ey + 2, 6.5, INK);
      ink.poly([{ x: x - 13, y: ey - 13 }, { x: x + 13, y: ey - 13 }, { x: x + 13, y: ey - 1 }, { x: x - 13, y: ey - 1 }], SKIN, 0.85, 0);
      ink.line([{ x: x - 13, y: ey - 1 }, { x: x + 13, y: ey - 1 }], 3);
    } else {
      ink.ellipse(x, ey, 28, 32, 0xffffff, 1, 3);
      ink.circle(x + 2, ey + 1, 9, INK);
      ink.circle(x + 5, ey - 3, 3, 0xffffff);
    }
  }
  ink.ellipse(-52, ey + 14, 14, 8, 0xff6f8f, 0.5);
  ink.ellipse(52, ey + 14, 14, 8, 0xff6f8f, 0.5);
  if (pose === 'spitting') {
    // a wide open mouth, an oval across the way out: dark inside, a pink lip, so the fish's tail shows in front of it and its head comes out
    const n = { x: -DIR.y, y: DIR.x };
    const oval = (a: number, b: number): Pt[] => Array.from({ length: 24 }, (_, i) => {
      const t = (i / 24) * 2 * Math.PI;
      return { x: MOUTH.x + n.x * Math.cos(t) * a + DIR.x * Math.sin(t) * b, y: MOUTH.y + n.y * Math.cos(t) * a + DIR.y * Math.sin(t) * b };
    });
    ink.poly(oval(MOUTH_W, MOUTH_D), 0xff8fb5, 1, 5);
    ink.poly(oval(MOUTH_W - 7, MOUTH_D - 6), 0x5b1e4d, 1, 0);
    // and the burst of the spit: marks along the way out on both sides of it
    for (const [side, from, len] of [[-50, 10, 34], [50, 10, 34], [-72, 28, 26], [72, 28, 26]]) {
      const s = { x: MOUTH.x + n.x * side + DIR.x * from, y: MOUTH.y + n.y * side + DIR.y * from };
      ink.segment(s, { x: s.x + DIR.x * len, y: s.y + DIR.y * len }, 5, 0xffffff, 0.9);
    }
    for (const [side, from, r] of [[-86, 78, 5], [86, 72, 6], [-60, 104, 4]]) ink.circle(MOUTH.x + n.x * side + DIR.x * from, MOUTH.y + n.y * side + DIR.y * from, r, 0xffffff, 0.75, 0);
  } else {
    ink.line(arcPts(MOUTH.x, MOUTH.y - 14, 12, 8, 0.12 * Math.PI, 0.88 * Math.PI, 10), 3.5);
  }
  return ink.box;
}

const ARMS = 8;

function armsDraw(g: Phaser.GameObjects.Graphics, pose: OctopusPose): Box {
  const ink = new Ink(g);
  const order = [0, 7, 1, 6, 2, 5, 3, 4];
  for (const i of order) {
    const x = -66 + (i * 132) / (ARMS - 1);
    const u = x / 66;
    const y0 = BELL.ry * 0.9 - u * u * 10;
    const dir = x < 0 ? -1 : 1;
    let pts: Pt[];
    if (pose === 'holding') {
      // down and out, then curling in and up round the fish
      pts = [{ x, y: y0 }, { x: x * 1.3 + dir * 6, y: y0 + 28 }, { x: x * 1.45 + dir * 10, y: y0 + 62 }, { x: x * 1.1 + dir * 6, y: y0 + 90 }, { x: x * 0.68, y: y0 + 84 }, { x: x * 0.52, y: y0 + 60 }];
    } else if (pose === 'spitting') {
      // flung out to the sides and curling up, leaving the way below the mouth as clear as arms can
      const e = 60 + 70 * Math.abs(u);
      pts = [{ x, y: y0 }, { x: x + dir * 0.3 * e, y: y0 + 18 }, { x: x + dir * 0.65 * e, y: y0 + 16 }, { x: x + dir * 0.9 * e, y: y0 - 12 }, { x: x + dir * e, y: y0 - 52 }];
    } else {
      pts = [{ x, y: y0 }, { x: x + u * 10, y: y0 + 36 }, { x: x * 1.1 + (i % 2 ? 12 : -12), y: y0 + 76 }, { x: x * 1.15 + u * 22, y: y0 + 112 }, { x: x * 1.15 + u * 38 + dir * 10, y: y0 + 122 }];
    }
    const spine = curve(pts, 6);
    ink.tube(spine, 27, SKIN, 0.22, 0.5, 3.5, 0.9);
    // suckers, from under the eyes down the arm
    spine.forEach((p, k) => {
      const t = k / (spine.length - 1);
      if (k < 2 || k % 3 !== 1) return;
      ink.circle(p.x, p.y, 5.5 * (1 - t * 0.7), SUCKER, 0.9, 1.6);
    });
  }
  return ink.box;
}

export function createOctopus(scene: Phaser.Scene): Octopus {
  const arms = new Art(scene);
  const mantle = new Art(scene);
  const object = scene.make.container({}, false).add([arms.node, mantle.node]).setDepth(LAYER.octopus);
  let pose: OctopusPose = 'arriving';
  let growth = 1;
  let destroyed = false;
  const belly: Pt = { x: 0, y: 0 };
  const spit = { at: { x: 0, y: 0 }, dir: { ...DIR }, angle: Math.atan2(DIR.y, DIR.x) };
  const apply = (): void => {
    arms.show(`octopus-arms:${pose}`, g => armsDraw(g, pose));
    mantle.show(`octopus-mantle:${pose}`, g => mantleDraw(g, pose));
    object.setScale(growth);
    belly.x = object.x;
    belly.y = object.y + BELLY_DY * growth;
    spit.at.x = object.x + MOUTH.x * growth;
    spit.at.y = object.y + MOUTH.y * growth;
  };
  apply();
  return {
    object,
    belly,
    spit,
    leaving(g = growth) { return { x: object.x + (MOUTH.x + DIR.x * LEAVE) * g, y: object.y + (MOUTH.y + DIR.y * LEAVE) * g }; },
    setPose(p) { if (!destroyed) { pose = p; apply(); } },
    setGrowth(gr) { if (!destroyed) { growth = Math.max(1, Math.min(3, gr || 1)); apply(); } },
    setPosition(x, y) { if (!destroyed) { object.setPosition(x, y); apply(); } },
    tick(t, motion) {
      if (destroyed) return;
      const rate = pose === 'spitting' ? 0.016 : pose === 'arriving' ? 0.009 : 0.004;
      const s = motion ? Math.sin(t * rate) : 0;
      mantle.node.setScale(mantle.unit * (1 + 0.03 * s), mantle.unit * (1 - 0.04 * s));
      arms.node.setRotation(motion ? Math.sin(t * rate * 0.8 + 1) * 0.05 : 0);
    },
    destroy() { if (!destroyed) { destroyed = true; object.destroy(); } },
  };
}
