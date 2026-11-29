import Phaser from 'phaser';
import { C } from '../engine/constants';
import { Character, Kart } from './catalogue';
import { drawHead, drawHeadBack, drawHeadTop, HEAD_R, HEAD_SLIDE, HEAD_Y, headTop, INK, MOUTH, shade, WHITE } from './head';

type Graphics = Phaser.GameObjects.Graphics;
type Pt = { x: number; y: number };
type Flame = { lengths: number; colours: [number, number]; flicker: number } | null;
/** Which way the driver faces: away from the camera, as on the road, or round toward it, posing. */
export type Facing = 'back' | 'front';

/** Chrome for exhausts, rails and bolts; the tail lamps; the behind view's shadow alpha. Ink, white and the dark mouth of a pipe are the head's (`head.ts`). */
const CHROME = 0xd8dde6;
const LAMP = 0xff4a3d;
const SHADOW = 0.22;
/** The rubber duck's beak. */
const BEAK = 0xff8a1f;

type Shape = Kart['shape'];
/** The three bodies of the first release; every other shape has its own drawing below. */
const isOld = (shape: Shape): boolean => shape === 'classic' || shape === 'rocket' || shape === 'tank';

/** The tyres from behind, in kart widths: the front pair's centre, height above the contact line and size; the rear pair's centre and size (its bottom is the contact line). */
type Tyres = { fx: number; fy: number; fw: number; fh: number; rx: number; rw: number; rh: number };
const TYRES: Record<Shape, Tyres> = {
  classic: { fx: 0.55, fy: 0.24, fw: 0.18, fh: 0.2, rx: 0.48, rw: 0.26, rh: 0.32 },
  rocket: { fx: 0.55, fy: 0.24, fw: 0.18, fh: 0.2, rx: 0.48, rw: 0.26, rh: 0.32 },
  tank: { fx: 0.55, fy: 0.24, fw: 0.18, fh: 0.2, rx: 0.48, rw: 0.26, rh: 0.32 },
  // rounder, smaller rears: the fenders stand out above them
  beetle: { fx: 0.55, fy: 0.24, fw: 0.18, fh: 0.2, rx: 0.49, rw: 0.24, rh: 0.3 },
  // skinny fronts, fat tall rears
  hotrod: { fx: 0.46, fy: 0.3, fw: 0.11, fh: 0.28, rx: 0.48, rw: 0.3, rh: 0.46 },
  // four small wheels
  tub: { fx: 0.5, fy: 0.22, fw: 0.16, fh: 0.18, rx: 0.47, rw: 0.22, rh: 0.26 },
  bones: { fx: 0.55, fy: 0.24, fw: 0.18, fh: 0.2, rx: 0.48, rw: 0.26, rh: 0.32 },
};

/** The upper half of a rounded dome on the base line `base`, `hw` half wide and `h` tall, left corner to right corner. */
function dome(x: number, base: number, hw: number, h: number): Pt[] {
  return Array.from({ length: 17 }, (_, i) => {
    const a = Math.PI * (1 - i / 16);
    const c = Math.cos(a);
    return { x: x + Math.sign(c) * Math.abs(c) ** 0.85 * hw, y: base - Math.abs(Math.sin(a)) ** 0.85 * h };
  });
}

/** A dome's half width `f` of the way up its height (0 at the base, 1 at the top), as a share of the base's. */
const domeWidth = (f: number): number => (1 - f ** 2.353) ** 0.425;

/**
 * Draws a racer seen from behind: the kart with its driver, from parts and colours. `x`, `y`
 * is the bottom centre, `s` the kart's width in stage units, `lean` -1..1 the steer, which
 * slides the driver across the seat while the hands stay on the wheel. Draw order is back
 * to front. The drawing spans 1.32 `s` wide and reaches `racerTop(character)` `s` above `y`
 * (the top of the headgear: Pip's cap 1.45, Rex's crest 1.81) and 0.08 `s` below it (the
 * shadow blob).
 * `facing` 'back' (the Race scene) shows the driver from behind as the kart is: the back of
 * the head (`drawHeadBack`), the arms reaching forward with the elbows out and the gloves on
 * the rim's sides, the head turning into a hard lean. 'front' (the Garage's large preview and
 * the picker's kart chips) turns the driver round to pose: the face (`drawHead`).
 * The flame, when given, is two tongues out of the exhaust mouths toward the viewer, each
 * `lengths` times 0.35 `s` long and `lengths` times as wide as at 1, drawn last so they overlay the mouths. Drawn every frame on
 * the road: at most 93 fill and stroke calls from behind (Rex on the Boneshaker), flames included, and 99
 * facing front (the Boneshaker with Ace or Coral); the budget is 100.
 */
