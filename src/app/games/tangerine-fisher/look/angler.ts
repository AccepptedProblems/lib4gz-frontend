import Phaser from 'phaser';
import { C } from '../constants';
import { Art, safeText } from './bake';
import { ArmKind, BUBBLE, drawArm, drawBubble, drawFigure, drawRod, Design, DESIGNS, HAND, ROD_LEN, ROD_UP, shoulders, THROW } from './angler-draw';
import { Box, Ink, Pt } from './ink';
import { HOOK_EYE, LAYER } from './layers';
import { stageScale } from './ui';

/**
 * The four anglers on the shore, 0 grandfather, 1 grandmother, 2 grandson, 3 granddaughter (the
 * order of the server's `asker`). A scene asks for one, tells it its state and ticks it; it never
 * draws. An image file can replace the drawings by keeping this interface.
 */

/** How long the cast takes, from the wind-up until the line has reached its hook. */
export const CAST_MS = 700;

export type AnglerPose =
  /** Standing with the rod, the line short. */
  | 'idle'
  /** The one who asks the question: a raised, waving hand and a speech bubble with a question mark. */
  | 'asking'
  /** The line cast out to its hook: a wind-up and a flick when the pose is first set, then the line stays out. */
  | 'cast'
  /** The granddaughter's net cast: no rod, an arm thrown forward holding the rope (see `hand`). */
  | 'net';

export interface AnglerState {
  pose: AnglerPose;
  /** Which way the angler faces: 0 the sea (the viewer), -1 turned to the left, 1 turned to the right: a turn to the asker. */
  look: -1 | 0 | 1;
  /**
   * What the speech bubble keeps clear of, in the scene's coordinates: the tag over the asker's hook
   * (`Hook.tagBox`), which grows over the shore in front of the angler. The bubble moves out along the
   * asker's free side until it is past the box, or goes above it where the stage has no room at the
   * side. Null (the default): beside the head.
   */
  avoid?: Box | null;
}

export interface Angler {
  /** The body and the rod, the rod and its arm in front of the body whichever way it faces. Add it directly to the scene at `LAYER.angler`; its origin is the feet. */
  readonly object: Phaser.GameObjects.Container;
  /** The line from the rod tip to its hook. Add it directly to the scene at `LAYER.line`: it must sit above the jellyfish school. Empty at pose `net`. */
  readonly line: Phaser.GameObjects.Container;
  /** The rod tip, in the scene's coordinates, as of the last tick. */
  readonly tip: Pt;
  /** The hand that holds the net's rope, in the scene's coordinates. */
  readonly hand: Pt;
  setState(state: Partial<AnglerState>): void;
  /** Moves the end of the line to another hook point: a fish reeled up takes its hook, and the line with it. The scene moves the hook's own object with its `setPosition`. */
  setHook(point: Pt): void;
  /** Call every frame with the scene's time. With `motion` false nothing moves: the cast shows its end at once. */
  tick(timeMs: number, motion: boolean): void;
  destroy(): void;
}

/** The look of angler `index` (0 to 3). */
export function anglerDesign(index: number): Design {
  return DESIGNS[Math.max(0, Math.min(3, Math.floor(index) || 0))];
}

/** How far left of its hook an angler stands, in scene units: the rod's tip then hangs over the hook. */
export function anglerOffset(index: number): number {
  const d = anglerDesign(index);
  const a = -ROD_UP;
  return d.scale * (shoulders(d, false).rod.x + HAND.x + Math.cos(a) * ROD_LEN - Math.sin(a) * 14);
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));
const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);
const REST_LINE = 0.18;
/** The body's lean, in radians, toward the water: at the end of a cast, and throwing the net. */
const LEAN_CAST = 0.09;
const LEAN_NET = 0.14;
/** The rod's turn once the cast has settled: raised, where idle it is 0. */
const CAST_SETTLED = -0.22;

export function createAngler(scene: Phaser.Scene, index: number, feet: Pt, hook: Pt): Angler {
  return new AnglerView(scene, Math.max(0, Math.min(3, Math.floor(index) || 0)), feet, hook);
}

class AnglerView implements Angler {
  readonly object: Phaser.GameObjects.Container;
  readonly line: Phaser.GameObjects.Container;
  tip: Pt = { x: 0, y: 0 };
  hand: Pt = { x: 0, y: 0 };
  private readonly d: Design;
  private readonly k: number;
  private readonly body: Art;
  private readonly free: Art;
  private readonly rodArm: Art;
  private readonly rod: Art;
  private readonly cord: Art;
  private readonly bubbleArt: Art;
  private readonly flip: Phaser.GameObjects.Container;
  private readonly group: Phaser.GameObjects.Container;
  private readonly bubble: Phaser.GameObjects.Container;
  private state: AnglerState = { pose: 'idle', look: 0, avoid: null };
  /** The bubble's tail tip in figure units, and the sideways lean of its body (`drawBubble`). */
  private bubbleAt = { x: 0, y: 0, dx: 0 };
  private bubbleQ: Phaser.GameObjects.Text;
  /** When the cast began, in the scene's time; undefined until the next tick, -Infinity for a cast shown at its end. */
  private castAt: number | undefined = undefined;
  private destroyed = false;

