import Phaser from 'phaser';
import { C } from '../constants';
import { openSans } from '../testing/fonts';
import { SpecClock } from '../testing/spec-clock';
import { AnglerPose, createAngler } from './angler';
import { createHook, HookMode } from './hook';
import { createJelly, createSchool, SCHOOL_FADE_MS } from './jelly';
import { createNet, NetOutcome } from './net';
import { createOctopus, OctopusPose } from './octopus';
import { createSea } from './sea';

const PREFIX = /^(sea|angler|hook|octopus|jelly|net)/;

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
    for (const pose of ['arriving', 'holding', 'spitting'] as OctopusPose[]) {
      const o = createOctopus(scene);
      o.setPose(pose);
      scene.add.existing(o.object);
      made.push(o);
    }
    for (let way = 0; way < 3; way++) {
      const j = createJelly(scene, way);
      scene.add.existing(j.object);
      made.push(j);
    }
    const school = createSchool(scene, { left: 20, right: 1580, top: 200, bottom: 880 }, C.sea.waterline);
    school.show();
    scene.add.existing(school.object);
    made.push(school);
    for (const [safe, outcome] of [[false, 'none'], [true, 'none'], [false, 'torn'], [false, 'pulled']] as [boolean, NetOutcome][]) {
      const net = createNet(scene, { left: 0, right: 1600, top: 460, bottom: 880 }, C.sea.waterline);
      net.setSafe(safe);
      net.setOutcome(outcome);
      scene.add.existing(net.object);
      made.push(net);
    }
    return made;
  }

  beforeAll(async () => { await openSans(); });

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

  it('bakes the sea at the stage\'s size and no wider, and the school into a few strips', async () => {
    const { game, scene, clock } = await boot();
    const sea = createSea(scene, C.sea);
    const back = scene.textures.get(`sea-back:${C.sea.waterline}:${C.sea.seabedY}`).getSourceImage() as HTMLCanvasElement;
    const ratio = scene.scale.gameSize.width / C.ui.stage.w;
    // the stage's own size and the empty margin round it, 3 units a side
    expect(back.width).toBeLessThanOrEqual(Math.ceil((C.ui.stage.w + 6) * ratio));
    expect(back.height).toBeLessThanOrEqual(Math.ceil((C.ui.stage.h + 6) * ratio));
    const school = createSchool(scene, { left: 20, right: 1580, top: 200, bottom: 880 }, C.sea.waterline);
    const strips = scene.textures.getTextureKeys().filter(k => k.startsWith('jelly-school'));
    expect(strips.length).toBeLessThanOrEqual(8);
    let bytes = 0;
    for (const k of strips) { const c = scene.textures.get(k).getSourceImage() as HTMLCanvasElement; bytes += c.width * c.height * 4; }
    expect(bytes).toBeLessThan(14 * 1024 * 1024);
    // behind them, one small curtain texture stretched over the sea
    const curtain = scene.textures.getTextureKeys().filter(k => k.startsWith('jelly-curtain'));
    expect(curtain.length).toBe(1);
    const cc = scene.textures.get(curtain[0]).getSourceImage() as HTMLCanvasElement;
    expect(cc.width * cc.height * 4).toBeLessThan(300 * 1024);
    expect(scene.children.list.length).toBe(0); // nothing is on the display list until the scene adds it
    // a second school over the same area shares them
    const again = createSchool(scene, { left: 20, right: 1580, top: 200, bottom: 880 }, C.sea.waterline);
    expect(scene.textures.getTextureKeys().filter(k => k.startsWith('jelly-school')).length).toBe(strips.length);
    school.destroy();
    expect(scene.textures.exists(strips[0])).toBeTrue();
    again.destroy();
    expect(scene.textures.getTextureKeys().filter(k => k.startsWith('jelly-school') || k.startsWith('jelly-curtain'))).toEqual([]);
    sea.destroy();
    await clock.destroy(game);
  }, 60000);

  it('hides everything behind the school: every pixel of the swim area has alpha 0.99 or more from the school\'s own layers, at every frame of a whole drift cycle', async () => {
    const { game, scene, clock } = await boot();
    const SWIM = { left: 20, right: 1580, top: 200, bottom: 880 };
    const school = createSchool(scene, SWIM, C.sea.waterline);
    scene.add.existing(school.object); // alone on a transparent canvas: nothing else draws
    school.show();
    const ctx = game.canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    school.tick(0, true); // the arrival starts at the first tick
    const w = SWIM.right - SWIM.left;
    const h = SWIM.bottom - SWIM.top;
    let worst = { open: 0, at: 0, top: 0 };
    let frames = 0;
    for (let t = SCHOOL_FADE_MS; t < SCHOOL_FADE_MS + 4200 * 2 * Math.PI; t += 400) {
      school.tick(t, true);
      await clock.step();
      const d = ctx.getImageData(SWIM.left, SWIM.top, w, h).data;
      let open = 0;
      let openTop = 0;
      for (let i = 3; i < d.length; i += 4) {
        if (d[i] / 255 < 0.99) { open++; if (i < w * 40 * 4) openTop++ }
      }
      if (open / (w * h) > worst.open) worst = { open: open / (w * h), at: t, top: openTop / (w * 40) };
      frames++;
    }
    expect(frames).toBeGreaterThan(50);
    expect(worst.open).withContext(`share of the swim area with alpha under 0.99, worst frame (t=${worst.at}); the top 40 rows' share then: ${worst.top}`).toBe(0);
    school.destroy();
    await clock.destroy(game);
  }, 120000);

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
    expect(mine().some(k => k.endsWith(':down'))).toBeFalse(); // the idle arm went with the pose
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
    createOctopus(scene);
    const textures = scene.textures;
    expect(keysOf(scene).length).toBeGreaterThan(0);
    await clock.destroy(game);
    expect(textures.getTextureKeys().filter(k => PREFIX.test(k))).toEqual([]);
  }, 60000);
});
