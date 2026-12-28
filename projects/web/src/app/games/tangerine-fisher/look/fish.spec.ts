import Phaser from 'phaser';
import { C } from '../constants';
import { SpecClock } from '../testing/spec-clock';
import { DEFAULT_FISH, FISH } from './fish-catalogue';
import { gameFonts, linesOf } from '../testing/fonts';
import { Box, Rec, recording, union } from './spec-recording';
import { createFish, depthOf, Fish, fatnessOf, FISH_IDS, fishPortrait, FishState, LABEL_DEPTH, levelOf, sizeOf, titleOf, TURN, turnAfter } from './fish';
import { jointOf, lengthOf } from './fish-draw';
import { Column, columnAt, FACING, Turn } from './swim-wave';

const F = C.fish;
const PRINT = C.print;
const RAINBOW_COLOURS = 8;

/** What a spec needs to look into a fish: its Graphics by what they draw, and its wave. */
interface Swim { turn: Turn; effort: number; beat: number; phase: number }
interface Probe { fish: Fish; swim: Swim; tail: Rec; body: Rec; edges: Rec[]; flipper: Phaser.GameObjects.Container; label: Phaser.GameObjects.Container }

describe('look/fish', () => {
  let game: Phaser.Game;
  let scene: Phaser.Scene;
  const recs: Rec[] = [];
  const clock = new SpecClock();

  class ProbeScene extends Phaser.Scene {
    constructor() { super('Probe'); }
  }

  beforeAll(async () => {
    await gameFonts();
    game = new Phaser.Game({ type: Phaser.HEADLESS, width: C.ui.stage.w, height: C.ui.stage.h, audio: { noAudio: true }, banner: false, scene: [ProbeScene] });
    await clock.take(game);
    scene = game.scene.getScene('Probe');
    recording(scene, recs);
  });

  afterAll(async () => {
    await clock.destroy(game);
  });

  function probe(id: string, state: Partial<FishState> = {}): Probe {
    const fish = createFish(scene, id);
    fish.setState({ name: 'Ngọc Ánh', ...state });
    const [flipper] = fish.object.list as Phaser.GameObjects.Container[];
    const [tail, body, ...edges] = recs.slice(-4);
    return { fish, swim: fish as unknown as Swim, tail, body, edges, flipper, label: fish.label };
  }

  const covers = (r: Rec): Box => union(r.calls.map(c => c.box));
  const size = (b: Box): [number, number] => [b.right - b.left, b.bottom - b.top];
  const texts = (p: Probe): Phaser.GameObjects.Text[] => p.label.list as Phaser.GameObjects.Text[];
  const nameBox = (p: Probe): Box => union(texts(p).map(linesOf));

  /** Everything drawn at rest, in the fish's own space. */
  function drawn(p: Probe): Box {
    const t = covers(p.tail);
    return union([covers(p.body), { left: t.left + p.tail.g.x, right: t.right + p.tail.g.x, top: t.top, bottom: t.bottom }]);
  }

  /** What a fish covers over its whole motion, facing right, in stage units about its position: every point it draws, through a fast swim's wave and its bob. */
  function reach(p: Probe, id: string, streak: number): Box {
    const box: Box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    const look = FISH.find(f => f.id === id)!;
    const bobs: number[] = [];
    for (let t = 0; t < 8000; t += 40) { p.fish.tick(t, true); bobs.push(p.flipper.y); }
    const [high, low] = [Math.min(...bobs), Math.max(...bobs)];
    const k = p.fish.object.scaleY;
    const at: Column = { x: 0, y: 0 };
    for (const [r, dx] of [[p.tail, jointOf(look, levelOf(streak)).x], [p.body, 0]] as [Rec, number][]) for (const q of r.calls.flatMap(c => c.pts)) {
      for (let i = 0; i < 40; i++) {
        columnAt(q.x + dx, lengthOf(look, levelOf(streak)), (i / 40) * 2 * Math.PI, look.swing ?? 1, FACING, at);
        box.left = Math.min(box.left, at.x * k); box.right = Math.max(box.right, at.x * k);
        box.top = Math.min(box.top, (q.y + at.y + high) * k); box.bottom = Math.max(box.bottom, (q.y + at.y + low) * k);
      }
    }
    return box;
  }

  it('holds the eight fish by id, and starts a new player as the tangerine', () => {
    expect(FISH_IDS).toEqual(['tangerine', 'clown', 'puffer', 'angel', 'tang', 'betta', 'koi', 'guppy']);
    expect(DEFAULT_FISH).toBe('tangerine');
    expect(new Set(FISH.map(f => f.name)).size).toBe(8);
  });

  it('changes its drawing with its title: at 3 and at 6 in a row, and at no other streak', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 25].map(levelOf)).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2]);
    const p = probe('koi');
    for (let streak = 1; streak <= 12; streak++) {
      const before = p.body.clears;
      p.fish.setState({ streak });
      expect(p.body.clears - before).withContext(`streak ${streak}`).toBe(streak === 3 || streak === 6 ? 1 : 0);
    }
    p.fish.destroy();
  });

  it('draws each size anew, never one drawing made larger: more pieces each time, its key line no thicker', () => {
    for (const id of FISH_IDS) {
      const at = [0, 3, 6].map(streak => probe(id, { streak }));
      const pieces = at.map(p => p.body.calls.length + p.tail.calls.length);
      expect(pieces[1]).withContext(id).toBeGreaterThan(pieces[0]);
      expect(pieces[2]).withContext(id).toBeGreaterThan(pieces[1]);
      const shapes = at.map(p => {
        const [w, h] = size(drawn(p));
        return w / h;
      });
      expect(new Set(shapes.map(s => s.toFixed(3))).size).withContext(`${id} proportions`).toBe(3);
      at.forEach(p => { expect(p.fish.object.scaleX).toBe(F.scale); p.fish.destroy(); });
    }
  });

  it('draws in the print\'s colours alone', () => {
    const own = [PRINT.ink, PRINT.paper, PRINT.white, PRINT.red, PRINT.yellow, PRINT.green, PRINT.indigo, PRINT.pink, PRINT.leaf, PRINT.foam];
    for (const id of FISH_IDS) for (const state of [{}, { streak: 3 }, { streak: 6 }, { slimed: true, streak: 6 }, { rainbow: true }, { edged: true }]) {
      const p = probe(id, state);
      const used = new Set([p.tail, p.body, ...p.edges].flatMap(r => r.calls.map(c => c.colour)));
      expect([...used].filter(c => !own.includes(c))).withContext(`${id} ${JSON.stringify(state)}`).toEqual([]);
      p.fish.destroy();
    }
  });

  it('is about 100 long at the start and grows with each drawing, shown at 0.8 of that, its name at full size', () => {
    expect(F.sizes).toEqual([1, 1.35, 1.75]);
    for (const id of FISH_IDS) {
      const [a, b, c] = [0, 3, 6].map(streak => {
        const p = probe(id, { streak });
        const [w, h] = size(drawn(p));
        expect(p.fish.object.scaleX).toBe(0.8);
        expect(p.label.scaleX).toBe(1);
        p.fish.destroy();
        return { w, h };
      });
      expect(a.w).withContext(id).toBeGreaterThan(70);
      expect(a.w).withContext(id).toBeLessThan(125);
      for (const [small, big] of [[a, b], [b, c]]) {
        expect(big.w / small.w).withContext(`${id} length`).toBeGreaterThan(1.15);
        expect(big.h / small.h).withContext(`${id} height`).toBeGreaterThan(1.15);
      }
    }
  });

  it('keeps the plain fish and its name inside the 150 by 110 slot, with 2 to spare above and below, and every name 1 to 3 units clear above its fish', () => {
    const names = ['Ngọc Ánh', 'Nguyễn Thị Hương Giang', 'W'];
    for (const id of FISH_IDS) for (const streak of [0, 3, 6]) for (const slimed of [false, true]) {
      const p = probe(id, { streak, slimed });
      const art = reach(p, id, streak);
      for (const name of names) {
        p.fish.setState({ name });
        const at = `${id} "${name}" ${streak} ${slimed}`;
        const label = nameBox(p);
        expect(art.top - label.bottom).withContext(`${at}: name clear above the fish`).toBeGreaterThanOrEqual(0.9);
        expect(art.top - label.bottom).withContext(`${at}: name near the fish`).toBeLessThanOrEqual(3);
        expect(size(label)[0]).withContext(at).toBeLessThanOrEqual(F.box.w);
        if (streak > 0) continue;
        const all = union([art, label]);
        expect(Math.max(-all.left, all.right)).withContext(`${at} half width`).toBeLessThanOrEqual(F.box.w / 2);
        expect(-all.top).withContext(`${at} above`).toBeLessThanOrEqual(F.box.h / 2 - 2);
        if (!slimed) expect(all.bottom).withContext(`${at} below`).toBeLessThanOrEqual(F.box.h / 2 - 2);
      }
      expect(p.fish.below()).withContext(`${id} ${streak} ${slimed} below`).toBeGreaterThanOrEqual(art.bottom - 0.01);
      expect(p.fish.below()).withContext(`${id} ${streak} ${slimed} below`).toBeLessThanOrEqual(art.bottom + 3);
      p.fish.destroy();
    }
  });

  it('turns round through four poses, its head first, smoothly', () => {
    expect(TURN.length).toBe(4);
    TURN.forEach(([front, rear], i) => {
      const at = turnAfter(i + 1)!;
      expect(at.front).toBeCloseTo(front, 9);
      expect(at.rear).toBeCloseTo(rear, 9);
    });
    const p = probe('koi');
    p.fish.tick(1000, true);
    expect(p.swim.turn).toEqual(FACING);
    p.fish.setState({ facing: -1 });
    let headAt = -1;
    let tailAt = -1;
    let last = -1;
    const end = 1000 + (1000 / F.posesPerSecond) * (TURN.length + 1);
    for (let t = 1000; t < end + 20; t += 4) {
      p.fish.tick(t, true);
      const { front, rear } = p.swim.turn;
      expect(front - last).withContext(`no jump at ${t}`).toBeLessThan(0.06);
      last = front;
      if (headAt < 0 && front > 0) headAt = t;
      if (tailAt < 0 && rear > 0) tailAt = t;
    }
    expect(headAt).toBeGreaterThan(1000);
    expect(tailAt).toBeGreaterThan(headAt);
    expect(p.swim.turn).toEqual(FACING);
    expect(p.flipper.scaleX).toBe(-1);
    expect(p.label.scaleX).toBe(1);
    p.fish.destroy();
  });

  it('goes on from where it is when it is sent back in the middle of a turn', () => {
    for (const after of [40, 90, 150, 220, 300]) {
      const p = probe('koi');
      p.fish.tick(1000, true);
      p.fish.setState({ facing: -1 });
      p.fish.tick(1000 + after, true);
      const seen = (): number[] => [p.swim.turn.front * p.flipper.scaleX, p.swim.turn.rear * p.flipper.scaleX];
      const [front, rear] = seen();
      p.fish.setState({ facing: 1 });
      expect(seen()[0]).withContext(`${after} ms`).toBeCloseTo(front, 9);
      p.fish.tick(1000 + after, true);
      expect(seen()[0]).withContext(`${after} ms`).toBeCloseTo(front, 9);
      expect(seen()[1]).withContext(`${after} ms`).toBeCloseTo(rear, 9);
      p.fish.tick(2000, true);
      expect(seen()).toEqual([1, 1]);
      p.fish.destroy();
    }
  });

  it('turns at once with motion off, and before it was ever shown', () => {
    const p = probe('koi', { facing: -1 });
    p.fish.tick(0, true);
    expect([p.swim.turn, p.flipper.scaleX]).toEqual([FACING, -1]);
    p.fish.setState({ facing: 1 });
    p.fish.tick(20, false);
    expect([p.swim.turn, p.flipper.scaleX]).toEqual([FACING, 1]);
    p.fish.destroy();
  });

  it('stays at the place it is given while it turns', () => {
    const p = probe('guppy');
    p.fish.tick(0, true);
    p.fish.setPosition(700, 500);
    p.fish.setState({ facing: -1 });
    for (let t = 0; t < 500; t += 16) {
      p.fish.tick(t, true);
      expect([p.fish.object.x, p.fish.object.y, p.flipper.x]).toEqual([700, 500, 0]);
    }
    p.fish.destroy();
  });

  it('beats wider and quicker the faster it swims, eases back to rest, and stands still with motion off', () => {
    const W = F.swim;
    const p = probe('guppy', { streak: 3 });
    const clears = [p.body.clears, p.tail.clears];
    let t = 1000;
    let x = 100;
    /** Swims for a second; the beats it made, in turns. */
    const swim = (speed: number): number => {
      let turns = 0;
      let last = p.swim.beat;
      for (let i = 0; i < 100; i++) {
        t += 10;
        x += speed / 100;
        p.fish.setPosition(x, 500);
        p.fish.tick(t, true);
        const d = p.swim.beat - last;
        turns += (d < 0 ? d + 2 * Math.PI : d) / (2 * Math.PI);
        last = p.swim.beat;
      }
      return turns;
    };
    p.fish.setPosition(x, 500);
    p.fish.tick(t, true);
    expect(swim(0)).toBeCloseTo(W.beats[0], 2);
    expect(p.swim.effort).toBeCloseTo(W.rest, 3);
    swim(W.fast);
    expect(p.swim.effort).toBeCloseTo(1, 1);
    expect(swim(W.fast)).toBeCloseTo(W.beats[1], 1);
    swim(3 * W.fast);
    expect(p.swim.effort).withContext('never past a fast swim').toBeLessThanOrEqual(1);
    swim(0);
    expect(p.swim.effort).toBeCloseTo(W.rest, 1);
    expect([p.body.clears, p.tail.clears]).withContext('moving redraws nothing').toEqual(clears);
    p.fish.tick(t + 10, false);
    expect([p.swim.effort, p.flipper.y]).toEqual([0, F.lift]);
    p.fish.destroy();
  });

  it('runs the wave from the nose to the tail, wider all the way, and none with no effort', () => {
    const at: Column = { x: 0, y: 0 };
    const peak = (x: number): { wide: number; when: number } => {
      let best = { wide: 0, when: 0 };
      for (let i = 0; i < 360; i++) {
        const y = columnAt(x, 100, (i * Math.PI) / 180, 1, FACING, at).y;
        if (y > best.wide) best = { wide: y, when: i };
      }
      return best;
    };
    const [nose, middle, tail] = [50, 0, -45].map(peak);
    expect(nose.wide).toBeLessThan(middle.wide);
    expect(middle.wide).toBeLessThan(tail.wide / 2);
    expect(nose.when).toBeLessThan(middle.when);
    for (const x of [50, 0, -45, -90]) {
      columnAt(x, 100, 1, 0, FACING, at);
      expect(at.x).toBeCloseTo(x, 9);
      expect(at.y).toBeCloseTo(0, 9);
    }
  });

  it('never lets two lines of a fish cross but at the fold of a turn', () => {
    const at: Column = { x: 0, y: 0 };
    for (let q = 0; q < 5; q += 0.1) {
      const turn = turnAfter(q)!;
      let folds = 0;
      let last = NaN;
      let way = 0;
      for (let x = -120; x <= 60; x++) {
        const now = columnAt(x, 100, 0, 1, turn, at).x;
        const step = Math.sign(now - last);
        if (step && way && step !== way) folds++;
        if (step) way = step;
        last = now;
      }
      expect(folds).withContext(`${q.toFixed(1)} poses in`).toBeLessThanOrEqual(1);
    }
  });

  it('gives smaller fish the higher depth', () => {
    for (let s = 1; s <= 12; s++) expect(depthOf(s)).toBeLessThanOrEqual(depthOf(s - 1));
    expect(depthOf(0)).toBeGreaterThan(depthOf(6));
    expect(depthOf(25)).toBe(depthOf(6));
    expect(fatnessOf(25)).toBe(6);
  });

  it('gives the eight fish eight different silhouettes', () => {
    const measures = FISH_IDS.map(id => {
      const p = probe(id);
      const [w, h] = size(drawn(p));
      const [tw, th] = size(covers(p.tail));
      const colour = FISH.find(f => f.id === id)!.body;
      const body = p.body.calls.filter(c => c.colour === colour).map(c => c.box).sort((a, b) => size(b)[0] * size(b)[1] - size(a)[0] * size(a)[1])[0];
      const top = drawn(p).top;
      p.fish.destroy();
      return [w, h, tw / w, th / h, size(body)[1] / size(body)[0], (body.top - top) / h];
    });
    for (let i = 0; i < measures.length; i++) for (let j = i + 1; j < measures.length; j++) {
      const far = measures[i].some((m, k) => Math.abs(m - measures[j][k]) / Math.max(Math.abs(m), Math.abs(measures[j][k]), 1e-6) > 0.12);
      expect(far).withContext(`${FISH_IDS[i]} and ${FISH_IDS[j]} differ in a measure`).toBeTrue();
    }
  });

  it('pours the ink over the whole back, not from the middle down', () => {
    const area = (pts: { x: number; y: number }[]): number => Math.abs(pts.reduce((n, a, i) => { const b = pts[(i + 1) % pts.length]; return n + a.x * b.y - b.x * a.y; }, 0)) / 2;
    const within = (a: Box, b: Box): boolean => a.left > b.left - 4 && a.right < b.right + 4 && a.top > b.top - 4 && a.bottom < b.bottom + 4;
    const biggest = (r: Rec, colour: number, on?: Box): Box => r.calls.filter(c => c.name === 'fillPoints' && c.colour === colour && (!on || within(c.box, on))).sort((a, b) => area(b.pts) - area(a.pts))[0].box;
    for (const id of FISH_IDS) for (const streak of [0, 3, 6]) {
      const p = probe(id, { streak });
      const body = biggest(p.body, FISH.find(f => f.id === id)!.body);
      p.fish.setState({ slimed: true });
      expect(biggest(p.body, PRINT.ink, body).top).withContext(`${id} ${streak}`).toBeLessThan(body.top + size(body)[1] * 0.15);
      p.fish.destroy();
    }
  });

  it('pours ink over a fish and its tail only when slimed, and leaves its eye showing', () => {
    const black = (r: Rec): number => r.calls.filter(c => c.colour === PRINT.ink).reduce((n, c) => Math.max(n, size(c.box)[0] * size(c.box)[1]), 0);
    for (const id of FISH_IDS) {
      const p = probe(id, { streak: 3 });
      const [body, tail] = [p.body.calls.length, p.tail.calls.length];
      const plain = black(p.tail);
      p.fish.setState({ slimed: true });
      expect(p.body.calls.length).withContext(id).toBeGreaterThan(body);
      expect(black(p.tail)).withContext(id).toBeGreaterThanOrEqual(plain);
      const pour = p.body.calls.map((c, i) => ({ c, i })).filter(({ c }) => c.colour === PRINT.ink).sort((a, b) => size(b.c.box)[0] * size(b.c.box)[1] - size(a.c.box)[0] * size(a.c.box)[1])[0];
      const whiteAfter = p.body.calls.slice(pour.i).some(c => c.colour === PRINT.white);
      expect(whiteAfter).withContext(`${id} eye over the ink`).toBeTrue();
      p.fish.setState({ slimed: false });
      expect([p.body.calls.length, p.tail.calls.length]).withContext(id).toEqual([body, tail]);
      p.fish.destroy();
    }
  });

  it('puts the rainbow on the tail in plates and on the name in a gradient, and only then', () => {
    for (const id of FISH_IDS) {
      const p = probe(id);
      const tailFills = (): number => new Set(p.tail.calls.map(c => c.colour)).size;
      const plain = p.tail.calls.length;
      expect(tailFills()).withContext(id).toBeLessThanOrEqual(3);
      expect(typeof texts(p)[0].style.color).toBe('string');
      p.fish.setState({ rainbow: true });
      for (const streak of [0, 3, 6]) {
        p.fish.setState({ streak });
        expect(tailFills()).withContext(`${id} ${streak}`).toBeGreaterThanOrEqual(5);
      }
      expect(typeof texts(p)[0].style.color).withContext(id).not.toBe('string');
      p.fish.setState({ rainbow: false, streak: 0 });
      expect(p.tail.calls.length).withContext(id).toBe(plain);
      expect(typeof texts(p)[0].style.color).toBe('string');
      p.fish.destroy();
    }
  });

  it('moves the rainbow a few times a second, on the tail and the name alone, and never with motion off', () => {
    const p = probe('guppy', { rainbow: true });
    p.fish.tick(4000, true);
    const start = [p.tail.clears, p.body.clears];
    for (let t = 4000; t < 4000 + F.rainbowMs * RAINBOW_COLOURS; t += 16) p.fish.tick(t, true);
    expect(p.body.clears).toBe(start[1]);
    expect(p.tail.clears - start[0]).toBeGreaterThanOrEqual(RAINBOW_COLOURS - 1);
    expect(p.tail.clears - start[0]).toBeLessThanOrEqual(RAINBOW_COLOURS);
    p.fish.tick(9000, false);
    const still = p.tail.clears;
    for (let t = 9000; t < 11000; t += 16) p.fish.tick(t, false);
    expect(p.tail.clears).toBe(still);
    p.fish.destroy();
  });

  it('puts one flat yellow edge round the player\'s own fish, a little past its outline, and on no other', () => {
    for (const id of FISH_IDS) {
      const p = probe(id, { streak: 3 });
      expect(p.edges.every(e => !e.g.visible)).withContext(id).toBeTrue();
      p.fish.setState({ edged: true });
      expect(p.edges.every(e => e.g.visible)).withContext(id).toBeTrue();
      expect(new Set(p.edges.flatMap(e => e.calls.map(c => c.colour)))).withContext(id).toEqual(new Set([PRINT.yellow]));
      const [inner, outer] = [covers(p.body), covers(p.edges[1])];
      expect(inner.top - outer.top).withContext(id).toBeCloseTo(6, 3);
      expect(outer.right - inner.right).withContext(id).toBeCloseTo(6, 3);
      p.fish.setState({ edged: false });
      expect(p.edges.every(e => !e.g.visible)).withContext(id).toBeTrue();
      p.fish.destroy();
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
    expect(sizeOf(3)).toBe(1.35);
    expect(sizeOf(6)).toBe(1.75);
    expect(sizeOf(10)).toBe(1.75);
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