export function drawRacer(g: Graphics, x: number, y: number, s: number, lean: number, character: Character, kart: Kart, flame: Flame = null, facing: Facing = 'back'): void {
  const k = Math.max(-1, Math.min(1, lean));
  const lw = 0.04 * s;
  const dark = shade(kart.body, 0.7);
  const P = (fx: number, fy: number): Pt => ({ x: x + fx * s, y: y + fy * s });

  // the shadow blob under the tyres
  g.fillStyle(0x000000, SHADOW).fillEllipse(x, y, 1.3 * s, 0.16 * s);

  // front tyres: farther, so smaller, and they peek out above and outside the rear pair
  const T = TYRES[kart.shape];
  tyreBehind(g, x - T.fx * s, y - T.fy * s, T.fw * s, T.fh * s, kart.wheel, lw);
  tyreBehind(g, x + T.fx * s, y - T.fy * s, T.fw * s, T.fh * s, kart.wheel, lw);

  // the cowl: the front of the body seen past the driver, with the one highlight on top
  g.fillStyle(kart.body, 1).lineStyle(lw, INK, 1);
  if (kart.shape === 'classic') {
    g.fillRoundedRect(x - 0.32 * s, y - 0.58 * s, 0.64 * s, 0.2 * s, 0.08 * s);
    g.strokeRoundedRect(x - 0.32 * s, y - 0.58 * s, 0.64 * s, 0.2 * s, 0.08 * s);
  } else if (kart.shape === 'rocket') {
    g.fillRoundedRect(x - 0.26 * s, y - 0.62 * s, 0.52 * s, 0.24 * s, 0.12 * s);
    g.strokeRoundedRect(x - 0.26 * s, y - 0.62 * s, 0.52 * s, 0.24 * s, 0.12 * s);
  } else if (kart.shape === 'tank') {
    g.fillRoundedRect(x - 0.36 * s, y - 0.62 * s, 0.72 * s, 0.24 * s, 0.03 * s);
    g.strokeRoundedRect(x - 0.36 * s, y - 0.62 * s, 0.72 * s, 0.24 * s, 0.03 * s);
  } else {
    cowlNew(g, x, y, s, kart, lw);
  }
  if (kart.shape !== 'bones') g.fillStyle(0xffffff, 0.3).fillRoundedRect(x - 0.24 * s, y - 0.55 * s, 0.48 * s, 0.05 * s, 0.025 * s);

  // the steering wheel: wider than the torso, so its rim shows beside the arms; the head
  // hides the top of the rim, the rear block its bottom
  g.lineStyle(0.05 * s, INK, 1).strokeCircle(x, y - 0.62 * s, 0.33 * s);

  // the driver: a tiny torso, its lower part in shadow, and the head slide with the lean
  const tx = x + 0.06 * s * k;
  const hx = x + HEAD_SLIDE * s * k;
  const torso = (): void => {
    g.fillStyle(suitBand(character.suit), 1).fillRoundedRect(tx - 0.2 * s, y - 0.84 * s, 0.4 * s, 0.38 * s, 0.1 * s);
    g.fillStyle(character.suit, 1).fillRoundedRect(tx - 0.2 * s, y - 0.84 * s, 0.4 * s, 0.24 * s, 0.1 * s);
    // the skeleton's suit carries white rib bars across the chest and back
    if (character.headgear === 'skull') {
      g.fillStyle(character.skin, 1);
      for (const by of [0.72, 0.64, 0.56]) g.fillRoundedRect(tx - 0.14 * s, y - by * s, 0.28 * s, 0.04 * s, 0.02 * s);
    }
    g.lineStyle(lw, INK, 1).strokeRoundedRect(tx - 0.2 * s, y - 0.84 * s, 0.4 * s, 0.38 * s, 0.1 * s);
  };
  const gloves = (gy: number): void => {
    g.fillStyle(WHITE, 1).fillCircle(x - 0.33 * s, gy, 0.075 * s).fillCircle(x + 0.33 * s, gy, 0.075 * s);
    g.lineStyle(lw, INK, 1).strokeCircle(x - 0.33 * s, gy, 0.075 * s).strokeCircle(x + 0.33 * s, gy, 0.075 * s);
  };
  if (facing === 'front') {
    // stubby arms run from the shoulder corners, under the torso's outline, down and out to the
    // white gloves, which stay on the rim
    for (const sx of [-1, 1]) {
      const arm = [{ x: tx + sx * 0.18 * s, y: y - 0.78 * s }, { x: x + sx * 0.33 * s, y: y - 0.58 * s }];
      g.lineStyle(0.1 * s + 2 * lw, INK, 1).strokePoints(arm, false);
      g.lineStyle(0.1 * s, character.suit, 1).strokePoints(arm, false);
    }
    torso();
    gloves(y - 0.58 * s);
    drawHead(g, hx, y - HEAD_Y * s, HEAD_R * s, character, lw, k);
  } else {
    // the gloves on the rim's sides, beyond the elbows; each arm runs out from under the torso
    // to its elbow, then forward and up to its glove, hiding the glove's lower half
    gloves(y - 0.66 * s);
    for (const sx of [-1, 1]) {
      const elbow = { x: tx + sx * 0.31 * s, y: y - 0.58 * s };
      const arm = [{ x: tx + sx * 0.14 * s, y: y - 0.76 * s }, elbow, { x: x + sx * 0.33 * s, y: y - 0.64 * s }];
      g.lineStyle(0.1 * s + 2 * lw, INK, 1).strokePoints(arm, false);
      g.fillStyle(INK, 1).fillCircle(elbow.x, elbow.y, 0.05 * s + lw);
      g.lineStyle(0.1 * s, character.suit, 1).strokePoints(arm, false);
      g.fillStyle(character.suit, 1).fillCircle(elbow.x, elbow.y, 0.05 * s);
    }
    torso();
    drawHeadBack(g, hx, y - HEAD_Y * s, HEAD_R * s, character, lw, k);
  }

  // the rear block: dark shade first, the body colour over it leaves the underside band
  if (isOld(kart.shape)) {
    const top = kart.shape === 'tank' ? 0.52 : 0.44;
    const hw = kart.shape === 'tank' ? 0.44 : 0.4;
    const rad = kart.shape === 'classic' ? 0.1 : kart.shape === 'rocket' ? 0.07 : 0.03;
    if (kart.shape === 'rocket') {
      g.fillStyle(dark, 1).lineStyle(lw, INK, 1);
      for (const sign of [-1, 1]) {
        // outboard of the gloves and taller than the wheel's sides, so the Rocket reads from behind
        const fin = [P(sign * 0.4, -0.42), P(sign * 0.62, -0.84), P(sign * 0.64, -0.42)];
        g.fillPoints(fin, true);
        g.strokePoints(fin, true);
      }
    }
    g.fillStyle(dark, 1).fillRoundedRect(x - hw * s, y - top * s, 2 * hw * s, (top - 0.06) * s, rad * s);
    g.fillStyle(kart.body, 1).fillRoundedRect(x - hw * s, y - top * s, 2 * hw * s, (top - 0.16) * s, rad * s);
    g.fillStyle(0xffffff, 0.3).fillRoundedRect(x - (hw - 0.06) * s, y - (top - 0.03) * s, 2 * (hw - 0.06) * s, 0.05 * s, 0.025 * s);
    g.lineStyle(lw, INK, 1).strokeRoundedRect(x - hw * s, y - top * s, 2 * hw * s, (top - 0.06) * s, rad * s);

    // the engine box in the accent colour with a chrome rail across its top
    const box = kart.shape === 'classic' ? { hw: 0.2, top: 0.47, h: 0.26, r: 0.06 }
      : kart.shape === 'rocket' ? { hw: 0.18, top: 0.49, h: 0.26, r: 0.05 }
      : { hw: 0.26, top: 0.53, h: 0.28, r: 0.02 };
    g.fillStyle(kart.stripe, 1).fillRoundedRect(x - box.hw * s, y - box.top * s, 2 * box.hw * s, box.h * s, box.r * s);
    g.strokeRoundedRect(x - box.hw * s, y - box.top * s, 2 * box.hw * s, box.h * s, box.r * s);
    g.fillStyle(CHROME, 1).lineStyle(0.6 * lw, INK, 1);
    g.fillRoundedRect(x - 0.13 * s, y - (box.top - 0.05) * s, 0.26 * s, 0.05 * s, 0.025 * s);
    g.strokeRoundedRect(x - 0.13 * s, y - (box.top - 0.05) * s, 0.26 * s, 0.05 * s, 0.025 * s);
  } else {
    rearNew(g, x, y, s, kart, lw, dark);
  }

  // rear tyres, bigger, over the block's edges
  tyreBehind(g, x - T.rx * s, y, T.rw * s, T.rh * s, kart.wheel, lw);
  tyreBehind(g, x + T.rx * s, y, T.rw * s, T.rh * s, kart.wheel, lw);
  if (kart.shape === 'beetle') {
    // the big round fenders standing out over the rear tyres, past the driver's outline
    for (const sx of [-1, 1]) {
      g.fillStyle(kart.body, 1).fillCircle(x + sx * 0.47 * s, y - 0.36 * s, 0.17 * s);
      g.lineStyle(lw, INK, 1).strokeCircle(x + sx * 0.47 * s, y - 0.36 * s, 0.17 * s);
    }
  }

  // twin exhausts at the rear corners: fat chrome mouths pointing at the camera, the pipe just showing
  exhaust(g, x - 0.27 * s, y - 0.24 * s, x - 0.33 * s, y - 0.2 * s, 0.1 * s, 0.12 * s);
  exhaust(g, x + 0.27 * s, y - 0.24 * s, x + 0.33 * s, y - 0.2 * s, 0.1 * s, 0.12 * s);
  lamp(g, x - 0.13 * s, y - 0.12 * s, 0.045 * s);
  lamp(g, x + 0.13 * s, y - 0.12 * s, 0.045 * s);

  // the exhaust flame: a tongue out of each mouth toward the viewer and a little outward
  if (flame && flame.lengths > 0) {
    const len = flame.lengths * 0.35 * s * (0.85 + 0.3 * flame.flicker);
    flameBehind(g, x - 0.33 * s, y - 0.2 * s, -1, len, flame.lengths * s, flame.colours);
    flameBehind(g, x + 0.33 * s, y - 0.2 * s, 1, len, flame.lengths * s, flame.colours);
  }
}

