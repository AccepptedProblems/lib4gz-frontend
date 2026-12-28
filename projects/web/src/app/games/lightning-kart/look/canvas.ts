import Phaser from 'phaser';

/** Paints a texture under `key` and uploads it once, painted. False when the browser refuses the canvas. */
export function paintTexture(textures: Phaser.Textures.TextureManager, key: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): boolean {
  const canvas = Phaser.Display.Canvas.CanvasPool.create(textures, w, h, Phaser.CANVAS, true);
  const ctx = canvas.getContext('2d', { willReadFrequently: true }); // as `CanvasTexture` asks for it
  if (!ctx) {
    Phaser.Display.Canvas.CanvasPool.remove(canvas);
    return false;
  }
  paint(ctx);
  const added = textures.addCanvas(key, canvas);
  if (added) dropPixels(added);
  return !!added;
}

/** Lets go of the copy of its pixels that a `CanvasTexture` keeps, as large as the texture itself. */
export function dropPixels(texture: Phaser.Textures.CanvasTexture): void {
  Object.assign(texture, { imageData: null, data: null, pixels: null, buffer: null });
}
