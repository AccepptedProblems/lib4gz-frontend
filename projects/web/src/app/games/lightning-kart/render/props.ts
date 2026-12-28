import Phaser from 'phaser';
import { C, cssHex } from '../engine/constants';
import { mulberry32 } from '../engine/seed';
import { paintTexture } from '../look/canvas';
import { cumulus } from '../look/scenery';
import { Vec } from '../track/geometry';
import { BuiltProp, BuiltTrack, PropKind } from '../track/track-def';
import { Mode7View } from './mode7';

const UI = C.ui;
const P = UI.road.props;
const SIZE = UI.props;
const SH = UI.stage.h;

const KEY: Record<PropKind, string> = { puff: 'prop-puff', cloud: 'prop-cloud', sign: 'prop-sign' };
/** Texture sizes in px, powers of two so Phaser generates mipmaps and a far prop minifies without speckle. */
const TEX: Record<PropKind, { w: number; h: number }> = { puff: { w: 512, h: 256 }, cloud: { w: 512, h: 256 }, sign: { w: 128, h: 256 } };
/** A cloud stands beyond its point, away from the road: how much of its width reaches back over it. */
const OVERLAP = 0.06;

/** Draws each kind once into a canvas texture; a second call finds them and does nothing. */
export function ensurePropTextures(scene: Phaser.Scene): void {
  const draw: Record<PropKind, (ctx: CanvasRenderingContext2D, w: number, h: number) => void> = {
    puff: (ctx, w, h) => cumulus(ctx, mulberry32(3), w / 2, h - 48, w * 0.84, h * 0.34, '#FFFFFF', 22, 3),
    cloud: (ctx, w, h) => cumulus(ctx, mulberry32(16), w / 2, h - 48, w * 0.84, h * 0.56, '#FFFFFF', 34, 4),
    sign: drawSign,
  };
  for (const kind of Object.keys(KEY) as PropKind[]) {
    if (scene.textures.exists(KEY[kind])) continue;
    const { w, h } = TEX[kind];
    if (!paintTexture(scene.textures, KEY[kind], w, h, (ctx) => draw[kind](ctx, w, h))) throw new Error(`could not create the ${kind} texture`);
  }
}

/** A yellow board on a post with a chevron pointing right; a sign right of the road is flipped. */
function drawSign(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = cssHex(P.edge);
  ctx.lineWidth = 8;
  const box = (x: number, y: number, bw: number, bh: number, r: number, fill: number): void => {
    ctx.fillStyle = cssHex(fill);
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, r);
    ctx.fill();
    ctx.stroke();
  };
  box(w / 2 - 9, 100, 18, h - 106, 4, P.post);
  box(8, 14, w - 16, 104, 22, P.board);
  ctx.strokeStyle = cssHex(P.chevron);
  ctx.lineCap = 'round';
  ctx.lineWidth = 16;
  for (const x of [38, 70]) {
    ctx.beginPath();
    ctx.moveTo(x, 40);
    ctx.lineTo(x + 24, 66);
    ctx.lineTo(x, 92);
    ctx.stroke();
  }
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

interface Placed {
  prop: BuiltProp;
  obj: Phaser.GameObjects.Image;
  /** Display scale per px of projected scale: the kind's height in world units over its texture height. */
  k: number;
}

/**
 * The roadside props of a built track as depth-scaled sprites, placed the way the Race scene
 * places its boxes: one image per prop with its foot at the projected ground point. `update`
 * projects only the props within `camera.fogFar + ui.props.reach` ahead of the eye along its
 * heading (the fog is measured along that axis too, so nothing still visible is ever cut),
 * fades them with the ground fog, and hides the rest. The engine knows nothing about them.
 */
export class Props {
  private readonly items: Placed[];
  private readonly reach: number;

  constructor(scene: Phaser.Scene, built: BuiltTrack, private readonly depthBase: number) {
    ensurePropTextures(scene);
    this.items = built.props.map((prop) => ({
      prop,
      obj: scene.add.image(0, 0, KEY[prop.kind]).setOrigin(prop.kind === 'sign' ? 0.5 : prop.offset > 0 ? OVERLAP : 1 - OVERLAP, 1).setDepth(depthBase).setVisible(false).setFlipX(prop.kind === 'sign' && prop.offset > 0),
      k: SIZE[prop.kind].h / TEX[prop.kind].h,
    }));
    this.reach = C.camera.fogFar + SIZE.reach;
  }

  /** Places the props within reach ahead of `eye` (the camera's ground point and heading) and hides the others. */
  update(view: Mode7View, eye: Vec & { yaw: number }): void {
    const cos = Math.cos(eye.yaw);
    const sin = Math.sin(eye.yaw);
    for (const { prop, obj, k } of this.items) {
      const along = (prop.x - eye.x) * cos + (prop.y - eye.y) * sin;
      const p = along >= -2 && along <= this.reach ? view.project(prop) : null;
      const alpha = p ? 1 - smoothstep(C.camera.fogNear, C.camera.fogFar, p.depth) : 0;
      if (!p || alpha <= 0.01) {
        obj.setVisible(false);
        continue;
      }
      obj.setVisible(true).setPosition(p.x, p.y).setScale(k * p.scale).setAlpha(alpha).setDepth(this.depthBase + p.y / SH);
    }
  }

  setWeather(cloud: number): void {
    for (const { obj } of this.items) obj.setTint(cloud);
  }

  /** How many props are placed right now; the performance note in the plan counts these. */
  get shown(): number {
    return this.items.reduce((n, i) => n + (i.obj.visible ? 1 : 0), 0);
  }

  destroy(): void {
    for (const item of this.items) item.obj.destroy();
  }
}