/**
 * A bone as one outline: a shaft `length` long with a two-lobed knob at each end, from `x0`, `y0` along `angle` (0 straight up, positive leaning right), the whole mirrored across `x0`'s
 * column when `mirror`. `k` is a knob's radius, `h` the shaft's half width.
 */
function bone(x0: number, y0: number, length: number, angle: number, k: number, h: number, mirror: boolean): Pt[] {
  const a = 0.7 * k;
  const d = Math.sqrt(k * k - (a - h) * (a - h));
  const t0 = Math.atan2(d, a - h);
  const t1 = Math.acos(a / k);
  const sweep = (cx: number, cy: number, from: number, to: number, flip: number): [number, number][] =>
    Array.from({ length: 8 }, (_, i) => {
      const t = from + ((to - from) * i) / 7;
      return [cx + k * Math.cos(t), cy + flip * k * Math.sin(t)] as [number, number];
    });
  // local (across, along): the far end's knobs first up the left side, then back down the right, then the near end's
  const top = (flip: number, v: number): [number, number][] => [
    ...sweep(-a, v, t0, 2 * Math.PI - t1, flip),
    ...sweep(a, v, Math.PI + t1, 3 * Math.PI - t0, flip),
  ];
  const near = top(-1, 0).reverse();
  const far = top(1, length);
  // the near end runs from the right shaft side round to the left; the far end from the left round to the right
  const local = [...far.map(([u, v]) => [u, v] as [number, number]), ...near.map(([u, v]) => [u, v] as [number, number])];
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  return local.map(([u, v]) => {
    const dx = u * ca + v * sa;
    return { x: x0 + (mirror ? -dx : dx), y: y0 - (v * ca - u * sa) };
  });
}

