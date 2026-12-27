import Phaser from 'phaser';
import { C } from '../engine/constants';
import { drawBottle, drawBubble, drawBurst, drawPop } from '../look/splash';
import { splashImage } from '../look/scenery';
import { DEPTH } from './depth';
import { label, plate } from './widgets';

type Pt = { x: number; y: number };

const UI = C.ui;
const T = C.splash;
const LOOK = UI.splash;
const SAY = LOOK.say;
const OFF = UI.stage.w + LOOK.w; // her middle once she is past the right edge
/** What she says as she throws the bottle; the game has no voice files. */
export const LINE = 'Nhớ uống nước nha!';

/** What she throws: the bubble on a wrong answer or a timeout, the bottle on a right one. */
export type Throw = 'bubble' | 'bottle';

/** Race ms from the moment she throws, after the verdict, to the throw leaving her and to its landing. */
const AT: Record<Throw, { fire: number; hit: number }> = {
  bubble: { fire: T.aimMs, hit: T.aimMs + T.flightMs },
  bottle: { fire: T.windUpMs, hit: T.windUpMs + T.throwMs },
};

/** What a throw calls back, once each, on race time. */
export interface SplashHooks {
  /** She throws. */
  fire(): void;
  /** It lands on the kart. */
  hit(): void;
}

interface Run {
  startMs: number;
  /** Set by the verdict: what she throws, from when, and what it calls. Null while the verdict is out. */
  throw: { kind: Throw; atMs: number; on: SplashHooks } | null;
  /** Set by a void verdict: she leaves from here with nothing thrown. */
  leaveMs: number | null;
  her: Phaser.GameObjects.Image;
  shot: Phaser.GameObjects.Graphics;
  /** Her speech bubble, on a bottle throw. */
  say: Phaser.GameObjects.Container | null;
  /** Where the throw left her; null before. */
  from: Pt | null;
  hit: boolean;
}

/**
 * Splash's run, placed from race time every frame so it is the same on every machine. She
 * starts at the press: she slides in from the right edge and waits for the verdict. A right
 * one: she says her line and throws a bottle of water; a wrong one or a timeout: she blows a
 * bubble; either flies to the point the scene gives and lands there; and she slides out. A void
 * one: she slides out with nothing thrown. Her objects are destroyed when the run ends. One run
 * at a time. Nothing is tweened or timed, so a scene that shuts down mid-run leaves nothing
 * running. `calm` (reduced motion) shows her in place for the slides' time; the throw still flies.
 */
export class Splash {
  private run: Run | null = null;
  /** The last throw's landing, playing out over `popMs` at the point the scene gives, whatever run comes next. */
  private landing: { g: Phaser.GameObjects.Graphics; bubble: boolean; atMs: number } | null = null;

  constructor(private readonly scene: Phaser.Scene, private readonly calm: boolean) {}

  /** True while a run waits for its verdict: she has come, nothing is decided. */
  private get waiting(): boolean {
    return !!this.run && !this.run.throw && this.run.leaveMs === null;
  }

  /** Starts a run at race time `nowMs`, at the press. A run whose throw is short of its landing lands it at once, so every throw lands exactly once. */
  start(nowMs: number): void {
    if (this.run?.throw && !this.run.hit) this.land(this.run, nowMs);
    this.end();
    this.run = {
      startMs: nowMs, throw: null, leaveMs: null, from: null, hit: false, say: null,
      her: this.her('happy'),
      shot: this.scene.add.graphics().setDepth(DEPTH.splash).setVisible(false),
    };
  }

  private her(mood: 'happy' | 'oh'): Phaser.GameObjects.Image {
    return splashImage(this.scene, this.calm ? LOOK.x : OFF, LOOK.y, LOOK.w, mood).setDepth(DEPTH.splash);
  }

  /** The verdict at `nowMs` for the run `start` began at the press: she throws `kind` as soon as she has arrived. */
  decide(nowMs: number, kind: Throw, on: SplashHooks): void {
    const run = this.run;
    if (!run || !this.waiting) return;
    run.throw = { kind, atMs: Math.max(nowMs, run.startMs + T.slideInMs), on };
    if (kind === 'bottle') {
      run.say = this.speech();
      return;
    }
    run.her.destroy();
    run.her = this.her('oh');
  }

  /** A void verdict at `nowMs`: a waiting run slides out with nothing thrown. */
  leave(nowMs: number): void {
    if (this.waiting) this.run!.leaveMs = nowMs;
  }

  /** Per frame, at race time `nowMs` with the kart's screen point at `kart`: places her and the throw, fires the hooks when their time has come, and plays out the last landing there. */
  tick(nowMs: number, kart: Pt): void {
    this.tickRun(nowMs, kart);
    const landing = this.landing;
    if (!landing) return;
    const t = (nowMs - landing.atMs) / LOOK.popMs;
    if (t >= 1) {
      landing.g.destroy();
      this.landing = null;
      return;
    }
    const g = landing.g.clear().setPosition(kart.x, kart.y);
    if (landing.bubble) drawBurst(g, 0, 0, 1.6 * LOOK.bubbleR, t);
    else drawPop(g, 0, 0, 1.2 * LOOK.bubbleR, t);
  }

