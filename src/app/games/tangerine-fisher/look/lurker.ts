import Phaser from 'phaser';
import { C } from '../constants';
import { Art } from './bake';
import { Box, curl, Ink, pairs, POSE_MS, posed, Pt, round, spline } from './ink';
import { LAYER } from './layers';

/**
 * The black jellyfish that waits under an answer: its folk-mask eyes open wider and flames grow round them as the time
 * runs out. At the reveal it takes the players who did not answer: a scene gives each catch a `Tentacle`, from the
 * jellyfish to the fish and coiled round it, and a `Puff` of ink where it lets go. An image file can replace the drawings by
 * keeping these interfaces.
 */

const L = C.lurker;
const { ink: INK, paper: PAPER, red: RED, yellow: YELLOW } = C.print;
/** The hanging arms' wave, drawn in this many poses, each shown for two of the print's. */
const WAVES = 12;
/** The eyes are drawn for this many shares of the time gone, 0 to the last. */
const LOOKS = 5;

export interface Lurker {
  /** Add it directly to the scene; it sits at `LAYER.lurker`, behind every fish. Its origin is the bell's middle. */
  readonly object: Phaser.GameObjects.Container;
  /** Where its tentacles start, in the scene's coordinates, as of the last tick. */
  readonly root: Pt;
  /** 0 out of sight under the sea's floor, 1 at its place. */
  readonly up: number;
  /** Whether it waits at its place, or sinks out of sight. It takes `C.lurker.riseMs` or `sinkMs`. */
  setWaiting(waiting: boolean): void;
  /** How much of the time is gone, 0 to 1. */
  setRage(rage: number): void;
  /** Call every frame with the scene's time. With `motion` false it fades in place and nothing moves. */
  tick(timeMs: number, motion: boolean): void;
  destroy(): void;
}

export function drawBell(g: Phaser.GameObjects.Graphics): Box {
  const ink = new Ink(g);
  ink.print(pairs([[-80, 8], [-82, -28], [-58, -68], [0, -88], [58, -68], [82, -28], [80, 8], [40, 18], [0, 22], [-40, 18]]), INK, { lw: 4, off: 0 });
  for (const s of [-1, 1] as const) {
    for (const k of [0.3, 0.62, 0.92]) ink.cut(pairs([[s * 4, -82], [s * 62 * k, -56], [s * 80 * k, -8], [s * 80 * k, 14]]), 2, PAPER);
    ink.cut(curl(s * 24, -58, 11, 1.5, s > 0 ? 0 : Math.PI, s), 2.4, PAPER);
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * 23;
    const y = -Math.abs(i) * 1.5;
    ink.print(pairs([[x - 11, 9 + y], [x + 11, 9 + y], [x + 7, 22 + y], [x, 27 + y], [x - 7, 22 + y]]), i % 2 ? YELLOW : RED, { lw: 2.6, off: 1 });
  }
  ink.print(pairs([[-9, -66], [0, -78], [9, -66], [0, -58]]), RED, { lw: 1.6, off: 0 });
  return ink.box;
}

/** The seven arms that hang from the bell, at wave `pose` of `WAVES`. */
export function drawArms(g: Phaser.GameObjects.Graphics, pose: number): Box {
  const ink = new Ink(g);
  const t = (pose / WAVES) * Math.PI * 2;
  for (let i = 0; i < 7; i++) {
    const s = (i - 3) / 3;
    const long = 112 + ((i * 47) % 52);
    const arm = Array.from({ length: 6 }, (_, j) => {
      const u = j / 5;
      return { x: s * 56 + s * 14 * u + Math.sin(t - u * 4.2 + i) * 15 * u, y: 14 + long * u };
    });
    ink.cut(arm, 11, INK);
    const side = i % 2 ? 1 : -1;
    ink.cut(curl(arm[5].x + 6 * side, arm[5].y - 3, 9, 1.2, i % 2 ? Math.PI : 0, side), 4.6, INK);
    for (const p of arm.slice(1, 5)) ink.circle(p.x, p.y, 2.2, i % 2 ? PAPER : RED);
  }
  return ink.box;
}

