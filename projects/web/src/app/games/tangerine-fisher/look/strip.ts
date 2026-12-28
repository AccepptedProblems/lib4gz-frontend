import Phaser from 'phaser';
import { Column } from './swim-wave';

const COLUMNS = 16;
const column: Column = { x: 0, y: 0 };
let scratch: CanvasRenderingContext2D | null = null;

/**
 * A baked drawing on a mesh: a row of upright columns, each moved by itself, in the drawing's own units. Phaser's Rope
 * draws it with WebGL. A Rope draws nothing on a plain canvas, so there each piece between two columns is drawn as a
 * slanted slice of the picture.
 */
export class Strip extends Phaser.GameObjects.Rope {
  private left = 0;
  private top = 0;
  private wide = 0;
  private high = 0;

  constructor(scene: Phaser.Scene) {
    super(scene, 0, 0, '__DEFAULT', undefined, COLUMNS, true);
    this.setTintFill(false);
  }

  /** Not an animated sprite: nothing to do each frame. */
  override addedToScene(): void { /* empty */ }
  override removedFromScene(): void { /* empty */ }

  /** Shows a texture whose top left corner is `left, top` and whose pixels are `unit` across, lying flat. */
  wear(key: string, left: number, top: number, unit: number): void {
    this.setTexture(key);
    this.updateUVs();
    this.left = left;
    this.top = top;
    this.wide = this.frame.width * unit;
    this.high = this.frame.height * unit;
    this.bend((x, out) => { out.x = x; out.y = 0; });
  }

  /** Places every column; `at` gets its x in the drawing and `dx`, how far the drawing sits from the fish's middle. */
  bend(at: (x: number, out: Column) => void, dx = 0): void {
    const v = this.vertices;
    const bottom = this.top + this.high;
    for (let i = 0; i < COLUMNS; i++) {
      at(dx + this.left + (this.wide * i) / (COLUMNS - 1), column);
      v[i * 4] = v[i * 4 + 2] = column.x;
      v[i * 4 + 1] = column.y + this.top;
      v[i * 4 + 3] = column.y + bottom;
    }
    this.dirty = false; // the Rope would work out its own
  }

  renderCanvas(renderer: Phaser.Renderer.Canvas.CanvasRenderer, _src: this, camera: Phaser.Cameras.Scene2D.Camera, parent: Phaser.GameObjects.Components.TransformMatrix): void {
    camera.addToRenderList(this);
    const ctx = renderer.currentContext;
    if (!Phaser.Renderer.Canvas.SetTransform(renderer, ctx, this, camera, parent)) return;
    if (ctx.globalAlpha === 1) this.paint(ctx);
    else this.paintPale(ctx);
    ctx.restore();
  }

  private paint(ctx: CanvasRenderingContext2D): void {
    const { width: w, height: h } = this.frame;
    const image = this.frame.source.image as HTMLCanvasElement;
    const step = w / (COLUMNS - 1);
    const v = this.vertices;
    for (let i = 0; i < COLUMNS - 1; i++) {
      const x = v[i * 4];
      const y = v[i * 4 + 1];
      const over = i < COLUMNS - 2 ? 1 : 0; // one pixel under the next piece, so no seam shows
      ctx.save();
      ctx.transform((v[i * 4 + 4] - x) / step, (v[i * 4 + 5] - y) / step, 0, (v[i * 4 + 3] - y) / h, x, y);
      ctx.drawImage(image, i * step, 0, step + over, h, 0, 0, step + over, h);
      ctx.restore();
    }
  }

  /** See-through, the pieces' overlaps would show as stripes: they are put together solid on a canvas of their own first. */
  private paintPale(ctx: CanvasRenderingContext2D): void {
    const m = ctx.getTransform();
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < this.vertices.length; i += 2) {
      const [x, y] = [this.vertices[i], this.vertices[i + 1]];
      xs.push(m.a * x + m.c * y + m.e);
      ys.push(m.b * x + m.d * y + m.f);
    }
    const left = Math.max(0, Math.floor(Math.min(...xs)));
    const top = Math.max(0, Math.floor(Math.min(...ys)));
    const w = Math.min(ctx.canvas.width, Math.ceil(Math.max(...xs))) - left;
    const h = Math.min(ctx.canvas.height, Math.ceil(Math.max(...ys))) - top;
    if (w <= 0 || h <= 0) return;
    scratch ??= document.createElement('canvas').getContext('2d')!;
    // a new size clears it and its transform
    scratch.canvas.width = w;
    scratch.canvas.height = h;
    scratch.setTransform(m.a, m.b, m.c, m.d, m.e - left, m.f - top);
    this.paint(scratch);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(scratch.canvas, left, top);
  }

  getBounds(out: Phaser.Geom.Rectangle = new Phaser.Geom.Rectangle()): Phaser.Geom.Rectangle {
    const m = this.getWorldTransformMatrix();
    const v = this.vertices;
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < v.length; i += 2) {
      const x = m.getX(v[i], v[i + 1]);
      const y = m.getY(v[i], v[i + 1]);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    return out.setTo(left, top, right - left, bottom - top);
  }
}
