import Phaser from 'phaser';
import { C } from '../constants';
import { HOOKS } from '../engine/fakes';
import { createHook, Hook } from '../look/hook';
import { gameFonts } from '../testing/fonts';
import { SpecClock } from '../testing/spec-clock';
import { fitRow, hookRoom, movedBox, TagBox, tagShift } from './round-stage';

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
    await gameFonts();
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

  const VN = 'Sông Cửu Long bồi đắp nên đồng bằng lớn nhất cả nước, chảy qua nhiều tỉnh miền Tây rồi đổ ra biển Đông. '.repeat(3);
  const [short, middle, long] = ['Sông Đà', 'Sông Mê Kông (Cửu Long)', VN.slice(0, 200)];
  /** The answers on hooks 0 to 3 as the server spreads them: two options use the middle hooks, three the first three. */
  const ROWS: Record<string, string[]> = {
    'four short': [short, 'Sông Hồng', 'A', 'B'],
    'four with one of two lines': [short, middle, 'Sông Hồng', 'Sông Đồng Nai'],
    'four with one of 200': [short, long, middle, 'A'],
    'four of 200': [long, long, long, long],
    'three with one of 200 at the end': [short, middle, long, ''],
    'two short': ['', short, middle, ''],
    'two with one of 200': ['', short, long, ''],
    ...Object.fromEntries(Object.entries(CASES).map(([name, text]) => [`four of ${name}`, [text, text, text, text]])),
    ...Object.fromEntries(Object.entries(CASES).map(([name, text]) => [`${name} beside short ones`, ['A', text, 'B', short]])),
  };
  interface Placed { hook: Hook; box: TagBox; text: Phaser.GameObjects.Text; k: number }
  const row = (answers: string[], keys = false): (Placed | null)[] => {
    const fitted = fitRow(answers, HOOKS);
    return HOOKS.map((p, i) => {
      if (answers[i] === '') return null;
      const hook = createHook(scene, p);
      hook.setState({ answer: answers[i], fit: fitted.tags[i], key: keys ? i + 1 : null });
      const move = tagShift(hook.tagBox!, p.x, hookRoom(p.x, XS).wide, !fitted.fits);
      const text = hook.tag.list.find((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text)!;
      return { hook, box: movedBox(hook.tagBox!, p.x, move), text, k: move.k };
    });
  };

  for (const [name, answers] of Object.entries(ROWS)) {
    it(`gives ${name}: one width, one height, one letter size, whole and clear of Back and the badge`, () => {
      const tags = row(answers);
      const shown = tags.filter((t): t is Placed => t !== null);
      const sizes = shown.map(t => [t.box.right - t.box.left, t.box.bottom - t.box.top, t.hook.fontPx * t.k].map(n => n.toFixed(3)).join(' x '));
      expect(new Set(sizes).size).withContext(sizes.join(', ')).toBe(1);
      tags.forEach((t, i) => {
        if (!t) return;
        const { box, hook, text } = t;
        const at = `${name}@${i}: ${JSON.stringify(box)}`;
        expect(squash(hook.lines.join(''))).withContext(at).toBe(squash(answers[i]));
        expect(text.width).withContext(`${at} text wide`).toBeLessThanOrEqual(hook.tagBox!.right - hook.tagBox!.left);
        expect(text.height).withContext(`${at} text high`).toBeLessThanOrEqual(hook.tagBox!.bottom - hook.tagBox!.top);
        expect(box.top).withContext(at).toBeGreaterThanOrEqual(T.edge - 0.01);
        expect(box.bottom).withContext(at).toBeLessThanOrEqual(STAGE.h - T.edge + 0.01);
        expect(box.left).withContext(at).toBeGreaterThanOrEqual(0);
        expect(box.right).withContext(at).toBeLessThanOrEqual(STAGE.w);
        if (box.left < backRight || box.right > badgeLeft) expect(box.top).withContext(`${at} under the bar`).toBeGreaterThanOrEqual(R.barBottom - 0.01);
      });
      for (let i = 1; i < shown.length; i++) expect(shown[i - 1].box.right).withContext(`${name} tags ${i - 1} and ${i}`).toBeLessThan(shown[i].box.left);
      shown.forEach(t => t.hook.destroy());
    });

    it(`keeps ${name} where they stand, and their tap boxes, with the keys' numbers on`, () => {
      const plain = row(answers);
      const keyed = row(answers, true);
      expect(keyed.map(t => t?.box)).toEqual(plain.map(t => t?.box));
      [...plain, ...keyed].forEach(t => t?.hook.destroy());
    });
  }

  it('takes the largest letters at which every answer fits: the longest one decides for all', () => {
    const px = (answers: string[]): number => fitRow(answers, HOOKS).tags[1].px;
    expect(px([short, middle, 'A', 'B'])).toBe(T.startPx);
    const alone = px(['', long, '', '']);
    expect(alone).toBeLessThan(T.startPx);
    expect(px(['', long, short, ''])).toBe(alone);
    expect(px(['A', long, short, 'B'])).toBeLessThanOrEqual(alone);
    expect(fitRow(['', '', '', ''], HOOKS).fits).toBeTrue();
  });

  it('gives a tag its new size when only its neighbours\' answers changed', () => {
    const hook = createHook(scene, HOOKS[0]);
    hook.setState({ answer: 'A', fit: fitRow(['A', 'B', 'C', 'D'], HOOKS).tags[0] });
    const before = hook.tagBox!;
    const next = fitRow(['A', long, 'C', 'D'], HOOKS).tags[0];
    hook.setState({ answer: 'A', fit: next });
    expect(hook.fontPx).toBe(next.px);
    expect(hook.tagBox!.bottom - hook.tagBox!.top).toBeGreaterThan(before.bottom - before.top);
    hook.destroy();
  });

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
