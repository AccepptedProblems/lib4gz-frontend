import Phaser from 'phaser';
import { C } from '../constants';
import { gameFonts, linesOf } from '../testing/fonts';
import { area, Box, Rec, recording, union } from './spec-recording';
import { SpecClock } from '../testing/spec-clock';
import { Angler, AnglerPose, anglerDesign, anglerOffset, CAST_MS, createAngler } from './angler';
import { BUBBLE, HEAD_PEG } from './angler-draw';
import { createFish, depthOf, sizeOf } from './fish';
import { createHook, fitTags, Hook, HookMode, TagFit, tagHeight, tagWideAt } from './hook';
import { Pt } from './ink';
import { HOOK_EYE, LAYER } from './layers';
import { createLurker, createPuff, createTentacle } from './lurker';
import { bagHalf, BAG, createMark, createNet, PACK_SCALE, packFish, PackItem } from './net';
import { createSea } from './sea';

const T = C.tag;
const SWIM = { left: 20, right: 1580, top: 200, bottom: 880 };
const WATERLINE = C.sea.waterline;
const HOOKS = [260, 620, 980, 1340].map(x => ({ x, y: 330 }));
const contrast = (text: string, back: number): number => {
  const light = (c: Phaser.Display.Color): number => [c.red, c.green, c.blue]
    .map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [a, b] = [light(Phaser.Display.Color.HexStringToColor(text)), light(Phaser.Display.Color.IntegerToColor(back))];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};
const slot = (i: number): { x: number; y: number } => ({ x: 125 + 150 * (i % 10), y: 560 + 110 * Math.floor(i / 10) });

