import Phaser from 'phaser';
import { C } from '../constants';
import { Art, safeText } from './bake';
import { ArmKind, BUBBLE, drawArm, drawBody, drawBubble, drawHead, drawRod, Design, DESIGNS, FREE_PEG, HAND, HEAD_PEG, ROD, ROD_PEG, THROW } from './angler-draw';
import { Box, Ink, Pt, posed } from './ink';
import { HOOK_EYE, LAYER } from './layers';
import { stageScale } from './ui';

/**
 * The four anglers sitting on the pier, 0 grandfather, 1 grandmother, 2 grandson, 3 granddaughter (the
 * order of the server's `asker`): stiff pieces on pegs, moved like water puppets, their pose changing
 * `C.fish.posesPerSecond` times a second. A scene asks for one, tells it its state and ticks it; it never
 * draws. An image file can replace the drawings by keeping this interface.
 */

/** How long the cast takes, from the wind-up until the line has reached its hook. */
export const CAST_MS = 700;

export type AnglerPose =
  /** Sitting with the rod, the line short. */
  | 'idle'
  /** The one who asks the question: a raised, waving hand and a speech bubble with a question mark. */
  | 'asking'
  /** The line cast out to its hook: a wind-up and a flick when the pose is first set, then the line stays out. */
  | 'cast'
  /** The granddaughter's net cast: no rod, an arm thrown forward holding the rope (see `hand`). */
  | 'net';

export interface AnglerState {
  pose: AnglerPose;
  /** Which way the head faces: 0 the viewer, -1 the left, 1 the right: a turn to the asker. The body and the rod stay. */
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
  /** The body, the rod in its arm, the head and the free arm. Add it directly to the scene at `LAYER.angler`; its origin is the seat. */
  readonly object: Phaser.GameObjects.Container;
  /** The line from the rod tip to its hook. Add it directly to the scene at `LAYER.line`. Empty at pose `net`. */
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

/** How far left of its hook an angler sits, in scene units: the rod's tip then hangs over the hook. */
export function anglerOffset(index: number): number {
  return anglerDesign(index).scale * (ROD_PEG.x + HAND.x + ROD.x);
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));
const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);
const REST_LINE = 0.18;
/** The body's lean, in radians, toward the water: at the end of a cast, and throwing the net. */
const LEAN_CAST = 0.09;
const LEAN_NET = 0.14;
/** The rod's turn once the cast has settled: raised, where idle it is 0. */
const CAST_SETTLED = -0.12;
/** The tail tip of the asker's speech bubble, beyond the raised hand. */
const BUBBLE_TIP: Pt = { x: -58, y: -88 };

export function createAngler(scene: Phaser.Scene, index: number, seat: Pt, hook: Pt): Angler {
  return new AnglerView(scene, Math.max(0, Math.min(3, Math.floor(index) || 0)), seat, hook);
}

class AnglerView implements Angler {
  readonly object: Phaser.GameObjects.Container;
  readonly line: Phaser.GameObjects.Container;
  tip: Pt = { x: 0, y: 0 };
  hand: Pt = { x: 0, y: 0 };
  private readonly d: Design;
  private readonly k: number;
  private readonly body: Art;
  private readonly face: Art;
  private readonly free: Art;
  private readonly rodArm: Art;
  private readonly rod: Art;
  private readonly cord: Art;
  private readonly bubbleArt: Art;
  private readonly figure: Phaser.GameObjects.Container;
  private readonly head: Phaser.GameObjects.Container;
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