/** The nose of a new body, seen past the driver, drawn before the driver: its cowl and what stands on it. */
export function cowlNew(g: Graphics, x: number, y: number, s: number, kart: Kart, lw: number): void {
  g.fillStyle(kart.body, 1).lineStyle(lw, INK, 1);
  switch (kart.shape) {
    case 'hotrod': {
      // a slim cowl, and the two chrome engine stacks standing up out of the nose either side of the driver, flame at their tips
      g.fillRoundedRect(x - 0.22 * s, y - 0.6 * s, 0.44 * s, 0.22 * s, 0.05 * s);
      g.strokeRoundedRect(x - 0.22 * s, y - 0.6 * s, 0.44 * s, 0.22 * s, 0.05 * s);
      for (const sx of [-1, 1]) {
        const cx = x + sx * 0.46 * s;
        g.fillStyle(kart.stripe, 1).fillTriangle(cx - 0.06 * s, y - 0.86 * s, cx + 0.06 * s, y - 0.86 * s, cx, y - 1.02 * s);
        g.fillStyle(shade(CHROME, 0.6), 1).fillRoundedRect(cx - 0.055 * s, y - 0.86 * s, 0.11 * s, 0.48 * s, 0.03 * s);
        g.fillStyle(CHROME, 1).fillRect(cx - 0.055 * s, y - 0.86 * s, 0.05 * s, 0.48 * s);
        g.lineStyle(lw, INK, 1).strokeRoundedRect(cx - 0.055 * s, y - 0.86 * s, 0.11 * s, 0.48 * s, 0.03 * s);
      }
      return;
    }
    case 'tub': {
      // the tub's far end and the rubber duck riding its front right corner
      g.fillRoundedRect(x - 0.4 * s, y - 0.62 * s, 0.8 * s, 0.24 * s, 0.1 * s);
      g.strokeRoundedRect(x - 0.4 * s, y - 0.62 * s, 0.8 * s, 0.24 * s, 0.1 * s);
      g.fillStyle(kart.stripe, 1).fillEllipse(x + 0.42 * s, y - 0.62 * s, 0.2 * s, 0.17 * s).fillCircle(x + 0.42 * s, y - 0.74 * s, 0.065 * s);
      g.lineStyle(lw, INK, 1).strokeEllipse(x + 0.42 * s, y - 0.62 * s, 0.2 * s, 0.17 * s).strokeCircle(x + 0.42 * s, y - 0.74 * s, 0.065 * s);
      g.fillStyle(BEAK, 1).fillTriangle(x + 0.47 * s, y - 0.77 * s, x + 0.47 * s, y - 0.72 * s, x + 0.53 * s, y - 0.745 * s);
      return;
    }
    case 'bones': {
      // the nose's skull is drawn from above only; from behind the driver hides it, a bone bar shows
      g.fillRoundedRect(x - 0.3 * s, y - 0.6 * s, 0.6 * s, 0.2 * s, 0.1 * s);
      g.strokeRoundedRect(x - 0.3 * s, y - 0.6 * s, 0.6 * s, 0.2 * s, 0.1 * s);
      return;
    }
    default:
      // the beetle's rounded hood
      g.fillRoundedRect(x - 0.3 * s, y - 0.6 * s, 0.6 * s, 0.22 * s, 0.11 * s);
      g.strokeRoundedRect(x - 0.3 * s, y - 0.6 * s, 0.6 * s, 0.22 * s, 0.11 * s);
  }
}

