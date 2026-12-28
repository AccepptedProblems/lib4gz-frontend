import Phaser from 'phaser';
import { C } from '../constants';
import { mouse } from '../testing/scene';
import { SpecClock } from '../testing/spec-clock';
import { Fades } from './fade';
import { pressableNow } from './press';

const MS = C.ui.fadeMs;

class FadeSpecScene extends Phaser.Scene {
  constructor() {
    super('fade-spec');
  }
}

/**
 * The fade helper on a real Phaser game (Canvas renderer, stage size), its times given by hand. Presses go through
 * Phaser's own input manager (`mouse`), so whether an object takes one is Phaser's own hit test.
 */
describe('tangerine fisher fades', () => {
  const clock = new SpecClock();
  let game: Phaser.Game;
  let scene: Phaser.Scene;
  let fades: Fades;
  /** The scene's time the spec has reached: draws are given it, and `frames` ticks on from it as frames do, every 16 ms. */
  let now = 0;
  const draw = (group: string, parts: Record<string, Phaser.GameObjects.GameObject[]>): void => fades.draw(group, parts, now);
  const frames = (ms: number): void => {
    const end = now + ms;
    while (now < end) fades.tick((now = Math.min(now + 16, end)));
  };

  beforeEach(async () => {
    game = new Phaser.Game({
      type: Phaser.CANVAS, width: C.ui.stage.w, height: C.ui.stage.h, audio: { noAudio: true }, banner: false, transparent: true, scene: [FadeSpecScene],
    });
    await clock.take(game);
    scene = game.scene.getScene('fade-spec');
    fades = new Fades(scene);
    now = 1000;
  });

  afterEach(async () => {
    await clock.destroy(game);
  });

  /** A square at `x, y` that counts its taps (a press and a release on it), like a button. */
  function square(x: number, y: number): Phaser.GameObjects.Rectangle & { taps: number } {
    const r = scene.add.rectangle(x, y, 100, 100, 0xff8800) as Phaser.GameObjects.Rectangle & { taps: number };
    r.taps = 0;
    let pressed = false;
    r.setInteractive();
    r.on('pointerdown', () => { pressed = true; });
    r.on('pointerup', () => {
      if (pressed) r.taps++;
      pressed = false;
    });
    return r;
  }

  const destroys = (o: Phaser.GameObjects.GameObject): { count: number } => {
    const n = { count: 0 };
    o.on(Phaser.GameObjects.Events.DESTROY, () => n.count++);
    return n;
  };

  it('fades a new name in from 0 to its own alpha over fadeMs of the scene\'s time', () => {
    const a = scene.add.rectangle(100, 100, 10, 10);
    draw('g', { a: [a] });
    expect(a.alpha).toBeLessThan(0.01);
    expect(a.alpha).toBeGreaterThan(0); // never 0: Phaser would not hit-test it
    frames(MS / 2);
    expect(a.alpha).toBeCloseTo(0.5, 5);
    frames(MS / 2);
    expect(a.alpha).toBe(1);
    expect(fades.busy).toBeFalse();
  });

  it('moves a fade at most a frame\'s worth over a long gap: a scene\'s first frame, or a tab shown again', () => {
    const a = scene.add.rectangle(100, 100, 10, 10);
    draw('g', { a: [a] });
    fades.tick(now);
    fades.tick((now += 5000));
    expect(a.alpha).toBeGreaterThan(0.001);
    expect(a.alpha).toBeLessThan(0.1);
    frames(MS);
    expect(a.alpha).toBe(1);
  });

  it('keeps the alpha a name reached through a redraw mid-fade, destroys its old objects at once, and goes on to full', () => {
    const a = scene.add.rectangle(100, 100, 10, 10);
    const gone = destroys(a);
    draw('g', { a: [a] });
    frames(MS / 2);
    const reached = a.alpha;
    const b = scene.add.rectangle(100, 100, 10, 10);
    draw('g', { a: [b] });
    expect(gone.count).toBe(1);
    expect(a.scene).toBeUndefined();
    expect(b.alpha).toBeCloseTo(reached, 5);
    frames(MS / 2);
    expect(b.alpha).toBe(1);
  });

  it('shows a name drawn again at full strength at once: a clock\'s tick restarts no fade', () => {
    const a = scene.add.rectangle(100, 100, 10, 10);
    draw('g', { a: [a] });
    frames(MS);
    expect(a.alpha).toBe(1);
    frames(1000);
    const b = scene.add.rectangle(100, 100, 10, 10);
    draw('g', { a: [b] });
    expect(b.alpha).toBe(1);
    expect(fades.busy).toBeFalse();
  });

  it('fades a name gone from a draw out, input off from that moment, then destroys it once; other groups are left alone', () => {
    const a = square(400, 400);
    const other = scene.add.rectangle(100, 100, 10, 10);
    const gone = destroys(a);
    draw('g', { a: [a] });
    draw('h', { o: [other] });
    frames(MS);
    draw('g', {});
    expect(a.input).toBeFalsy();
    expect(fades.leaving(a)).toBeTrue();
    expect(a.alpha).toBe(1);
    frames(MS / 2);
    expect(a.alpha).toBeCloseTo(0.5, 5);
    expect(a.scene).toBeDefined();
    frames(MS / 2);
    expect(a.scene).toBeUndefined();
    expect(gone.count).toBe(1);
    expect(fades.owns(a)).toBeFalse();
    expect(other.scene).toBeDefined();
    expect(fades.owns(other)).toBeTrue();
    frames(MS);
    expect(gone.count).toBe(1);
  });

  it('takes a press on a button in its very first frame, at the start of its fade', () => {
    const a = square(400, 400);
    draw('g', { a: [a] });
    pressableNow(scene);
    expect(a.alpha).toBeLessThan(0.01);
    mouse(game, 'down', 400, 400);
    mouse(game, 'up', 400, 400);
    expect(a.taps).toBe(1);
  });

  it('gives a leaving button no press: neither a new one nor one begun on it before it left', () => {
    // the same button kept: a press and release fires, so the setup can fire
    const kept = square(400, 400);
    draw('g', { a: [kept] });
    pressableNow(scene);
    mouse(game, 'down', 400, 400);
    mouse(game, 'up', 400, 400);
    expect(kept.taps).toBe(1);
    // pressed, then it leaves under the finger, then released on it
    mouse(game, 'down', 400, 400);
    frames(100);
    draw('g', {});
    mouse(game, 'up', 400, 400);
    expect(kept.taps).toBe(1);
    // a fresh press and release on it while it fades
    mouse(game, 'down', 400, 400);
    mouse(game, 'up', 400, 400);
    expect(kept.taps).toBe(1);
    expect(kept.scene).withContext('still fading').toBeDefined();
  });

  it('lets a leaving object over a new one swallow nothing: the new one under it takes the press', () => {
    // made first: a headless game hit-tests in making order, so it would win the press if it took input
    const old = square(400, 400);
    draw('g', { old: [old] });
    frames(MS);
    const fresh = square(400, 400);
    draw('g', { fresh: [fresh] });
    pressableNow(scene);
    mouse(game, 'down', 400, 400);
    mouse(game, 'up', 400, 400);
    expect(old.taps).toBe(0);
    expect(fresh.taps).toBe(1);
  });

  it('keeps a leaving object last among the objects of its depth while it fades, over what is drawn after it left, through a draw or none; depths stay', () => {
    /** The display list in the order the renderer draws it. */
    const drawn = (): Phaser.GameObjects.GameObject[] => {
      scene.children.queueDepthSort();
      scene.children.depthSort();
      return [...scene.children.list];
    };
    const notice = scene.add.rectangle(100, 100, 10, 10);
    const other = scene.add.rectangle(200, 100, 10, 10);
    const over = scene.add.rectangle(300, 100, 10, 10).setDepth(5);
    draw('home', { notice: [notice], other: [other] });
    frames(MS);
    draw('home', { other: [other] });
    frames(16);
    // the scene draws a new opaque backdrop at the notice's depth, then hands the helper another name
    const backdrop = scene.add.rectangle(400, 300, 800, 600);
    const fresh = scene.add.rectangle(500, 100, 10, 10);
    draw('home', { other: [other], fresh: [fresh] });
    let list = drawn();
    expect(list.indexOf(notice)).toBeGreaterThan(list.indexOf(backdrop));
    expect(list.indexOf(notice)).toBeGreaterThan(list.indexOf(fresh));
    expect(list.indexOf(notice)).toBeLessThan(list.indexOf(over));
    // drawn again with no draw of the helper: the next frame puts the notice back on top of its depth
    const later = scene.add.rectangle(400, 300, 800, 600);
    frames(16);
    list = drawn();
    expect(list.indexOf(notice)).toBeGreaterThan(list.indexOf(later));
    expect(list.indexOf(notice)).toBeLessThan(list.indexOf(over));
    expect(notice.alpha).toBeGreaterThan(0);
    expect(notice.alpha).toBeLessThan(1);
    // live objects keep their order among themselves, and no depth changed
    expect([other, backdrop, fresh, later].map(o => list.indexOf(o))).toEqual([...[other, backdrop, fresh, later].map(o => list.indexOf(o))].sort((a, b) => a - b));
    expect([notice, other, backdrop, fresh, later, over].map(o => o.depth)).toEqual([0, 0, 0, 0, 0, 5]);
  });

  it('takes the input off a leaving container\'s children too', () => {
    const child = scene.add.rectangle(0, 0, 50, 50).setInteractive();
    const box = scene.add.container(400, 400, [child]);
    draw('g', { box: [box] });
    frames(16);
    draw('g', {});
    expect(child.input).toBeFalsy();
  });

  it('brings back a name that left mid-fade-out with one copy only: the old one goes at once, the new one starts from the old one\'s alpha', () => {
    const a = scene.add.rectangle(100, 100, 10, 10);
    const gone = destroys(a);
    draw('g', { a: [a] });
    frames(MS);
    draw('g', {});
    frames(MS / 4);
    const reached = a.alpha;
    expect(reached).toBeGreaterThan(0);
    expect(reached).toBeLessThan(1);
    const b = scene.add.rectangle(100, 100, 10, 10);
    draw('g', { a: [b] });
    expect(gone.count).toBe(1);
    expect(scene.children.list.filter(o => o === a || o === b)).toEqual([b]);
    expect(b.alpha).toBeCloseTo(reached, 5);
    frames(MS);
    expect(b.alpha).toBe(1);
  });

  it('multiplies an object\'s own alpha, never replaces it', () => {
    const a = scene.add.rectangle(100, 100, 10, 10).setAlpha(0.5);
    draw('g', { a: [a] });
    frames(MS / 2);
    expect(a.alpha).toBeCloseTo(0.25, 5);
    frames(MS / 2);
    expect(a.alpha).toBe(0.5);
    draw('g', {});
    frames(MS / 2);
    expect(a.alpha).toBeCloseTo(0.25, 5);
  });

  it('keeps an object handed again under another name, which fades it in: a board row that shows only once its slide ends', () => {
    const row = scene.add.rectangle(100, 100, 10, 10);
    const rest = scene.add.rectangle(100, 200, 10, 10);
    draw('board', { board: [row, rest] });
    frames(MS);
    draw('board', { board: [rest], fresh: [row] });
    expect(row.scene).toBeDefined();
    expect(rest.alpha).toBe(1);
    expect(row.alpha).toBeLessThan(0.01);
    frames(MS);
    expect(row.alpha).toBe(1);
    expect(fades.owns(row)).toBeTrue();
  });

  it('does not throw for an object destroyed by someone else while it fades', () => {
    const a = scene.add.rectangle(100, 100, 10, 10);
    draw('g', { a: [a] });
    a.destroy();
    expect(() => frames(MS / 2)).not.toThrow();
    expect(() => draw('g', {})).not.toThrow();
    expect(() => frames(2 * MS)).not.toThrow();
    expect(fades.owns(a)).toBeFalse();
  });

  it('costs nothing on a tick with nothing fading', () => {
    const a = scene.add.rectangle(100, 100, 10, 10);
    draw('g', { a: [a] });
    frames(MS);
    const set = spyOn(a, 'setAlpha').and.callThrough();
    frames(100 * MS);
    expect(set).not.toHaveBeenCalled();
    expect(fades.busy).toBeFalse();
  });

  it('destroys what still shows or fades at the scene\'s end, each object once', async () => {
    const shown = scene.add.rectangle(100, 100, 10, 10);
    const leaving = scene.add.rectangle(200, 100, 10, 10);
    const counts = [destroys(shown), destroys(leaving)];
    draw('g', { shown: [shown], leaving: [leaving] });
    frames(16);
    draw('g', { shown: [shown] });
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => fades.clear());
    scene.scene.restart();
    await clock.play(48);
    expect(shown.scene).toBeUndefined();
    expect(leaving.scene).toBeUndefined();
    expect(counts.map(c => c.count)).toEqual([1, 1]);
    expect(fades.owns(shown) || fades.owns(leaving)).toBeFalse();
  });

  it('leaks nothing over a hundred redraws, the names coming and going', () => {
    const base = scene.children.list.length;
    for (let i = 0; i < 100; i++) {
      const parts: Record<string, Phaser.GameObjects.GameObject[]> = { clock: [scene.add.rectangle(100, 100, 10, 10)] };
      if (i % 3 === 0) parts['toast'] = [scene.add.rectangle(200, 100, 10, 10), scene.add.rectangle(200, 120, 10, 10)];
      if (i % 7 < 3) parts['board'] = [scene.add.rectangle(300, 100, 10, 10)];
      draw('hud', parts);
      frames(48); // faster than a fade: names leave and come back mid-fade
      // the clock once, at most two toasts and one board still fading out, and their copies shown
      expect(scene.children.list.length - base).toBeLessThanOrEqual(1 + 2 * 2 + 2);
    }
    draw('hud', {});
    frames(MS);
    expect(scene.children.list.length).toBe(base);
  });
});