  constructor(private readonly scene: Phaser.Scene, private readonly index: number, private readonly seat: Pt, hook: Pt) {
    this.hook = { ...hook };
    this.d = DESIGNS[index];
    this.k = this.d.scale;
    this.body = new Art(scene);
    this.free = new Art(scene);
    this.rodArm = new Art(scene);
    this.rod = new Art(scene);
    this.cord = new Art(scene);
    this.bubbleArt = new Art(scene);
    this.face = new Art(scene);
    this.group = scene.make.container({ x: ROD_PEG.x, y: ROD_PEG.y }, false).add([this.rod.node, this.rodArm.node]);
    this.head = scene.make.container({ x: HEAD_PEG.x, y: HEAD_PEG.y }, false).add([this.face.node]);
    this.figure = scene.make.container({}, false).add([this.body.node, this.group, this.head, this.free.node]);
    this.bubbleQ = safeText(scene, { text: '?', style: { fontFamily: C.ui.font.stack, fontSize: '40px', color: C.printText.red, resolution: stageScale(scene) } }).setOrigin(0.5, 0.5).setPosition(0, -BUBBLE.gap - BUBBLE.h / 2);
    this.bubble = scene.make.container({}, false).add([this.bubbleArt.node, this.bubbleQ]);
    this.object = scene.make.container({ x: seat.x, y: seat.y }, false).add([this.figure, this.bubble]).setScale(this.k).setDepth(LAYER.angler);
    this.line = scene.make.container({}, false).add([this.cord.node]).setDepth(LAYER.line);
    this.rod.show('angler-rod', drawRod);
    this.rod.node.setPosition(HAND.x, HAND.y);
    this.free.node.setPosition(FREE_PEG.x, FREE_PEG.y);
    this.body.show(`angler:${index}`, g => drawBody(g, this.d));
    this.cord.show('angler-line', g => {
      const ink = new Ink(g);
      ink.segment({ x: 0, y: 0 }, { x: 0, y: 64 }, 2.6, C.print.ink);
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
      p = clamp01(posed(timeMs - this.castAt) / CAST_MS);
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
    const turned = look !== 0;
    this.face.show(`angler-head:${this.index}:${turned ? 1 : 0}`, g => drawHead(g, d, turned));
    this.head.scaleX = look < 0 ? -1 : 1;
    const freeKind: ArmKind = pose === 'asking' ? 'up' : pose === 'net' ? 'throwFree' : 'rest';
    this.free.show(`angler-arm:${this.index}:${freeKind}`, g => drawArm(g, d, freeKind));
    const kind = pose === 'net' ? 'throw' : 'hold';
    this.rodArm.show(`angler-arm:${this.index}:${kind}`, g => drawArm(g, d, kind));
    this.rod.node.setVisible(pose !== 'net');
    this.bubble.setVisible(pose === 'asking');
    this.placeBubble();
  }

  /**
   * The bubble beside the head, over the raised hand; or, when the box to avoid is in its way, as far
   * to the left as it takes to clear it, or above it if that runs off the stage.
   */
  private placeBubble(): void {
    const { avoid } = this.state;
    const k = this.k;
    const tip = { ...BUBBLE_TIP };
    let dx = 0;
    if (avoid) {
      const M = 8;
      const half = (BUBBLE.w / 2) * k;
      const x = this.seat.x + tip.x * k;
      const top = this.seat.y + (tip.y - BUBBLE.gap - BUBBLE.h) * k;
      const bottom = this.seat.y + (tip.y - BUBBLE.gap) * k;
      const apart = avoid.top >= bottom + M || avoid.bottom <= top - M || avoid.left >= x + half + M || avoid.right <= x - half - M;
      if (!apart) {
        const need = x - (avoid.left - M - half);
        if (avoid.left - M - 2 * half >= 0) dx = -Math.ceil(need / k / 4) * 4;
        else tip.y = (avoid.top - M - this.seat.y) / k + BUBBLE.gap; // no room at the side: above the box
      }
    }
    this.bubbleAt = { x: tip.x, y: tip.y, dx };
    this.bubbleArt.show(`angler-bubble:${dx}`, g => drawBubble(g, dx));
    this.bubbleQ.setX(dx);
    this.bubble.setPosition(tip.x, tip.y);
  }

  /** Places the moving parts for time `t` and a cast `p` of the way (1 when not casting). */
  private layout(t: number, motion: boolean, p: number): void {
    const { pose } = this.state;
    const at = posed(t) / 1000;
    let turn = 0;
    let out = REST_LINE;
    let lean = 0;
    if (pose === 'cast') {
      turn = p < 0.3 ? lerp(0, -0.55, easeOut(p / 0.3)) : p < 0.55 ? lerp(-0.55, 0.3, (p - 0.3) / 0.25) : lerp(0.3, CAST_SETTLED, (p - 0.55) / 0.45);
      out = p < 0.45 ? REST_LINE : lerp(REST_LINE, 1, easeOut((p - 0.45) / 0.55));
      lean = LEAN_CAST * easeOut(clamp01(p / 0.3));
    }
    if (pose === 'net') lean = LEAN_NET;
    // a rock from side to side in five steps, and the head a little against it
    const rock = motion ? Math.round(Math.sin(at * 1.6 + this.index * 1.7) * 2) * 0.017 : 0;
    lean += rock;
    this.figure.rotation = lean;
    this.head.rotation = -1.5 * rock;
    this.group.rotation = turn;
    this.free.node.rotation = pose === 'asking' && motion ? Math.sin(at * 6.7) * 0.3 : 0;
    if (pose === 'asking') this.bubble.y = this.bubbleAt.y + (motion ? Math.sin(at * 3.8) * 3 : 0);
    // a point of the figure, in the scene: leaned about the seat, scaled
    const world = (q: Pt): Pt => ({
      x: this.seat.x + (q.x * Math.cos(lean) - q.y * Math.sin(lean)) * this.k,
      y: this.seat.y + (q.x * Math.sin(lean) + q.y * Math.cos(lean)) * this.k,
    });
    const rodTip = { x: HAND.x + ROD.x, y: HAND.y + ROD.y };
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    this.tip = world({ x: ROD_PEG.x + rodTip.x * c - rodTip.y * s, y: ROD_PEG.y + rodTip.x * s + rodTip.y * c });
    this.hand = world({ x: ROD_PEG.x + THROW.x, y: ROD_PEG.y + THROW.y });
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
