import Phaser from 'phaser';
import { C } from '../constants';
import { SpecClock } from '../testing/spec-clock';
import { DEFAULT_FISH, FISH, lookOf } from './fish-catalogue';
import { openSans } from '../testing/fonts';
import { area, Box, Rec, recording, union } from './spec-recording';
import { createFish, depthOf, Fish, fatnessOf, FISH_IDS, fishPortrait, FishState, LABEL_DEPTH, sizeOf, titleOf } from './fish';

const F = C.fish;

/** What a spec needs to look into a fish: its Graphics in the order the view makes them (tail, body, slime). */
interface Probe { fish: Fish; tail: Rec; body: Rec; slime: Rec; flipper: Phaser.GameObjects.Container; label: Phaser.GameObjects.Container; id: string }

describe('look/fish', () => {
  let game: Phaser.Game;
  let scene: Phaser.Scene;
  const recs: Rec[] = [];
  const clock = new SpecClock();

  class ProbeScene extends Phaser.Scene {
    constructor() { super('Probe'); }
  }

  beforeAll(async () => {
    await openSans();
    game = new Phaser.Game({ type: Phaser.HEADLESS, width: C.ui.stage.w, height: C.ui.stage.h, audio: { noAudio: true }, banner: false, scene: [ProbeScene] });
    await clock.take(game);
    scene = game.scene.getScene('Probe');
    recording(scene, recs);
  });

  afterAll(async () => {
    await clock.destroy(game);
  });

  /** A fish of `id` whose Graphics record, in a state. */
  function probe(id: string, state: Partial<FishState> = {}): Probe {
    const fish = createFish(scene, id);
    fish.setState({ name: 'Ngọc Ánh', ...state });
    const [flipper] = fish.object.list as Phaser.GameObjects.Container[];
    const label = fish.label;
    const [tail, body, slime] = recs.slice(-3);
    return { fish, tail, body, slime, flipper, label, id };
  }

  /** The body's own fill: the biggest fill in the fish's body colour. */
  function bodyBox(p: Probe): Box {
    const colour = lookOf(p.id).colors['body'];
    const fills = p.body.calls.filter(c => c.name.startsWith('fill') && c.colour === colour);
    return fills.map(c => c.box).sort((a, b) => area(b) - area(a))[0];
  }

  /** Everything drawn, in the fish's own space (the flipper's lift included). */
  function drawn(p: Probe): Box {
    // the tang's thin light rim is decoration round the outline, not part of the fish's length
    const halo = lookOf(p.id).halo;
    const at = (r: Rec): Box[] => r.calls.filter(c => c.colour !== halo || c.name.startsWith('fill')).map(c => ({ left: c.box.left + r.g.x, right: c.box.right + r.g.x, top: c.box.top + r.g.y + p.flipper.y, bottom: c.box.bottom + r.g.y + p.flipper.y }));
    return union([...at(p.body), ...at(p.tail), ...at(p.slime)]);
  }

  function texts(p: Probe): Phaser.GameObjects.Text[] {
    return p.label.list as Phaser.GameObjects.Text[];
  }

  it('holds the eight fish by id, and starts a new player as the tangerine', () => {
    expect(FISH_IDS).toEqual(['tangerine', 'clown', 'puffer', 'angel', 'tang', 'betta', 'koi', 'guppy']);
    expect(DEFAULT_FISH).toBe('tangerine');
    expect(new Set(FISH.map(f => f.name)).size).toBe(8);
  });

  it('draws every fish at fatness 0, 3 and 6, with the rainbow and with slime', () => {
    for (const id of FISH_IDS) {
      for (const state of [{ streak: 0 }, { streak: 3 }, { streak: 6 }, { streak: 4, rainbow: true }, { streak: 4, slimed: true }]) {
        const p = probe(id, state);
        const at = `${id} ${JSON.stringify(state)}`;
        expect(p.body.calls.length).withContext(at).toBeGreaterThan(10);
        expect(p.tail.calls.length).withContext(at).toBeGreaterThan(0);
        const box = drawn(p);
        expect(box.right - box.left).withContext(at).toBeGreaterThan(60);
        expect(box.bottom - box.top).withContext(at).toBeGreaterThan(35);
        p.fish.destroy();
      }
    }
  });

  it('is drawn about 96 long at fatness 0, and shown 0.8 of that: 20% smaller, its name at full size', () => {
    expect(F.scale).toBe(0.8);
    for (const id of FISH_IDS) {
      const p = probe(id);
      const box = drawn(p);
      expect(box.right - box.left).withContext(id).toBeGreaterThan(76);
      expect(box.right - box.left).withContext(id).toBeLessThan(116);
      expect([p.fish.object.scaleX, p.fish.object.scaleY]).withContext(id).toEqual([0.8, 0.8]);
      expect(p.label.scaleX).toBe(1);
      expect(texts(p)[0].style.fontSize).toBe(`${F.nameSize}px`);
      // a scene's own scale goes on top of it
      p.fish.setScale(2);
      expect(p.fish.object.scaleX).toBeCloseTo(1.6, 9);
      p.fish.destroy();
    }
  });

  it('swells taller and rounder at every step from 0 to the top fatness', () => {
    for (const id of FISH_IDS) {
      const p = probe(id);
      let last = { h: 0, round: 0 };
      for (let streak = 0; streak <= C.fish.maxFatness; streak++) {
        p.fish.setState({ streak });
        const b = bodyBox(p);
        const now = { h: b.bottom - b.top, round: (b.bottom - b.top) / (b.right - b.left) };
        expect(now.h).withContext(`${id} ${streak} taller`).toBeGreaterThan(last.h);
        expect(now.round).withContext(`${id} ${streak} rounder`).toBeGreaterThan(last.round);
        last = now;
      }
      expect(last.round).withContext(`${id} at the top`).toBeGreaterThan(0.75); // a plump oval
      expect(fatnessOf(25)).toBe(6);
      p.fish.destroy();
    }
  });

  /**
   * What a fish covers over its whole motion (the tail's flap, the body's bob), with the tail's real outline turned by
   * the flap: left and right as drawn facing right. In the scene's units about the fish's position, as its name is: the
   * fish's own space times its scale (`C.fish.scale`).
   */
  function reach(p: Probe): Box {
    const box: Box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    const take = (x: number, y: number, pad: number): void => {
      box.left = Math.min(box.left, x - pad); box.right = Math.max(box.right, x + pad);
      box.top = Math.min(box.top, y - pad); box.bottom = Math.max(box.bottom, y + pad);
    };
    for (let t = 0; t < 2700; t += 10) {
      p.fish.tick(t, true);
      const rot = p.tail.g.rotation;
      const [sin, cos] = [Math.sin(rot), Math.cos(rot)];
      for (const r of [p.body, p.slime]) for (const c of r.calls) for (const q of [{ x: c.box.left, y: c.box.top }, { x: c.box.right, y: c.box.bottom }]) take(q.x + r.g.x, q.y + r.g.y + p.flipper.y, 0);
      for (const c of p.tail.calls) for (const q of c.pts) take(p.tail.g.x + q.x * cos - q.y * sin, p.tail.g.y + p.flipper.y + q.x * sin + q.y * cos, c.pad);
    }
    p.fish.tick(0, false);
    const k = p.fish.object.scaleY;
    return { left: box.left * k, right: box.right * k, top: box.top * k, bottom: box.bottom * k };
  }

  it('keeps the plain fish (not its slime drips) and its name inside the 150 by 110 slot, with 2 to spare above and below, and every name clear of its fish', () => {
    const names = ['Ngọc Ánh', 'Nguyễn Thị Hương Giang', 'Đặng Quốc Thịnh Ơi', 'W'];
    for (const id of FISH_IDS) {
      for (const name of names) {
        for (let streak = 0; streak <= F.maxFatness; streak++) {
          const p = probe(id, { name, streak, rainbow: streak === 5 });
          const art = reach(p);
          const name_ = union(texts(p).map(t => t.getBounds()));
          const at = `${id} "${name}" ${streak}`;
          expect(name_.bottom).withContext(`${at}: name clear above the fish`).toBeLessThanOrEqual(art.top + 0.5);
          expect(name_.right - name_.left).withContext(at).toBeLessThanOrEqual(F.box.w);
          if (streak === 0) {
            const all = union([art, name_]);
            // a fish faces either way: the wider side counts on both
            expect(Math.max(-all.left, all.right)).withContext(`${at} half width`).toBeLessThanOrEqual(F.box.w / 2);
            expect(-all.top).withContext(`${at} above`).toBeLessThanOrEqual(F.box.h / 2 - 2);
            expect(all.bottom).withContext(`${at} below`).toBeLessThanOrEqual(F.box.h / 2 - 2);
          }
          p.fish.destroy();
        }
      }
    }
  });

  it('draws a fish 1 + f / 3 times as long as the plain one: twice at 3, three times at 6, growing at every step, and at least as fast in height', () => {
    for (const id of FISH_IDS) {
      const p = probe(id);
      const plain = drawn(p);
      const [w0, h0] = [plain.right - plain.left, plain.bottom - plain.top];
      let last = { w: 0, h: 0 };
      for (let streak = 0; streak <= F.maxFatness; streak++) {
        p.fish.setState({ streak });
        const b = drawn(p);
        const [w, h] = [b.right - b.left, b.bottom - b.top];
        const factor = 1 + streak / 3;
        expect(w / (w0 * factor)).withContext(`${id} ${streak} length ${w.toFixed(1)} against ${(w0 * factor).toFixed(1)}`).toBeGreaterThan(0.97);
        expect(w / (w0 * factor)).withContext(`${id} ${streak} length ${w.toFixed(1)} against ${(w0 * factor).toFixed(1)}`).toBeLessThan(1.03);
        expect(w).withContext(`${id} ${streak} longer`).toBeGreaterThan(last.w);
        expect(h).withContext(`${id} ${streak} taller`).toBeGreaterThan(last.h);
        expect(h / h0).withContext(`${id} ${streak} height grows at least as fast as length`).toBeGreaterThanOrEqual(w / w0 - 1e-6);
        last = { w, h };
      }
      p.fish.destroy();
    }
  });

  it('gives smaller fish the higher depth', () => {
    for (let s = 1; s <= 12; s++) expect(depthOf(s)).toBeLessThanOrEqual(depthOf(s - 1));
    expect(depthOf(0)).toBeGreaterThan(depthOf(6));
    expect(depthOf(25)).toBe(depthOf(6));
  });

  it('holds the name 1 to 2 units above its own fish, whatever the fish does', () => {
    for (const id of FISH_IDS) {
      for (const streak of [0, 3, 6]) {
        const p = probe(id, { name: 'Ngọc Ánh', streak });
        const name = union(texts(p).map(t => t.getBounds()));
        const gap = reach(p).top - name.bottom;
        expect(gap).withContext(`${id} ${streak} gap`).toBeGreaterThanOrEqual(1 - 1e-6);
        expect(gap).withContext(`${id} ${streak} gap`).toBeLessThanOrEqual(2);
        p.fish.destroy();
      }
    }
  });

  it('gives the eight fish eight different silhouettes', () => {
    const measures = FISH_IDS.map(id => {
      const p = probe(id);
      const all = drawn(p);
      const body = bodyBox(p);
      const tailBoxes = p.tail.calls.map(c => c.box);
      const tail = union(tailBoxes);
      const w = all.right - all.left;
      const h = all.bottom - all.top;
      p.fish.destroy();
      return [w, h, (body.bottom - body.top) / (body.right - body.left), (tail.right - tail.left) / w, (tail.bottom - tail.top) / h, (body.top - all.top) / h];
    });
    for (let i = 0; i < measures.length; i++) {
      for (let j = i + 1; j < measures.length; j++) {
        const far = measures[i].some((m, k) => Math.abs(m - measures[j][k]) / Math.max(Math.abs(m), Math.abs(measures[j][k]), 1e-6) > 0.12);
        expect(far).withContext(`${FISH_IDS[i]} and ${FISH_IDS[j]} differ in a measure`).toBeTrue();
      }
    }
  });

  it('adds the slime only when slimed, see-through, over the body and the tail', () => {
    for (const id of FISH_IDS) {
      const plain = probe(id, { streak: 4 });
      expect(plain.slime.calls.length).withContext(id).toBe(0);
      expect(plain.slime.g.visible).toBeFalse();
      expect(plain.tail.calls.some(c => c.colour === F.slime)).toBeFalse();
      const goo = probe(id, { streak: 4, slimed: true });
      expect(goo.slime.g.visible).toBeTrue();
      expect(goo.slime.calls.length).withContext(id).toBeGreaterThan(5);
      const gooCalls = goo.slime.calls.filter(c => c.colour === F.slime);
      expect(gooCalls.length).withContext(id).toBeGreaterThan(5);
      expect(gooCalls.every(c => c.alpha < 1)).withContext(id).toBeTrue(); // the eye is drawn again on top, opaque
      expect(goo.tail.calls.some(c => c.colour === F.slime && c.alpha < 1)).withContext(id).toBeTrue();
      goo.fish.setState({ slimed: false });
      expect(goo.slime.g.visible).toBeFalse();
      expect(goo.tail.calls.some(c => c.colour === F.slime)).toBeFalse();
      plain.fish.destroy();
      goo.fish.destroy();
    }
  });

  it('puts the rainbow on the tail in bands and on the name in a gradient, and only then', () => {
    for (const id of FISH_IDS) {
      const look = lookOf(id);
      const own = Object.values(look.colors);
      const plain = probe(id);
      const tailFills = (p: Probe): Set<number> => new Set(p.tail.calls.filter(c => c.name === 'fillPoints').map(c => c.colour));
      expect(tailFills(plain).size).withContext(id).toBeLessThanOrEqual(3);
      expect([...tailFills(plain)].every(c => own.includes(c))).withContext(id).toBeTrue();
      expect(typeof texts(plain)[0].style.color).toBe('string');
      const rainbow = probe(id, { rainbow: true });
      for (const streak of [0, 3, 6]) {
        rainbow.fish.setState({ streak });
        expect(tailFills(rainbow).size).withContext(`${id} ${streak}`).toBeGreaterThanOrEqual(5); // at least five bands
      }
      expect(typeof texts(rainbow)[0].style.color).withContext(id).not.toBe('string'); // a gradient
      rainbow.fish.setState({ rainbow: false });
      expect(tailFills(rainbow).size).withContext(id).toBeLessThanOrEqual(3);
      expect(typeof texts(rainbow)[0].style.color).toBe('string');
      plain.fish.destroy();
      rainbow.fish.destroy();
    }
  });

  it('draws an unknown id as the tangerine', () => {
    const a = probe('no-such-fish', { streak: 6 });
    const b = probe('tangerine', { streak: 6 });
    expect(a.body.calls).toEqual(b.body.calls);
    expect(a.tail.calls).toEqual(b.tail.calls);
    a.fish.destroy();
    b.fish.destroy();
  });

  it('adds the title "Vuyp" from a streak of 3 and "Pro" from 6, and none below 3', () => {
    expect(titleOf(2)).toBeNull();
    expect(titleOf(3)).toBe('Vuyp');
    expect(titleOf(5)).toBe('Vuyp');
    expect(titleOf(6)).toBe('Pro');
    const p = probe('clown', { name: 'Lan' });
    const shown = (): string[] => texts(p).map(t => t.text);
    for (let streak = 0; streak <= 12; streak++) {
      p.fish.setState({ streak });
      const want = streak >= 6 ? 'Pro' : streak >= 3 ? 'Vuyp' : null;
      expect(shown()).withContext(`streak ${streak}`).toEqual(want ? ['Lan', want] : ['Lan']);
    }
    p.fish.destroy();
  });

  it('faces the way it swims, and the name never flips', () => {
    const p = probe('koi');
    expect(p.flipper.scaleX).toBe(1);
    p.fish.setState({ facing: -1 });
    expect(p.flipper.scaleX).toBe(-1);
    expect(p.label.scaleX).toBe(1);
    p.fish.setState({ facing: 1 });
    expect(p.flipper.scaleX).toBe(1);
    p.fish.destroy();
  });

  it('moves a fish only when motion is on, and redraws only when its state changes', () => {
    const p = probe('guppy', { streak: 3 });
    p.fish.tick(0, false);
    const rest = { y: p.flipper.y, turn: p.tail.g.rotation };
    for (const t of [1, 333, 7777]) {
      p.fish.tick(t, false);
      expect({ y: p.flipper.y, turn: p.tail.g.rotation }).toEqual(rest);
    }
    const seen = new Set<number>();
    for (let t = 0; t < 2000; t += 16) {
      p.fish.tick(t, true);
      seen.add(p.tail.g.rotation);
    }
    expect(seen.size).toBeGreaterThan(20);
    expect(p.flipper.y).not.toBe(rest.y);
    // no redraw from time, from the same state again, or from facing
    const clears = (): number[] => [p.tail.clears, p.body.clears, p.slime.clears];
    const before = clears();
    p.fish.setState({ streak: 3, name: 'Ngọc Ánh' });
    p.fish.setState({ facing: -1 });
    for (let t = 2000; t < 4000; t += 16) p.fish.tick(t, true);
    expect(clears()).toEqual(before);
    // a rainbow redraws the tail and the name a few times a second, never the body
    p.fish.setState({ rainbow: true });
    const start = clears();
    for (let t = 4000; t < 5000; t += 16) p.fish.tick(t, true);
    expect(p.body.clears).toBe(start[1]);
    const redraws = p.tail.clears - start[0];
    expect(redraws).toBeGreaterThanOrEqual(2);
    expect(redraws).toBeLessThanOrEqual(5);
    // with motion off it stands still as a rainbow
    const still = p.tail.clears;
    for (let t = 5000; t < 7000; t += 16) p.fish.tick(t, false);
    expect(p.tail.clears).toBeLessThanOrEqual(still + 1);
    p.fish.destroy();
  });

  it('grows spots, peel dots and whiskers with the fish: a mark at fatness 6 is three times its size at 0', () => {
    const dots: [string, string][] = [['tangerine', 'peel'], ['puffer', 'spot'], ['guppy', 'spot']];
    for (const [id, key] of dots) {
      const colour = lookOf(id).colors[key];
      const first = (p: Probe): Box => p.body.calls.find(c => c.name === 'fillCircle' && c.colour === colour)!.box;
      const small = probe(id, { streak: 0 });
      const big = probe(id, { streak: 6 });
      const [a, b] = [first(small), first(big)];
      expect((b.right - b.left) / (a.right - a.left)).withContext(`${id} dot`).toBeGreaterThan(2.85);
      expect((b.right - b.left) / (a.right - a.left)).withContext(`${id} dot`).toBeLessThan(3.15);
      const all = (p: Probe): Box => union(p.body.calls.filter(c => c.name === 'fillCircle' && c.colour === colour).map(c => c.box));
      expect((all(big).right - all(big).left) / (all(small).right - all(small).left)).withContext(`${id} dots`).toBeGreaterThan(2.85);
      small.fish.destroy();
      big.fish.destroy();
    }
    // the tang's cheek line and the koi's whiskers are lines whose width grows too
    const width = (id: string, streak: number, pick: (c: { name: string; colour: number; pad: number; pts: unknown[] }) => boolean): number => {
      const p = probe(id, { streak });
      const w = Math.max(...p.body.calls.filter(pick).map(c => c.pad * 2));
      p.fish.destroy();
      return w;
    };
    const white = lookOf('tang').colors['white'];
    expect(width('tang', 10, c => c.name === 'strokePoints' && c.colour === white) / width('tang', 0, c => c.name === 'strokePoints' && c.colour === white)).toBeGreaterThan(2.85);
    const ink = F.ink;
    const whisker = (c: { name: string; colour: number; pts: unknown[] }): boolean => c.name === 'strokePoints' && c.colour === ink && c.pts.length === 3;
    expect(width('koi', 10, whisker)).toBeGreaterThan(width('koi', 0, whisker) * 2.5);
  });

  it('draws names on their own object above every fish, and keeps it in step with the fish', () => {
    const small = probe('koi', { streak: 0 });
    const big = probe('koi', { streak: 10 });
    for (const p of [small, big]) {
      expect(p.fish.object.list.includes(p.fish.label)).toBeFalse();
      expect(p.fish.label.list.length).toBeGreaterThan(0);
      expect(p.fish.label.depth).toBe(LABEL_DEPTH);
      for (const fish of [depthOf(0), depthOf(10)]) expect(p.fish.label.depth).toBeGreaterThan(fish);
    }
    // sorted as a scene sorts them: by depth, so both names come after both fish
    small.fish.object.setDepth(depthOf(0));
    big.fish.object.setDepth(depthOf(10));
    scene.add.existing(small.fish.object);
    scene.add.existing(big.fish.object);
    scene.add.existing(small.fish.label);
    scene.add.existing(big.fish.label);
    const order = [...scene.children.list].sort((a, b) => (a as Phaser.GameObjects.Container).depth - (b as Phaser.GameObjects.Container).depth);
    const last = (o: Phaser.GameObjects.GameObject): number => order.indexOf(o);
    for (const label of [small.fish.label, big.fish.label]) for (const body of [small.fish.object, big.fish.object]) expect(last(label)).toBeGreaterThan(last(body));
    // position and scale keep the label in step: the label keeps its size
    const gap = big.fish.label.y - big.fish.object.y;
    big.fish.setPosition(300, 400);
    expect([big.fish.label.x, big.fish.label.y]).toEqual([300, 400 + gap]);
    big.fish.setScale(1 / 3);
    expect(big.fish.label.scaleX).toBe(1);
    // the reach above the fish scales with it, the one unit of air does not
    expect(big.fish.label.y - 400).toBeCloseTo((gap + 1) / 3 - 1, 6);
    expect(sizeOf(3)).toBeCloseTo(2, 9);
    expect(sizeOf(6)).toBeCloseTo(3, 9);
    expect(sizeOf(10)).toBeCloseTo(3, 9);
    small.fish.destroy();
    big.fish.destroy();
    expect(small.fish.label.scene).toBeFalsy();
  });

  it('keeps the interface for an image to replace: a position and a portrait', () => {
    const fish = createFish(scene, 'betta');
    fish.setPosition(120, 340);
    expect([fish.object.x, fish.object.y]).toEqual([120, 340]);
    fish.destroy();
    for (const id of FISH_IDS) {
      const portrait = fishPortrait(scene, id, 100);
      expect(portrait.list.length).toBe(2);
      expect(portrait.scaleX).toBeGreaterThan(0.3);
      expect(portrait.scaleX).toBeLessThan(2.5);
      portrait.destroy();
    }
  });
  it('does nothing after destroy', () => {
    const p = probe('puffer', { streak: 2 });
    p.fish.destroy();
    const text = spyOn(scene.make, 'text').and.callThrough();
    expect(() => {
      p.fish.setState({ name: 'Late', streak: 7, rainbow: true });
      p.fish.tick(1000, true);
      p.fish.setPosition(5, 5);
      p.fish.destroy();
    }).not.toThrow();
    expect(text).not.toHaveBeenCalled();
    expect(p.fish.object.list.length).toBe(0);
  });

  it('cuts a long name between characters, never inside an emoji', () => {
    const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
    for (let n = 6; n < 30; n++) {
      for (const tail of ['😀', '👨‍👩‍👧', '🇻🇳']) {
        const p = probe('koi', { name: 'W'.repeat(n) + tail, streak: 5 });
        const shown = texts(p)[0].text;
        expect(lone.test(shown)).withContext(`${n} ${tail}: ${shown}`).toBeFalse();
        expect(shown.endsWith('…') || shown.endsWith(tail)).withContext(shown).toBeTrue();
        p.fish.destroy();
      }
    }
  });
});