  private hook: Pt;
  private last = { t: 0, motion: false, p: 1 };

  constructor(private readonly scene: Phaser.Scene, private readonly index: number, private readonly feet: Pt, hook: Pt) {
    this.hook = { ...hook };
    this.d = DESIGNS[index];
    this.k = this.d.scale;
    this.body = new Art(scene);
    this.free = new Art(scene);
    this.rodArm = new Art(scene);
    this.rod = new Art(scene);
    this.cord = new Art(scene);
    this.bubbleArt = new Art(scene);
    this.group = scene.make.container({}, false).add([this.rodArm.node, this.rod.node]);
    this.flip = scene.make.container({}, false).add([this.body.node, this.free.node, this.group]);
    this.bubbleQ = safeText(scene, { text: '?', style: { fontFamily: C.ui.font.stack, fontSize: '40px', fontStyle: 'bold', color: C.fish.nameInk, resolution: stageScale(scene) } }).setOrigin(0.5, 0.5).setPosition(0, -BUBBLE.gap - BUBBLE.h / 2);
    this.bubble = scene.make.container({}, false).add([this.bubbleArt.node, this.bubbleQ]);
    this.object = scene.make.container({ x: feet.x, y: feet.y }, false).add([this.flip, this.bubble]).setScale(this.k).setDepth(LAYER.angler);
    this.line = scene.make.container({}, false).add([this.cord.node]).setDepth(LAYER.line);
    this.rod.show('angler-rod', drawRod);
    this.rod.node.setRotation(-ROD_UP);
    this.cord.show('angler-line', g => {
      const ink = new Ink(g);
      ink.segment({ x: 0, y: 0 }, { x: 0, y: 64 }, 5.5, C.fish.ink);
      ink.segment({ x: 0, y: 0 }, { x: 0, y: 64 }, 2.5, 0xf6f1e3);
      return ink.box;
    });
    this.apply();
    this.layout(0, false, 1);
  }

  setState(state: Partial<AnglerState>): void {
    if (this.destroyed) return;
    const was = this.state.pose;
    this.state = { ...this.state, ...state };
    if (this.state.pose === 'cast' && was !== 'cast') this.castAt = undefined;
    this.apply();
    this.layout(0, false, 1);
  }

  setHook(point: Pt): void {
    if (this.destroyed) return;
    this.hook = { ...point };
    this.layout(this.last.t, this.last.motion, this.last.p);
  }

  tick(timeMs: number, motion: boolean): void {
    if (this.destroyed) return;
    let p = 1;
    if (this.state.pose === 'cast') {
      if (this.castAt === undefined) this.castAt = motion ? timeMs : -Infinity;
      p = clamp01((timeMs - this.castAt) / CAST_MS);
    }
    this.last = { t: timeMs, motion, p };
    this.layout(timeMs, motion, p);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.object.destroy();
    this.line.destroy();
  }

  private apply(): void {
    const { pose, look } = this.state;
    const d = this.d;
    const side = look !== 0;
    this.body.show(`angler:${this.index}:${side ? 1 : 0}`, g => drawFigure(g, d, side ? 1 : 0));
    this.flip.scaleX = look < 0 ? -1 : 1;
    const sh = shoulders(d, side);
    const freeKind: ArmKind = pose === 'asking' ? 'up' : pose === 'net' ? 'throwFree' : 'down';
    this.free.show(`angler-arm:${this.index}:${freeKind}`, g => drawArm(g, d, freeKind));
    this.free.node.setPosition(sh.free.x, sh.free.y);
    const kind = pose === 'net' ? 'throw' : 'hold';
    this.rodArm.show(`angler-arm:${this.index}:${kind}`, g => drawArm(g, d, kind));
    this.group.setPosition(sh.rod.x, sh.rod.y);
    this.rod.node.setPosition(HAND.x, HAND.y);
    this.rod.node.setVisible(pose !== 'net');
    this.bubble.setVisible(pose === 'asking');
    this.placeBubble();
  }