/** The rear of a new body, over the driver's lower half: the beetle's domed back with its bee bands, the hot rod's narrow tail with flames, the tub's rolled rim and faucet, the bone frame's ribs round a spine. */
export function rearNew(g: Graphics, x: number, y: number, s: number, kart: Kart, lw: number, dark: number): void {
  const hl = (fx: number, fy: number, w: number): void => {
    g.fillStyle(0xffffff, 0.3).fillRoundedRect(x + fx * s, y - fy * s, w * s, 0.05 * s, 0.025 * s);
  };
  switch (kart.shape) {
    case 'beetle': {
      // a tall bubble rising beside the driver, its two bee bands across it
      const outer = dome(x, y - 0.06 * s, 0.42 * s, 0.56 * s);
      g.fillStyle(dark, 1).fillPoints(outer, true);
      g.fillStyle(kart.body, 1).fillPoints(dome(x, y - 0.16 * s, 0.42 * s, 0.46 * s), true);
      g.fillStyle(kart.stripe, 1);
      for (const [f0, f1] of [[0.14, 0.3], [0.5, 0.64]]) {
        const w0 = 0.42 * domeWidth(f0) * s;
        const w1 = 0.42 * domeWidth(f1) * s;
        g.fillPoints([{ x: x - w0, y: y - (0.16 + 0.46 * f0) * s }, { x: x + w0, y: y - (0.16 + 0.46 * f0) * s }, { x: x + w1, y: y - (0.16 + 0.46 * f1) * s }, { x: x - w1, y: y - (0.16 + 0.46 * f1) * s }], true);
      }
      g.fillStyle(0xffffff, 0.3).fillEllipse(x - 0.12 * s, y - 0.54 * s, 0.18 * s, 0.05 * s);
      g.lineStyle(lw, INK, 1).strokePoints(outer, true);
      return;
    }
    case 'hotrod': {
      g.fillStyle(dark, 1).fillRoundedRect(x - 0.3 * s, y - 0.46 * s, 0.6 * s, 0.4 * s, 0.05 * s);
      g.fillStyle(kart.body, 1).fillRoundedRect(x - 0.3 * s, y - 0.46 * s, 0.6 * s, 0.3 * s, 0.05 * s);
      // a flame up each side of the tail
      g.fillStyle(kart.stripe, 1);
      for (const sx of [-1, 1]) {
        g.fillPoints([[0.3, -0.16], [0.3, -0.42], [0.25, -0.33], [0.23, -0.46], [0.17, -0.3], [0.13, -0.38], [0.1, -0.16]].map(([fx, fy]) => ({ x: x + sx * fx * s, y: y + fy * s })), true);
      }
      hl(-0.04, 0.4, 0.08);
      g.lineStyle(lw, INK, 1).strokeRoundedRect(x - 0.3 * s, y - 0.46 * s, 0.6 * s, 0.4 * s, 0.05 * s);
      return;
    }
    case 'tub': {
      // a narrow hull under a rolled rim that overhangs it on both sides, wider than the tyres
      g.fillStyle(dark, 1).fillRoundedRect(x - 0.34 * s, y - 0.44 * s, 0.68 * s, 0.38 * s, 0.12 * s);
      g.fillStyle(kart.body, 1).fillRoundedRect(x - 0.34 * s, y - 0.44 * s, 0.68 * s, 0.28 * s, 0.12 * s);
      g.lineStyle(lw, INK, 1).strokeRoundedRect(x - 0.34 * s, y - 0.44 * s, 0.68 * s, 0.38 * s, 0.12 * s);
      g.fillStyle(kart.body, 1).fillRoundedRect(x - 0.6 * s, y - 0.56 * s, 1.2 * s, 0.17 * s, 0.085 * s);
      g.strokeRoundedRect(x - 0.6 * s, y - 0.56 * s, 1.2 * s, 0.17 * s, 0.085 * s);
      hl(-0.5, 0.53, 0.5);
      // the faucet standing on the rim: a stem and a cross handle
      g.fillStyle(CHROME, 1).fillRoundedRect(x - 0.3 * s, y - 0.66 * s, 0.06 * s, 0.16 * s, 0.02 * s).fillRoundedRect(x - 0.36 * s, y - 0.69 * s, 0.18 * s, 0.04 * s, 0.02 * s);
      g.lineStyle(0.6 * lw, INK, 1).strokeRoundedRect(x - 0.3 * s, y - 0.66 * s, 0.06 * s, 0.16 * s, 0.02 * s).strokeRoundedRect(x - 0.36 * s, y - 0.69 * s, 0.18 * s, 0.04 * s, 0.02 * s);
      return;
    }
    default: {
      // the bone frame: the teal glow behind, three rib bars stacked round the seat and a small skull with two teal lamp eyes on the tail
      g.fillStyle(kart.stripe, 1).fillRoundedRect(x - 0.3 * s, y - 0.44 * s, 0.6 * s, 0.36 * s, 0.04 * s);
      g.lineStyle(lw, INK, 1);
      [0.4, 0.38, 0.3].forEach((hw, i) => {
        g.fillStyle(kart.body, 1).fillRoundedRect(x - hw * s, y - (0.15 + 0.13 * i) * s, 2 * hw * s, 0.07 * s, 0.035 * s);
        g.strokeRoundedRect(x - hw * s, y - (0.15 + 0.13 * i) * s, 2 * hw * s, 0.07 * s, 0.035 * s);
      });
      g.fillStyle(kart.body, 1).fillCircle(x, y - 0.3 * s, 0.13 * s);
      g.strokeCircle(x, y - 0.3 * s, 0.13 * s);
      for (const sx of [-1, 1]) {
        g.fillStyle(INK, 1).fillCircle(x + sx * 0.055 * s, y - 0.32 * s, 0.04 * s);
        g.fillStyle(kart.stripe, 1).fillCircle(x + sx * 0.055 * s, y - 0.32 * s, 0.026 * s);
      }
      g.lineStyle(0.7 * lw, INK, 1).lineBetween(x - 0.05 * s, y - 0.24 * s, x + 0.05 * s, y - 0.24 * s);
      // two thigh bones leaning out of the frame's rear corners, a knob at each end
      for (const mirror of [false, true]) {
        const b = bone(x + (mirror ? -0.34 : 0.34) * s, y - 0.4 * s, 0.46 * s, 0.35, 0.065 * s, 0.035 * s, mirror);
        g.fillStyle(kart.body, 1).fillPoints(b, true);
        g.strokePoints(b, true);
      }
    }
  }
}

/** The tyres from above, in kart lengths: each pair's centre along the kart, how far out it stands, its length and its width. */
const TOP_TYRES: Record<Shape, { rear: [number, number, number, number]; front: [number, number, number, number] }> = {
  classic: { rear: [-0.28, 0.33, 0.3, 0.15], front: [0.27, 0.3, 0.24, 0.12] },
  rocket: { rear: [-0.28, 0.33, 0.3, 0.15], front: [0.27, 0.3, 0.24, 0.12] },
  tank: { rear: [-0.28, 0.33, 0.3, 0.15], front: [0.27, 0.3, 0.24, 0.12] },
  beetle: { rear: [-0.28, 0.33, 0.3, 0.15], front: [0.27, 0.3, 0.24, 0.12] },
  hotrod: { rear: [-0.28, 0.35, 0.36, 0.2], front: [0.32, 0.2, 0.22, 0.07] },
  tub: { rear: [-0.3, 0.3, 0.2, 0.12], front: [0.28, 0.3, 0.2, 0.12] },
  bones: { rear: [-0.28, 0.33, 0.3, 0.15], front: [0.27, 0.3, 0.24, 0.12] },
};

