import Phaser from 'phaser';
import { C } from '../constants';
import { Art, characters, safeText } from './bake';
import { drawHook, drawTag, HookMode } from './hook-draw';
import { Box, Pt } from './ink';
import { LAYER } from './layers';
import { stageScale } from './ui';

/**
 * A hook with the tag that carries one answer. A scene creates four at the sea's hook points
 * (the server sends them), sets each one's answer and mode, and ticks them. An image file can
 * replace the drawings by keeping this interface.
 */

export type { HookMode };

const T = C.tag;

export interface HookState {
  /** An option, up to 200 characters, Vietnamese included. Empty: an empty hook with no tag. */
  answer: string;
  /**
   * carrying: the answer on the hook; aimed: the player's own choice, made and not yet bitten (a tangerine outline and a pop);
   * locked: the player's own choice once their fish has bitten;
   * right: at the reveal, the right hook, lit up; dimmed: at the reveal, every other hook.
   */
  mode: HookMode;
  /** The key that chooses this hook, 1 to 4: a small number on the tag's top-left corner. Null: none. A change of it alone never remakes the answer's Text. */
  key: number | null;
}

export interface Hook {
  /** The hook itself. Add it directly to the scene; it sits at `LAYER.hook`, above the jellyfish school. Its origin is the hook's point. */
  readonly object: Phaser.GameObjects.Container;
  /**
   * The tag, above its hook toward the shore. Add it directly to the scene; it sits at
   * `LAYER.tag`, above every fish, every name and the school, so a fish three times normal size at
   * the hook never covers it. Its origin is the hook's point.
   */
  readonly tag: Phaser.GameObjects.Container;
  /** The lines of text the tag shows after wrapping and shrinking: empty for an empty hook. */
  readonly lines: readonly string[];
  /** The text's font size in stage units: `C.tag.startPx` down to `C.tag.floorPx`. The tag grows upward with as many lines as the answer needs. */
  readonly fontPx: number;
  /** What the tag's plate covers, in the scene's coordinates, with or without a key's number; null for an empty hook. */
  readonly tagBox: Box | null;
  setState(state: Partial<HookState>): void;
  /** Moves the hook and its tag: a fish reeled up carries its hook with it. */
  setPosition(x: number, y: number): void;
  /** Call every frame. With `motion` false nothing pulses. */
  tick(timeMs: number, motion: boolean): void;
  destroy(): void;
}

let measurer: CanvasRenderingContext2D | null = null;

/** The width of `text` in `px` in the tag's face. A canvas of its own, not one from Phaser's pool. */
function widthOf(text: string, px: number): number {
  measurer ??= document.createElement('canvas').getContext('2d')!;
  measurer.font = `${C.ui.read.weight} ${px}px ${C.ui.read.stack}`;
  return measurer.measureText(text).width;
}

/**
 * Greedy wrap: each line takes the most characters that fit, found by binary search (a measure
 * is the cost, not the characters), then backs up to the last space if the run ends inside a word.
 * A word wider than a line breaks between graphemes.
 */
function wrap(text: string, px: number, inner: number): string[] {
  const chars = characters(text);
  const lines: string[] = [];
  const n = chars.length;
  let i = 0;
  while (i < n) {
    if (chars[i] === ' ') { i++; continue; }
    let lo = i + 1; // one character always goes on a line
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (widthOf(chars.slice(i, mid).join(''), px) <= inner) lo = mid; else hi = mid - 1;
    }
    let end = lo;
    if (end < n && chars[end] !== ' ') {
      let space = end - 1;
      while (space > i && chars[space] !== ' ') space--;
      if (space > i) end = space;
    }
    lines.push(chars.slice(i, end).join('').trimEnd());
    i = end;
  }
  return lines;
}

/** How tall a tag of `lines` lines at `px` is above its foot, the pointer included: what `fitTag` counts, an upper bound of the real tag. */
export const tagHeight = (lines: number, px: number): number => T.pointer + Math.ceil((lines * px * T.lineGap + T.pad) / 4) * 4;

/** What a tag may take: room above its foot and, when even `C.tag.minPx` does not fit, width. */
export interface TagRoom {
  /** From the tag's foot (the pointer's tip) up to the highest the tag may reach. Default: no limit. */
  height?: number;
  /** The widest the tag may become when the smallest letters still do not fit. Default: `maxWidth`. */
  wide?: number;
}

export interface TagFit {
  lines: string[];
  px: number;
  /** The widest line, in stage units. */
  width: number;
  /** The width the lines were wrapped for: `maxWidth`, or `room.wide` when the tag had to widen. */
  cap: number;
}