/** The eyes on the bell when `rage` of the time is gone: narrow under a level brow, then wide, with flames. */
export function drawEyes(g: Phaser.GameObjects.Graphics, rage: number): Box {
  const ink = new Ink(g);
  const open = 0.62 + 0.5 * rage;
  for (const s of [-1, 1]) {
    const c = Math.cos(-0.24 * s);
    const n = Math.sin(-0.24 * s);
    const at = (x: number, y: number): Pt => ({ x: s * 30 + x * c - y * n, y: -26 + x * n + y * c });
    const oval = (x: number, rx: number, ry: number, fill: number): void => ink.poly(spline(round(0, 0, rx, ry), 4).map(p => at(x + p.x, p.y * open)), fill);
    if (rage > 0.35) {
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI * (0.12 + i * 0.152);
        const l = 21 + 8 * rage + (i % 2) * 5;
        ink.cut([at(Math.cos(a) * 17, Math.sin(a) * 12), at(Math.cos(a) * l, Math.sin(a) * l * 0.8)], 4.5, i % 2 ? YELLOW : RED);
      }
    }
    ink.cut([at(-s * 21, 4 - 13 * open), at(0, 3 - 15 * open), at(s * 21, 3 - 17 * open)], 6.5, RED);
    oval(0, 18, 11.5, PAPER);
    oval(0, 10.5, 10.5, RED);
    oval(-s, 4.4, 5.4, INK);
  }
  return ink.box;
}

/** `home` is the bell's middle at rest; `index` sets it off from its neighbours. */
export function createLurker(scene: Phaser.Scene, home: Pt, index = 0): Lurker {
  return new LurkerView(scene, home, index);
}

class LurkerView implements Lurker {
  readonly object: Phaser.GameObjects.Container;
  readonly root: Pt;
  up = 0;
  private readonly arms: Art;
  private readonly eyes: Art;
  private readonly head: Phaser.GameObjects.Container;
  private waiting = false;
  private look = -1;
  private wave = -1;
  private last: number | null = null;
  private destroyed = false;

  constructor(scene: Phaser.Scene, private readonly home: Pt, private readonly index: number) {
    this.root = { ...home };
    this.arms = new Art(scene);
    const bell = new Art(scene);
    this.eyes = new Art(scene);
    bell.show('lurker-bell', drawBell);
    this.head = scene.make.container({}, false).add([bell.node, this.eyes.node]);
    this.object = scene.make.container({ x: home.x, y: home.y }, false).add([this.arms.node, this.head]).setDepth(LAYER.lurker).setVisible(false);
    this.setRage(0);
    this.showWave(0);
  }

  setWaiting(waiting: boolean): void {
    this.waiting = waiting;
  }

  setRage(rage: number): void {
    const look = Math.round(Math.max(0, Math.min(1, rage)) * (LOOKS - 1));
    if (this.destroyed || look === this.look) return;
    this.look = look;
    this.eyes.show(`lurker-eyes:${look}`, g => drawEyes(g, look / (LOOKS - 1)));
  }

  private showWave(wave: number): void {
    if (wave === this.wave) return;
    this.wave = wave;
    this.arms.show(`lurker-arms:${wave}`, g => drawArms(g, wave), Infinity, true);
  }

  tick(timeMs: number, motion: boolean): void {
    if (this.destroyed) return;
    const dt = this.last === null ? 0 : Math.max(0, Math.min(100, timeMs - this.last));
    this.last = timeMs;
    this.up = this.waiting ? Math.min(1, this.up + dt / L.riseMs) : Math.max(0, this.up - dt / L.sinkMs);
    this.object.setVisible(this.up > 0);
    if (this.up === 0) return;
    const at = motion ? posed(timeMs) / 1000 : 0;
    const eased = this.up * this.up * (3 - 2 * this.up);
    this.root.y = this.home.y + (motion ? (1 - eased) * L.under + Math.sin(at * 0.9 + this.index) * 6 : 0);
    this.root.x = this.home.x + (motion ? Math.sin(at * 0.5 + this.index * 2) * 8 : 0);
    this.object.setPosition(this.root.x, this.root.y).setAlpha(motion ? 1 : eased);
    const pulse = motion ? Math.sin(at * 2.2 + this.index) * 0.5 + 0.5 : 0;
    this.head.setScale(1 - pulse * 0.06, 1 + pulse * 0.06);
    this.showWave(motion ? (Math.floor(timeMs / POSE_MS / 2) + this.index * 3) % WAVES : 0);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.object.destroy();
  }
}

export interface Tentacle {
  /** Add it directly to the scene at `LAYER.grip`, over the fish it takes, or `LAYER.ownGrip` for the player's own. */
  readonly object: Phaser.GameObjects.Container;
  /**
   * Runs it from `from` towards `to`, `reach` (0 to 1) of the way; at 1 it is coiled round what is there. `size` is the
   * catch's drawn size against a plain fish's.
   */
  place(from: Pt, to: Pt, reach: number, size: number): void;
  /** Call every frame before `place`. With `motion` false it does not wave. */
  tick(timeMs: number, motion: boolean): void;
  destroy(): void;
}

/** A tentacle is this many stiff pieces, each `LIMB` long before it is stretched to its share. */
const PIECES = 16;
const LIMB = 24;

