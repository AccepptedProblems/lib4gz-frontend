import Phaser from 'phaser';
import { C } from '../constants';
import { HOOKS } from '../engine/fakes';
import { createHook } from '../look/hook';
import { openSans } from '../testing/fonts';
import { SpecClock } from '../testing/spec-clock';
import { hookRoom, movedBox, tagShift } from './round-stage';

const R = C.round;
const T = C.tag;
const STAGE = C.ui.stage;
const XS = HOOKS.map(h => h.x);

/**
 * The round's hook tags at the extremes: an answer is never cut and never hidden. Each hook gets the room the scene gives
 * it (`hookRoom`), then the scene's move (`tagShift`): the whole answer on the stage, nothing under Back or the badge.
 */
describe('tangerine fisher round tags', () => {
  let game: Phaser.Game;
  let scene: Phaser.Scene;
  const clock = new SpecClock();
  class ProbeScene extends Phaser.Scene { constructor() { super('RoundTags'); } }

  beforeAll(async () => {
    await openSans();
    game = new Phaser.Game({ type: Phaser.HEADLESS, width: STAGE.w, height: STAGE.h, audio: { noAudio: true }, banner: false, scene: [ProbeScene] });
    await clock.take(game);
    scene = game.scene.getScene('RoundTags');
  });
  afterAll(async () => { await clock.destroy(game); });

  const squash = (t: string): string => t.normalize('NFC').replace(/\s+/g, '');
  const CASES: Record<string, string> = {
    'one letter': 'A',
    '200 W': 'W'.repeat(200),
    '200 Vietnamese capitals, no spaces': 'ỰẰẪỆỒỮ'.repeat(34).slice(0, 200),
    '100 emoji': Array.from({ length: 100 }, (_, i) => ['😀', '🐟', '🎣', '🌊'][i % 4]).join(''),
    '200 U+FDFD': '﷽'.repeat(200),
  };
  const backRight = R.back.x + R.back.w / 2;
  const badgeLeft = R.badge.x - R.badge.w / 2;

  for (const [name, text] of Object.entries(CASES)) for (const fine of [false, true]) {
    it(`puts ${name} whole on the stage at every hook, never under Back or the badge${fine ? ', with the key\'s number on every tag' : ''}`, () => {
      const boxes = HOOKS.map((p, i) => {
        const room = hookRoom(p.x, XS);
        const hook = createHook(scene, p, undefined, room);
        hook.setState({ answer: text, key: fine ? i + 1 : null });
        expect(squash(hook.lines.join(''))).withContext(`${name}@${i}`).toBe(squash(text));
        expect(hook.lines.some(l => l.includes('…'))).withContext(`${name}@${i}`).toBeFalse();
        const box = movedBox(hook.tagBox!, p.x, tagShift(hook.tagBox!, p.x, room.wide));
        hook.destroy();
        const ctx = `${name}@${i}: ${JSON.stringify(box)}`;
        expect(box.top).withContext(ctx).toBeGreaterThanOrEqual(T.edge - 0.01);
        expect(box.bottom).withContext(ctx).toBeLessThanOrEqual(STAGE.h - T.edge + 0.01);
        expect(box.left).withContext(ctx).toBeGreaterThanOrEqual(0);
        expect(box.right).withContext(ctx).toBeLessThanOrEqual(STAGE.w);
        if (box.left < backRight || box.right > badgeLeft) expect(box.top).withContext(`${ctx} under the bar`).toBeGreaterThanOrEqual(R.barBottom - 0.01);
        return box;
      });
      for (let i = 1; i < boxes.length; i++) expect(boxes[i - 1].right).withContext(`${name} tags ${i - 1} and ${i}`).toBeLessThan(boxes[i].left);
    });
  }

  for (const [name, text] of Object.entries(CASES)) {
    it(`keeps ${name} where it stands, and its tap box, whether or not a number shows: the number is decoration`, () => {
      HOOKS.forEach((p, i) => {
        const room = hookRoom(p.x, XS);
        const hook = createHook(scene, p, undefined, room);
        hook.setState({ answer: text, key: null });
        const plain = { ...hook.tagBox! };
        const move = tagShift(plain, p.x, room.wide);
        const placed = movedBox(plain, p.x, move);
        hook.setState({ key: i + 1 });
        expect(hook.tagBox).withContext(`${name}@${i} box`).toEqual(plain);
        expect(tagShift(hook.tagBox!, p.x, room.wide)).withContext(`${name}@${i} move`).toEqual(move);
        expect(movedBox(hook.tagBox!, p.x, move)).withContext(`${name}@${i} placed`).toEqual(placed);
        hook.destroy();
      });
    });
  }

  it('moves an end tag inward when its room has space, else down under the bar, else scales it to fit', () => {
    const wide = hookRoom(HOOKS[0].x, XS).wide;
    // narrow enough to clear Back inside its room: it moves right, just clear, and keeps its height
    const narrow = { left: backRight - 20, right: backRight + 160, top: 60, bottom: 292 };
    const a = tagShift(narrow, backRight + 70, wide + 100);
    expect(a.dy).toBe(0);
    expect(narrow.left + a.dx).toBe(backRight + T.edge);
    // too wide to clear it: it comes down to the bar's bottom
    const full = { left: HOOKS[0].x - wide / 2, right: HOOKS[0].x + wide / 2, top: 60, bottom: 292 };
    const b = movedBox(full, HOOKS[0].x, tagShift(full, HOOKS[0].x, wide));
    expect(b.top).toBe(R.barBottom);
    expect(b.left).toBe(full.left);
    // a middle hook's tag clear of both only comes back on the stage
    const mid = { left: 500, right: 740, top: -40, bottom: 292 };
    expect(movedBox(mid, 620, tagShift(mid, 620, 352)).top).toBe(T.edge);
    // taller than the stage below the bar: scaled about its foot, whole
    const tall = { left: full.left, right: full.right, top: -2000, bottom: 292 };
    const m = tagShift(tall, HOOKS[0].x, wide);
    const c = movedBox(tall, HOOKS[0].x, m);
    expect(m.k).toBeLessThan(1);
    expect(c.top).toBeCloseTo(R.barBottom, 6);
    expect(c.bottom).toBeCloseTo(STAGE.h - T.edge, 6);
  });
});
