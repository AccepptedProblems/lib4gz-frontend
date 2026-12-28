import Phaser from 'phaser';
import { C } from '../engine/constants';
import { Character, Kart } from '../look/catalogue';
import { drawBubble } from '../look/splash';
import { drawings, loadDrawing, Picture, picture, pictureScale, REAR, rearWidth } from '../look/sprite';
import { projectToScreen } from '../render/mode7';
import { DEPTH } from './depth';

const UI = C.ui;
const HOLD = UI.splash.hold;
const FLAME = 1.15 * (104 / REAR.tyres); // the flame picture's width in kart widths, its box 104 of the rear drawing's units wide

/** How wide the player's kart stands on the stage, over its rear tyres. */
export function raceKartWidth(): number {
  const eye = { x: -C.camera.back, y: 0, yaw: 0, height: C.camera.height, pitch: (C.camera.pitchDeg * Math.PI) / 180, fovDeg: C.camera.fovDeg };
  return C.kart.width * UI.kart.behindScale * projectToScreen({ x: 0, y: 0 }, eye)!.scale;
}

/** Draws the racer from behind once, at the size the race shows it. */
export function loadRaceKart(scene: Phaser.Scene, character: Character, kart: Kart): Promise<unknown> {
  return Promise.all([loadDrawing(scene, drawings.rear(character, kart), rearWidth(raceKartWidth())), loadDrawing(scene, drawings.flame, raceKartWidth() * FLAME)]);
}

export interface KartPose {
  x: number;
  y: number;
  /** The width over the rear tyres, stage px. */
  s: number;
  tilt: number;
  /** The exhaust flames' length, 0 for none. */
  flame: number;
  /** How much of the bubble that holds the kart is there, 0 to 1. */
  held: number;
  nowMs: number;
}

/** The player's kart on the road from behind: its shadow, the exhaust flames, the racer, and the bubble that holds it after a wrong answer. */
export class RaceKart {
  private readonly box: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Container;
  private readonly racer: Picture;
  private readonly flames: Picture[];
  private readonly bubble: Phaser.GameObjects.Graphics;
  private readonly full = raceKartWidth();
  private readonly base: number;
  private pose: KartPose | null = null;

  constructor(scene: Phaser.Scene, character: Character, kart: Kart, private readonly calm: boolean) {
    this.base = pictureScale(scene);
    const s = this.full;
    const shadow = scene.add.graphics().fillStyle(UI.colors.line, UI.kart.shadowAlpha).fillEllipse(0, 0, s * 1.04, s * 0.13);
    this.racer = picture(scene, 0, 0, rearWidth(s), drawings.rear(character, kart)).setOrigin(-REAR.box[0] / REAR.box[2], -REAR.box[1] / REAR.box[3]) as Picture;
    this.flames = [-1, 1].map((side) => picture(scene, (side * REAR.exhaust.x * s) / REAR.tyres, (REAR.exhaust.y * s) / REAR.tyres, s * FLAME, drawings.flame).setOrigin(0.5, 40 / 156) as Picture);
    this.body = scene.add.container(0, 0, [this.racer, ...this.flames]);
    this.bubble = scene.add.graphics();
    this.box = scene.add.container(0, 0, [shadow, this.body, this.bubble]).setVisible(false);
  }

  get x(): number { return this.box.x; }
  get y(): number { return this.box.y; }
  get depth(): number { return this.box.depth; }

  hide(): void {
    this.pose = null;
    this.box.setVisible(false);
  }

  show(pose: KartPose): void {
    this.pose = pose;
    const { x, y, s, tilt, flame, held, nowMs } = pose;
    this.box.setVisible(true).setPosition(x, y).setScale(s / this.full).setDepth(DEPTH.world + 1 + y / UI.stage.h);
    const sway = held && !this.calm ? Math.sin(nowMs / 170) * 0.03 : 0;
    this.body.setRotation(tilt + held * (HOLD.tilt + sway));
    this.racer.setTint(held > 0.5 ? HOLD.tint : 0xffffff);
    const flicker = this.calm ? 1 : 1 - UI.fx.flame.flicker * (0.5 + 0.5 * Math.sin(nowMs / 23));
    for (const image of this.flames) image.setVisible(flame > 0 && !held).setScale(this.base * Math.min(1, flame + 0.25), this.base * flame * flicker);
    this.bubble.clear();
    if (held <= 0) return;
    const middle = this.middle();
    drawBubble(this.bubble, (middle.x - x) * (this.full / s), (middle.y - y) * (this.full / s), HOLD.r * this.full * (0.9 + 0.1 * held));
    this.bubble.setAlpha(held);
  }

  /** The racer's middle on the stage: what a throw flies to and the lightning plays round. */
  middle(): { x: number; y: number } {
    const { s, tilt } = this.pose ?? { s: this.full, tilt: 0 };
    const up = (-REAR.middleY * s) / REAR.tyres;
    return { x: this.box.x + up * Math.sin(tilt), y: this.box.y - up * Math.cos(tilt) };
  }
}
