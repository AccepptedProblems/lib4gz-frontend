import Phaser from 'phaser';
import { stageScale } from '../scenes/stage';
import { Art, faceArt, flameArt, kartArt, rearArt, SIDE_BOX, REAR_BOX, sideArt } from './cast/art';
import { paintTexture } from './canvas';
import { Character, Kart } from './catalogue';

interface Shelf {
  loading: Map<string, Promise<boolean>>;
  /** How many images show each loaded picture now, least recently shown first. */
  uses: Map<string, number>;
}

const shelves = new WeakMap<Phaser.Textures.TextureManager, Shelf>();
/** Pictures nobody shows stay loaded up to this many px in all, so going back to a screen is instant without keeping all 240 pairs of driver and kart. */
const KEEP_PX = 12e6;

/** A drawing by name, so equal names are one texture per size. */
export interface Drawing {
  name: string;
  make: () => Art;
}

export const drawings = {
  side: (c: Character, k: Kart): Drawing => ({ name: `side-${c.id}-${k.id}`, make: () => sideArt(c.cast, k.paint) }),
  rear: (c: Character, k: Kart): Drawing => ({ name: `rear-${c.id}-${k.id}`, make: () => rearArt(c.cast, k.paint) }),
  kart: (k: Kart): Drawing => ({ name: `kart-${k.id}`, make: () => kartArt(k.paint) }),
  face: (c: Character, small: boolean): Drawing => ({ name: `face-${c.id}-${small ? 's' : 'l'}`, make: () => faceArt(c.cast, small) }),
  flame: { name: 'flame', make: flameArt } satisfies Drawing,
};

function shelfOf(textures: Phaser.Textures.TextureManager): Shelf {
  let shelf = shelves.get(textures);
  if (!shelf) shelves.set(textures, shelf = { loading: new Map(), uses: new Map() });
  return shelf;
}

const sizeKey = (scene: Phaser.Scene, drawing: Drawing, w: number): string => `art-${drawing.name}@${Math.round(w * stageScale(scene))}`;

/** Draws `drawing` once as a texture `w` stage px wide. Resolves to whether its texture is there: false when the browser refused it or the game went away. */
export function loadDrawing(scene: Phaser.Scene, drawing: Drawing, w: number): Promise<boolean> {
  const textures = scene.textures;
  const shelf = shelfOf(textures);
  const key = sizeKey(scene, drawing, w);
  if (textures.exists(key)) return Promise.resolve(true);
  const pending = shelf.loading.get(key);
  if (pending) return pending;
  const art = drawing.make();
  const pw = Math.round(w * stageScale(scene));
  const ph = Math.round((pw * art.box[3]) / art.box[2]);
  const load = new Promise<boolean>((resolve) => {
    const img = new Image();
    img.onload = () => {
      shelf.loading.delete(key);
      if (!textures.game) { resolve(false); return; }
      const made = paintTexture(textures, key, pw, ph, (ctx) => ctx.drawImage(img, 0, 0, pw, ph));
      if (made) shelf.uses.set(key, 0);
      tidy(textures, shelf);
      resolve(made);
    };
    img.onerror = () => {
      shelf.loading.delete(key);
      resolve(false);
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(art.svg.replace(/width="[\d.]+" height="[\d.]+">/, `width="${pw}" height="${ph}">`))}`;
  });
  shelf.loading.set(key, load);
  return load;
}

function tidy(textures: Phaser.Textures.TextureManager, shelf: Shelf): void {
  const area = (key: string): number => {
    const source = textures.get(key).source[0];
    return source.width * source.height;
  };
  const newest = [...shelf.uses.keys()].pop();
  let total = [...shelf.uses.keys()].reduce((sum, key) => sum + area(key), 0);
  for (const [key, uses] of [...shelf.uses]) {
    if (total <= KEEP_PX) return;
    if (uses > 0 || key === newest) continue;
    total -= area(key);
    shelf.uses.delete(key);
    textures.remove(key);
  }
}

export interface Picture extends Phaser.GameObjects.Image {
  /** The drawing it shows, or will show once it is loaded. */
  readonly drawing: string;
  /** Shows `drawing` as soon as its texture is ready, the last one asked for winning; until then what it showed before stays. */
  put(drawing: Drawing): Picture;
}

/** An image `w` stage px wide that shows a drawing. Its scale is 1 stage px per px of `w`, so a caller sets its size by `setScale(ratio * base)`, `base` being `pictureScale`. */
export function picture(scene: Phaser.Scene, x: number, y: number, w: number, drawing?: Drawing): Picture {
  const shelf = shelfOf(scene.textures);
  const image = scene.add.image(x, y, '__DEFAULT') as Phaser.GameObjects.Image & { drawing: string; put(d: Drawing): Picture };
  let held: string | null = null;
  const hold = (key: string | null): void => {
    if (held !== null) shelf.uses.set(held, Math.max(0, (shelf.uses.get(held) ?? 1) - 1));
    held = key;
    if (key === null) return;
    const uses = shelf.uses.get(key) ?? 0;
    shelf.uses.delete(key);
    shelf.uses.set(key, uses + 1);
  };
  const base = pictureScale(scene);
  image.setScale(base);
  image.drawing = '';
  image.put = (next: Drawing): Picture => {
    image.drawing = next.name;
    const key = sizeKey(scene, next, w);
    const set = (): void => {
      if (!image.scene || image.drawing !== next.name || !scene.textures.exists(key)) return;
      const { originX, originY } = image;
      image.setTexture(key).setOrigin(originX, originY);
      hold(key);
    };
    if (scene.textures.exists(key)) set(); else void loadDrawing(scene, next, w).then(set);
    return image;
  };
  image.once(Phaser.GameObjects.Events.DESTROY, () => hold(null));
  return drawing ? image.put(drawing) : image;
}

/** The scale at which a picture's texture px and the screen's match. */
export function pictureScale(scene: Phaser.Scene): number {
  return 1 / stageScale(scene);
}

/** The racer from the side, the ground under the tyres at `y`, `kartW` stage px from exhaust to nose; `x` is the middle of the kart. */
export function sidePicture(scene: Phaser.Scene, x: number, y: number, kartW: number, character: Character, kart: Kart): Picture {
  return picture(scene, x, y, sideWidth(kartW), drawings.side(character, kart)).setOrigin(-SIDE_BOX[0] / SIDE_BOX[2], -SIDE_BOX[1] / SIDE_BOX[3]) as Picture;
}

const SIDE_KART = 590;
export const sideWidth = (kartW: number): number => (kartW * SIDE_BOX[2]) / SIDE_KART;

/** From behind, in the drawing's units: the tyres' outer edges, the head's middle, the whole racer's middle and the exhausts, all from the ground under the kart's centre. */
export const REAR = { tyres: 424, headY: -324, middleY: -250, exhaust: { x: 86, y: -54 }, box: REAR_BOX } as const;
export const rearWidth = (tyresW: number): number => (tyresW * REAR.box[2]) / REAR.tyres;