  /** The throw of `run` lands at `nowMs`: its hook fires and its landing starts, in a Graphics of its own that outlives the run. */
  private land(run: Run, nowMs: number): void {
    run.hit = true;
    this.landing?.g.destroy();
    this.landing = { g: this.scene.add.graphics().setDepth(DEPTH.splash), bubble: run.throw!.kind === 'bubble', atMs: nowMs };
    run.throw!.on.hit();
  }

  private tickRun(nowMs: number, kart: Pt): void {
    const run = this.run;
    if (!run) return;
    const arrived = (atMs: number): number =>
      this.calm || atMs - run.startMs >= T.slideInMs ? LOOK.x : OFF + (LOOK.x - OFF) * Phaser.Math.Easing.Cubic.Out((atMs - run.startMs) / T.slideInMs);
    const leaving = (from: number, sinceMs: number): number => (this.calm ? LOOK.x : from + (OFF - from) * ((sinceMs / T.slideOutMs) ** 3));

    if (run.leaveMs !== null) {
      const out = nowMs - run.leaveMs;
      if (out >= T.slideOutMs) this.end(); else run.her.setX(leaving(arrived(run.leaveMs), out));
      return;
    }
    const bob = this.calm ? 0 : 3 * Math.sin(nowMs / 160);
    if (!run.throw) {
      run.her.setPosition(arrived(nowMs), LOOK.y + bob);
      return;
    }

    const { kind, atMs, on } = run.throw;
    const fireMs = atMs + AT[kind].fire;
    const hitMs = atMs + AT[kind].hit;
    const bubble = kind === 'bubble';
    if (!run.from && nowMs >= fireMs) {
      run.from = { x: run.her.x - LOOK.w * 0.4, y: LOOK.y };
      if (bubble) drawBubble(run.shot, 0, 0, LOOK.bubbleR); else drawBottle(run.shot, 0, 0, LOOK.bottleH);
      on.fire();
    }
    if (!run.hit && nowMs >= hitMs) this.land(run, nowMs);
    if (nowMs >= hitMs + T.slideOutMs) {
      this.end();
      return;
    }
    // She leans back for the throw, then forward with it.
    const lean = nowMs < fireMs ? 0.14 * Phaser.Math.Clamp((nowMs - atMs) / AT[kind].fire, 0, 1) : -0.14 * Math.max(0, 1 - (nowMs - fireMs) / 200);
    const x = nowMs > hitMs ? leaving(LOOK.x, nowMs - hitMs) : arrived(nowMs);
    run.her.setPosition(x, LOOK.y + bob).setRotation(lean);
    run.say?.setX(x);

    // The bubble swells as it leaves her, the bottle tumbles in a higher lob; either arcs to wherever the kart is now.
    const flying = !!run.from && !run.hit;
    run.shot.setVisible(flying);
    if (!flying) return;
    const f = (nowMs - fireMs) / (hitMs - fireMs);
    const from = run.from!;
    run.shot.setScale(bubble ? 0.5 + f : 1).setRotation(bubble ? 0 : -2 * Math.PI * f)
      .setPosition(from.x + (kart.x - from.x) * f, from.y + (kart.y - from.y) * f - (bubble ? LOOK.arc : LOOK.lob) * Math.sin(Math.PI * f));
  }

  /** Her speech bubble under her, its tail pointing up to her; it stays on the stage while she is in place. */
  private speech(): Phaser.GameObjects.Container {
    const text = label(this.scene, 0, SAY.y - LOOK.y, LINE, { size: SAY.size });
    const w = text.width + 2 * SAY.padX;
    const dx = Math.min(0, UI.stage.w - UI.pad / 2 - w / 2 - LOOK.x);
    const top = SAY.y - LOOK.y - SAY.h / 2;
    const g = plate(this.scene.add.graphics(), dx - w / 2, top, w, SAY.h, { r: SAY.h / 2, lip: 3 });
    g.fillStyle(UI.colors.line, 1).fillTriangle(-9, top + 3, 13, top + 3, -2, top - 17);
    g.fillStyle(UI.colors.white, 1).fillTriangle(-5, top + 4, 9, top + 4, -1, top - 9);
    text.setX(dx).setY(SAY.y - LOOK.y - 1.5);
    return this.scene.add.container(this.calm ? LOOK.x : OFF, LOOK.y, [g, text]).setDepth(DEPTH.splash);
  }

  private end(): void {
    this.run?.her.destroy();
    this.run?.shot.destroy();
    this.run?.say?.destroy();
    this.run = null;
  }
}
