import Phaser from 'phaser';
import { C } from '../constants';
import { gameFonts } from '../testing/fonts';
import { SpecClock } from '../testing/spec-clock';
import { AnglerPose, createAngler } from './angler';
import { createHook, HookMode } from './hook';
import { createLurker, createPuff, createTentacle } from './lurker';
import { createNet, NetOutcome } from './net';
import { createSea } from './sea';
import { createFish } from './fish';
import { label } from './ui';

const PREFIX = /^(sea|angler|hook|lurker|net)/;

/** The rest of the drawings on a real renderer (Canvas, since the launcher has no WebGL): baked into textures. */
describe('look/scenery baked', () => {
  class BakeScene extends Phaser.Scene {
    constructor() { super('SceneryBake'); }
  }

  async function boot(): Promise<{ game: Phaser.Game; scene: Phaser.Scene; clock: SpecClock }> {
    const game = new Phaser.Game({ type: Phaser.CANVAS, width: C.ui.stage.w, height: C.ui.stage.h, transparent: true, audio: { noAudio: true }, banner: false, scene: [BakeScene] });
    const clock = new SpecClock();
    await clock.take(game);
    return { game, scene: game.scene.getScene('SceneryBake'), clock };
  }

  const keysOf = (scene: Phaser.Scene): string[] => scene.textures.getTextureKeys().filter(k => PREFIX.test(k));

  function everything(list: Phaser.GameObjects.GameObject[]): Phaser.GameObjects.GameObject[] {
    return list.flatMap(o => [o, ...(o instanceof Phaser.GameObjects.Container ? everything(o.list) : [])]);
  }

  /** Every drawing in every state it has. */
  function makeAll(scene: Phaser.Scene): { destroy(): void }[] {
    const made: { destroy(): void }[] = [];
    const sea = createSea(scene, C.sea);
    scene.add.existing(sea.object);
    made.push(sea);
    for (let i = 0; i < 4; i++) {
      for (const pose of ['idle', 'asking', 'cast', 'net'] as AnglerPose[]) {
        for (const look of [0, 1, -1] as const) {
          const a = createAngler(scene, i, { x: 100 + i * 200, y: 170 }, { x: 300 + i * 200, y: 330 });
          a.setState({ pose, look });
          scene.add.existing(a.object);
          scene.add.existing(a.line);
          made.push(a);
        }
      }
    }
    for (const mode of ['carrying', 'locked', 'right', 'dimmed'] as HookMode[]) {
      for (const answer of ['', 'Paris', 'Hà Nội là thủ đô của nước Cộng hòa xã hội chủ nghĩa Việt Nam', 'Một đáp án rất dài, để thử việc cắt chữ cho vừa tấm thẻ. '.repeat(4).slice(0, 200)]) {
        const h = createHook(scene, { x: 620, y: 330 });
        h.setState({ answer, mode });
        scene.add.existing(h.object);
        scene.add.existing(h.tag);
        made.push(h);
      }
    }
    for (const rage of [0, 0.25, 0.5, 0.75, 1]) {
      const l = createLurker(scene, { x: 260, y: C.lurker.y });
      l.setRage(rage);
      l.setWaiting(true);
      for (let t = 0; t < 4000; t += 80) l.tick(t, true); // every wave of its arms
      scene.add.existing(l.object);
      made.push(l);
    }
    for (const size of [...C.fish.sizes, 2.3]) {
      const arm = createTentacle(scene);
      arm.place({ x: 260, y: 590 }, { x: 500, y: 500 }, 1, size);
      scene.add.existing(arm.object);
      const puff = createPuff(scene, { x: 500, y: 500 }, size);
      scene.add.existing(puff.object);
      made.push(arm, puff);
    }
    for (const [safe, outcome] of [[false, 'none'], [true, 'none'], [false, 'torn'], [false, 'pulled']] as [boolean, NetOutcome][]) {
      const net = createNet(scene, { left: 0, right: 1600, top: 460, bottom: 880 }, C.sea.waterline);
      net.setSafe(safe);
      net.setOutcome(outcome);
      scene.add.existing(net.object);
      made.push(net);
    }
    return made;
  }

  beforeAll(async () => { await gameFonts(); });

  it('bakes every drawing into textures, leaves no Graphics on the display list, and shares equal textures between objects', async () => {
    const { game, scene, clock } = await boot();
    const made = makeAll(scene);
    expect(everything(scene.children.list).some(o => o instanceof Phaser.GameObjects.Graphics)).toBeFalse();
    const keys = keysOf(scene);
    expect(keys.length).toBeGreaterThan(40);
    expect(new Set(keys).size).toBe(keys.length);
    // 48 anglers share a few dozen textures, 16 hooks a few
    expect(keys.filter(k => k.startsWith('angler')).length).toBeLessThan(48);
    expect(keys.filter(k => k.startsWith('hook:')).length).toBe(4);
    made.forEach(m => m.destroy());
    await clock.destroy(game);
  }, 60000);

  it('leaves the outermost ring of every baked texture empty, so no stroke is cut at the edge', async () => {
    const { game, scene, clock } = await boot();
    const made = makeAll(scene);
    const bad: string[] = [];
    for (const key of keysOf(scene)) {
      const canvas = scene.textures.get(key).getSourceImage() as HTMLCanvasElement;
      const { width: w, height: h } = canvas;
      const d = (canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D).getImageData(0, 0, w, h).data;
      let cut = false;
      for (let y = 0; y < h && !cut; y++) {
        const edge = y === 0 || y === h - 1;
        for (let x = 0; x < w; x += edge ? 1 : Math.max(1, w - 1)) {
          if ((edge || x === 0 || x === w - 1) && d[(y * w + x) * 4 + 3] > 0) { cut = true; break; }
        }
      }
      if (cut) bad.push(key);
    }
    expect(bad.join(', ')).withContext('textures with a drawn pixel on their outermost ring').toBe('');
    made.forEach(m => m.destroy());
    await clock.destroy(game);
  }, 120000);

  it('cuts no mark off a stacked Vietnamese capital, nor the foot off a letter, in a label, an answer and a name', async () => {
    const { game, scene, clock } = await boot();
    const words = 'Ấn Ẩm Ẫ Ế Ề Ể Ổi Ỗ Ộ ỵ g';
    const inkOnEdge = (t: Phaser.GameObjects.Text): boolean => {
      const { width: w, height: h } = t.canvas;
      const row = (y: number): boolean => t.context.getImageData(0, y, w, 1).data.some((v, i) => i % 4 === 3 && v > 0);
      return row(0) || row(h - 1);
    };
    const made: [string, Phaser.GameObjects.Text][] = [];
    for (const typed of [false, true]) for (const size of [18, 24, 30, 40, 52]) made.push([`label ${size} ${typed}`, label(scene, 0, 0, words, { size, typed })]);
    const hook = createHook(scene, { x: 620, y: 330 });
    hook.setState({ answer: words });
    made.push(['answer', hook.tag.list.find(o => o instanceof Phaser.GameObjects.Text) as Phaser.GameObjects.Text]);
    const fish = createFish(scene, 'koi');
    fish.setState({ name: 'Ấn Ẩm Ộ' });
    made.push(['name', fish.label.list[0] as Phaser.GameObjects.Text]);
    expect(made.filter(([, t]) => inkOnEdge(t)).map(([at]) => at)).toEqual([]);
    expect(inkOnEdge(label(scene, 0, 0, words, { size: 30, typed: true }).setPadding(0, 0, 0, 0))).withContext('the check can fail').toBeTrue();
    await clock.destroy(game);
  });

  it('keeps the sea baked from one screen to the next, and nothing twice', async () => {
    const { game, scene, clock } = await boot();
    const first = createSea(scene, C.sea);
    const keys = keysOf(scene);
    const canvases = keys.map(k => scene.textures.get(k).getSourceImage());
    first.destroy();
    createSea(scene, C.sea).destroy();
    expect(keysOf(scene)).toEqual(keys);
    expect(keys.map(k => scene.textures.get(k).getSourceImage())).toEqual(canvases);
    await clock.destroy(game);
  });

  it('bakes the sea at the stage\'s size and no wider, and four jellyfish with twelve tentacles into a few small textures', async () => {
    const { game, scene, clock } = await boot();
    const sea = createSea(scene, C.sea);
    const back = scene.textures.get(`sea-back:${C.sea.waterline}:${C.sea.seabedY}`).getSourceImage() as HTMLCanvasElement;
    const ratio = scene.scale.gameSize.width / C.ui.stage.w;
    // the stage's own size and the empty margin round it, 3 units a side
    expect(back.width).toBeLessThanOrEqual(Math.ceil((C.ui.stage.w + 6) * ratio));
    expect(back.height).toBeLessThanOrEqual(Math.ceil((C.ui.stage.h + 6) * ratio));
    const four = [260, 620, 980, 1340].map((x, i) => createLurker(scene, { x, y: C.lurker.y }, i));
    for (const l of four) {
      l.setWaiting(true);
      for (const rage of [0, 0.5, 1]) { l.setRage(rage); for (let t = 0; t < 4000; t += 80) l.tick(t, true); }
    }
    const arms = Array.from({ length: 12 }, () => createTentacle(scene));
    arms.forEach(a => a.place({ x: 260, y: 590 }, { x: 500, y: 500 }, 1, 1));
    const keys = scene.textures.getTextureKeys().filter(k => k.startsWith('lurker'));
    let bytes = 0;
    for (const k of keys) { const c = scene.textures.get(k).getSourceImage() as HTMLCanvasElement; bytes += c.width * c.height * 4; }
    console.log(`LURKERS ${keys.length} textures, ${(bytes / 1024 / 1024).toFixed(1)} MB`);
    expect(keys.length).toBeLessThanOrEqual(20);
    expect(bytes).toBeLessThan(6 * 1024 * 1024);
    expect(scene.children.list.length).toBe(0); // nothing is on the display list until the scene adds it
    [...four, ...arms].forEach(o => o.destroy());
    expect(scene.textures.getTextureKeys().filter(k => k.startsWith('lurker'))).toEqual([]);
    sea.destroy();
    await clock.destroy(game);
  }, 60000);

  it('frees a texture when the last object that shows it goes, and the rest with the game', async () => {
    const { game, scene, clock } = await boot();
    const a = createAngler(scene, 2, { x: 100, y: 170 }, { x: 300, y: 330 });
    const b = createAngler(scene, 2, { x: 400, y: 170 }, { x: 600, y: 330 });
    const mine = (): string[] => keysOf(scene).filter(k => k.startsWith('angler'));
    const before = mine();
    expect(before.length).toBeGreaterThan(3);
    a.destroy();
    expect(mine()).toEqual(before); // b still shows them
    a.setState({ pose: 'asking' }); // after destroy: nothing
    expect(mine()).toEqual(before);
    b.setState({ pose: 'asking' });
    expect(mine().some(k => k.endsWith(':up'))).toBeTrue();
    expect(mine().some(k => k.endsWith(':rest'))).toBeFalse(); // the idle arm went with the pose
    b.destroy();
    expect(mine()).toEqual([]);
    // a tag's size and mode make a texture; changing the answer frees the old one
    const h = createHook(scene, { x: 260, y: 330 });
    h.setState({ answer: 'Paris' });
    const tags = (): string[] => keysOf(scene).filter(k => k.startsWith('hook-tag'));
    expect(tags().length).toBe(1);
    h.setState({ answer: 'Hà Nội là thủ đô của nước Cộng hòa xã hội chủ nghĩa Việt Nam', mode: 'right' });
    expect(tags().length).toBe(1);
    h.setState({ answer: '' });
    expect(tags()).toEqual([]);
    h.destroy();
    expect(keysOf(scene)).toEqual([]);
    createLurker(scene, { x: 0, y: 0 });
    const textures = scene.textures;
    expect(keysOf(scene).length).toBeGreaterThan(0);
    await clock.destroy(game);
    expect(textures.getTextureKeys().filter(k => PREFIX.test(k))).toEqual([]);
  }, 60000);
});
