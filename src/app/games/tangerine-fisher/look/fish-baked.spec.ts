import Phaser from 'phaser';
import { C } from '../constants';
import { SpecClock } from '../testing/spec-clock';
import { plantOpaque } from '../testing/opaque';
import { BAKE_MARGIN } from './bake';
import { canvasPool, dropOpaqueCanvases } from './canvas-pool';
import { createFish, FISH_IDS, fishPortrait } from './fish';

/**
 * The fish on a real renderer (Canvas, since the launcher has no WebGL): baked into textures, so
 * thirty fish put no Graphics on the display list and fish with the same look share a texture.
 */
describe('look/fish baked', () => {
  const clock = new SpecClock();
  let game: Phaser.Game;
  let scene: Phaser.Scene;

  class BakeScene extends Phaser.Scene {
    constructor() { super('Bake'); }
  }

  beforeAll(async () => {
    game = new Phaser.Game({ type: Phaser.CANVAS, width: C.ui.stage.w, height: C.ui.stage.h, audio: { noAudio: true }, banner: false, scene: [BakeScene] });
    await clock.take(game);
    scene = game.scene.getScene('Bake');
  });

  afterAll(async () => {
    await clock.destroy(game);
  });

  function everything(list: Phaser.GameObjects.GameObject[]): Phaser.GameObjects.GameObject[] {
    return list.flatMap(o => [o, ...(o instanceof Phaser.GameObjects.Container ? everything(o.list) : [])]);
  }

  it('leaves no Graphics on the display list for thirty fish, and shares one texture between equal fish', () => {
    const fish = Array.from({ length: 30 }, (_, i) => {
      const f = createFish(scene, FISH_IDS[i % 3]);
      f.setState({ name: `Fish ${i}`, streak: i % 2 ? 5 : 0, rainbow: i === 4, slimed: i === 6 });
      f.setPosition(50 + i * 20, 300);
      scene.add.existing(f.object);
      return f;
    });
    const all = everything(scene.children.list);
    expect(all.some(o => o instanceof Phaser.GameObjects.Graphics)).toBeFalse();
    expect(all.filter(o => o instanceof Phaser.GameObjects.Image).length).toBeGreaterThan(80);
    const bodyKey = (i: number): string => ((fish[i].object.list[0] as Phaser.GameObjects.Container).list[1] as Phaser.GameObjects.Image).texture.key;
    expect(bodyKey(0)).toBe(bodyKey(6)); // same id, same fatness 0
    expect(bodyKey(1)).toBe(bodyKey(7));
    expect(bodyKey(0)).not.toBe(bodyKey(1));
    const keys = scene.textures.getTextureKeys().filter(k => k.startsWith('fish'));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBeLessThan(40); // not one texture per fish
    // moving them redraws nothing
    for (let t = 0; t < 1000; t += 16) fish.forEach(f => f.tick(t, true));
    expect(scene.textures.getTextureKeys().filter(k => k.startsWith('fish')).length).toBeLessThanOrEqual(keys.length + 8); // only the rainbow's turns
    fish.forEach(f => f.destroy());
    const portrait = fishPortrait(scene, 'koi', 100);
    expect(portrait.list.length).toBe(2);
    portrait.destroy();
  });

  it('keeps a texture shared by two fish usable by the second after the first is destroyed', () => {
    const a = createFish(scene, 'clown');
    const b = createFish(scene, 'clown');
    a.setState({ name: 'A', streak: 4 });
    b.setState({ name: 'B', streak: 4 });
    const body = (f: ReturnType<typeof createFish>): Phaser.GameObjects.Image => ((f.object.list[0] as Phaser.GameObjects.Container).list[1] as Phaser.GameObjects.Image);
    const key = body(b).texture.key;
    expect(body(a).texture.key).toBe(key);
    a.destroy();
    expect(scene.textures.exists(key)).toBeTrue(); // b still shows it
    expect(body(b).texture.key).toBe(key);
    expect(body(b).frame.width).toBeGreaterThan(0);
    b.setState({ streak: 6 });
    b.setState({ streak: 4 });
    expect(body(b).texture.key).toBe(key);
    expect(body(b).scene).toBeTruthy();
    b.destroy();
    expect(scene.textures.exists(key)).toBeFalse(); // the last one let go
  });

  const fishKeys = (): string[] => scene.textures.getTextureKeys().filter(k => k.startsWith('fish')).sort();

  it('frees what a fish no longer needs: climbing from fatness 0 to the top and back, with the rainbow and slime on and off, leaves only the current state\'s textures', () => {
    const fish = createFish(scene, 'koi');
    scene.add.existing(fish.object);
    const shown = (): void => {
      // nothing still shown is gone: every Image's texture exists and its canvas is live
      const images = everything([fish.object]).filter((o): o is Phaser.GameObjects.Image => o instanceof Phaser.GameObjects.Image && o.visible);
      for (const image of images) {
        expect(scene.textures.exists(image.texture.key)).withContext(image.texture.key).toBeTrue();
        expect((image.texture.getSourceImage() as HTMLCanvasElement).width).toBeGreaterThan(0);
      }
    };
    fish.setState({ name: 'Ánh', streak: 0 });
    expect(fishKeys()).toEqual(['fish-tail:koi:0:own', 'fish:koi:0']);
    for (let streak = 1; streak <= C.fish.maxFatness; streak++) {
      fish.setState({ streak, rainbow: streak % 2 === 0, slimed: streak % 3 === 0 });
      for (let step = 0; step < 4; step++) fish.tick(step * C.fish.rainbowMs, true);
      shown();
    }
    for (let streak = C.fish.maxFatness - 1; streak >= 0; streak--) {
      fish.setState({ streak, rainbow: streak % 2 === 1, slimed: false });
      fish.tick(3 * C.fish.rainbowMs, true);
      shown();
    }
    fish.setState({ rainbow: false });
    expect(fishKeys()).toEqual(['fish-tail:koi:0:own', 'fish:koi:0']);
    fish.setState({ slimed: true });
    expect(fishKeys()).toEqual(['fish-slime:koi:0', 'fish-tail:koi:0:own:slime', 'fish:koi:0']);
    fish.setState({ slimed: false });
    expect(fishKeys()).toEqual(['fish-tail:koi:0:own', 'fish:koi:0']);
    fish.destroy();
    expect(fishKeys()).toEqual([]);
  });

  it('never leaves a layer on a removed texture: a fish whose slime goes can still be measured, its hidden goo included', () => {
    const fish = createFish(scene, 'puffer');
    scene.add.existing(fish.object);
    fish.setState({ name: 'Ana', streak: 2, slimed: true });
    fish.setState({ slimed: false }); // the goo's texture is let go of and, shown nowhere else, removed
    expect(scene.textures.getTextureKeys().some(k => k.startsWith('fish-slime:puffer'))).toBeFalse();
    const images = everything([fish.object]).filter((o): o is Phaser.GameObjects.Image => o instanceof Phaser.GameObjects.Image);
    expect(images.length).toBe(3);
    for (const image of images) expect(scene.textures.exists(image.texture.key)).withContext(image.texture.key).toBeTrue();
    expect(() => fish.object.getBounds()).not.toThrow(); // a Container measures every child, visible or not
    fish.setState({ slimed: true }); // and the goo comes back drawn
    const slime = images.find(i => i.texture.key.startsWith('fish-slime:'));
    expect(slime?.visible).toBeTrue();
    fish.destroy();
  });

  it('says how far below it a fish reaches, never short of what it draws: every look and fatness, plain, slimed and rainbow, over its bob and flap, at any scale', () => {
    // A baked Image's bounds are its ink, BAKE_MARGIN of empty pixels round it and less than one more pixel where its
    // size is rounded up (a pixel is the Image's own scale in the fish's units); turned by the tail's flap (0.26 at
    // most) that reaches up to (sin + cos) times as far down, 1.23: the ink reaches at most bounds less that.
    const short: string[] = [];
    const check = (id: string, fat: number, state: { rainbow?: boolean; slimed?: boolean }, scale: number): void => {
      const fish = createFish(scene, id);
      fish.setState({ name: 'Ana', streak: fat, ...state });
      fish.setScale(scale);
      fish.setPosition(0, 0);
      let worst = -Infinity;
      for (let i = 0; i < 48; i++) {
        fish.tick(i * 55, true); // 2.6 s: a whole bob, and the flap's both ends many times
        const pixel = Math.max(...everything(fish.object.list).filter(o => o instanceof Phaser.GameObjects.Image).map(o => (o as Phaser.GameObjects.Image).scaleY));
        worst = Math.max(worst, fish.object.getBounds().bottom - 1.23 * (BAKE_MARGIN + pixel) * scale);
      }
      if (fish.below() < worst - 0.01) short.push(`${id} ${fat} ${JSON.stringify(state)} x${scale}: ${fish.below().toFixed(2)} < ${worst.toFixed(2)}`);
      fish.destroy();
    };
    for (const id of FISH_IDS) {
      for (let fat = 0; fat <= C.fish.maxFatness; fat++) {
        check(id, fat, {}, 1);
        check(id, fat, { slimed: true }, 1);
      }
      for (const fat of [0, 3, 6]) check(id, fat, { rainbow: true }, 1);
      check(id, 4, { slimed: true }, 1.5);
    }
    expect(short).toEqual([]);
  });

  it('keeps a texture two fish share until both let go, and removes nothing while it is shown', () => {
    const a = createFish(scene, 'betta');
    const b = createFish(scene, 'betta');
    a.setState({ streak: 5 });
    b.setState({ streak: 5 });
    expect(fishKeys()).toContain('fish:betta:5');
    a.setState({ streak: 2 });
    expect(fishKeys()).toContain('fish:betta:5'); // b still shows it
    b.setState({ streak: 2 });
    expect(fishKeys()).not.toContain('fish:betta:5');
    expect(fishKeys()).toContain('fish:betta:2');
    a.destroy();
    expect(fishKeys()).toContain('fish:betta:2');
    b.destroy();
    expect(fishKeys()).toEqual([]);
  });

  it('frees a portrait\'s textures when it is destroyed', () => {
    const portrait = fishPortrait(scene, 'guppy', 80, 4);
    expect(fishKeys().length).toBe(2);
    portrait.destroy();
    expect(fishKeys()).toEqual([]);
  });

  it('bakes a rainbow fish\'s tail eight times in its first lap and never again, keeps the eight while it has the rainbow, and frees them when it loses it', () => {
    const baked = spyOn(scene.textures, 'addCanvas').and.callThrough();
    const repaints = spyOn(Phaser.GameObjects.Text.prototype, 'updateText').and.callThrough();
    const tailBakes = (): number => baked.calls.allArgs().filter(a => String(a[0]).startsWith('fish-tail')).length;
    const tails = (): string[] => fishKeys().filter(k => k.startsWith('fish-tail'));
    const lap = C.fish.rainbowMs * 8;
    const fish = createFish(scene, 'koi');
    const before = tailBakes(); // the tail's own colour is baked as the fish is made, and freed as the rainbow starts
    fish.setState({ name: 'Ánh', streak: 3, rainbow: true });
    let t = 0;
    for (; t < lap; t += 16) fish.tick(t, true);
    expect(tailBakes() - before).withContext('bakes in the first lap').toBe(8);
    expect(tails().length).toBe(8);
    const after = tailBakes();
    const painted = repaints.calls.count();
    for (; t < 10000; t += 16) fish.tick(t, true);
    expect(tailBakes()).withContext('bakes in the ten seconds after the first lap').toBe(after);
    expect(repaints.calls.count()).withContext('Text repaints after the first lap: the name\'s eight turns are made, not repainted').toBe(painted);
    expect(tails().length).toBe(8);
    // a change of fatness frees the eight and starts a new lap
    fish.setState({ streak: 4 });
    for (let u = 0; u < lap; u += 16) fish.tick(t + u, true);
    expect(tails().length).toBe(8);
    expect(tails().every(k => k.startsWith('fish-tail:koi:4:'))).toBeTrue();
    // so does the slime
    fish.setState({ slimed: true });
    for (let u = 0; u < lap; u += 16) fish.tick(t + 5000 + u, true);
    expect(tails().length).toBe(8);
    expect(tails().every(k => k.endsWith(':slime'))).toBeTrue();
    // when the rainbow ends, the eight are gone and the tail's own colour is all that is left
    fish.setState({ rainbow: false });
    expect(tails()).toEqual(['fish-tail:koi:4:own:slime']);
    fish.setState({ slimed: false, rainbow: true });
    for (let u = 0; u < lap; u += 16) fish.tick(t + 9000 + u, true);
    expect(tails().length).toBe(8);
    fish.destroy();
    expect(fishKeys()).toEqual([]);
    // with motion off nothing is baked beyond the first turn
    const still = createFish(scene, 'koi');
    const n = tailBakes();
    still.setState({ name: 'Ánh', streak: 2, rainbow: true });
    for (let u = 0; u < 4000; u += 16) still.tick(u, false);
    expect(tailBakes() - n).toBe(1);
    still.destroy();
    expect(fishKeys()).toEqual([]);
  });

  /** Bakes every key of every fish in a game of its own, and names the textures with a drawn pixel on their outermost ring. */
  async function cutTextures(): Promise<string[]> {
    const ringGame = new Phaser.Game({ type: Phaser.CANVAS, width: C.ui.stage.w, height: C.ui.stage.h, audio: { noAudio: true }, banner: false, scene: [BakeScene] });
    const own = new SpecClock();
    await own.take(ringGame);
    const scene = ringGame.scene.getScene('Bake');
    const bad: string[] = [];
    const seen = new Set<string>();
    const check = (): void => {
      for (const key of scene.textures.getTextureKeys().filter(k => k.startsWith('fish') && !seen.has(k))) {
        seen.add(key);
        const canvas = scene.textures.get(key).getSourceImage() as HTMLCanvasElement;
        const { width: w, height: h } = canvas;
        const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
        const d = ctx.getImageData(0, 0, w, h).data;
        let cut = false;
        for (let y = 0; y < h && !cut; y++) {
          for (let x = 0; x < w; x++) {
            if ((x === 0 || y === 0 || x === w - 1 || y === h - 1) && d[(y * w + x) * 4 + 3] > 0) { cut = true; break; }
          }
        }
        if (cut) bad.push(key);
      }
    };
    const fish = FISH_IDS.flatMap(id => [false, true].flatMap(slimed => Array.from({ length: C.fish.maxFatness + 1 }, (_, streak) => {
      const f = createFish(scene, id);
      f.setState({ name: 'x', streak, slimed, rainbow: true });
      for (let step = 0; step < 8; step++) f.tick(step * C.fish.rainbowMs, true); // every turn of the rainbow tail
      check(); // while the eight turns are baked
      f.setState({ rainbow: false });
      return f;
    })));
    check();
    expect(seen.size).toBeGreaterThan(8 * 11 * 3);
    fish.forEach(f => f.destroy());
    await own.destroy(ringGame);
    return bad;
  }

  it('leaves the outermost ring of every baked texture empty, so no stroke is cut at the edge', async () => {
    const bad = await cutTextures();
    expect(bad.join(', ')).withContext('textures with a drawn pixel on their outermost ring').toBe('');
  }, 120000);

  it('frees its textures with the game', async () => {
    const other = new Phaser.Game({ type: Phaser.CANVAS, width: 320, height: 180, audio: { noAudio: true }, banner: false, scene: [BakeScene] });
    const own = new SpecClock();
    await own.take(other);
    const fish = createFish(other.scene.getScene('Bake'), 'guppy');
    fish.setState({ streak: 3 });
    const textures = other.textures;
    expect(textures.getTextureKeys().some(k => k.startsWith('fish'))).toBeTrue();
    await own.destroy(other);
    expect(textures.getTextureKeys().filter(k => k.startsWith('fish'))).toEqual([]);
  });

  it('never makes a fish layer or a name from an opaque pooled canvas', async () => {
    const pool = canvasPool();
    const opaque = (c: HTMLCanvasElement): boolean => c.getContext('2d')!.getContextAttributes().alpha === false;
    // A canvas keeps its first context, so the game's canvas is opaque only if it is a fresh one: empty the pool of free canvases first.
    pool.splice(0, pool.length, ...pool.filter(c => c.parent));
    // Two of them: the next game takes one as its own canvas, and a name still finds the other, so
    // a missing drop leaves an opaque canvas somewhere the checks below look.
    await plantOpaque(2);
    expect(pool.filter(c => !c.parent && opaque(c.canvas)).length).withContext('free opaque canvases in the pool').toBeGreaterThanOrEqual(2);
    // The host's start: drop them, then a transparent game.
    dropOpaqueCanvases();
    expect(pool.some(c => !c.parent && opaque(c.canvas))).withContext('free opaque canvases left after the drop').toBeFalse();
    const next = new Phaser.Game({ type: Phaser.CANVAS, width: 320, height: 180, transparent: true, audio: { noAudio: true }, banner: false, scene: [BakeScene] });
    const own = new SpecClock();
    await own.take(next);
    const scene = next.scene.getScene('Bake');
    const fish = FISH_IDS.flatMap(id => [0, 3, 6].map(streak => {
      const f = createFish(scene, id);
      f.setState({ name: 'Ngọc Ánh', streak });
      scene.add.existing(f.object);
      scene.add.existing(f.label);
      return f;
    }));
    const keys = scene.textures.getTextureKeys().filter(k => k.startsWith('fish'));
    expect(keys.length).toBeGreaterThan(8);
    const solid = keys.filter(k => opaque(scene.textures.get(k).getSourceImage() as HTMLCanvasElement));
    expect(solid.join(', ')).withContext('baked textures with an opaque canvas').toBe('');
    const texts = everything(scene.children.list).filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text);
    expect(texts.length).toBeGreaterThan(8);
    expect(texts.filter(t => opaque(t.canvas)).length).withContext('names with an opaque canvas').toBe(0);
    fish.forEach(f => f.destroy());
    await own.destroy(next);
  });
});
