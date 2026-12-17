import Phaser from 'phaser';
import { C } from '../constants';
import { arcPts, Box, Ink, rrectPts } from './ink';
import { HOOK_EYE } from './layers';

type Graphics = Phaser.GameObjects.Graphics;
const INK = C.fish.ink;
const WHITE = 0xffffff;
const T = C.tag;

export type HookMode = 'carrying' | 'aimed' | 'locked' | 'right' | 'dimmed';

const METAL: Record<HookMode, number> = { carrying: 0xdfe7ee, aimed: 0xffc27a, locked: 0xffe0a8, right: 0xfff3a0, dimmed: 0x9fb0be };

/** The tangerine of the player's own choice, aimed or locked. */
const TANGERINE = 0xff8a1f;

/** The bend's radius and the wire's width. */
const BEND = 18;
const WIRE = 6;

/**
 * A fish hook on its line's end, about 60 tall: a shank from an eye at the top (`HOOK_EYE` above
 * the origin), a round bend to its right and a barbed point rising to half the shank's height.
 * The origin is on the shank at the bend's middle. A lit hook has a halo.
 */
export function drawHook(g: Graphics, mode: HookMode): Box {
  const ink = new Ink(g);
  const cx = BEND + 2;
  if (mode === 'right') {
    ink.circle(cx, -10, 58, 0xfff3a0, 0.28);
    ink.circle(cx, -10, 42, 0xfff3a0, 0.4);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + 0.2;
      ink.segment({ x: cx + Math.cos(a) * 48, y: -10 + Math.sin(a) * 48 }, { x: cx + Math.cos(a) * 66, y: -10 + Math.sin(a) * 66 }, 5, 0xffd23f);
    }
  } else if (mode === 'locked') {
    ink.circle(cx, -10, 44, TANGERINE, 0.3);
    ink.ring(cx, -10, 44, 5, TANGERINE, 0.9);
  } else if (mode === 'aimed') {
    // a bare ring, no halo fill: the choice is made, the fish has not bitten yet
    ink.ring(cx, -10, 44, 4, TANGERINE, 0.85);
  }
  const tipY = -HOOK_EYE * 0.5;
  // from the eye down the shank, round the bend and up to the point
  const bend = arcPts(BEND, 0, BEND, BEND, Math.PI, -0.02, 18);
  const wire = [{ x: 0, y: -HOOK_EYE + 8 }, { x: 0, y: 0 }, ...bend, { x: 2 * BEND, y: tipY + 9 }];
  const metal = METAL[mode];
  ink.line(wire, WIRE + 5, INK);
  // the point: a short taper off the wire's end, and a thin barb spiking down and in from it
  ink.poly([{ x: 2 * BEND - WIRE / 2, y: tipY + 10 }, { x: 2 * BEND + WIRE / 2, y: tipY + 10 }, { x: 2 * BEND, y: tipY }], metal, 1, 3);
  ink.poly([{ x: 2 * BEND - 1, y: tipY + 9 }, { x: 2 * BEND - 11, y: tipY + 19 }, { x: 2 * BEND - 3, y: tipY + 15 }], metal, 1, 2.5);
  ink.line(wire, WIRE, metal);
  // a highlight along the wire's upper-left edge
  ink.line(wire.map(p => ({ x: p.x - 1.4, y: p.y - 0.6 })), 1.8, 0xffffff, 0.8);
  ink.ring(0, -HOOK_EYE + 4, 6, 3.5, INK);
  ink.ring(0, -HOOK_EYE + 4, 6, 1.5, metal);
  return ink.box;
}

const FILL: Record<HookMode, number> = { carrying: 0xfff4dc, aimed: 0xfff4dc, locked: 0xffe3b0, right: 0xc9f5d0, dimmed: 0xc4d0db };
const EDGE: Record<HookMode, number> = { carrying: 0xf0cf91, aimed: TANGERINE, locked: TANGERINE, right: 0x1fae4b, dimmed: 0x8fa3b5 };

/**
 * An answer tag `w` by `h`, its body above its pointer tip (the origin, which stands over the
 * hook): cream for an answer carried, cream in a heavy tangerine outline for the player's own choice before the bite (aimed),
 * with a padlock for the player's own locked choice, green
 * with a check for the right answer, grey when dimmed. With `keyed` a disc on the top-left corner holds the key's number
 * (the hook's own Text draws the digit over it).
 */
export function drawTag(g: Graphics, w: number, h: number, mode: HookMode, keyed = false): Box {
  const ink = new Ink(g);
  const top = -(h + T.pointer);
  const alpha = mode === 'dimmed' ? 0.8 : 1;
  // the aimed tag's own outline is tangerine, not ink, with a heavy tangerine band just inside it
  const line = mode === 'aimed' ? TANGERINE : INK;
  ink.poly([{ x: -9, y: -T.pointer - 2 }, { x: 9, y: -T.pointer - 2 }, { x: 0, y: 0 }], FILL[mode], alpha, 3.5, line);
  ink.rrect(-w / 2, top, w, h, 14, FILL[mode], alpha, 3.5, line);
  ink.frame(rrectPts(-w / 2 + 5, top + 5, w - 10, h - 10, 10), mode === 'carrying' ? 2.5 : mode === 'dimmed' ? 3 : mode === 'aimed' ? 9 : 5, EDGE[mode], alpha);
  if (mode === 'locked') {
    const x = w / 2 - 4;
    const y = top + 4;
    ink.circle(x, y, 17, TANGERINE, 1, 3);
    ink.rrect(x - 7, y - 1, 14, 10, 2.5, WHITE, 1, 0);
    ink.line(arcPts(x, y - 1, 4.5, 5.5, Math.PI, 2 * Math.PI, 8), 3, WHITE);
  } else if (mode === 'right') {
    const x = w / 2 - 4;
    const y = top + 4;
    ink.circle(x, y, 17, 0x1fae4b, 1, 3);
    ink.line([{ x: x - 8, y: y + 1 }, { x: x - 2, y: y + 7 }, { x: x + 9, y: y - 7 }], 4.5, WHITE);
  }
  if (keyed) ink.circle(-w / 2, top, T.key.radius, T.key.fill, alpha, 3);
  return ink.box;
}