/** A new body seen from above, centred on the origin with the nose along +x: its shape, its accent and its tail lamps; the caller draws the driver over it. */
export function bodyTopNew(g: Graphics, s: number, kart: Kart, lw: number, dark: number): void {
  const ink = (): Graphics => g.lineStyle(lw, INK, 1);
  switch (kart.shape) {
    case 'beetle': {
      // a round shell in shade with the roof dome lit over it, a bee band across each end and a round fender over each tyre
      g.fillStyle(dark, 1).fillEllipse(0, 0, 0.9 * s, 0.58 * s);
      g.fillStyle(kart.body, 1).fillEllipse(0.03 * s, 0, 0.72 * s, 0.5 * s);
      ink().strokeEllipse(0, 0, 0.9 * s, 0.58 * s);
      g.fillStyle(kart.stripe, 1);
      for (const [bx, c] of [[-0.38, 0.15], [0.2, 0.21], [0.3, 0.16]]) g.fillRect((bx - 0.035) * s, -c * s, 0.07 * s, 2 * c * s);
      for (const sign of [-1, 1]) {
        for (const [fx, fy, fr] of [[-0.28, 0.27, 0.1], [0.27, 0.26, 0.085]]) {
          g.fillStyle(kart.body, 1).fillCircle(fx * s, sign * fy * s, fr * s);
          ink().strokeCircle(fx * s, sign * fy * s, fr * s);
        }
      }
      lamp(g, -0.4 * s, -0.11 * s, 0.035 * s);
      lamp(g, -0.4 * s, 0.11 * s, 0.035 * s);
      return;
    }
    case 'hotrod': {
      // long and narrow, wider at the cockpit, with the chrome engine block and its two stacks out on the nose and an accent flame down the tail
      const half: [number, number][] = [[-0.42, 0.2], [-0.1, 0.24], [0.12, 0.2], [0.34, 0.12], [0.52, 0.09]];
      const body = [...half.map(([fx, fy]) => ({ x: fx * s, y: -fy * s })), ...half.slice().reverse().map(([fx, fy]) => ({ x: fx * s, y: fy * s }))];
      g.fillStyle(kart.body, 1).fillPoints(body, true);
      ink().strokePoints(body, true);
      g.fillStyle(dark, 1).fillRoundedRect(-0.4 * s, -0.15 * s, 0.2 * s, 0.3 * s, 0.04 * s);
      g.fillStyle(kart.stripe, 1).fillRoundedRect(-0.38 * s, -0.12 * s, 0.16 * s, 0.24 * s, 0.03 * s);
      g.fillRoundedRect(0.1 * s, -0.025 * s, 0.14 * s, 0.05 * s, 0.02 * s);
      g.fillStyle(CHROME, 1).fillRoundedRect(0.28 * s, -0.1 * s, 0.18 * s, 0.2 * s, 0.03 * s);
      ink().strokeRoundedRect(0.28 * s, -0.1 * s, 0.18 * s, 0.2 * s, 0.03 * s);
      g.fillStyle(MOUTH, 1).fillCircle(0.34 * s, -0.045 * s, 0.035 * s).fillCircle(0.34 * s, 0.045 * s, 0.035 * s);
      lamp(g, -0.39 * s, -0.17 * s, 0.035 * s);
      lamp(g, -0.39 * s, 0.17 * s, 0.035 * s);
      return;
    }
    case 'tub': {
      // a capsule of a tub with a long oval basin, a faucet sticking out of the tail and the duck on the nose, its beak past the rim
      g.fillStyle(kart.body, 1).fillRoundedRect(-0.48 * s, -0.27 * s, 0.96 * s, 0.54 * s, 0.26 * s);
      ink().strokeRoundedRect(-0.48 * s, -0.27 * s, 0.96 * s, 0.54 * s, 0.26 * s);
      g.fillStyle(dark, 1).fillRoundedRect(-0.4 * s, -0.19 * s, 0.8 * s, 0.38 * s, 0.19 * s);
      g.fillStyle(CHROME, 1).fillRoundedRect(-0.54 * s, -0.05 * s, 0.1 * s, 0.1 * s, 0.03 * s);
      g.fillStyle(kart.stripe, 1).fillCircle(0.31 * s, 0, 0.08 * s).fillCircle(0.4 * s, 0, 0.05 * s);
      g.lineStyle(0.8 * lw, INK, 1).strokeCircle(0.31 * s, 0, 0.08 * s).strokeCircle(0.4 * s, 0, 0.05 * s);
      g.fillStyle(BEAK, 1).fillTriangle(0.44 * s, -0.025 * s, 0.44 * s, 0.025 * s, 0.53 * s, 0);
      lamp(g, -0.36 * s, -0.19 * s, 0.035 * s);
      lamp(g, -0.36 * s, 0.19 * s, 0.035 * s);
      return;
    }
    default: {
      // the bone frame seen from above: a dark teal floor, two long side bones, rib bars and a spine, and the skull at the nose with two glowing sockets
      g.fillStyle(shade(kart.stripe, 0.45), 1).fillRoundedRect(-0.4 * s, -0.2 * s, 0.7 * s, 0.4 * s, 0.05 * s);
      for (const sign of [-1, 1]) {
        g.fillStyle(kart.body, 1).fillRoundedRect(-0.42 * s, sign * 0.22 * s - 0.025 * s, 0.78 * s, 0.05 * s, 0.025 * s);
        ink().strokeRoundedRect(-0.42 * s, sign * 0.22 * s - 0.025 * s, 0.78 * s, 0.05 * s, 0.025 * s);
      }
      for (const rx of [-0.33, 0.03, 0.1]) {
        g.fillStyle(kart.body, 1).fillRoundedRect((rx - 0.02) * s, -0.2 * s, 0.04 * s, 0.4 * s, 0.02 * s);
        g.lineStyle(0.7 * lw, INK, 1).strokeRoundedRect((rx - 0.02) * s, -0.2 * s, 0.04 * s, 0.4 * s, 0.02 * s);
      }
      g.fillStyle(kart.body, 1).fillRoundedRect(-0.42 * s, -0.03 * s, 0.7 * s, 0.06 * s, 0.03 * s);
      ink().strokeRoundedRect(-0.42 * s, -0.03 * s, 0.7 * s, 0.06 * s, 0.03 * s);
      g.fillStyle(kart.body, 1).fillCircle(0.42 * s, 0, 0.12 * s);
      ink().strokeCircle(0.42 * s, 0, 0.12 * s);
      g.fillStyle(kart.stripe, 1).fillCircle(0.44 * s, -0.055 * s, 0.035 * s).fillCircle(0.44 * s, 0.055 * s, 0.035 * s);
      lamp(g, -0.39 * s, -0.17 * s, 0.035 * s);
      lamp(g, -0.39 * s, 0.17 * s, 0.035 * s);
    }
  }
}

