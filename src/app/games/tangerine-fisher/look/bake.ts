import Phaser from 'phaser';
import { C } from '../constants';
import { Box } from './ink';
import { dropOpaqueCanvases } from './canvas-pool';
import { Strip } from './strip';
import { stageScale } from './ui';

/** Whether this game can bake a drawing into a texture: a headless game has no renderer. */
export function canBake(scene: Phaser.Scene): boolean {
  return scene.sys.game.config.renderType !== Phaser.HEADLESS;
}

/** The empty margin around a baked drawing, in stage units, for the edge's anti-aliasing. */
export const BAKE_MARGIN = 3;
const MARGIN = BAKE_MARGIN;

interface Baked {
  box: Box;
  /** The drawing-space origin of the texture, as a share of its size. */
  ax: number;
  ay: number;
  /** The texture's size against stage units. */
  scale: number;
  /** How many `Art`s show this texture; at zero it is removed. */
  uses: number;
  /** Never removed: `Art.keep`. */
  kept?: boolean;
}

/** Whole grapheme clusters where the browser can tell them, else code points: a cut never splits a character. */
export function characters(text: string): string[] {
  const Segmenter = (Intl as unknown as { Segmenter?: new () => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter;
  return Segmenter ? Array.from(new Segmenter().segment(text), p => p.segment) : Array.from(text);
}

/**
 * One layer of a drawing: a baked Image, or where nothing can be baked (a headless game) a
 * Graphics drawn each time it changes. Baking draws once into a texture keyed by what is drawn,
 * at the game's pixel ratio, so every object with the same key shares one texture and costs one
 * Image per frame, not a replay of its drawing commands. A texture is counted by the layers that
 * show it and removed, with its canvas, when the last lets go (another key, or the layer's node
 * destroyed).
 */
export class Art {
  readonly node: Phaser.GameObjects.Image | Phaser.GameObjects.Graphics | Strip;
  /** One drawing unit in node scale: a baked Image shows its texture at 1 / pixels per unit, a Graphics at 1. */
  unit = 1;
  private key = '';
  /** Keys kept baked after the layer shows another one, until `unhold`: a rainbow's turns. */
  private held = new Set<string>();

  /** With `mesh` the baked drawing lies on a `Strip`, for its owner to bend. */
  constructor(private readonly scene: Phaser.Scene, private readonly baked: boolean = canBake(scene), mesh = false) {
    this.node = !baked ? scene.make.graphics({}, false) : mesh ? new Strip(scene) : scene.make.image({ key: '__DEFAULT' }, false);
    this.node.once(Phaser.GameObjects.Events.DESTROY, () => this.release());
  }

  /**
   * Shows the drawing under `key`; returns what it covers, about its own origin. `px` caps the
   * pixels per stage unit of the bake (a mesh of thin lines needs fewer). With `hold` the texture
   * stays baked, after the layer shows another key, until `unhold` or the layer lets go: a layer
   * that turns through a few keys again and again bakes each once. A headless layer redraws.
   */
  show(key: string, draw: (g: Phaser.GameObjects.Graphics) => Box, px = Infinity, hold = false): Box {
    if (!this.baked) {
      const g = this.node as Phaser.GameObjects.Graphics;
      g.clear();
      return draw(g);
    }
    const meta = this.bake(key, draw, px);
    if (key !== this.key) {
      const old = this.key;
      if (!this.held.has(key)) meta.uses++;
      this.key = key;
      if (this.node instanceof Strip) this.node.wear(key, meta.box.left - MARGIN, meta.box.top - MARGIN, meta.scale);
      else (this.node as Phaser.GameObjects.Image).setTexture(key).setOrigin(meta.ax, meta.ay).setScale(meta.scale);
      if (old && !this.held.has(old)) this.drop(old);
    }
    if (hold) this.held.add(key); // the key's one use is already counted
    this.unit = meta.scale;
    return meta.box;
  }

  private bake(key: string, draw: (g: Phaser.GameObjects.Graphics) => Box, px: number): Baked {
    const textures = this.scene.textures;
    if (textures.exists(key)) return (textures.get(key).customData as { baked: Baked }).baked;
    const s = Math.min(stageScale(this.scene), C.fish.bakePx, px);
    const g = this.scene.make.graphics({}, false);
    const box = draw(g); // a first pass only measures
    g.clear();
    const w = Math.ceil((box.right - box.left + 2 * MARGIN) * s);
    const h = Math.ceil((box.bottom - box.top + 2 * MARGIN) * s);
    const ox = MARGIN - box.left;
    const oy = MARGIN - box.top;
    g.scaleCanvas(s, s).translateCanvas(ox, oy);
    draw(g);
    // Graphics strokes with the canvas's default miter joins, whose sharp tips reach up to five
    // line widths past the stroke's box. Drawing into our own canvas lets the joins be round, so
    // nothing reaches past half a line width and MARGIN holds. The canvas is made here, never taken
    // from Phaser's CanvasPool (`textures.createCanvas` does): a pooled canvas may be the opaque
    // one a game's own canvas once was, and a canvas keeps its first context for life.
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const texture = textures.addCanvas(key, canvas)!;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.lineJoin = 'round';
    g.generateTexture(key, w, h);
    g.destroy();
    const baked: Baked = { box, ax: (ox * s) / w, ay: (oy * s) / h, scale: 1 / s, uses: 0 };
    (texture.customData as { baked?: Baked }).baked = baked;
    return baked;
  }

  /** Keeps the texture shown now baked for the life of the game: for what every screen shows, such as the sea. */
  keep(): void {
    if (!this.baked || !this.key) return;
    const baked = (this.scene.textures.get(this.key).customData as { baked: Baked }).baked;
    if (baked.kept) return;
    baked.kept = true;
    baked.uses++;
  }

  /** Lets go of every held key but the one shown now. */
  unhold(): void {
    for (const key of this.held) if (key !== this.key) this.drop(key);
    this.held.clear();
  }

  /** Lets go of the texture shown and every held one; the layer's node is destroyed or hidden by its owner. */
  private release(): void {
    const keys = new Set(this.held);
    if (this.key) keys.add(this.key);
    this.held.clear();
    this.key = '';
    for (const key of keys) this.drop(key);
  }

  private drop(key: string): void {
    const textures = this.scene.textures;
    if (!textures?.exists(key)) return; // the game's texture manager is already gone
    const texture = textures.get(key);
    const baked = (texture.customData as { baked?: Baked }).baked;
    if (!baked || --baked.uses > 0) return;
    const canvas = texture.getSourceImage() as HTMLCanvasElement;
    textures.remove(key);
    canvas.width = 0; // gives the backing store back at once
    canvas.height = 0;
  }

  setVisible(visible: boolean): void {
    this.node.setVisible(visible);
  }

  /**
   * Hides the layer and lets go of its texture. The Image goes back to Phaser's own `__DEFAULT`: a texture let go of
   * may be removed at once, and a hidden Image still in a Container is still measured (`Container.getBounds` reads
   * every child, visible or not), so it must never keep a frame its texture's removal destroyed.
   */
  hide(): void {
    this.node.setVisible(false);
    this.release();
    if (!(this.node instanceof Phaser.GameObjects.Graphics)) this.node.setTexture('__DEFAULT');
  }
}

/** The text's canvas must never be an opaque one from the pool; see `canvas-pool.ts`. */
export function safeText(scene: Phaser.Scene, config: Phaser.Types.GameObjects.Text.TextConfig): Phaser.GameObjects.Text {
  dropOpaqueCanvases();
  return scene.make.text(config, false);
}
