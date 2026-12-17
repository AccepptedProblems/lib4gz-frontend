import Phaser from 'phaser';
import { C } from '../constants';
import { SpecClock } from '../testing/spec-clock';
import { LAYER } from './layers';
import { createRipples } from './ripple';

const R = C.round;

describe('look/ripple', () => {
  let game: Phaser.Game;
  let scene: Phaser.Scene;
  const clock = new SpecClock();
  class ProbeScene extends Phaser.Scene { constructor() { super('Ripple'); } }

  beforeAll(async () => {
    game = new Phaser.Game({ type: Phaser.HEADLESS, width: C.ui.stage.w, height: C.ui.stage.h, audio: { noAudio: true }, banner: false, scene: [ProbeScene] });
    await clock.take(game);
    scene = game.scene.getScene('Ripple');
  });
  afterAll(async () => { await clock.destroy(game); });

  /** The scene's pending timer events (Phaser keeps them private). */
  const timers = (): number => { const c = scene.time as unknown as { _active: unknown[]; _pendingInsertion: unknown[] }; return c._active.length + c._pendingInsertion.length; };
  const graphics = (): Phaser.GameObjects.GameObject[] => scene.children.list.filter(o => o instanceof Phaser.GameObjects.Graphics);

  it('widens and fades a ring over rippleMs from its first tick, then destroys it, at the ring depth', () => {
    const r = createRipples(scene);
    r.add(400, 500);
    expect(graphics().length).toBe(1);
    expect((graphics()[0] as Phaser.GameObjects.Graphics).depth).toBe(LAYER.ripple);
    r.tick(1000, true);
    expect(r.rings).toEqual([{ x: 400, y: 500, radius: R.ripple.from, alpha: R.ripple.alpha }]);
    r.tick(1000 + R.rippleMs / 2, true);
    const mid = r.rings[0];
    expect(mid.radius).toBeGreaterThan(R.ripple.from);
    expect(mid.radius).toBeLessThan(R.ripple.to);
    expect(mid.alpha).toBeCloseTo(R.ripple.alpha / 2, 6);
    r.tick(1000 + R.rippleMs * 0.9, true);
    expect(r.rings[0].radius).toBeGreaterThan(mid.radius);
    expect(r.rings[0].alpha).toBeLessThan(mid.alpha);
    r.tick(1000 + R.rippleMs + 5, true);
    expect(r.rings).toEqual([]);
    expect(graphics().length).toBe(0);
    r.destroy();
  });

  it('only fades with motion off: the radius never changes', () => {
    const r = createRipples(scene);
    r.add(1, 2);
    const radii = new Set<number>();
    const alphas: number[] = [];
    for (let t = 0; t < R.rippleMs; t += 50) {
      r.tick(2000 + t, false);
      radii.add(r.rings[0].radius);
      alphas.push(r.rings[0].alpha);
    }
    expect([...radii]).toEqual([R.ripple.still]);
    for (let i = 1; i < alphas.length; i++) expect(alphas[i]).toBeLessThan(alphas[i - 1]);
    r.destroy();
  });

  it('lives several at once, each ending on its own time, and leaves nothing after destroy: no timer, no tween', () => {
    const before = timers();
    const r = createRipples(scene);
    r.add(10, 10);
    r.tick(3000, true);
    r.add(20, 20);
    r.tick(3000 + R.rippleMs / 2, true);
    r.add(30, 30);
    r.tick(3000 + R.rippleMs / 2 + 10, true);
    expect(r.rings.map(x => x.x)).toEqual([10, 20, 30]);
    r.tick(3000 + R.rippleMs + 10, true);
    expect(r.rings.map(x => x.x)).toEqual([20, 30]);
    expect(graphics().length).toBe(2);
    expect(scene.tweens.getTweens().length).toBe(0);
    expect(timers()).toBe(before);
    r.destroy();
    expect(r.rings).toEqual([]);
    expect(graphics().length).toBe(0);
    expect(() => r.tick(9999, true)).not.toThrow();
  });
});
