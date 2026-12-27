import Phaser from 'phaser';
import { C } from '../constants';
import { SpecClock } from '../testing/spec-clock';
import { plantOpaque } from '../testing/opaque';
import { BAKE_MARGIN } from './bake';
import { canvasPool, dropOpaqueCanvases } from './canvas-pool';
import { createFish, Fish, FISH_IDS, fishPortrait } from './fish';
import { Strip } from './strip';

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

  /** Its meshes, back to front: the edge of the tail and of the body, the tail, the body. */
  const layersOf = (f: Fish): Strip[] => (f.object.list[0] as Phaser.GameObjects.Container).list as unknown as Strip[];
  const bodyOf = (f: Fish): Strip => layersOf(f)[3];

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
    expect(all.filter(o => o instanceof Strip).length).toBe(120);
    const bodyKey = (i: number): string => bodyOf(fish[i]).texture.key;
    expect(bodyKey(0)).toBe(bodyKey(12)); // same id, same size
    expect(bodyKey(6)).not.toBe(bodyKey(0)); // inked: its own drawing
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
    const body = bodyOf;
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

  it('frees what a fish no longer needs: up through the three sizes and back, with rainbow, ink and edge on and off, leaves only the current state\'s textures', () => {
    const fish = createFish(scene, 'koi');
    scene.add.existing(fish.object);
    const shown = (): void => {
      const images = everything([fish.object]).filter((o): o is Strip => o instanceof Strip && o.visible);
      for (const image of images) {
        expect(scene.textures.exists(image.texture.key)).withContext(image.texture.key).toBeTrue();
        expect((image.texture.getSourceImage() as HTMLCanvasElement).width).toBeGreaterThan(0);
      }
    };
    fish.setState({ name: 'Ánh', streak: 0 });
    expect(fishKeys()).toEqual(['fish-tail:koi:0', 'fish:koi:0']);
    for (const streak of [1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1, 0]) {
      fish.setState({ streak, rainbow: streak % 2 === 0, slimed: streak % 3 === 0, edged: streak > 3 });
      for (let step = 0; step < 4; step++) fish.tick(step * C.fish.rainbowMs, true);
      shown();
    }
    fish.setState({ rainbow: false, slimed: false });
    expect(fishKeys()).toEqual(['fish-tail:koi:0', 'fish:koi:0']);
    fish.setState({ slimed: true });
    expect(fishKeys()).toEqual(['fish-tail:koi:0:inked', 'fish:koi:0:inked']);
    fish.setState({ slimed: false, edged: true });
    expect(fishKeys()).toEqual(['fish-tail:koi:0', 'fish-tail:koi:0:edge', 'fish:koi:0', 'fish:koi:0:edge']);
    fish.setState({ edged: false });
    expect(fishKeys()).toEqual(['fish-tail:koi:0', 'fish:koi:0']);
    fish.destroy();
    expect(fishKeys()).toEqual([]);
  });

  it('never leaves a layer on a removed texture: a fish whose edge goes can still be measured, its hidden edge included', () => {
    const fish = createFish(scene, 'puffer');
    scene.add.existing(fish.object);
    fish.setState({ name: 'Ana', streak: 2, edged: true });
    fish.setState({ edged: false });
    expect(fishKeys().some(k => k.endsWith(':edge'))).toBeFalse();
    const images = everything([fish.object]).filter((o): o is Strip => o instanceof Strip);
    expect(images.length).toBe(4);
    for (const image of images) expect(scene.textures.exists(image.texture.key)).withContext(image.texture.key).toBeTrue();
    expect(() => fish.object.getBounds()).not.toThrow();
    fish.setState({ edged: true });
    expect(images.filter(i => i.visible && i.texture.key.endsWith(':edge')).length).toBe(2);
    fish.destroy();
  });

  /** A mesh's y at `x`, from its top edge, between its two nearest columns. */
  function edgeAt(s: Strip, x: number): number {
    const v = s.vertices;
    for (let i = 0; i + 4 < v.length; i += 4) {
      const [a, b] = [v[i], v[i + 4]];
      if (x >= a && x <= b) return v[i + 1] + ((v[i + 5] - v[i + 1]) * (x - a)) / (b - a);
    }
    throw new Error(`no column round ${x}`);
  }

  it('lies flat with motion off, and bends its body, tail and edge by one wave as it swims', () => {
    for (const id of FISH_IDS) for (const streak of [0, 3, 6]) {
      const fish = createFish(scene, id);
      fish.setState({ streak, edged: true });
      fish.tick(0, false);
      const layers = layersOf(fish);
      const flat = layers.map(l => Array.from(l.vertices));
      for (const v of flat) for (let i = 0; i < v.length; i += 4) expect([v[i], v[i + 1], v[i + 3]]).toEqual([v[i + 2], v[1], v[3]]);
      for (let t = 0; t < 1200; t += 16) {
        fish.setPosition(t * 0.5, 300);
        fish.tick(t, true);
        if (t < 800 || t % 80) continue;
        // where the tail and the body lie over each other they have moved alike
        const [tail, body] = [layers[2], layers[3]];
        const x = Math.max(body.vertices[0], tail.vertices[0]) + 6;
        const moved = (l: Strip, k: number): number => edgeAt(l, x) - flat[k][1];
        expect(Math.abs(moved(tail, 2) - moved(body, 3))).withContext(`${id} ${streak} at ${t}`).toBeLessThan(0.8);
        expect(Math.abs(moved(layers[1], 1) - moved(body, 3))).withContext(`${id} ${streak} edge at ${t}`).toBeLessThan(0.8);
      }
      const tail = layers[2].vertices;
      expect(Math.max(...Array.from(tail).filter((_, i) => i % 4 === 1)) - Math.min(...Array.from(tail).filter((_, i) => i % 4 === 1))).withContext(`${id} ${streak} tail`).toBeGreaterThan(1);
      fish.destroy();
    }
  });

  it('shows no stripes through a see-through fish on a plain canvas', async () => {
    const fish = createFish(scene, 'betta');
    fish.setState({ streak: 6, slimed: true });
    scene.cameras.main.setBackgroundColor('#ffffff');
    scene.add.existing(fish.object);
    fish.setPosition(400, 300);
    fish.object.setAlpha(0.3);
    fish.tick(0, false);
    await clock.step();
    const { data, width, height } = game.canvas.getContext('2d')!.getImageData(200, 150, 400, 300);
    // ink at 0.3 on white is the darkest one layer gives; the tail's root over the body gives two
    const joint = Math.round(200 - bodyOf(fish).getBounds().width / 2);
    let dark = 0;
    for (let y = 0; y < height; y++) for (let x = Math.max(0, joint + 90); x < width; x++) if (data[(y * width + x) * 4] < 175) dark++;
    expect(dark).toBeLessThan(5);
    scene.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
    fish.destroy();
  });

  it('keeps its bend when its drawing changes between two frames', () => {
    const fish = createFish(scene, 'koi');
    for (let t = 0; t < 600; t += 16) { fish.setPosition(t * 0.5, 300); fish.tick(t, true); }
    fish.setState({ slimed: true });
    const v = bodyOf(fish).vertices;
    expect(new Set([v[1], v[5], v[9]]).size).toBe(3);
    fish.destroy();
  });

  it('draws the mesh on a plain canvas whole: no line of its body is missing between two columns', async () => {
    const fish = createFish(scene, 'puffer');
    fish.setState({ streak: 6 });
    scene.cameras.main.setBackgroundColor('#ff00ff');
    scene.add.existing(fish.object);
    fish.setPosition(400, 300);
    for (let t = 0; t < 600; t += 16) { fish.setPosition(400 - (600 - t) * 0.3, 300); fish.tick(t, true); }
    fish.setPosition(400, 300);
    await clock.step();
    const b = bodyOf(fish).getBounds();
    const ctx = game.canvas.getContext('2d')!;
    const y = Math.round(b.centerY);
    const row = ctx.getImageData(Math.round(b.centerX - 40), y, 80, 1).data;
    const holes = Array.from({ length: 80 }, (_, i) => i).filter(i => row[i * 4] > 200 && row[i * 4 + 1] < 60 && row[i * 4 + 2] > 200);
    expect(holes).withContext('sea showing through the body').toEqual([]);
    expect(row[3]).toBe(255);
    scene.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
    fish.destroy();
  });

  it('keeps a texture two fish share until both let go, and removes nothing while it is shown', () => {
    const a = createFish(scene, 'betta');
    const b = createFish(scene, 'betta');
    a.setState({ streak: 5 });
    b.setState({ streak: 5 });
    expect(fishKeys()).toContain('fish:betta:1');
    a.setState({ streak: 2 });
    expect(fishKeys()).toContain('fish:betta:1'); // b still shows it
    b.setState({ streak: 2 });
    expect(fishKeys()).not.toContain('fish:betta:1');
    expect(fishKeys()).toContain('fish:betta:0');
    a.destroy();
    expect(fishKeys()).toContain('fish:betta:0');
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
    // a change of size frees the eight and starts a new lap
    fish.setState({ streak: 6 });
    for (let u = 0; u < lap; u += 16) fish.tick(t + u, true);
    expect(tails().length).toBe(8);
    expect(tails().every(k => k.startsWith('fish-tail:koi:2:'))).toBeTrue();
    // so does the ink
    fish.setState({ slimed: true });
    for (let u = 0; u < lap; u += 16) fish.tick(t + 5000 + u, true);
    expect(tails().length).toBe(8);
    expect(tails().every(k => k.endsWith(':inked'))).toBeTrue();
    // when the rainbow ends, the eight are gone and the tail's own colour is all that is left
    fish.setState({ rainbow: false });
    expect(tails()).toEqual(['fish-tail:koi:2:inked']);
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
    const fish = FISH_IDS.flatMap(id => [false, true].flatMap(slimed => [0, 3, 6].map(streak => {
      const f = createFish(scene, id);
      f.setState({ name: 'x', streak, slimed, rainbow: true, edged: true });
      for (let step = 0; step < 8; step++) f.tick(step * C.fish.rainbowMs, true); // every turn of the rainbow tail
      check(); // while the eight turns are baked
      f.setState({ rainbow: false });
      return f;
    })));
    check();
    expect(seen.size).toBe(8 * 2 * 3 * (8 + 1 + 1 + 2)); // each look plain and inked: eight rainbow tails, its own, its body, two edges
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