/**
 * Fits an answer into a tag, never cutting it. The font shrinks from `startPx` toward `floorPx`
 * while the answer needs more than `C.tag.maxLines` lines; at the floor the tag takes as many lines
 * as it needs. When that tag would still reach above `room.height`, the font keeps shrinking by 2,
 * only as far as it takes, down to `C.tag.minPx`; if even that does not fit, the tag widens to
 * `room.wide` and tries the sizes again. Only then may it overflow. A word wider than a line breaks
 * between characters. Needs the tag's face (Open Sans) loaded to measure.
 */
export function fitTag(answer: string, maxWidth: number = T.maxW, room: TagRoom = {}): TagFit {
  const text = answer.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (text === '') return { lines: [], px: T.startPx, width: 0, cap: maxWidth };
  const height = room.height ?? Infinity;
  const letters = text.replace(/ /g, '');
  /** The fewest lines `px` can need at line width `inner`: the letters' own width over a line, a little under for kerning. Costs one measure. */
  const least = (px: number, inner: number): number => Math.max(1, Math.ceil((0.98 * widthOf(letters, px)) / inner));
  const done = (lines: string[], px: number, cap: number): TagFit => ({ lines, px, width: Math.max(...lines.map(l => widthOf(l, px))), cap });
  const fit = (cap: number, from: number): { lines: string[]; px: number; fits: boolean } => {
    const inner = cap - 2 * T.pad;
    let lines: string[] = [];
    let px = from;
    for (; px >= T.minPx; px -= 2) {
      // a size that cannot come out right is not wrapped at all; the smallest always is
      const need = least(px, inner);
      if (px > T.minPx && (px > T.floorPx ? need > T.maxLines : tagHeight(need, px) > height)) continue;
      lines = wrap(text, px, inner);
      if ((px <= T.floorPx || lines.length <= T.maxLines) && tagHeight(lines.length, px) <= height) return { lines, px, fits: true };
    }
    return { lines, px: px + 2, fits: false };
  };
  let r = fit(maxWidth, T.startPx);
  let cap = maxWidth;
  if (!r.fits && (room.wide ?? maxWidth) > maxWidth) {
    cap = room.wide!;
    r = fit(cap, T.floorPx);
  }
  return done(r.lines, r.px, cap);
}

/**
 * The widest a tag over a hook at stage `x` may grow without leaving the stage (`C.tag.edge` from
 * the edge) or touching a tag as wide as it over a neighbour in `hookXs`: pass it as `HookRoom.wide`.
 */
export function tagWideAt(x: number, hookXs: readonly number[]): number {
  const room = [2 * (x - T.edge), 2 * (C.ui.stage.w - T.edge - x)];
  for (const o of hookXs) if (o !== x) room.push(Math.abs(o - x) - T.edge);
  return Math.max(T.maxW, Math.floor(Math.min(...room)));
}

/** What the caller knows about a hook's surroundings: how high and how wide its tag may reach. */
export interface HookRoom {
  /** The stage y the tag's top must stay under. Default: `C.tag.edge`, the stage's top. */
  top?: number;
  /** The widest the tag may become (see `tagWideAt`). Default: `maxWidth`, no widening. */
  wide?: number;
}

export function createHook(scene: Phaser.Scene, at: Pt, maxWidth: number = T.maxW, room: HookRoom = {}): Hook {
  return new HookView(scene, at, maxWidth, room);
}

class HookView implements Hook {
  readonly object: Phaser.GameObjects.Container;
  readonly tag: Phaser.GameObjects.Container;
  lines: string[] = [];
  fontPx: number = T.startPx;
  tagBox: Box | null = null;
  private readonly hook: Art;
  private readonly tagArt: Art;
  private text: Phaser.GameObjects.Text | null = null;
  private keyText: Phaser.GameObjects.Text | null = null;
  private state: HookState = { answer: '', mode: 'carrying', key: null };
  private destroyed = false;
  /** The time of the first tick in `aimed`: the pop counts from it. Null outside that mode. */
  private popAt: number | null = null;

  private tagSize = { w: 0, h: 0 };
  private shownAnswer: string | null = null;
  private textMode: HookMode = 'carrying';
  private readonly at: Pt;

  constructor(private readonly scene: Phaser.Scene, at: Pt, private readonly maxWidth: number, private readonly room: HookRoom) {
    this.at = { ...at };
    this.hook = new Art(scene);
    this.tagArt = new Art(scene);
    this.object = scene.make.container({ x: at.x, y: at.y }, false).add([this.hook.node]).setDepth(LAYER.hook);
    this.tag = scene.make.container({ x: at.x, y: at.y - T.lift }, false).add([this.tagArt.node]).setDepth(LAYER.tag);
    this.apply();
  }