/** The rest of the drawings on headless Phaser with the recording stand-in for Graphics: boxes, no pixels. */
describe('look/scenery', () => {
  let game: Phaser.Game;
  let scene: Phaser.Scene;
  const recs: Rec[] = [];
  const clock = new SpecClock();

  class ProbeScene extends Phaser.Scene {
    constructor() { super('Scenery'); }
  }

  beforeAll(async () => {
    await gameFonts();
    game = new Phaser.Game({ type: Phaser.HEADLESS, width: C.ui.stage.w, height: C.ui.stage.h, audio: { noAudio: true }, banner: false, scene: [ProbeScene] });
    await clock.take(game);
    scene = game.scene.getScene('Scenery');
    recording(scene, recs);
  });

  afterAll(async () => {
    await clock.destroy(game);
  });

  /** What `make` drew: the Graphics it created, in order. */
  function build<A>(make: () => A): { thing: A; made: Rec[] } {
    const from = recs.length;
    const thing = make();
    return { thing, made: recs.slice(from) };
  }

  const boxOf = (r: Rec): Box => union(r.calls.map(c => c.box));
  const signature = (r: Rec): string => JSON.stringify(r.calls.map(c => [c.name, c.colour, c.alpha, c.box]));

  describe('layers', () => {
    it('orders the layers so the jellyfish wait behind every fish, take them from over them, and hide no hook, tag or own fish', () => {
      const order = [LAYER.sea, LAYER.angler, LAYER.pale + depthOf(10), LAYER.pale + depthOf(0), LAYER.lurker, depthOf(10), depthOf(0), LAYER.grip, LAYER.label, LAYER.net, LAYER.strip, LAYER.line, LAYER.hook, LAYER.own, LAYER.own + depthOf(0), LAYER.ownGrip, LAYER.ownLabel, LAYER.tag];
      for (let i = 1; i < order.length; i++) expect(order[i]).withContext(`layer ${i}`).toBeGreaterThanOrEqual(order[i - 1]);
      expect(LAYER.lurker).toBeLessThan(depthOf(10));
      expect(LAYER.grip).toBeGreaterThan(depthOf(0)); // a tentacle coils over the fish it takes
      expect(LAYER.grip).toBeLessThan(LAYER.own); // but one at that depth would run under the own fish
      expect(LAYER.ownGrip).toBeGreaterThan(LAYER.own + depthOf(0));
      expect(LAYER.ownGrip).toBeLessThan(LAYER.ownLabel);
      expect(LAYER.own).toBeGreaterThan(LAYER.hook); // a fish at its hook sits over the hook and under the tag
      expect(LAYER.tag).toBeGreaterThan(LAYER.ownLabel); // over the biggest fish and its name
      // a tap's ring: over every fish and name, under every tag and every widget
      expect(LAYER.ripple).toBeGreaterThan(LAYER.ownLabel);
      expect(LAYER.ripple).toBeGreaterThan(LAYER.own + depthOf(0));
      expect(LAYER.ripple).toBeLessThan(LAYER.tag);
    });
  });

  describe('sea', () => {
    const plates = (r: Rec): { colour: number; box: Box }[] => r.calls.filter(c => c.name === 'fillPoints' && (C.print.water as number[]).includes(c.colour) && c.box.bottom === C.ui.stage.h);

    it('prints paper, a pier and three plates of water growing deeper over the whole stage, in the print\'s colours alone', () => {
      const { thing: sea, made } = build(() => createSea(scene, C.sea));
      const back = made[0];
      const paper = back.calls[0];
      expect([paper.colour, paper.box.left, paper.box.top, paper.box.right, paper.box.bottom]).toEqual([C.print.paper, 0, 0, C.ui.stage.w, C.ui.stage.h]);
      const water = plates(back);
      expect(water.map(w => w.colour)).toEqual([...C.print.water]);
      const light = (c: number): number => ((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255);
      for (const [i, w] of water.entries()) {
        expect([w.box.left, w.box.right]).toEqual([0, C.ui.stage.w]);
        if (i > 0) {
          expect(w.box.top).toBeGreaterThan(water[i - 1].box.top + 100);
          expect(light(w.colour)).toBeLessThan(light(water[i - 1].colour));
        }
      }
      const { water: _, ...flat } = C.print;
      const known = new Set<number>([...Object.values(flat), ...C.print.water, 0xfffdf0, 0xbe965a]); // the last two: the brush's tracks in the paper
      expect(made.flatMap(r => r.calls).filter(c => !known.has(c.colour))).toEqual([]);
      expect(sea.object.depth).toBe(LAYER.sea);
      sea.destroy();
    });

    it('draws the same print every time: its baked texture is shared, and its first pass only measures', () => {
      const a = build(() => createSea(scene, C.sea));
      const b = build(() => createSea(scene, C.sea));
      expect(a.made.map(signature)).toEqual(b.made.map(signature));
      a.thing.destroy();
      b.thing.destroy();
    });

    it('places its water, pier and wave boards by the waterline it is given, and the rainbow waves by the seabed', () => {
      const tops = [190, 260].map(waterline => {
        const { thing: sea, made } = build(() => createSea(scene, { waterline, seabedY: C.sea.seabedY }));
        expect(plates(made[0])[0].box.top).withContext(`${waterline}`).toBeCloseTo(waterline, 6);
        const pier = made[0].calls.find(c => c.colour === C.print.red && c.box.left === 0 && c.box.right === C.ui.stage.w)!;
        const [, far, near, bed] = sea.object.list as Phaser.GameObjects.Graphics[];
        const at = [pier.box.top - waterline, far.y - waterline, near.y - waterline, bed.y];
        sea.destroy();
        return at;
      });
      expect(tops[1]).toEqual(tops[0]);
      expect(tops[0][3]).toBe(C.sea.seabedY);
      expect(tops[0][0]).toBe(C.sea.shoreY - 4 - C.sea.waterline); // the anglers' feet are on the boards of the pier
    });

    it('slides its boards only with motion on, the two wave boards against each other, and never shows an end of one', () => {
      const { thing: sea, made } = build(() => createSea(scene, C.sea));
      const kids = sea.object.list as Phaser.GameObjects.Graphics[];
      const xs = (): number[] => kids.map(k => k.x);
      sea.tick(0, false);
      const rest = xs();
      for (const t of [500, 4000, 99999]) { sea.tick(t, false); expect(xs()).toEqual(rest); }
      const boxes = made.map(boxOf);
      let moved = false;
      for (let t = 0; t < 20000; t += 250) {
        sea.tick(t, true);
        const now = xs();
        expect(now[0]).toBe(rest[0]);
        expect(now[1] - rest[1]).withContext(`${t}`).toBeCloseTo(rest[2] - now[2], 6);
        moved ||= Math.abs(now[1] - rest[1]) > 20;
        for (const i of [1, 2, 3]) {
          expect(now[i] + boxes[i].left).withContext(`board ${i} at ${t}`).toBeLessThanOrEqual(0);
          expect(now[i] + boxes[i].right).withContext(`board ${i} at ${t}`).toBeGreaterThanOrEqual(C.ui.stage.w);
        }
      }
      expect(moved).toBeTrue();
      expect(kids[3].y + boxes[3].bottom).toBeGreaterThanOrEqual(C.ui.stage.h);
      sea.destroy();
    });
  });

  describe('anglers', () => {
    /** The size of the body with its head, and of the head alone, in stage units. `made` is body, free arm, rod arm, rod, cord, bubble, head. */
    const silhouette = (i: number): number[] => {
      const { thing: a, made } = build(() => createAngler(scene, i, { x: 0, y: 0 }, { x: 100, y: 300 }));
      const k = a.object.scaleX;
      const head = boxOf(made[6]);
      const body = boxOf(made[0]);
      a.destroy();
      return [(body.bottom - (HEAD_PEG.y + head.top)) * k, (head.right - head.left) * k, (head.bottom - head.top) * k];
    };

    it('draws four different people, told apart by their size and head, each in a jacket of their own colour', () => {
      const all = [0, 1, 2, 3].map(silhouette);
      for (const s of all) { expect(s[0]).toBeGreaterThan(80); expect(s[0]).toBeLessThan(150); }
      for (let i = 0; i < 4; i++) {
        for (let j = i + 1; j < 4; j++) {
          const far = all[i].some((m, k) => Math.abs(m - all[j][k]) / Math.max(m, all[j][k]) > 0.05);
          expect(far).withContext(`angler ${i} and ${j} differ in a measure`).toBeTrue();
        }
      }
      expect([0, 1, 2, 3].map(i => anglerDesign(i).head)).toEqual(['turban', 'leaf-hat', 'tufts', 'buns']);
      expect(new Set([0, 1, 2, 3].map(i => anglerDesign(i).top)).size).toBe(4);
      expect(anglerDesign(99)).toBe(anglerDesign(3)); // an index is clamped
    });

    it('sits them on the pier: the jacket on the boards, the legs over the edge', () => {
      for (let i = 0; i < 4; i++) {
        const { thing: a, made } = build(() => createAngler(scene, i, { x: 0, y: 0 }, HOOKS[0]));
        const d = anglerDesign(i);
        const jacket = made[0].calls.filter(c => c.colour === d.top && c.box.right - c.box.left > 30);
        expect(jacket[0].box.bottom).withContext(`angler ${i}`).toBeLessThan(8);
        expect(made[0].calls.filter(c => c.colour === d.legs && c.box.bottom > 15 && c.box.top < 0).length).withContext(`angler ${i}`).toBeGreaterThanOrEqual(2);
        expect(boxOf(made[0]).bottom).withContext(`angler ${i}`).toBeGreaterThan(20);
        a.destroy();
      }
    });

    type Piece = Phaser.GameObjects.Container;
    function pieces(a: Angler): { figure: Piece; group: Piece; head: Piece; bubble: Piece } {
      const [figure, bubble] = a.object.list as Piece[];
      const [, group, head] = figure.list as Piece[];
      return { figure, group, head, bubble };
    }

    it('shows the one who asks by a raised hand and a speech bubble, and nobody else', () => {
      const { thing: a, made } = build(() => createAngler(scene, 1, { x: 400, y: 170 }, HOOKS[1]));
      const [, free] = [made[0], made[1]];
      const idleArm = signature(free);
      const idleTop = boxOf(free).top;
      expect(pieces(a).bubble.visible).toBeFalse();
      a.setState({ pose: 'asking' });
      expect(pieces(a).bubble.visible).toBeTrue();
      expect(signature(free)).not.toBe(idleArm);
      expect(boxOf(free).top).toBeLessThan(idleTop - 30); // the hand goes up
      a.setState({ pose: 'idle' });
      expect(pieces(a).bubble.visible).toBeFalse();
      expect(signature(free)).toBe(idleArm);
      a.destroy();
    });

    it('keeps the asker\'s speech bubble clear of a tall tag in front of it, on the stage', () => {
      for (const i of [0, 1, 2, 3]) {
        const feet = { x: HOOKS[i].x - anglerOffset(i), y: C.sea.shoreY };
        const { thing: a } = build(() => createAngler(scene, i, feet, HOOKS[i]));
        a.setState({ pose: 'asking' });
        const body = (): Box => {
          const bubble = pieces(a).bubble;
          const q = bubble.list[1] as Phaser.GameObjects.Text;
          const k = a.object.scaleX;
          return {
            left: a.object.x + k * (bubble.x + q.x - BUBBLE.w / 2), right: a.object.x + k * (bubble.x + q.x + BUBBLE.w / 2),
            top: a.object.y + k * (bubble.y - BUBBLE.gap - BUBBLE.h), bottom: a.object.y + k * (bubble.y - BUBBLE.gap),
          };
        };
        const beside = body();
        // the tallest, widest tag over this hook: the shore's top to the hook's foot, the widest a tag gets
        const tag: Box = { left: HOOKS[i].x - 177, right: HOOKS[i].x + 177, top: 20, bottom: HOOKS[i].y - T.lift };
        a.setState({ avoid: tag });
        const b = body();
        const clear = b.right <= tag.left - 8 + 1e-6 || b.left >= tag.right + 8 - 1e-6 || b.bottom <= tag.top - 8 + 1e-6 || b.top >= tag.bottom + 8 - 1e-6;
        expect(clear).withContext(`angler ${i}: ${JSON.stringify([b, tag])}`).toBeTrue();
        expect(b.left).withContext(`angler ${i}`).toBeGreaterThanOrEqual(0);
        expect(b.right).withContext(`angler ${i}`).toBeLessThanOrEqual(C.ui.stage.w);
        expect(b.top).withContext(`angler ${i}`).toBeGreaterThanOrEqual(0);
        // a tag it was never in the way of, and no tag at all, leave it where it was
        a.setState({ avoid: { left: HOOKS[i].x - 70, right: HOOKS[i].x + 70, top: 240, bottom: 292 } });
        expect(body()).toEqual(beside);
        a.setState({ avoid: null });
        expect(body()).toEqual(beside);
        a.destroy();
      }
    });

    it('turns the other three to the asker by the head alone: mirrored to the asker\'s side, the body and the rod where they were', () => {
      const { thing: a, made } = build(() => createAngler(scene, 1, { x: 700, y: C.sea.shoreY }, HOOKS[1]));
      const plain = signature(made[6]);
      const body = signature(made[0]);
      a.tick(0, false);
      const tip = { ...a.tip };
      const eyes = (): number[] => made[6].calls.filter(c => c.name === 'fillCircle' && c.colour === C.print.ink).map(c => (c.box.left + c.box.right) / 2);
      const middle = (eyes()[0] + eyes()[1]) / 2;
      expect(Math.abs(middle)).toBeLessThan(1.5); // facing the viewer
      for (const look of [1, -1] as const) {
        a.setState({ look });
        a.tick(0, false);
        expect(signature(made[6])).not.toBe(plain);
        expect((eyes()[0] + eyes()[1]) / 2).toBeGreaterThan(middle + 3); // drawn turned to +x
        expect(pieces(a).head.scaleX).toBe(look); // and mirrored for an asker on the left
        expect(signature(made[0])).toBe(body);
        expect(pieces(a).figure.scaleX).toBe(1);
        expect(a.tip).toEqual(tip);
      }
      a.setState({ look: 0 });
      expect(signature(made[6])).toBe(plain);
      expect(pieces(a).head.scaleX).toBe(1);
      a.destroy();
    });

    it('changes its pose twelve times a second, never between', () => {
      const { thing: a } = build(() => createAngler(scene, 2, { x: 400, y: C.sea.shoreY }, HOOKS[2]));
      a.setState({ pose: 'asking' });
      const poses = new Set<string>();
      for (let t = 0; t < 2000; t += 10) { a.tick(t, true); poses.add(JSON.stringify([pieces(a).figure.rotation, pieces(a).figure.list.map(o => (o as Piece).rotation), a.tip])); }
      expect(poses.size).toBeGreaterThan(12);
      expect(poses.size).toBeLessThanOrEqual(24);
      a.destroy();
    });

    it('hangs its rod tip over its hook and runs a line down to the hook\'s eye once cast', () => {
      for (let i = 0; i < 4; i++) {
        const feet = { x: HOOKS[i].x - anglerOffset(i), y: C.sea.shoreY };
        const { thing: a, made } = build(() => createAngler(scene, i, feet, HOOKS[i]));
        const cord = made[4].g;
        a.tick(0, false);
        expect(a.tip.x).toBeCloseTo(HOOKS[i].x, 0); // at rest the tip hangs over the hook
        expect(a.tip.y).toBeLessThan(feet.y);
        a.setState({ pose: 'cast' });
        a.tick(0, false);
        expect(Math.abs(a.tip.x - HOOKS[i].x)).toBeLessThan(30); // the rod raised and the body leaning a little after the cast
        const length = cord.scaleY * 64;
        expect(length).toBeCloseTo(Math.hypot(HOOKS[i].x - a.tip.x, HOOKS[i].y - HOOK_EYE - a.tip.y), 0);
        a.destroy();
      }
    });

    it('winds up and flicks over CAST_MS, then keeps the line out; idle keeps it short', () => {
      const { thing: a, made } = build(() => createAngler(scene, 0, { x: 165, y: C.sea.shoreY }, HOOKS[0]));
      const cord = made[4].g;
      const { group } = pieces(a);
      a.tick(0, true);
      const shortLine = cord.scaleY * 64;
      a.setState({ pose: 'cast' });
      a.tick(1000, true); // the cast begins at the first tick after the pose is set
      const turns = new Set<number>();
      for (let t = 1000; t <= 1000 + CAST_MS + 100; t += 25) { a.tick(t, true); turns.add(group.rotation); }
      expect(Math.min(...turns)).toBeLessThan(-0.5); // the wind-up
      expect(Math.max(...turns)).toBeGreaterThan(0.1); // the flick
      expect(cord.scaleY * 64).toBeGreaterThan(shortLine * 3);
      a.tick(9000, true);
      const out = cord.scaleY * 64;
      a.tick(9500, true);
      expect(Math.abs(cord.scaleY * 64 - out)).toBeLessThan(8); // the tip rocks a little with the body
      a.destroy();
    });

    it('moves nothing with motion off: no sway, no wave, no bubble bob, the cast at its end at once', () => {
      const { thing: a } = build(() => createAngler(scene, 1, { x: 400, y: 170 }, HOOKS[1]));
      a.setState({ pose: 'asking' });
      const { group, bubble } = pieces(a);
      const state = (): string => JSON.stringify([group.rotation, bubble.y, a.tip, a.line.list.map(o => [(o as Phaser.GameObjects.Graphics).rotation, (o as Phaser.GameObjects.Graphics).scaleY])]);
      a.tick(0, false);
      const rest = state();
      for (const t of [100, 777, 5000]) { a.tick(t, false); expect(state()).toBe(rest); }
      a.setState({ pose: 'cast' });
      a.tick(10, false);
      const cast = state();
      for (const t of [11, 400, 6000]) { a.tick(t, false); expect(state()).toBe(cast); }
      a.setState({ pose: 'idle' });
      a.tick(10, false);
      const idle = state();
      a.tick(7000, true);
      expect(state()).not.toBe(idle);
      a.destroy();
    });

    it('keeps the rod in front of the body and pointing to its hook\'s side whichever way the head faces, the line running to its hook', () => {
      for (const look of [-1, 0, 1] as const) {
        const { thing: a } = build(() => createAngler(scene, 1, { x: 700, y: C.sea.shoreY }, { x: 900, y: 330 }));
        a.setState({ look });
        a.tick(0, false);
        const { figure, group } = pieces(a);
        expect(figure.list.indexOf(group)).withContext('the rod is drawn after the body').toBe(1);
        expect(a.tip.x).toBeGreaterThan(700);
        const cord = a.line.list[0] as Phaser.GameObjects.Graphics;
        expect(a.line.x).toBeCloseTo(a.tip.x, 6);
        expect(a.line.y).toBeCloseTo(a.tip.y, 6);
        a.setState({ pose: 'cast' });
        // the line's far end is the hook's eye at every step of the rocking
        for (const [t, motion] of [[0, false], [5000, true], [5400, true], [6300, true]] as [number, boolean][]) {
          a.tick(t, motion);
          const l = cord.scaleY * 64;
          expect(a.line.x - Math.sin(cord.rotation) * l).withContext(`${look} ${t}`).toBeCloseTo(900, 4);
          expect(a.line.y + Math.cos(cord.rotation) * l).withContext(`${look} ${t}`).toBeCloseTo(330 - HOOK_EYE, 4);
        }
        a.destroy();
      }
    });

    it('moves the end of the line when the hook is moved, and nothing else', () => {
      const { thing: a } = build(() => createAngler(scene, 0, { x: 165, y: C.sea.shoreY }, HOOKS[0]));
      a.setState({ pose: 'cast' });
      a.tick(0, false);
      const cord = a.line.list[0] as Phaser.GameObjects.Graphics;
      const tip = { ...a.tip };
      const full = cord.scaleY * 64;
      for (const y of [330, 250, 120]) {
        a.setHook({ x: HOOKS[0].x + 10, y });
        expect(a.tip).toEqual(tip);
        expect(cord.scaleY * 64).toBeCloseTo(Math.hypot(HOOKS[0].x + 10 - tip.x, y - HOOK_EYE - tip.y), 0);
      }
      expect(cord.scaleY * 64).toBeLessThan(full); // reeled up: the line is shorter
      a.destroy();
      expect(() => a.setHook({ x: 0, y: 0 })).not.toThrow();
    });

    it('shows a cast\'s still frame leaning, with the rod raised, where idle stands straight', () => {
      const { thing: a } = build(() => createAngler(scene, 2, { x: 400, y: C.sea.shoreY }, HOOKS[2]));
      const { figure, group } = pieces(a);
      a.tick(0, false);
      expect([figure.rotation, group.rotation]).toEqual([0, 0]);
      a.setState({ pose: 'cast' });
      a.tick(0, false);
      expect(figure.rotation).toBeGreaterThan(0.05); // a lean toward the water
      expect(group.rotation).toBeLessThan(-0.1); // the rod up
      a.destroy();
    });

    it('casts the net with no rod and no line, a thrown arm and a hand for the rope', () => {
      const { thing: a, made } = build(() => createAngler(scene, 3, { x: 1500, y: 170 }, HOOKS[3]));
      const hand = signature(made[2]);
      a.setState({ pose: 'net' });
      a.tick(0, false);
      expect(made[3].g.visible).toBeFalse(); // the rod
      expect(made[4].g.visible).toBeFalse(); // the line
      expect(signature(made[2])).not.toBe(hand);
      expect(a.hand.x).toBeGreaterThan(1500);
      expect(a.hand.y).toBeLessThan(170);
      // both arms forward and up, the body leaning into the throw, a coil of rope in the hand
      expect(made[1].calls.length).toBeGreaterThan(0);
      expect(boxOf(made[1]).right).toBeGreaterThan(30); // the other arm reaches across and forward too
      expect(pieces(a).figure.rotation).toBeGreaterThan(0.1);
      expect(made[2].calls.filter(c => c.colour === C.print.yellow).length).toBeGreaterThanOrEqual(3); // the coil
      expect(a.line.depth).toBe(LAYER.line);
      expect(a.object.depth).toBe(LAYER.angler);
      a.destroy();
    });
  });

  describe('hooks and tags', () => {
    const fitted = (text: string): TagFit => fitTags([text]).tags[0];
    const ctx = document.createElement('canvas').getContext('2d')!;
    const wide = (s: string, px: number): number => { ctx.font = `${C.ui.read.weight} ${px}px ${C.ui.read.stack}`; return ctx.measureText(s).width; };
    const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

    const sixty = 'Hà Nội là thủ đô của nước Cộng hòa xã hội chủ nghĩa Việt Nam';
    const two = 'Một đáp án rất dài, để thử việc cắt chữ cho vừa tấm thẻ. '.repeat(4).slice(0, 200);
    const noSpaces = 'Đáp_án'.repeat(40).slice(0, 200);
    const emoji = Array.from({ length: 200 }, (_, i) => ['😀', '🐟', '🎣', '🌊'][i % 4]).join('');
    const squash = (t: string): string => t.normalize('NFC').replace(/\s+/g, '');

    it('fits a 1-character, a 60-character and a 200-character option inside the tag', () => {
      expect(sixty.length).toBeGreaterThanOrEqual(60 - 1);
      expect(two.length).toBe(200);
      for (const text of ['A', sixty, two]) {
        const f = fitted(text);
        expect(f.lines.length).withContext(text).toBeGreaterThan(0);
        expect(f.px).toBeGreaterThanOrEqual(T.floorPx);
        expect(f.px).toBeLessThanOrEqual(T.startPx);
        for (const line of f.lines) expect(wide(line, f.px)).withContext(`${text}: ${line}`).toBeLessThanOrEqual(T.maxW - 2 * T.pad + 0.01);
      }
      expect(fitted('A').lines).toEqual(['A']);
      expect(fitted('A').px).toBe(T.startPx);
      expect(fitted(sixty).px).toBe(28);
      expect(fitted(two).px).toBe(24);
      expect(fitted(sixty).lines.length).toBeGreaterThan(1);
      expect(fitted(sixty).lines.join(' ')).toBe(sixty);
      // the letters shrink first: a long answer sits at the floor, and only then gains lines
      const long = fitted(two);
      expect(long.px).toBe(T.floorPx);
      expect(long.lines.length).toBeGreaterThan(T.maxLines);
    });

    it('never cuts an answer: every character stays, however long, in as many lines as it needs', () => {
      const lone2 = /^[̀-ͯ]/;
      for (const text of ['A', sixty, two, noSpaces, emoji]) {
        const f = fitted(text);
        expect(squash(f.lines.join(''))).withContext(text).toBe(squash(text));
        if (!text.includes('…')) expect(f.lines.some(l => l.includes('…'))).withContext(text).toBeFalse();
        expect(f.px).toBeGreaterThanOrEqual(T.floorPx);
        for (const line of f.lines) {
          expect(wide(line, f.px)).withContext(line).toBeLessThanOrEqual(T.maxW - 2 * T.pad + 0.01);
          expect(lone.test(line)).withContext(line).toBeFalse();
          expect(lone2.test(line)).withContext(line).toBeFalse();
        }
      }
      // a word wider than a line breaks between characters, never lost
      const word = 'W'.repeat(80);
      expect(fitted(word).lines.join('')).toBe(word);
      expect(fitted(word).lines.length).toBeGreaterThan(1);
      for (const tail of ['😀', '👨‍👩‍👧', '🇻🇳', 'é', 'ậ']) {
        for (let n = 40; n < 120; n += 7) {
          const f = fitted(`${'Ww '.repeat(n)}${tail}`);
          expect(squash(f.lines.join(''))).toBe(squash(`${'Ww '.repeat(n)}${tail}`));
          for (const line of f.lines) { expect(lone.test(line)).withContext(line).toBeFalse(); expect(lone2.test(line)).withContext(line).toBeFalse(); }
        }
      }
    });

    it('grows the tag upward from the same foot with its answer, and keeps all the text inside the box', () => {
      let last = 0;
      // a tag gets taller with its answer until the room above it runs out and the letters shrink instead
      for (const text of ['A', sixty, two, noSpaces, emoji]) {
        const { hook } = make(text);
        const box = hook.tagBox!;
        const t = hook.tag.list.find(o => o instanceof Phaser.GameObjects.Text) as Phaser.GameObjects.Text;
        const b = linesOf(t);
        expect(box.bottom).withContext(text).toBe(HOOKS[1].y - T.lift); // the foot does not move
        expect(box.right - box.left).toBeLessThanOrEqual(T.maxW + 1e-6);
        expect(b.left).withContext(text).toBeGreaterThanOrEqual(box.left - 0.5);
        expect(b.right).withContext(text).toBeLessThanOrEqual(box.right + 0.5);
        expect(b.top).withContext(text).toBeGreaterThanOrEqual(box.top - 0.5);
        expect(b.bottom).withContext(text).toBeLessThanOrEqual(box.bottom + 0.5);
        expect(t.text.split('\n').length).toBe(hook.lines.length);
        console.log(`TAG ${text.slice(0, 12)}... ${hook.lines.length} lines at ${hook.fontPx}px: ${box.right - box.left} x ${box.bottom - box.top + T.pointer}, top at y ${box.top}`);
        if (text === 'A' || text === sixty || text === two) expect(box.bottom - box.top).toBeGreaterThanOrEqual(last);
        else if (text !== emoji) expect(box.top).toBeGreaterThanOrEqual(T.edge); // the emoji need the room beside them, which a round gives (round-tags.spec)
        last = box.bottom - box.top;
        hook.destroy();
      }
    });

    function make(answer: string, mode: HookMode = 'carrying', at = HOOKS[1]): { hook: Hook; made: Rec[] } {
      const { thing, made } = build(() => createHook(scene, at));
      thing.setState({ answer, mode });
      return { hook: thing, made };
    }

    it('keeps the tag text inside the tag, the tag at most 330 wide, and above the hook toward the shore', () => {
      for (const answer of ['A', 'Hà Nội là thủ đô của nước Cộng hòa xã hội chủ nghĩa Việt Nam', 'Một đáp án rất dài, để thử việc cắt chữ cho vừa tấm thẻ. '.repeat(4).slice(0, 200)]) {
        const { hook } = make(answer);
        const text = hook.tag.list.find(o => o instanceof Phaser.GameObjects.Text) as Phaser.GameObjects.Text;
        const box = hook.tagBox!;
        const b = linesOf(text);
        expect(box.right - box.left).toBeLessThanOrEqual(T.maxW + 1e-6);
        expect(b.left).withContext(answer).toBeGreaterThanOrEqual(box.left - 0.5);
        expect(b.right).withContext(answer).toBeLessThanOrEqual(box.right + 0.5);
        expect(b.top).withContext(answer).toBeGreaterThanOrEqual(box.top - 0.5);
        expect(b.bottom).withContext(answer).toBeLessThanOrEqual(box.bottom + 0.5);
        expect(box.bottom).toBeLessThan(HOOKS[1].y); // above the hook
        expect(box.top).toBeGreaterThanOrEqual(0); // and on stage
        expect(hook.tag.depth).toBe(LAYER.tag);
        expect(hook.object.depth).toBe(LAYER.hook);
        hook.destroy();
      }
    });

    describe('stays on the stage', () => {
      const xs = HOOKS.map(h => h.x);
      const caps = 'MỘT ĐÁP ÁN RẤT DÀI ĐỂ THỬ VIỆC CẮT CHỮ CHO VỪA TẤM THẺ. '.repeat(4).slice(0, 200);
      const worst: Record<string, string> = {
        'Vietnamese capitals': caps,
        'no spaces': noSpaces,
        '200 x W': 'W'.repeat(200),
        'WWWWWWWWW x 20': 'WWWWWWWWW '.repeat(20),
        '200 x Ж': 'Ж'.repeat(200),
        'emoji': emoji,
      };
      const room = (i: number): number => HOOKS[i].y - T.lift - T.edge;
      const placed = (text: string, i: number): Hook => {
        const { thing } = build(() => createHook(scene, HOOKS[i], undefined, { wide: tagWideAt(HOOKS[i].x, xs) }));
        thing.setState({ answer: text });
        return thing;
      };

      it('gives a tag the room the caller says: its own width, up to the room beside it', () => {
        expect(tagWideAt(260, xs)).toBe(352); // the end hook has the stage's edge, but a neighbour 360 away, and the margin
        expect(tagWideAt(620, xs)).toBe(352);
        expect(tagWideAt(1340, xs)).toBe(352);
        expect(tagWideAt(60, [60])).toBe(T.maxW); // never narrower than a normal tag
      });

      it('keeps the whole answer, with its top on the stage, the letters at 24 whenever 24 fits and never under 16', () => {
        const report: string[] = [];
        for (const [name, text] of Object.entries(worst)) {
          for (const i of [0, 1]) {
            const hook = placed(text, i);
            const box = hook.tagBox!;
            expect(squash(hook.lines.join(''))).withContext(name).toBe(squash(text));
            expect(hook.fontPx).withContext(name).toBeGreaterThanOrEqual(T.minPx);
            expect(hook.fontPx).withContext(name).toBeLessThanOrEqual(T.floorPx);
            // what the fit counts is never less than the real tag, so a fit tag is on the stage
            expect(box.bottom - box.top).withContext(name).toBeLessThanOrEqual(tagHeight(hook.lines.length, hook.fontPx) + 1e-6);
            const natural = fitTags([text]).tags[0]; // the unlimited tag at the floor
            const fits24 = tagHeight(natural.lines.length, T.floorPx) <= room(i);
            if (fits24) expect(hook.fontPx).withContext(`${name}: 24 fits`).toBe(T.floorPx);
            else expect(hook.fontPx).withContext(`${name}: 24 does not fit`).toBeLessThan(T.floorPx);
            if (tagHeight(hook.lines.length, hook.fontPx) <= room(i)) expect(box.top).withContext(name).toBeGreaterThanOrEqual(T.edge);
            expect(box.left).withContext(name).toBeGreaterThanOrEqual(0);
            expect(box.right).withContext(name).toBeLessThanOrEqual(C.ui.stage.w);
            expect(box.right - box.left).withContext(name).toBeLessThanOrEqual(tagWideAt(HOOKS[i].x, xs) + 1e-6);
            const real = linesOf(hook.tag.list.find(o => o instanceof Phaser.GameObjects.Text) as Phaser.GameObjects.Text).height / hook.lines.length / hook.fontPx;
            expect(real).withContext(`${name}: a line's height over its font`).toBeLessThanOrEqual(T.lineGap);
            report.push(`${name} @${i}: ${hook.fontPx}px (line height x${real.toFixed(3)}), ${hook.lines.length} lines, ${box.right - box.left} wide, top ${box.top}${box.top < T.edge ? ` OVERFLOWS the stage by ${T.edge - box.top}` : ''}`);
            hook.destroy();
          }
        }
        console.log(`TAG-ON-STAGE\n${report.join('\n')}`);
        // the answers that can be seen whole at 16 or more are never cut off the top
        for (const name of Object.keys(worst).filter(n => n !== 'emoji')) {
          const hook = placed(worst[name], 1);
          expect(hook.tagBox!.top).withContext(name).toBeGreaterThanOrEqual(T.edge);
          hook.destroy();
        }
      });

      it('never lets two neighbours\' widest tags touch', () => {
        const a = placed(worst['emoji'], 1);
        const b = placed(worst['emoji'], 2);
        expect(a.tagBox!.right).toBeLessThan(b.tagBox!.left);
        a.destroy();
        b.destroy();
      });

      it('leaves an ordinary answer as it was: 30, 28 and 24 at a real hook', () => {
        for (const [text, px] of [['A', 30], [sixty, 28], [two, 24]] as [string, number][]) {
          const hook = placed(text, 1);
          expect(hook.fontPx).withContext(text).toBe(px);
          expect(hook.tagBox!.right - hook.tagBox!.left).toBeLessThanOrEqual(T.maxW);
          hook.destroy();
        }
      });

      it('wraps by binary search: the worst answers take a few hundred text measurements', () => {
        const measure = spyOn(CanvasRenderingContext2D.prototype, 'measureText').and.callThrough();
        const counts: string[] = [];
        let most = 0;
        for (const [name, text] of Object.entries(worst)) {
          measure.calls.reset();
          const t0 = performance.now();
          for (let i = 0; i < 5; i++) fitTags([text], T.maxW, { height: room(1), wide: tagWideAt(620, xs) });
          const ms = (performance.now() - t0) / 5;
          const n = measure.calls.count() / 5;
          most = Math.max(most, n);
          counts.push(`${name}: ${n} measures, ${ms.toFixed(1)} ms`);
        }
        console.log(`TAG-COST\n${counts.join('\n')}`);
        expect(most).toBeLessThanOrEqual(300);
      });
    });

    it('draws a locked, a right and a dimmed hook each differently, and an empty hook with no tag', () => {
      const modes: HookMode[] = ['carrying', 'locked', 'right', 'dimmed'];
      const seen = modes.map(mode => make('Paris', mode));
      const hooks = seen.map(s => signature(s.made[0]));
      const tags = seen.map(s => signature(s.made[1]));
      expect(new Set(hooks).size).toBe(4);
      expect(new Set(tags).size).toBe(4);
      const call = (i: number): Rec => seen[i].made[1];
      expect(call(2).calls.some(c => c.colour === C.print.green)).toBeTrue(); // right: green, a check
      expect(call(1).calls.some(c => c.colour === C.print.yellow)).toBeTrue(); // locked: yellow, a padlock
      expect(seen[3].hook.object.alpha).toBeLessThan(0.7); // dimmed
      // a wrong answer is still read: nothing shows through its tag, and its words stand out from it
      expect(seen[3].hook.tag.alpha).toBe(1);
      expect(call(3).calls.every(c => c.colour !== C.print.dimPlate || c.alpha === 1)).toBeTrue();
      expect(contrast(C.printText.muted, C.print.dimPlate)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(C.ui.colors.onDark, C.print.red)).withContext('a key\'s number').toBeGreaterThanOrEqual(4.5);
      expect(seen[2].made[0].calls.length).toBeGreaterThan(seen[0].made[0].calls.length + 5); // the halo
      const empty = make('');
      expect(empty.hook.lines).toEqual([]);
      expect(empty.hook.tagBox).toBeNull();
      expect(empty.made[1].calls.length).toBe(0);
      empty.hook.setState({ answer: 'Back' });
      expect(empty.hook.tagBox).not.toBeNull();
      empty.hook.setState({ answer: '' });
      expect(empty.hook.tagBox).toBeNull();
      [...seen, empty].forEach(s => s.hook.destroy());
    });

    it('draws an aimed hook apart from a carried and a locked one: a red band, no padlock, one ring, and the same fit and box', () => {
      const answers = ['Paris', 'Hà Nội là thủ đô của nước Cộng hòa xã hội chủ nghĩa Việt Nam', 'W'.repeat(200)];
      for (const answer of answers) {
        const carrying = make(answer, 'carrying');
        const aimed = make(answer, 'aimed');
        const locked = make(answer, 'locked');
        const name = answer.slice(0, 8);
        expect(signature(aimed.made[0])).withContext(name).not.toBe(signature(carrying.made[0]));
        expect(signature(aimed.made[0])).withContext(name).not.toBe(signature(locked.made[0]));
        expect(signature(aimed.made[1])).withContext(name).not.toBe(signature(carrying.made[1]));
        expect(signature(aimed.made[1])).withContext(name).not.toBe(signature(locked.made[1]));
        const tag = aimed.made[1];
        // a red band in the plate, and no padlock (its shackle is the one paper line) as the locked tag has
        const shackles = (r: Rec): number => r.calls.filter(c => c.name === 'strokePoints' && c.colour === C.print.paper).length;
        expect(tag.calls.some(c => c.colour === C.print.red)).withContext(name).toBeTrue();
        expect(shackles(tag)).withContext(name).toBe(0);
        expect(shackles(locked.made[1])).withContext(name).toBeGreaterThan(0);
        // one ring round the hook, where a locked one has two
        expect(aimed.made[0].calls.length).toBeLessThan(locked.made[0].calls.length);
        expect(aimed.made[0].calls.length).toBeGreaterThan(carrying.made[0].calls.length);
        // the fit and the tag's box are the carried ones, and the drawing stays within the carried drawing's box
        expect([aimed.hook.lines, aimed.hook.fontPx, aimed.hook.tagBox]).withContext(name).toEqual([carrying.hook.lines, carrying.hook.fontPx, carrying.hook.tagBox]);
        const a = boxOf(tag);
        const c = boxOf(carrying.made[1]);
        expect([a.left, a.right, a.top, a.bottom]).withContext(name).toEqual([c.left, c.right, c.top, c.bottom]);
        // a change of mode alone makes no new answer Text
        const first = aimed.hook.tag.list.find(o => o instanceof Phaser.GameObjects.Text);
        aimed.hook.setState({ mode: 'locked' });
        expect(aimed.hook.tag.list.find(o => o instanceof Phaser.GameObjects.Text)).toBe(first);
        [carrying, aimed, locked].forEach(x => x.hook.destroy());
      }
    });

    it('pops an aimed tag once over aimPopMs, and not at all with motion off, and again when aimed anew', () => {
      const { hook } = make('Paris', 'carrying');
      for (let t = 0; t < 600; t += 40) { hook.tick(t, true); expect(hook.tag.scaleX).toBe(1); }
      hook.setState({ mode: 'aimed' });
      hook.tick(1000, true);
      expect(hook.tag.scaleX).toBe(1); // the first tick starts the pop
      hook.tick(1000 + C.round.aimPopMs / 2, true);
      expect(hook.tag.scaleX).toBeCloseTo(1 + C.round.aimPop, 6);
      hook.tick(1000 + C.round.aimPopMs * 1.5, true);
      expect(hook.tag.scaleX).toBe(1);
      hook.tick(5000, true);
      expect(hook.tag.scaleX).toBe(1);
      expect(hook.object.scaleX).toBe(1);
      // bitten: no pop; aimed anew: pops again
      hook.setState({ mode: 'locked' });
      hook.tick(6000, true);
      hook.tick(6000 + C.round.aimPopMs / 2, true);
      expect(hook.tag.scaleX).toBe(1);
      hook.setState({ mode: 'aimed' });
      hook.tick(7000, true);
      hook.tick(7000 + C.round.aimPopMs / 2, true);
      expect(hook.tag.scaleX).toBeGreaterThan(1);
      // reduced motion: only the look changes
      hook.setState({ mode: 'carrying' });
      hook.tick(8000, false);
      hook.setState({ mode: 'aimed' });
      for (const t of [9000, 9000 + C.round.aimPopMs / 2, 9100]) { hook.tick(t, false); expect(hook.tag.scaleX).toBe(1); }
      hook.destroy();
    });

    it('keeps a tag readable beside a fish of the largest size at the hook: the tag layer is above it and its name', () => {
      const fish = createFish(scene, 'clown');
      fish.setState({ name: 'Lan', streak: 10 });
      expect(sizeOf(10)).toBe(C.fish.sizes[2]);
      const { hook } = make('Hà Nội', 'locked');
      expect(hook.tag.depth).toBeGreaterThan(LAYER.own + depthOf(0));
      expect(hook.tag.depth).toBeGreaterThan(fish.label.depth);
      expect(hook.tag.depth).toBeGreaterThan(LAYER.ownLabel);
      expect(hook.object.depth).toBeGreaterThan(LAYER.label);
      fish.destroy();
      hook.destroy();
    });

    it('draws a fish hook: an eye on a shank, a round bend, a barbed point at half the shank, about 60 tall', () => {
      const { made } = make('Paris');
      const hook = made[0];
      const b = boxOf(hook);
      expect(b.bottom - b.top).toBeGreaterThan(52);
      expect(b.bottom - b.top).toBeLessThan(70);
      expect(b.right - b.left).toBeLessThan(55);
      expect(b.top).toBeLessThanOrEqual(-HOOK_EYE); // the eye at the top
      // the wire: one line cut twice, ink then metal, that comes back up on the right
      const wire = hook.calls.filter(c => c.name === 'fillPoints' && c.pts.length > 60 && c.box.bottom - c.box.top > 40);
      expect(wire.length).toBeGreaterThanOrEqual(2);
      const pts = wire[0].pts;
      const lowest = Math.max(...pts.map(p => p.y));
      expect(lowest).toBeGreaterThan(14); // a bend about 18 deep
      // the point's tip is the highest thing drawn on the bend's far side: about half the shank, not the eye
      const tip = Math.min(...hook.calls.flatMap(c => c.pts).filter(p => p.x > 20).map(p => p.y));
      expect(tip).toBeGreaterThan(-HOOK_EYE * 0.62);
      expect(tip).toBeLessThan(-HOOK_EYE * 0.38);
      expect(Math.max(...pts.map(p => p.x))).toBeGreaterThan(30); // and the wire ends on the far side of the bend
      const across = Math.hypot(wire[1].pts[0].x - wire[1].pts[wire[1].pts.length - 1].x, wire[1].pts[0].y - wire[1].pts[wire[1].pts.length - 1].y);
      expect(across).toBeGreaterThanOrEqual(4); // metal about 5 wide between its ink edges
      expect(across).toBeLessThanOrEqual(6.5);
      // a point and a thin barb: two small filled spurs in the metal's colour, neither a big triangle
      const spurs = hook.calls.filter(c => c.name === 'fillPoints' && c.box.right - c.box.left < 14 && c.box.bottom - c.box.top < 24 && c.box.top < 0);
      expect(spurs.length).toBeGreaterThanOrEqual(2);
      expect(wire.map(c => c.colour)).toEqual([C.print.ink, C.print.paper]);
    });

    it('makes a new Text only when the answer changes: a change of mode restyles what is there', () => {
      const { hook } = make('Paris');
      const textOf = (): Phaser.GameObjects.Text | undefined => hook.tag.list.find(o => o instanceof Phaser.GameObjects.Text) as Phaser.GameObjects.Text | undefined;
      const first = textOf()!;
      const colour = first.style.color;
      for (const mode of ['locked', 'right', 'dimmed', 'carrying', 'locked'] as HookMode[]) {
        hook.setState({ mode });
        expect(textOf()).withContext(mode).toBe(first);
      }
      hook.setState({ mode: 'dimmed' });
      expect(textOf()!.style.color).not.toBe(colour);
      hook.setState({ answer: 'Rome' });
      expect(textOf()).not.toBe(first);
      expect(hook.tag.list.filter(o => o instanceof Phaser.GameObjects.Text).length).toBe(1);
      expect(first.scene).toBeFalsy(); // the old one is destroyed
      hook.destroy();
    });

    describe('the key\'s number on a tag', () => {
      const textsOf = (hook: Hook): Phaser.GameObjects.Text[] => hook.tag.list.filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text);
      it('sits on the plate\'s top-left corner, hangs past the tag\'s box (the plate alone) and clears the answer\'s text box, at every hook and at the extreme answers', () => {
        const answers = ['A', 'W'.repeat(200), 'ỰẰẪỆỒỮ'.repeat(34).slice(0, 200), emoji, '﷽'.repeat(200), sixty, two, noSpaces];
        for (const answer of answers) {
          for (let i = 0; i < 4; i++) {
            const name = `${answer.slice(0, 8)}@${i}`;
            const { hook, made } = make(answer, 'carrying', HOOKS[i]);
            const plain = { ...hook.tagBox! };
            const bare = signature(made[1]);
            hook.setState({ key: i + 1 });
            const box = hook.tagBox!;
            const [answerText, keyText] = textsOf(hook);
            expect(keyText.text).withContext(name).toBe(String(i + 1));
            // the box is the plate alone: the number never changes it
            expect(box).withContext(name).toEqual(plain);
            const k = keyText.getBounds();
            // the disc's centre is the plate's corner; its edge never reaches the answer's text box
            const cx = plain.left;
            const cy = plain.top;
            expect([k.centerX, k.centerY].map(Math.round)).withContext(name).toEqual([Math.round(cx), Math.round(cy)]);
            const a = answerText.getBounds();
            const gap = Math.hypot(Math.max(a.left - cx, 0, cx - a.right), Math.max(a.top - cy, 0, cy - a.bottom));
            expect(gap).withContext(name).toBeGreaterThan(T.key.radius + 1.5);
            expect(signature(made[1])).withContext(name).not.toBe(bare); // the disc is drawn
            hook.destroy();
          }
        }
      });

      it('changes with the key alone: no new answer Text, one Text more while a number shows, the plate as it was with none', () => {
        const { hook, made } = make('Paris', 'carrying', HOOKS[1]);
        const first = textsOf(hook)[0];
        const plain = { ...hook.tagBox! };
        const bare = signature(made[1]);
        expect(textsOf(hook).length).toBe(1);
        for (const key of [1, 3, 2, null, 4] as (number | null)[]) {
          hook.setState({ key });
          expect(textsOf(hook)[0]).withContext(`${key}`).toBe(first);
          expect(textsOf(hook).length).withContext(`${key}`).toBe(key === null ? 1 : 2);
          if (key !== null) expect(textsOf(hook)[1].text).toBe(String(key));
        }
        hook.setState({ key: null });
        expect(hook.tagBox).toEqual(plain);
        expect(signature(made[1])).toBe(bare);
        // a new answer under a key keeps the answer's Text first and the number's second
        hook.setState({ key: 2 });
        hook.setState({ answer: 'Rome' });
        expect(textsOf(hook).map(t => t.text)).toEqual(['Rome', '2']);
        // a mode change restyles and keeps the number
        hook.setState({ mode: 'locked' });
        expect(textsOf(hook).map(t => t.text)).toEqual(['Rome', '2']);
        // an empty hook has no tag and so no number; the number comes back with the answer
        hook.setState({ answer: '' });
        expect(textsOf(hook)).toEqual([]);
        expect(hook.tagBox).toBeNull();
        hook.setState({ answer: 'Back' });
        expect(textsOf(hook).map(t => t.text)).toEqual(['Back', '2']);
        hook.destroy();
      });
    });

    it('moves the hook, its tag and the tag\'s box together', () => {
      const { hook } = make('Paris');
      const box = { ...hook.tagBox! };
      hook.setPosition(HOOKS[1].x + 50, HOOKS[1].y - 120);
      expect([hook.object.x, hook.object.y]).toEqual([HOOKS[1].x + 50, HOOKS[1].y - 120]);
      expect([hook.tag.x, hook.tag.y]).toEqual([HOOKS[1].x + 50, HOOKS[1].y - 120 - T.lift]);
      expect(hook.tagBox!.left).toBeCloseTo(box.left + 50, 6);
      expect(hook.tagBox!.top).toBeCloseTo(box.top - 120, 6);
      hook.destroy();
      expect(() => hook.setPosition(1, 1)).not.toThrow();
    });

    it('pulses a right hook only with motion on', () => {
      const { hook } = make('Paris', 'right');
      hook.tick(0, false);
      const rest = [hook.object.scaleX, hook.tag.scaleX];
      for (const t of [100, 5000]) { hook.tick(t, false); expect([hook.object.scaleX, hook.tag.scaleX]).toEqual(rest); }
      hook.tick(165, true);
      expect([hook.object.scaleX, hook.tag.scaleX]).not.toEqual(rest);
      hook.destroy();
    });

    it('does nothing after destroy', () => {
      const { hook } = make('Paris');
      hook.destroy();
      expect(() => { hook.setState({ answer: 'x' }); hook.tick(1, true); hook.destroy(); }).not.toThrow();
    });
  });

  describe('the jellyfish under the answers', () => {
    const L = C.lurker;
    const HOME = { x: 620, y: L.y };

    /** Ticks from scene time `from` for `ms`, 20 ms a frame. */
    const run = (l: ReturnType<typeof createLurker>, from: number, ms: number, motion = true): number => {
      for (let t = from; t <= from + ms; t += 20) l.tick(t, motion);
      return from + ms;
    };

    it('comes up from under the sea to its place, waits there, and sinks out of sight', () => {
      const { thing: l } = build(() => createLurker(scene, HOME, 1));
      l.tick(0, true);
      expect(l.object.visible).toBeFalse();
      expect(l.object.depth).toBe(LAYER.lurker);
      l.setWaiting(true);
      let t = run(l, 0, 200);
      expect(l.object.visible).toBeTrue();
      expect(l.root.y).toBeGreaterThan(C.sea.seabedY);
      t = run(l, t, L.riseMs);
      expect(l.up).toBe(1);
      expect(Math.abs(l.root.y - HOME.y)).toBeLessThan(8);
      expect(Math.abs(l.root.x - HOME.x)).toBeLessThan(10);
      expect([l.object.x, l.object.y]).toEqual([l.root.x, l.root.y]);
      l.setWaiting(false);
      run(l, t, L.sinkMs + 40);
      expect(l.up).toBe(0);
      expect(l.object.visible).toBeFalse();
      l.destroy();
      expect(() => { l.tick(9999, true); l.setRage(1); }).not.toThrow();
    });

    it('opens its eyes wider as the time runs out, and lights flames round them in the second half', () => {
      const { thing: l, made } = build(() => createLurker(scene, HOME));
      const eyes = made[2];
      const high = (): number => Math.max(...eyes.calls.filter(c => c.colour === C.print.paper).map(c => c.box.bottom - c.box.top));
      const flames = (): number => eyes.calls.filter(c => c.colour === C.print.yellow).length;
      let last = 0;
      for (const rage of [0, 0.25, 0.5, 0.75, 1]) {
        l.setRage(rage);
        expect(high()).withContext(`${rage}`).toBeGreaterThan(last);
        last = high();
        expect(flames() > 0).withContext(`${rage}`).toBe(rage >= 0.5);
      }
      const angry = signature(eyes);
      l.setRage(7); // clamped
      expect(signature(eyes)).toBe(angry);
      l.destroy();
    });

    it('fades in place with motion off and moves nothing', () => {
      const { thing: l } = build(() => createLurker(scene, HOME, 2));
      l.setWaiting(true);
      let t = run(l, 0, L.riseMs / 2, false);
      expect(l.object.alpha).toBeGreaterThan(0.2);
      expect(l.object.alpha).toBeLessThan(0.8);
      expect(l.root).toEqual(HOME);
      t = run(l, t, L.riseMs, false);
      const pose = (): string => JSON.stringify([l.object.x, l.object.y, l.object.alpha, (l.object.list[1] as Phaser.GameObjects.Container).scaleX]);
      const rest = pose();
      expect(l.object.alpha).toBe(1);
      t = run(l, t, 3000, false);
      expect(pose()).toBe(rest);
      run(l, t, 1000, true);
      expect(pose()).not.toBe(rest);
      l.destroy();
    });

    it('runs its tentacle from the bell to the catch in one unbroken line, and coils round it only once there', () => {
      const { thing: a } = build(() => createTentacle(scene));
      const from = { x: 620, y: 590 };
      const to = { x: 300, y: 380 };
      const pieces = a.object.list.slice(0, -1) as Phaser.GameObjects.Graphics[];
      const coil = a.object.list[a.object.list.length - 1] as Phaser.GameObjects.Graphics;
      const ends = (p: Phaser.GameObjects.Graphics): Box => {
        const half = 12 * p.scaleX;
        return { left: p.x - Math.cos(p.rotation) * half, top: p.y - Math.sin(p.rotation) * half, right: p.x + Math.cos(p.rotation) * half, bottom: p.y + Math.sin(p.rotation) * half };
      };
      a.tick(1234, true);
      for (const reach of [0.3, 0.7, 1]) {
        a.place(from, to, reach, 1);
        const line = pieces.map(ends);
        expect(Math.hypot(line[0].left - from.x, line[0].top - from.y)).withContext(`${reach} starts`).toBeLessThan(2);
        for (let i = 1; i < line.length; i++) expect(Math.hypot(line[i].left - line[i - 1].right, line[i].top - line[i - 1].bottom)).withContext(`${reach} piece ${i}`).toBeLessThan(3);
        const end = line[line.length - 1];
        const left = Math.hypot(end.right - to.x, end.bottom - to.y);
        if (reach === 1) expect(left).toBeLessThan(2); else expect(left).toBeGreaterThan(40);
        expect(coil.visible).withContext(`${reach}`).toBe(reach === 1);
      }
      expect([coil.x, coil.y]).toEqual([to.x, to.y]);
      a.place(from, to, 0, 1);
      expect(a.object.visible).toBeFalse();
      a.destroy();
    });

    it('coils wider round a bigger catch with a line of the same thickness', () => {
      const { thing: a, made } = build(() => createTentacle(scene));
      const sizes = C.fish.sizes.map(size => {
        a.place({ x: 0, y: 0 }, { x: 200, y: 0 }, 1, size);
        return boxOf(made[made.length - 1]);
      });
      const tall = sizes.map(b => b.bottom - b.top);
      expect(tall[1]).toBeGreaterThan(tall[0] * 1.2);
      expect(tall[2]).toBeGreaterThan(tall[1] * 1.15);
      a.destroy();
    });

    it('leaves a cloud of ink that spreads and is gone at the end; with motion off it only fades', () => {
      const { thing: p } = build(() => createPuff(scene, { x: 300, y: 600 }, 1));
      p.play(0, true);
      const small = p.object.scaleX;
      p.play(0.5, true);
      expect(p.object.scaleX).toBeGreaterThan(small);
      expect(p.object.alpha).toBeLessThan(1);
      p.play(1, true);
      expect(p.object.alpha).toBe(0);
      p.play(0.2, false);
      const still = p.object.scaleX;
      p.play(0.9, false);
      expect(p.object.scaleX).toBe(still);
      p.destroy();
    });
  });

  describe('net', () => {
    const slots = Array.from({ length: 30 }, (_, i) => slot(i));
    // every slot with a fish three times normal size (its reach is about 150 by 100 each way)
    const NET = { left: 0, right: 1600, top: slots[0].y - 100, bottom: slots[29].y + 100 };
    const WATER = C.sea.waterline;

    it('covers every one of the 30 slots, including 3x fish in the bottom row, and is made of thin lines', () => {
      for (const s of slots) {
        expect(s.x - 145).toBeGreaterThanOrEqual(NET.left - 20);
        expect(s.x + 145).toBeLessThanOrEqual(NET.right + 20);
        expect(s.y + 98).toBeLessThanOrEqual(NET.bottom);
      }
      const { thing: net, made } = build(() => createNet(scene, NET, WATER));
      expect(net.box).toEqual(NET);
      const mesh = made.find(r => r.calls.length > 100)!;
      const b = boxOf(mesh);
      expect(b.right - b.left).toBeGreaterThanOrEqual(NET.right - NET.left);
      expect(b.bottom - b.top).toBeGreaterThanOrEqual(NET.bottom - NET.top);
      // a fish shows through: no large filled shape, only lines, knots and the rim
      const thick = (pts: Pt[]): number => {
        const next = (i: number): Pt => pts[(i + 1) % pts.length];
        const twice = Math.abs(pts.reduce((s, p, i) => s + p.x * next(i).y - next(i).x * p.y, 0));
        return twice / pts.reduce((s, p, i) => s + Math.hypot(next(i).x - p.x, next(i).y - p.y), 0);
      };
      for (const c of mesh.calls.filter(c => c.name.startsWith('fill'))) expect(thick(c.pts)).toBeLessThan(20);
      expect(mesh.calls.filter(c => c.name === 'lineBetween').length).toBeGreaterThan(100);
      expect(net.object.depth).toBe(LAYER.net);
      net.destroy();
    });

    it('climbs toward the surface as its number grows, to the waterline at 1', () => {
      const { thing: net } = build(() => createNet(scene, NET, WATER));
      let last = Infinity;
      for (const p of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
        net.setProgress(p);
        expect(net.box.top).withContext(`${p}`).toBeLessThan(last + 1e-9);
        last = net.box.top;
        expect(net.lift).toBeCloseTo(p * (NET.bottom - WATER), 6);
      }
      expect(net.box.bottom).toBeCloseTo(WATER, 6);
      net.setProgress(-3);
      expect(net.lift).toBe(0);
      net.setProgress(7);
      expect(net.box.bottom).toBeCloseTo(WATER, 6);
      net.destroy();
    });

    it('slips down on a right answer and jumps up on a repeated wrong one, back to its place after', () => {
      const { thing: net } = build(() => createNet(scene, NET, WATER));
      net.setProgress(0.5);
      net.tick(0, true);
      const base = net.lift;
      net.slip();
      net.tick(10, true);
      net.tick(60, true);
      expect(net.lift).toBeLessThan(base - 5);
      net.tick(1000, true);
      expect(net.lift).toBeCloseTo(base, 6);
      net.jump();
      net.tick(1010, true);
      net.tick(1060, true);
      expect(net.lift).toBeGreaterThan(base + 5);
      net.tick(2000, true);
      expect(net.lift).toBeCloseTo(base, 6);
      // with motion off the small moves are not shown
      net.slip();
      net.tick(2100, false);
      net.tick(2150, false);
      expect(net.lift).toBeCloseTo(base, 6);
      net.destroy();
    });

    it('loosens when safe: another mesh, with a different drawing', () => {
      const { thing: net, made } = build(() => createNet(scene, NET, WATER));
      const meshRec = made[0];
      const taut = signature(meshRec);
      net.setSafe(true);
      expect(signature(meshRec)).not.toBe(taut);
      net.setSafe(false);
      expect(signature(meshRec)).toBe(taut);
      net.destroy();
    });

    it('tears into two halves that drop, and is hauled out as a bag above the waterline: two different endings', () => {
      const { thing: net, made } = build(() => createNet(scene, NET, WATER));
      const [mesh, left, right, rope] = made;
      net.setProgress(0.5);
      const rising = { box: net.box, mesh: signature(mesh) };
      net.setOutcome('torn');
      expect(left.calls.length).toBeGreaterThan(30);
      expect(right.calls.length).toBeGreaterThan(30);
      expect(mesh.g.visible).toBeFalse();
      expect(left.g.visible && right.g.visible).toBeTrue();
      const gap = (r: Rec): Box => boxOf(r);
      expect(gap(left).right).toBeLessThan(gap(right).left + 120); // two pieces, split along the tear
      net.tick(0, true);
      const y0 = left.g.y;
      net.tick(1500, true);
      expect(left.g.y).toBeGreaterThan(y0); // the halves fall
      expect(left.g.rotation).not.toBe(right.g.rotation);
      net.setOutcome('pulled');
      expect(left.g.visible).toBeFalse();
      expect(mesh.g.visible).toBeTrue();
      expect(signature(mesh)).not.toBe(rising.mesh); // a bag
      const bag = net.box;
      expect(bag.top).toBeCloseTo(WATER + 5, 0); // the neck hangs at the waterline
      expect(bag.right - bag.left).toBeLessThan((NET.right - NET.left) * 0.7);
      expect(bag.bottom - bag.top).toBeLessThan((NET.bottom - NET.top) * 0.9);
      expect(rope.g.visible).toBeTrue();
      net.setOutcome('torn');
      expect(rope.g.visible).toBeFalse();
      net.destroy();
    });

    it('hangs the pulled bag from the granddaughter\'s rope: neck at the waterline, body in the water, on stage and clear of the other three at every point of its swing', () => {
      const stage = { w: C.ui.stage.w, h: C.ui.stage.h };
      const anglers = [0, 1, 2, 3].map(i => createAngler(scene, i, { x: HOOKS[i].x - anglerOffset(i), y: C.sea.shoreY }, HOOKS[i]));
      anglers[3].setState({ pose: 'net' });
      const hand = anglers[3].hand;
      const { thing: net, made } = build(() => createNet(scene, NET, WATER));
      const rope = made[3].g;
      net.setAnchor(hand);
      net.setOutcome('pulled');
      let least = Infinity;
      let swings = [0, 0];
      for (let t = 0; t < 9000; t += 90) {
        net.tick(t, true);
        const bag = net.box;
        swings = [Math.min(swings[0], net.swing), Math.max(swings[1], net.swing)];
        expect(bag.left).toBeGreaterThanOrEqual(0);
        expect(bag.right).toBeLessThanOrEqual(stage.w);
        expect(bag.top).toBeGreaterThanOrEqual(WATER); // the body is in the water
        expect(bag.bottom).toBeLessThanOrEqual(stage.h);
        least = Math.min(least, bag.left);
        for (const a of anglers.slice(0, 3)) expect(bag.left).withContext(`${t}`).toBeGreaterThan(a.tip.x + 60);
        // the rope: short, from her hand straight to the neck, on stage
        expect(rope.visible).toBeTrue();
        expect(rope.x).toBe(hand.x);
        expect(rope.y).toBe(hand.y);
        const len = rope.scaleY * 120;
        expect(len).toBeGreaterThan(40);
        expect(len).toBeLessThan(160);
        const end = { x: rope.x - Math.sin(rope.rotation) * len, y: rope.y + Math.cos(rope.rotation) * len };
        expect(end.x).toBeCloseTo(NET.right - 40 - BAG.w / 2, 3); // the neck, mid bag
        expect(end.y).toBeCloseTo(WATER + 5, 3);
        expect(Math.min(hand.x, end.x)).toBeGreaterThan(anglers[2].tip.x + 60);
      }
      expect(swings[0]).toBeLessThan(-0.02); // it swings both ways, a few degrees
      expect(swings[1]).toBeGreaterThan(0.02);
      expect(Math.max(-swings[0], swings[1])).toBeLessThanOrEqual(0.06);
      // size, derived from the area it is given: 480 by 300 under the waterline, the right edge a margin from the area's
      net.tick(0, false);
      const rest = net.box;
      expect(rest.right - rest.left).toBeGreaterThan(BAG.w - 2); // the outline's widest point, sampled
      expect(rest.right - rest.left).toBeLessThanOrEqual(BAG.w + 1e-6);
      expect(rest.bottom - rest.top).toBeCloseTo(BAG.h, 0);
      expect(rest.right).toBeCloseTo(NET.right - 40, 0);
      const narrow = createNet(scene, { ...NET, right: 1500 }, WATER);
      narrow.setOutcome('pulled');
      expect(narrow.box.right).toBeCloseTo(1460, 0);
      expect(narrow.box.top).toBeCloseTo(WATER + 5, 0);
      narrow.destroy();
      // motion off: no swing, carry is the identity
      expect(net.swing).toBe(0);
      expect(net.carry({ x: 1000, y: 400 })).toEqual({ x: 1000, y: 400 });
      // the cast net's box is the whole area and its pack the same
      net.setOutcome('none');
      expect(net.pack).toEqual(net.box);
      anglers.forEach(a => a.destroy());
      net.destroy();
    });

    it('packs the class into the bag: 30 fish, one 3x, every centre inside the pack area, which lies inside the bag\'s outline', () => {
      const { thing: net } = build(() => createNet(scene, NET, WATER));
      net.setOutcome('pulled');
      net.tick(0, false);
      const pack = net.pack;
      const neck = { x: (net.box.left + net.box.right) / 2, y: net.box.top };
      expect(pack.right - pack.left).toBeGreaterThanOrEqual(400);
      expect(pack.bottom - pack.top).toBeGreaterThanOrEqual(190);
      // the corners of the pack are inside the bag's outline
      for (const y of [pack.top, pack.bottom]) expect(bagHalf(y - neck.y)).withContext(`${y}`).toBeGreaterThanOrEqual((pack.right - pack.left) / 2);
      const sets: PackItem[][] = [
        Array.from({ length: 30 }, (_, i) => ({ size: i === 0 ? 3 : 1, mine: i === 5 })),
        Array.from({ length: 30 }, (_, i) => ({ size: i === 0 ? 3 : i === 1 ? 2 : 1, mine: i === 0 })),
        Array.from({ length: 30 }, (_, i) => ({ size: i === 7 ? 3 : 1, mine: i === 29 })),
        Array.from({ length: 30 }, (_, i) => ({ size: 1 + (i % 3), mine: i === 12 })), // more than fits: they overlap, nothing leaves
      ];
      for (const items of sets) {
        const at = packFish(items, pack);
        expect(at.length).toBe(30);
        at.forEach(p => {
          expect(p.scale).toBe(PACK_SCALE);
          expect(p.x).toBeGreaterThanOrEqual(pack.left);
          expect(p.x).toBeLessThanOrEqual(pack.right);
          expect(p.y).toBeGreaterThanOrEqual(pack.top);
          expect(p.y).toBeLessThanOrEqual(pack.bottom);
        });
        // the player's own fish is toward the front: in the lower half; and no other fish, which the scene draws under it, hides it
        const mi = items.findIndex(i => i.mine);
        expect(at[mi].y).toBeGreaterThan((pack.top + pack.bottom) / 2 - 1);
        const foot = (i: number): Box => ({ left: at[i].x - 48 * items[i].size * PACK_SCALE, right: at[i].x + 48 * items[i].size * PACK_SCALE, top: at[i].y - 39 * items[i].size * PACK_SCALE, bottom: at[i].y + 39 * items[i].size * PACK_SCALE });
        const own = foot(mi);
        expect(own.left).toBeGreaterThanOrEqual(pack.left - 1);
        expect(own.right).toBeLessThanOrEqual(pack.right + 1);
        // own fish is drawn at LAYER.own + depthOf, above every other fish (0 to `C.fish.maxFatness`) and the mesh, with its ring just under it
        expect(LAYER.own + depthOf(items[mi].size === 3 ? 10 : 0)).toBeGreaterThan(LAYER.net);
        expect(LAYER.mark).toBeGreaterThan(LAYER.net);
        expect(LAYER.mark).toBeLessThan(LAYER.own);
      }
      // bigger fish come first, toward the back: the 3x fish is in the upper rows
      const big = packFish(sets[0], pack);
      expect(big[0].y).toBeLessThan((pack.top + pack.bottom) / 2);
      // a swing moves every point of the pack by the same turn about the neck
      net.tick(1000, true);
      const moved = net.carry({ x: pack.left, y: pack.bottom });
      expect(Math.hypot(moved.x - neck.x, moved.y - neck.y)).toBeCloseTo(Math.hypot(pack.left - neck.x, pack.bottom - neck.y), 3);
      const ring = createMark(scene);
      expect(ring.object.depth).toBe(LAYER.mark);
      ring.place(10, 20, 3, PACK_SCALE);
      expect(ring.object.x).toBe(10);
      ring.destroy();
      net.destroy();
    });

    it('pulses the ring round the player\'s fish whichever of tick and place a scene calls first', () => {
      const t = 260 * (Math.PI / 2); // the top of the pulse
      const scaleAfter = (order: 'tick-place' | 'place-tick', motion: boolean): number => {
        const ring = createMark(scene);
        const go = { tick: () => ring.tick(t, motion), place: () => ring.place(10, 20, 3, PACK_SCALE) };
        for (const step of order.split('-') as ('tick' | 'place')[]) go[step]();
        // and a second frame, as the sheet and a scene call them every frame
        for (const step of order.split('-') as ('tick' | 'place')[]) go[step]();
        const k = ring.object.scaleX;
        ring.destroy();
        return k;
      };
      const still = scaleAfter('place-tick', false);
      expect(scaleAfter('tick-place', true)).toBeCloseTo(scaleAfter('place-tick', true), 9);
      expect(scaleAfter('tick-place', true)).toBeGreaterThan(still * 1.05); // it pulses: the ring is bigger at the top of the pulse
      expect(scaleAfter('tick-place', false)).toBeCloseTo(still, 9); // and with motion off it does not
    });

    it('puts the biggest fish of the others in the top middle of the bag, and the player\'s own in the bottom middle', () => {
      const { thing: net } = build(() => createNet(scene, NET, WATER));
      net.setOutcome('pulled');
      net.tick(0, false);
      const pack = net.pack;
      const cw = (pack.right - pack.left) / 9;
      const ch = (pack.bottom - pack.top) / 5;
      const mid = (pack.left + pack.right) / 2;
      const sets: { items: PackItem[]; prize: number }[] = [
        { items: Array.from({ length: 30 }, (_, i) => ({ size: i === 0 ? 3 : 1, mine: i === 5 })), prize: 0 },
        { items: Array.from({ length: 30 }, (_, i) => ({ size: i === 7 ? 3 : i === 8 ? 2 : 1, mine: i === 29 })), prize: 7 },
        { items: Array.from({ length: 30 }, (_, i) => ({ size: i === 0 ? 3 : i === 1 ? 2 : 1, mine: i === 0 })), prize: 1 }, // the player's own is the biggest: the next one leads
      ];
      for (const { items, prize } of sets) {
        const at = packFish(items, pack);
        const rows = Math.ceil((78 * PACK_SCALE * items[prize].size * 0.9) / ch);
        expect(Math.abs(at[prize].x - mid)).withContext(`${prize}`).toBeLessThanOrEqual(cw / 2 + 1e-6);
        expect(at[prize].y - (rows * ch) / 2).withContext(`${prize}`).toBeCloseTo(pack.top, 6); // its top edge is the pack's
        const mi = items.findIndex(i => i.mine);
        expect(Math.abs(at[mi].x - mid)).toBeLessThanOrEqual(cw);
        expect(at[mi].y).toBeGreaterThan(at[prize].y);
      }
      net.destroy();
    });

    it('runs a rope from the net to the granddaughter\'s hand', () => {
      const { thing: net, made } = build(() => createNet(scene, NET, WATER));
      const rope = made[3].g;
      const hand = { x: 1450, y: 150 };
      net.setAnchor(hand);
      net.setProgress(0.3);
      const apexY = net.box.top - 64;
      expect(rope.x).toBe(hand.x);
      expect(rope.y).toBe(hand.y);
      expect(rope.scaleY * 64).toBeCloseTo(Math.hypot(800 - hand.x, apexY - hand.y), 0);
      net.setProgress(0.9);
      expect(rope.scaleY * 64).toBeCloseTo(Math.hypot(800 - hand.x, net.box.top - 64 - hand.y), 0); // the rope follows the net up
      net.destroy();
    });

    it('moves nothing with motion off: no sway, and a tear shown at its end', () => {
      const { thing: net, made } = build(() => createNet(scene, NET, WATER));
      net.setProgress(0.4);
      net.setSafe(true);
      const state = (): string => JSON.stringify([net.box, net.lift, made.map(r => [r.g.x, r.g.y, r.g.rotation])]);
      net.tick(0, false);
      const rest = state();
      for (const t of [100, 2500]) { net.tick(t, false); expect(state()).toBe(rest); }
      net.setOutcome('torn');
      net.tick(3000, false);
      const torn = state();
      for (const t of [3100, 9000]) { net.tick(t, false); expect(state()).toBe(torn); }
      // motion off shows the end state: what motion on arrives at once the tear has played out
      const { thing: moving, made: movingMade } = build(() => createNet(scene, NET, WATER));
      moving.setProgress(0.4);
      moving.setSafe(true);
      moving.tick(0, true);
      moving.setOutcome('torn');
      moving.tick(100, true);
      moving.tick(5000, true);
      const halves = (rs: Rec[]): string => JSON.stringify([rs[1], rs[2]].map(r => [r.g.x, r.g.y, r.g.rotation, r.g.alpha]));
      expect(halves(made)).toBe(halves(movingMade));
      moving.destroy();
      net.destroy();
    });
  });
});
