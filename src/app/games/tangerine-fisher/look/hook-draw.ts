import Phaser from 'phaser';
import { C } from '../constants';
import { arcPts, Box, Ink, labelPts, pairs, Pt, round } from './ink';
import { HOOK_EYE } from './layers';

type Graphics = Phaser.GameObjects.Graphics;
const { ink: INK, paper: PAPER, red: RED, yellow: YELLOW, green: GREEN } = C.print;
const T = C.tag;

export type HookMode = 'carrying' | 'aimed' | 'locked' | 'right' | 'dimmed';

const METAL: Record<HookMode, number> = { carrying: PAPER, aimed: YELLOW, locked: YELLOW, right: YELLOW, dimmed: C.print.dimPlate };
/** The far side of the bend, where the point stands, and the middle between it and the shank. */
const FAR = 31;
const MID = FAR / 2;

/**
 * A fish hook on its line's end, about 60 tall: a shank from an eye at the top (`HOOK_EYE` above
 * the origin), a round bend to its right and a barbed point rising to half the shank's height.
 * The origin is on the shank at the bend's middle. The player's own choice has a ring, two once
 * the fish has bitten; the right one has the sun behind it.
 */
export function drawHook(g: Graphics, mode: HookMode): Box {
  const ink = new Ink(g);
  const cy = -6;
  if (mode === 'right') {
    for (let i = 0; i < 14; i++) {
      const a = (i * Math.PI) / 7;
      const at = (r: number): Pt => ({ x: MID + Math.cos(a) * r, y: cy + Math.sin(a) * r });
      ink.cut([at(44), at(i % 2 ? 58 : 66)], 7, i % 2 ? YELLOW : RED);
    }
    ink.print(round(MID, cy, 40, 40, 14), RED);
  } else if (mode === 'locked' || mode === 'aimed') {
    ink.cut(round(MID, cy, 42, 42, 14), 4.5, RED, { closed: true });
    if (mode === 'locked') ink.cut(round(MID, cy, 50, 50, 14), 4.5, YELLOW, { closed: true });
  }
  const metal = METAL[mode];
  const tip = -HOOK_EYE * 0.52;
  const wire = pairs([[0, -HOOK_EYE + 8], [0, -10], [1, 6], [9, 17], [21, 17.5], [FAR - 1, 8], [FAR, -6]]);
  ink.cut(wire, 11, INK, { rough: 0.15, taper: false });
  ink.poly(pairs([[FAR - 5, -5], [FAR + 5, -5], [FAR, tip]]), metal, 1, 3, INK);
  ink.poly(pairs([[FAR - 2, -4], [FAR - 13, 6], [FAR - 3, 4]]), metal, 1, 2.6, INK);
  ink.cut(wire, 5, metal, { rough: 0.15, taper: false });
  ink.print(round(0, -HOOK_EYE + 4, 6), metal, { lw: 3, off: 0 });
  ink.circle(0, -HOOK_EYE + 4, 2.2, INK);
  return ink.box;
}

const FILL: Record<HookMode, number> = { carrying: PAPER, aimed: PAPER, locked: YELLOW, right: C.print.rightPlate, dimmed: C.print.dimPlate };
/** The corners step in by this much, and the plate's black shadow falls this far. */
const NOTCH = 9;
const SHADOW = 4;

/**
 * An answer tag `w` by `h`, its body above its pointer tip (the origin, which stands over the
 * hook): a paper label for an answer carried, with a red band for the player's own choice before the bite (aimed),
 * yellow with a padlock for the player's own locked choice, green with a check for the right answer, grey when
 * dimmed. With `keyed` a red seal on the top-left corner holds the key's number (the hook's own Text draws the digit over it).
 */
export function drawTag(g: Graphics, w: number, h: number, mode: HookMode, keyed = false): Box {
  const ink = new Ink(g);
  const top = -(h + T.pointer);
  const left = -w / 2;
  ink.poly(labelPts(left + SHADOW, top + SHADOW, w, h, NOTCH), INK);
  ink.poly(pairs([[-10, -T.pointer - 2], [10, -T.pointer - 2], [0, 0]]), FILL[mode], 1, 3.5, INK);
  ink.poly(labelPts(left, top, w, h, NOTCH), FILL[mode], 1, 3.5, INK);
  ink.rrect(-7, -T.pointer - 3, 14, 5, 0, FILL[mode]);
  if (mode === 'aimed') ink.frame(labelPts(left + 5, top + 5, w - 10, h - 10, NOTCH), 5, RED);
  else ink.frame(labelPts(left + 5, top + 5, w - 10, h - 10, NOTCH), 1.4, INK, mode === 'dimmed' ? 0.6 : 1);
  if (mode === 'locked' || mode === 'right') {
    const x = w / 2 - 4;
    const y = top + 4;
    ink.print(round(x, y, 17, 17, 12), mode === 'locked' ? RED : GREEN, { lw: 3, off: 0 });
    if (mode === 'locked') {
      ink.rrect(x - 7, y - 1, 14, 10, 2, PAPER);
      ink.line(arcPts(x, y - 1, 4.5, 5.5, Math.PI, 2 * Math.PI, 8), 3, PAPER);
    } else ink.cut(pairs([[x - 9, y], [x - 2, y + 8], [x + 10, y - 8]]), 5.5, PAPER, { taper: false });
  }
  if (keyed) ink.print(round(left, top, T.key.radius), RED, { lw: 2.6, off: 0 });
  return ink.box;
}