  setState(state: Partial<HookState>): void {
    if (this.destroyed) return;
    this.state = { ...this.state, ...state };
    this.apply();
  }

  setPosition(x: number, y: number): void {
    if (this.destroyed) return;
    this.at.x = x;
    this.at.y = y;
    this.object.setPosition(x, y);
    this.tag.setPosition(x, y - T.lift);
    this.place();
  }

  tick(timeMs: number, motion: boolean): void {
    if (this.destroyed) return;
    const pulse = motion && this.state.mode === 'right' ? 1 + Math.sin(timeMs / 220) * 0.05 : 1;
    this.object.setScale(pulse);
    // aimed: one pop of the tag over `aimPopMs` from the first tick in the mode, none with motion off
    let pop = 1;
    if (this.state.mode === 'aimed') {
      this.popAt ??= timeMs;
      const t = (timeMs - this.popAt) / C.round.aimPopMs;
      if (motion && t >= 0 && t < 1) pop = 1 + C.round.aimPop * Math.sin(Math.PI * t);
    } else this.popAt = null;
    this.tag.setScale(motion && this.state.mode === 'right' ? 1 + Math.sin(timeMs / 220) * 0.015 : pop);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.object.destroy();
    this.tag.destroy();
  }

  private apply(): void {
    const { answer, mode, key } = this.state;
    this.hook.show(`hook:${mode}`, g => drawHook(g, mode));
    this.object.setAlpha(mode === 'dimmed' ? 0.55 : 1);
    if (answer !== this.shownAnswer) {
      // a new answer: fit it and make its text. A change of mode alone only restyles what is there.
      this.shownAnswer = answer;
      this.text?.destroy();
      this.text = null;
      const fit = fitTag(answer, this.maxWidth, { height: this.at.y - T.lift - (this.room.top ?? T.edge), wide: this.room.wide });
      this.lines = fit.lines;
      this.fontPx = fit.px;
      if (fit.lines.length > 0) {
        this.text = safeText(this.scene, {
          text: fit.lines.join('\n'),
          style: { fontFamily: C.ui.read.stack, fontSize: `${fit.px}px`, fontStyle: C.ui.read.weight, align: 'center', color: mode === 'dimmed' ? C.ui.colors.muted : C.ui.colors.text, resolution: stageScale(this.scene) },
        }).setOrigin(0.5, 0.5);
        this.tagSize = {
          w: Math.min(fit.cap, Math.max(T.minW, Math.ceil((fit.width + 2 * T.pad) / 8) * 8)),
          h: Math.ceil((this.text.height + T.pad) / 4) * 4,
        };
        this.textMode = mode;
        this.text.setPosition(0, -T.pointer - this.tagSize.h / 2);
        this.tag.addAt(this.text, 1); // under the key's number, which `tag.list.find(Text)` must not meet first
      }
    }
    if (!this.text) {
      this.tagArt.hide();
      this.keyText?.destroy();
      this.keyText = null;
      this.tagBox = null;
      return;
    }
    const { w, h } = this.tagSize;
    if (mode !== this.textMode) {
      this.textMode = mode;
      this.text.setColor(mode === 'dimmed' ? C.ui.colors.muted : C.ui.colors.text);
    }
    const keyed = key !== null;
    this.tagArt.show(`hook-tag:${mode}:${w}:${h}:${keyed ? 'k' : ''}`, g => drawTag(g, w, h, mode, keyed));
    if (keyed) {
      if (!this.keyText) {
        this.keyText = safeText(this.scene, {
          text: '',
          style: { fontFamily: C.ui.read.stack, fontSize: `${T.key.px}px`, fontStyle: '700', color: T.key.text, resolution: stageScale(this.scene) },
        }).setOrigin(0.5, 0.5);
        this.tag.add(this.keyText);
      }
      this.keyText.setText(String(key)).setPosition(-w / 2, -T.pointer - h);
    } else if (this.keyText) {
      this.keyText.destroy();
      this.keyText = null;
    }
    this.tagArt.node.setVisible(true);
    this.tag.setAlpha(mode === 'dimmed' ? 0.7 : 1);
    this.place();
  }

  /** The tag's box follows the hook. */
  private place(): void {
    if (!this.text) return;
    const { w, h } = this.tagSize;
    // the plate alone: the key's disc is decoration, it may hang past this box and moves nothing
    this.tagBox = { left: this.at.x - w / 2, right: this.at.x + w / 2, top: this.at.y - T.lift - T.pointer - h, bottom: this.at.y - T.lift };
  }
}