function drawLimb(g: Phaser.GameObjects.Graphics): Box {
  const ink = new Ink(g);
  ink.poly(pairs([[-LIMB / 2 - 4, -5], [-LIMB / 2, -8], [LIMB / 2, -8], [LIMB / 2 + 4, -5], [LIMB / 2 + 4, 5], [LIMB / 2, 8], [-LIMB / 2, 8], [-LIMB / 2 - 4, 5]]), INK);
  ink.poly(pairs([[-LIMB / 2 + 2, -2.6], [LIMB / 2 - 2, -2.6], [LIMB / 2 - 2, 2.6], [-LIMB / 2 + 2, 2.6]]), RED);
  return ink.box;
}

/** Two turns of the tentacle round a catch of `size`. */
export function drawCoil(g: Phaser.GameObjects.Graphics, size: number): Box {
  const ink = new Ink(g);
  for (const d of [-20, 0]) {
    const turn = Array.from({ length: 7 }, (_, i) => {
      const a = -1.9 + i * 0.6;
      return { x: (d + Math.cos(a) * 9) * size, y: Math.sin(a) * 27 * size };
    });
    ink.cut(turn, 9, INK);
    ink.cut(turn, 3.4, RED);
  }
  return ink.box;
}

export function createTentacle(scene: Phaser.Scene): Tentacle {
  const pieces = Array.from({ length: PIECES }, () => {
    const a = new Art(scene);
    a.show('lurker-limb', drawLimb);
    return a;
  });
  const coil = new Art(scene);
  const object = scene.make.container({}, false).add([...pieces.map(a => a.node), coil.node]).setDepth(LAYER.grip);
  let at = 0;
  return {
    object,
    place(from: Pt, to: Pt, reach: number, size: number): void {
      const k = Math.max(0, Math.min(1, reach));
      object.setVisible(k > 0);
      const point = (u: number): Pt => {
        const belly = Math.sin(u * Math.PI);
        return { x: from.x + (to.x - from.x) * u + Math.sin(u * 6 - at * 5) * 14 * belly, y: from.y + (to.y - from.y) * u + belly * 36 };
      };
      let a = point(0);
      pieces.forEach((piece, i) => {
        const b = point((k * (i + 1)) / PIECES);
        const long = Math.hypot(b.x - a.x, b.y - a.y);
        piece.node.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2).setRotation(Math.atan2(b.y - a.y, b.x - a.x))
          .setScale(piece.unit * Math.max(0.2, long / LIMB), piece.unit * (1.05 - 0.35 * (i / PIECES)));
        a = b;
      });
      coil.setVisible(k === 1);
      if (k === 1) {
        const s = Math.round(size * 20) / 20;
        coil.show(`lurker-coil:${s}`, g => drawCoil(g, s));
        coil.node.setPosition(to.x, to.y);
      }
    },
    tick(timeMs: number, motion: boolean): void {
      at = motion ? posed(timeMs) / 1000 : 0;
    },
    destroy(): void {
      object.destroy();
    },
  };
}

export interface Puff {
  /** Add it directly to the scene; it sits at `LAYER.grip`. Its origin is the cloud's middle. */
  readonly object: Phaser.GameObjects.Container;
  /** 0 as the ink leaves, 1 when it is gone. With `motion` false it only fades. */
  play(progress: number, motion: boolean): void;
  destroy(): void;
}

function drawPuff(g: Phaser.GameObjects.Graphics): Box {
  const ink = new Ink(g);
  for (const [x, y, r] of [[0, 0, 34], [-34, 8, 22], [32, -10, 24], [10, 26, 20], [-14, -26, 20], [50, 16, 9], [-52, -14, 8]]) ink.print(round(x, y, r, r * 0.9, 9), INK, { lw: 0, off: 0 });
  for (const [x, y, r, a] of [[-6, -2, 17, 0], [30, -10, 11, 2], [-34, 8, 10, 4]]) ink.cut(curl(x, y, r, 1.5, a), 2.4, PAPER);
  return ink.box;
}

/** The ink a jellyfish leaves where it lets a catch of `size` go. */
export function createPuff(scene: Phaser.Scene, at: Pt, size: number): Puff {
  const art = new Art(scene);
  art.show('lurker-puff', drawPuff);
  const object = scene.make.container({ x: at.x, y: at.y }, false).add([art.node]).setDepth(LAYER.grip).setScale(size);
  return {
    object,
    play(progress: number, motion: boolean): void {
      const k = Math.max(0, Math.min(1, progress));
      const step = Math.floor(k * 8) / 8;
      object.setScale(size * (motion ? 0.6 + 0.7 * (1 - (1 - step) ** 2) : 1)).setAlpha(1 - k * k);
    },
    destroy(): void {
      object.destroy();
    },
  };
}