/** A tapered tongue from the mouth at `mx`, `my`, down the screen and out to `sign`'s side, `len` long and 0.2 `w` wide at the mouth: the outer colour, then a narrower core. */
function flameBehind(g: Graphics, mx: number, my: number, sign: number, len: number, w: number, colours: [number, number]): void {
  const n = Math.hypot(0.4, 1);
  const ux = (sign * 0.4) / n;
  const uy = 1 / n;
  const tongue = (hw: number, l: number): void => {
    g.fillTriangle(mx - uy * hw, my + ux * hw, mx + uy * hw, my - ux * hw, mx + ux * l, my + uy * l);
  };
  g.fillStyle(colours[0], 0.9);
  tongue(0.1 * w, len);
  g.fillStyle(colours[1], 0.95);
  tongue(0.05 * w, 0.55 * len);
}

/**
 * The same racer seen from above, for the mode 7 ground: centred on the graphics origin,
 * nose along +x, `s` the kart's length. The caller rotates and squashes the graphics and
 * draws the shadow under it, so none is drawn here. The flame, when given, is two tongues
 * out of the exhaust mouths, each `lengths` kart lengths long and `lengths` times as wide as at 1. Drawn every frame: at most 54
 * fill and stroke calls per kart (Ace on the Boneshaker), flames included; the budget is 56.
 */
export function drawKartTop(g: Graphics, s: number, character: Character, kart: Kart, flame: Flame = null): void {
  const lw = 0.035 * s;
  const dark = shade(kart.body, 0.7);
  const P = (fx: number, fy: number): Pt => ({ x: fx * s, y: fy * s });

  if (flame && flame.lengths > 0) {
    const len = flame.lengths * s * (0.85 + 0.3 * flame.flicker);
    const w = flame.lengths * s;
    for (const sign of [-1, 1]) {
      const mx = -0.5 * s;
      const my = sign * 0.24 * s;
      g.fillStyle(flame.colours[0], 0.9).fillTriangle(mx, my - 0.08 * w, mx, my + 0.08 * w, mx - len, my);
      g.fillStyle(flame.colours[1], 0.95).fillTriangle(mx, my - 0.04 * w, mx, my + 0.04 * w, mx - 0.55 * len, my);
    }
  }

  // tyres outside the body, the rear pair bigger; the pipes come out from under the rear corners
  const TT = TOP_TYRES[kart.shape];
  for (const sign of [-1, 1]) {
    tyreTop(g, TT.rear[0] * s, sign * TT.rear[1] * s, TT.rear[2] * s, TT.rear[3] * s, kart.wheel);
    tyreTop(g, TT.front[0] * s, sign * TT.front[1] * s, TT.front[2] * s, TT.front[3] * s, kart.wheel);
    exhaust(g, -0.36 * s, sign * 0.12 * s, -0.5 * s, sign * 0.24 * s, 0.05 * s, 0.07 * s);
  }

  if (isOld(kart.shape)) {
    // the body
    g.fillStyle(kart.body, 1).lineStyle(lw, INK, 1);
    if (kart.shape === 'classic') {
      g.fillRoundedRect(-0.42 * s, -0.25 * s, 0.84 * s, 0.5 * s, 0.12 * s);
      g.strokeRoundedRect(-0.42 * s, -0.25 * s, 0.84 * s, 0.5 * s, 0.12 * s);
    } else if (kart.shape === 'rocket') {
      g.fillStyle(dark, 1);
      g.fillTriangle(-0.3 * s, -0.24 * s, -0.46 * s, -0.36 * s, -0.42 * s, -0.24 * s);
      g.fillTriangle(-0.3 * s, 0.24 * s, -0.46 * s, 0.36 * s, -0.42 * s, 0.24 * s);
      const body = [P(-0.42, -0.24), P(0.14, -0.24), P(0.48, 0), P(0.14, 0.24), P(-0.42, 0.24)];
      g.fillStyle(kart.body, 1).fillPoints(body, true);
      g.strokePoints(body, true);
    } else {
      g.fillRoundedRect(-0.44 * s, -0.27 * s, 0.88 * s, 0.54 * s, 0.04 * s);
      g.strokeRoundedRect(-0.44 * s, -0.27 * s, 0.88 * s, 0.54 * s, 0.04 * s);
    }
    // the engine deck sits lower than the cowl: the rear in the dark shade
    g.fillStyle(dark, 1).fillRoundedRect(-0.38 * s, -0.2 * s, 0.22 * s, 0.4 * s, 0.04 * s);

    // the accent block: the engine box at the rear, the bumper insert at the nose; a chrome bolt
    g.fillStyle(kart.stripe, 1).fillRoundedRect(-0.4 * s, -0.16 * s, 0.22 * s, 0.32 * s, 0.04 * s);
    g.strokeRoundedRect(-0.4 * s, -0.16 * s, 0.22 * s, 0.32 * s, 0.04 * s);
    if (kart.shape === 'classic') g.fillRoundedRect(0.28 * s, -0.13 * s, 0.12 * s, 0.26 * s, 0.05 * s);
    else if (kart.shape === 'rocket') g.fillTriangle(0.26 * s, -0.1 * s, 0.26 * s, 0.1 * s, 0.42 * s, 0);
    else g.fillRect(0.3 * s, -0.19 * s, 0.12 * s, 0.38 * s);
    g.fillStyle(CHROME, 1).fillCircle(-0.29 * s, 0, 0.035 * s);
    lamp(g, -0.39 * s, -0.21 * s, 0.035 * s);
    lamp(g, -0.39 * s, 0.21 * s, 0.035 * s);
  } else {
    bodyTopNew(g, s, kart, lw, dark);
  }

  // the cowl in front of the driver carries the one highlight
  if (kart.shape !== 'bones') g.fillStyle(0xffffff, 0.28).fillRoundedRect(0.04 * s, -0.15 * s, 0.2 * s, 0.3 * s, 0.06 * s);

  // the driver from above: wide shoulders, then the head and its headgear
  g.fillStyle(character.suit, 1).fillRoundedRect(-0.26 * s, -0.25 * s, 0.2 * s, 0.5 * s, 0.08 * s);
  g.lineStyle(lw, INK, 1).strokeRoundedRect(-0.26 * s, -0.25 * s, 0.2 * s, 0.5 * s, 0.08 * s);
  drawHeadTop(g, -0.08 * s, 0, s, lw, character);
}