  /**
   * The bubble beside the head on the free side; or, when the box to avoid is in its way, as far
   * along that side as it takes to clear it, or above it if that side runs off the stage.
   */
  private placeBubble(): void {
    const { look, avoid } = this.state;
    const dir = look < 0 ? 1 : -1;
    const k = this.k;
    const tip = { x: 50 * dir, y: this.bubbleY() };
    let dx = 0;
    if (avoid) {
      const M = 8;
      const half = (BUBBLE.w / 2) * k;
      const x = this.feet.x + tip.x * k;
      const top = this.feet.y + (tip.y - BUBBLE.gap - BUBBLE.h) * k;
      const bottom = this.feet.y + (tip.y - BUBBLE.gap) * k;
      const apart = avoid.top >= bottom + M || avoid.bottom <= top - M || avoid.left >= x + half + M || avoid.right <= x - half - M;
      if (!apart) {
        const need = dir < 0 ? x - (avoid.left - M - half) : avoid.right + M + half - x;
        const edge = dir < 0 ? avoid.left - M - 2 * half : avoid.right + M + 2 * half;
        if (edge >= 0 && edge <= C.ui.stage.w) dx = dir * Math.ceil(need / k / 4) * 4;
        else tip.y = (avoid.top - M - this.feet.y) / k + BUBBLE.gap; // no room at the side: above the box
      }
    }
    this.bubbleAt = { x: tip.x, y: tip.y, dx };
    this.bubbleArt.show(`angler-bubble:${dx}`, g => drawBubble(g, dx));
    this.bubbleQ.setX(dx);
    this.bubble.setPosition(tip.x, tip.y);
  }

  /** The speech bubble's tail tip: beside the head, so it stays inside the figure's own row. */
  private bubbleY(): number {
    return -(this.d.legLen + this.d.torsoH) - this.d.headR + 5;
  }

  /** Places the moving parts for time `t` and a cast `p` of the way (1 when not casting). */
  private layout(t: number, motion: boolean, p: number): void {
    const { pose, look } = this.state;
    const d = this.d;
    const sh = shoulders(d, look !== 0);
    let turn = motion ? Math.sin(t / 700 + this.index * 1.7) * 0.03 : 0;
    let out = REST_LINE;
    let lean = 0;
    if (pose === 'cast') {
      turn = p < 0.3 ? lerp(0, -0.8, easeOut(p / 0.3)) : p < 0.55 ? lerp(-0.8, 0.3, (p - 0.3) / 0.25) : lerp(0.3, CAST_SETTLED, (p - 0.55) / 0.45);
      out = p < 0.45 ? REST_LINE : lerp(REST_LINE, 1, easeOut((p - 0.45) / 0.55));
      lean = LEAN_CAST * easeOut(clamp01(p / 0.3));
    }
    if (pose === 'net') { turn = 0; lean = LEAN_NET; }
    this.flip.rotation = lean;
    this.group.rotation = turn;
    if (pose === 'asking' && motion) this.free.node.rotation = Math.sin(t / 150) * 0.3;
    else this.free.node.rotation = 0;
    if (pose === 'asking') this.bubble.y = this.bubbleAt.y + (motion ? Math.sin(t / 260) * 3 : 0);
    // a point of the figure, in the scene: mirrored to its side, leaned about the feet, scaled
    const sx = look < 0 ? -1 : 1;
    const world = (q: Pt): Pt => {
      const x = sx * q.x;
      return { x: this.feet.x + (x * Math.cos(lean) - q.y * Math.sin(lean)) * this.k, y: this.feet.y + (x * Math.sin(lean) + q.y * Math.cos(lean)) * this.k };
    };
    // the rod tip and the line
    const a = -ROD_UP;
    const rodTip = { x: HAND.x + Math.cos(a) * ROD_LEN - Math.sin(a) * 14, y: HAND.y + Math.sin(a) * ROD_LEN + Math.cos(a) * 14 };
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    this.tip = world({ x: sh.rod.x + rodTip.x * c - rodTip.y * s, y: sh.rod.y + rodTip.x * s + rodTip.y * c });
    this.hand = world({ x: sh.rod.x + THROW.x, y: sh.rod.y + THROW.y });
    const target = { x: this.hook.x, y: this.hook.y - HOOK_EYE };
    const end = { x: this.tip.x + (target.x - this.tip.x) * out, y: this.tip.y + (target.y - this.tip.y) * out };
    const dx = end.x - this.tip.x;
    const dy = end.y - this.tip.y;
    const len = Math.hypot(dx, dy);
    this.line.setPosition(this.tip.x, this.tip.y);
    this.cord.node.setRotation(Math.atan2(-dx, dy)).setScale(this.cord.unit, (this.cord.unit * Math.max(len, 0.01)) / 64);
    this.cord.node.setVisible(pose !== 'net' && len > 0.5);
  }
}
