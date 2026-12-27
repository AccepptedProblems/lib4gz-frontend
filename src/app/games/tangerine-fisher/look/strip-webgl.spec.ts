import Phaser from 'phaser';
import { SpecClock } from '../testing/spec-clock';
import { createFish, Fish, FISH_IDS } from './fish';

const W = 1600;
const H = 500;

class PaintScene extends Phaser.Scene {
  constructor() { super('Paint'); }
}

const webgl = (): boolean => {
  const gl = document.createElement('canvas').getContext('webgl');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return gl !== null;
};

/** The mesh as players see it: drawn with WebGL, and beside it on a plain canvas. Run with `--browsers=ChromeHeadlessGL`; without WebGL there is nothing to compare. */
describe('look/strip on WebGL', () => {
  const show = (scene: Phaser.Scene): Fish[] => FISH_IDS.map((id, i) => {
    const f = createFish(scene, id);
    f.setState({ streak: [0, 3, 6][i % 3], edged: i === 0, rainbow: i === 1, slimed: i === 2 });
    for (let t = 0; t < 800; t += 16) {
      f.setPosition(200 + (i % 4) * 390 - (800 - t) * 0.4, 140 + Math.floor(i / 4) * 230);
      f.tick(t, true);
    }
    scene.add.existing(f.object);
    return f;
  });

  /** What the game shows, read back from its canvas. */
  const pixels = (game: Phaser.Game): Uint8ClampedArray => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(game.canvas, 0, 0);
    return ctx.getImageData(0, 0, W, H).data;
  };

  const boot = async (type: number, alpha: number, then?: (game: Phaser.Game, clock: SpecClock) => Promise<void>): Promise<Uint8ClampedArray> => {
    const clock = new SpecClock();
    const game = new Phaser.Game({ type, width: W, height: H, backgroundColor: '#a3c0a2', audio: { noAudio: true }, banner: false, render: { preserveDrawingBuffer: true }, scene: [PaintScene] });
    await clock.take(game);
    show(game.scene.getScene('Paint')).forEach(f => f.object.setAlpha(alpha));
    await clock.step();
    if (then) await then(game, clock);
    await clock.step();
    const out = pixels(game);
    await clock.destroy(game);
    return out;
  };

  const far = (a: Uint8ClampedArray, b: Uint8ClampedArray, by: number): number => {
    let n = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > by) n++;
    return n;
  };
  const painted = (a: Uint8ClampedArray): number => far(a, a.map((_, i) => [0xa3, 0xc0, 0xa2, 255][i % 4]), 24);

  for (const alpha of [1, 0.35]) {
    it(`draws every fish as the plain canvas does, at ${alpha}`, async () => {
      if (!webgl()) { pending('no WebGL in this browser'); return; }
      const gl = await boot(Phaser.WEBGL, alpha);
      const canvas = await boot(Phaser.CANVAS, alpha);
      expect(painted(gl)).toBeGreaterThan(50000);
      expect(far(gl, canvas, 90) / painted(gl)).toBeLessThan(0.05);
    });
  }

  it('draws them again after the browser took the graphics away and gave them back', async () => {
    if (!webgl()) { pending('no WebGL in this browser'); return; }
    const before = await boot(Phaser.WEBGL, 1);
    const after = await boot(Phaser.WEBGL, 1, async (game, clock) => {
      const { gl } = game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
      const lose = gl.getExtension('WEBGL_lose_context')!;
      lose.loseContext();
      await new Promise(r => setTimeout(r, 100));
      lose.restoreContext();
      await new Promise(r => setTimeout(r, 300));
      await clock.step();
      expect(gl.isContextLost()).toBeFalse();
    });
    expect(far(before, after, 24)).toBeLessThan(200);
  });
});