/**
 * A round portrait of `size` stage units centred on the graphics origin: the driver's head
 * filling a disc of the kart's colour, every part inside the ring. A tall headgear shrinks the
 * head to fit, and the head's height is centred on the disc.
 */
export function drawPortrait(g: Graphics, size: number, character: Character, kart: Kart): void {
  const r = size / 2;
  const lw = 0.04 * size;
  g.fillStyle(kart.body, 1).fillCircle(0, 0, r);
  g.lineStyle(lw, shade(kart.body, 0.6), 1).strokeCircle(0, 0, r - lw / 2);
  // always the small eye: at a portrait's size an open eye reads as glasses, whatever the pixel ratio
  const reach = headTop(character);
  const hr = size * Math.min(PORTRAIT.r, PORTRAIT.tall / (reach + 1.1));
  drawHead(g, 0, ((reach - 1.1) / 2) * hr, hr, character, 0.03 * size, 0, true);
}

/** The portrait head's half width as a share of the disc, at most `r`, and the share of the disc its height fills. */
const PORTRAIT = { r: 0.25, tall: 0.77 };

/** The torso's cel band: a shadow, or on a near-black suit, where a shadow would vanish, a highlight. */
function suitBand(suit: number): number {
  const luma = 0.299 * ((suit >> 16) & 0xff) + 0.587 * ((suit >> 8) & 0xff) + 0.114 * (suit & 0xff);
  return luma < C.ui.kart.darkSuitLuma ? shade(suit, 2.6) : shade(suit, 0.72);
}

/** A fat tyre seen from behind, `cx` its centre and `bottom` its contact line: the tread face lighter than the sidewalls, outlined. */
function tyreBehind(g: Graphics, cx: number, bottom: number, w: number, h: number, colour: number, lw: number): void {
  g.fillStyle(colour, 1).fillRoundedRect(cx - w / 2, bottom - h, w, h, 0.25 * w);
  g.fillStyle(0xffffff, 0.14).fillRoundedRect(cx - 0.3 * w, bottom - 0.88 * h, 0.6 * w, 0.76 * h, 0.15 * w);
  g.lineStyle(lw, INK, 1).strokeRoundedRect(cx - w / 2, bottom - h, w, h, 0.25 * w);
}

/** A tyre seen from above, `len` along the travel: the tread band lighter down its middle. */
function tyreTop(g: Graphics, cx: number, cy: number, len: number, wid: number, colour: number): void {
  g.fillStyle(colour, 1).fillRoundedRect(cx - len / 2, cy - wid / 2, len, wid, 0.3 * wid);
  g.fillStyle(0xffffff, 0.14).fillRoundedRect(cx - 0.4 * len, cy - 0.25 * wid, 0.8 * len, 0.5 * wid, 0.2 * wid);
}

/** A chrome pipe from `x1`, `y1` to its mouth at `x2`, `y2`, the mouth a disc of radius `r` with a dark centre. */
function exhaust(g: Graphics, x1: number, y1: number, x2: number, y2: number, r: number, pipeW: number): void {
  g.lineStyle(pipeW, CHROME, 1).strokePoints([{ x: x1, y: y1 }, { x: x2, y: y2 }], false);
  g.fillStyle(CHROME, 1).fillCircle(x2, y2, r);
  g.fillStyle(MOUTH, 1).fillCircle(x2, y2, 0.6 * r);
}

/** A round tail lamp in a chrome bezel. */
function lamp(g: Graphics, cx: number, cy: number, r: number): void {
  g.fillStyle(CHROME, 1).fillCircle(cx, cy, r);
  g.fillStyle(LAMP, 1).fillCircle(cx, cy, 0.65 * r);
}
