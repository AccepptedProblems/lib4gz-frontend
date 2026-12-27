import Phaser from 'phaser';
import { C } from '../engine/constants';
import { mulberry32 } from '../engine/seed';
import { paintTexture } from '../look/canvas';
import { boltImage, cumulus } from '../look/scenery';

const UI = C.ui;
const SW = UI.stage.w;
const SH = UI.stage.h;
const SK = UI.road.skyline;
const KEY = 'skyline';
/** The strip is half a turn long and repeats, so its texture stays under 4096 px on a dense screen. */
const REPEATS = 2;

/** The camera's focal length in stage px: how far a point at the screen centre moves per radian of yaw. */
function focal(): number {
  return SH / 2 / Math.tan((C.camera.fovDeg * Math.PI) / 360);
}

/** The horizon row on the stage at the camera's pitch, the formula the mode 7 spec checks. */
export function horizonRow(): number {
  const pitch = (C.camera.pitchDeg * Math.PI) / 180;
  return SH / 2 - Math.tan(pitch) * focal();
}

/**
 * The clouds standing on the horizon and the storm's bolts among them. The clouds are one strip
 * drawn once and laid end to end; `setYaw` slides it and the bolts with the camera, a turn to the
 * right (yaw up) to the left. `setWeather` tints the clouds and brings the bolts out.
 */
export class Skyline {
  private readonly strips: Phaser.GameObjects.Image[];
  private readonly bolts: { image: Phaser.GameObjects.Image; at: number }[];
  private readonly stripW: number;
  private readonly foot = horizonRow() + 6;

  constructor(scene: Phaser.Scene, depth: number) {
    this.stripW = Math.round((2 * Math.PI * focal()) / REPEATS);
    const ratio = Math.min(2, scene.scale.gameSize.width / SW);
    if (!scene.textures.exists(KEY)) drawClouds(scene, this.stripW, ratio);
    const rand = mulberry32(SK.seed);
    this.bolts = Array.from({ length: SK.bolts }, (_, i) => ({
      image: boltImage(scene, 0, this.foot - 118 - rand() * 14, 118).setDepth(depth).setAlpha(0),
      at: ((i + 0.3 + 0.4 * rand()) / SK.bolts) * REPEATS * this.stripW,
    }));
    this.strips = Array.from({ length: Math.ceil(SW / this.stripW) + 1 }, () =>
      scene.add.image(0, this.foot, KEY).setOrigin(0, 1).setScale(1 / ratio).setDepth(depth + 0.01));
    this.setYaw(0);
  }

  setYaw(yaw: number): void {
    const px = Math.round(yaw * focal());
    const turn = this.stripW * REPEATS;
    const offset = ((px % this.stripW) + this.stripW) % this.stripW;
    this.strips.forEach((strip, i) => strip.setX(i * this.stripW - offset));
    for (const { image, at } of this.bolts) image.setX(((((at - px) % turn) + turn) % turn) - 100);
  }

  setWeather(cloud: number, bolts: number): void {
    for (const strip of this.strips) strip.setTint(cloud);
    for (const { image } of this.bolts) image.setAlpha(bolts);
  }

  destroy(): void {
    for (const strip of this.strips) strip.destroy();
    for (const { image } of this.bolts) image.destroy();
  }
}

/** Heaps of cloud of two sizes, the ones over a seam drawn at both ends, their feet lost in a flat edge at the horizon. */
function drawClouds(scene: Phaser.Scene, width: number, ratio: number): void {
  const made = paintTexture(scene.textures, KEY, Math.round(width * ratio), Math.round(SK.h * ratio), (ctx) => {
    ctx.scale(ratio, ratio);
    paintClouds(ctx, width);
  });
  if (!made) throw new Error('could not create the skyline texture');
}

function paintClouds(ctx: CanvasRenderingContext2D, width: number): void {
  const foot = SK.h - 10;
  const heap = (seed: number, x: number, w: number, h: number, count: number): void => {
    for (const shift of [-width, 0, width]) cumulus(ctx, mulberry32(seed), x + shift, foot, w, h, '#FFFFFF', count, 3);
  };
  const rand = mulberry32(SK.seed);
  const large = 4;
  for (let i = 0; i < large; i++) heap(SK.seed + i, ((i + 0.2 + 0.5 * rand()) / large) * width, 250 + rand() * 90, 62 + rand() * 34, 30);
  const small = 9;
  for (let i = 0; i < small; i++) heap(SK.seed + 50 + i, ((i + rand() * 0.4) / small) * width, (width / small) * 1.5, 18, 12);
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  for (let i = 0; i * 22 < width; i++) {
    const r = 11 + 5 * rand();
    ctx.moveTo(i * 22 + r, foot);
    ctx.arc(i * 22, foot, r, 0, 2 * Math.PI);
  }
  ctx.fill();
  ctx.fillRect(0, foot, width, SK.h - foot);
}
