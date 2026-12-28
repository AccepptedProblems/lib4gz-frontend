import Phaser from 'phaser';
import { C } from '../engine/constants';
import { RaceBox } from '../engine/race';
import { paintTexture } from '../look/canvas';
import { balloon } from '../look/scenery';
import { Mode7View } from './mode7';

const LOOK = C.ui.road.balloon;
const KEY = 'question-balloon';
const TEX = 256; // a power of two, so a far balloon minifies from mipmaps
const HOVER = 0.35; // world units from the road to the basket

/** The question boxes as balloons over their lanes, each with its shadow on the road; one just hit is faint until it counts again. */
export class Balloons {
  private readonly items: { image: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Ellipse }[];

  constructor(scene: Phaser.Scene, private readonly boxes: RaceBox[], private readonly depth: number, private readonly calm: boolean) {
    if (!scene.textures.exists(KEY) && !paintTexture(scene.textures, KEY, TEX, TEX, (ctx) => balloon(ctx, TEX / 2, 88, 80))) {
      throw new Error('could not create the balloon texture');
    }
    this.items = boxes.map(() => ({
      shadow: scene.add.ellipse(0, 0, 10, 10, C.ui.colors.line, 0.22).setVisible(false),
      image: scene.add.image(0, 0, KEY).setOrigin(0.5, 246 / TEX).setVisible(false),
    }));
  }

  /** Whether box `i` is on the stage now, and whether it can be hit. */
  shown(i: number): { visible: boolean; alpha: number; size: number } {
    const { image } = this.items[i];
    return { visible: image.visible, alpha: image.alpha, size: image.displayHeight };
  }

  update(view: Mode7View, nowMs: number, storm: boolean): void {
    this.boxes.forEach((box, i) => {
      const { image, shadow } = this.items[i];
      const p = view.project(box);
      const far = p ? (p.depth - C.camera.fogNear) / (C.camera.fogFar - C.camera.fogNear) : 1;
      const on = !!p && far < 1;
      image.setVisible(on);
      shadow.setVisible(on);
      if (!p || !on) return;
      const hit = box.hitAtMs !== null && nowMs - box.hitAtMs < C.world.boxCooldownS * 1000;
      const alpha = (hit ? 0.25 : 1) * Math.min(1, 1.6 * (1 - far));
      const size = LOOK.h * p.scale * (storm && !hit ? LOOK.storm : 1);
      const bob = this.calm ? 0 : 0.15 * Math.sin(nowMs / 420 + i * 1.7);
      const depth = this.depth + p.y / C.ui.stage.h;
      image.setPosition(p.x, p.y - (HOVER + bob) * p.scale).setDisplaySize(size, size).setAlpha(alpha).setDepth(depth);
      shadow.setPosition(p.x, p.y).setDisplaySize(1.8 * p.scale, 0.35 * p.scale).setAlpha(alpha).setDepth(depth - 0.001);
    });
  }
}
