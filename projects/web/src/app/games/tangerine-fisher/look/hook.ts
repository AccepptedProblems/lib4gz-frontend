import Phaser from 'phaser';
import { C } from '../constants';
import { Art, characters, safeText } from './bake';
import { drawHook, drawTag, HookMode } from './hook-draw';
import { Box, Pt } from './ink';
import { LAYER } from './layers';
import { accentRoom, stageScale } from './ui';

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
  /** The tag's fit in its question's row (`fitTags`), given with its answer. Null: the answer is fitted alone. */
  fit: TagFit | null;
  /**
   * carrying: the answer on the hook; aimed: the player's own choice, made and not yet bitten (a red outline and a pop);
   * locked: the player's own choice once their fish has bitten;
   * right: at the reveal, the right hook, lit up; dimmed: at the reveal, every other hook.
   */
  mode: HookMode;
  /** The key that chooses this hook, 1 to 4: a small number on the tag's top-left corner. Null: none. A change of it alone never remakes the answer's Text. */
  key: number | null;
}

export interface Hook {
  /** The hook itself. Add it directly to the scene; it sits at `LAYER.hook`. Its origin is the hook's point. */
  readonly object: Phaser.GameObjects.Container;
  /**
   * The tag, above its hook toward the shore. Add it directly to the scene; it sits at
   * `LAYER.tag`, above every fish and every name, so not even the biggest fish at
   * the hook covers it. Its origin is the hook's point.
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
 * Greedy wrap: each line takes the most characters that fit, searched outward from the last line's
 * length and then by halves (a measure is the cost, not the characters), then backs up to the last space if the run ends inside a word.
 * A word wider than a line breaks between graphemes.
 */
function wrap(text: string, px: number, inner: number): string[] {
  const chars = characters(text);
  const lines: string[] = [];
  const n = chars.length;
  let last = Math.max(1, Math.round(inner / (px * 0.6)));
  let i = 0;
  while (i < n) {
    if (chars[i] === ' ') { i++; continue; }
    let lo = i + 1; // one character always goes on a line
    let hi = n;
    let mid = i + last;
    let jump = 1;
    let below = false;
    let above = false;
    while (lo < hi) {
      mid = Math.max(lo + 1, Math.min(hi, mid));
      if (widthOf(chars.slice(i, mid).join(''), px) <= inner) { lo = mid; below = true; } else { hi = mid - 1; above = true; }
      mid = below && above ? (lo + hi + 1) >> 1 : below ? mid + jump : mid - jump;
      jump *= 2;
    }
    last = lo - i;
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

/** How tall a tag of `lines` lines at `px` is above its foot, the pointer included: a little over what its text takes. */
export const tagHeight = (lines: number, px: number): number => T.pointer + Math.ceil((lines * px * T.lineGap + T.pad) / 2) * 2;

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
  /** The plate, without its pointer: the same for every tag of a row. */
  w: number;
  h: number;
}

export interface TagRow {
  tags: TagFit[];
  /** False only when the smallest letters in the widest plate still need more than `room.height`. */
  fits: boolean;
}

/**
 * Fits the answers of one question into equal tags, never cutting one: one width, one height, one letter size, the
 * largest at which every answer fits. The font shrinks from `startPx` toward `floorPx` while an answer needs more than
 * `C.tag.maxLines` lines; at the floor the tags take as many lines as the longest answer needs. When they would still
 * reach above `room.height`, the font keeps shrinking by 2, only as far as it takes, down to `C.tag.minPx`; if even that
 * does not fit, the tags widen to `room.wide` and try the sizes again. Only then may they overflow. A word wider than a
 * line breaks between characters. An empty answer has no lines and counts for nothing. Needs the tag's face loaded.
 */
export function fitTags(answers: readonly string[], maxWidth: number = T.maxW, room: TagRoom = {}): TagRow {
  const texts = answers.map(a => a.normalize('NFC').replace(/\s+/g, ' ').trim());
  const used = texts.filter(t => t !== '');
  const height = room.height ?? Infinity;
  const letters = used.map(t => t.replace(/ /g, ''));
  /** The fewest lines the longest answer can need: the letters' own width over a line, a little under for kerning. One measure an answer. */
  const least = (px: number, inner: number): number => Math.max(1, ...letters.map(l => Math.ceil((0.98 * widthOf(l, px)) / inner)));
  const tooMany = (lines: number, px: number): boolean => (px > T.floorPx && lines > T.maxLines) || tagHeight(lines, px) > height;
  const fit = (cap: number, from: number): { wrapped: string[][]; px: number; fits: boolean } => {
    const inner = cap - 2 * T.pad;
    let wrapped: string[][] = [];
    for (let px: number = from; px >= T.minPx; px -= 2) {
      // a size that cannot come out right is not wrapped at all; the smallest always is
      if (px > T.minPx && tooMany(least(px, inner), px)) continue;
      wrapped = [];
      for (const t of used) {
        wrapped.push(wrap(t, px, inner));
        if (px > T.minPx && tooMany(wrapped[wrapped.length - 1].length, px)) break;
      }
      if (!wrapped.some(l => tooMany(l.length, px))) return { wrapped, px, fits: true };
    }
    return { wrapped, px: T.minPx, fits: false };
  };
  let r = fit(maxWidth, T.startPx);
  let w = maxWidth;
  if (!r.fits && (room.wide ?? maxWidth) > maxWidth) {
    w = room.wide!;
    r = fit(w, T.floorPx);
  }
  const h = tagHeight(Math.max(1, ...r.wrapped.map(l => l.length)), r.px) - T.pointer;
  let next = 0;
  return { tags: texts.map(t => ({ lines: t === '' ? [] : r.wrapped[next++], px: r.px, w, h })), fits: r.fits };
}

/**
 * The widest a tag over a hook at stage `x` may grow without leaving the stage (`C.tag.edge` from
 * the edge) or touching a tag as wide as it over a neighbour in `hookXs`: pass it as `TagRoom.wide`.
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

const sameFit = (a: TagFit | null, b: TagFit | null): boolean =>
  a === b || (a !== null && b !== null && a.px === b.px && a.w === b.w && a.h === b.h);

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
  private state: HookState = { answer: '', fit: null, mode: 'carrying', key: null };
  private destroyed = false;
  /** The time of the first tick in `aimed`: the pop counts from it. Null outside that mode. */
  private popAt: number | null = null;

  private tagSize = { w: 0, h: 0 };
  private shownAnswer: string | null = null;
  private shownFit: TagFit | null = null;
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
    const { answer, fit: given, mode, key } = this.state;
    this.hook.show(`hook:${mode}`, g => drawHook(g, mode));
    this.object.setAlpha(mode === 'dimmed' ? 0.55 : 1);
    if (answer !== this.shownAnswer || !sameFit(given, this.shownFit)) {
      // a new answer or a new row: make its text. A change of mode alone only restyles what is there.
      this.shownAnswer = answer;
      this.shownFit = given;
      this.text?.destroy();
      this.text = null;
      const fit = given ?? fitTags([answer], this.maxWidth, { height: this.at.y - T.lift - (this.room.top ?? T.edge), wide: this.room.wide }).tags[0];
      this.lines = fit.lines;
      this.fontPx = fit.px;
      if (fit.lines.length > 0) {
        this.text = safeText(this.scene, {
          text: fit.lines.join('\n'),
          style: { fontFamily: C.ui.read.stack, fontSize: `${fit.px}px`, fontStyle: C.ui.read.weight, align: 'center', color: mode === 'dimmed' ? C.printText.muted : C.printText.ink, resolution: stageScale(this.scene), padding: accentRoom(fit.px) },
        }).setOrigin(0.5, 0.5);
        this.tagSize = { w: fit.w, h: fit.h };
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
      this.text.setColor(mode === 'dimmed' ? C.printText.muted : C.printText.ink);
    }
    const keyed = key !== null;
    this.tagArt.show(`hook-tag:${mode}:${w}:${h}:${keyed ? 'k' : ''}`, g => drawTag(g, w, h, mode, keyed));
    if (keyed) {
      if (!this.keyText) {
        this.keyText = safeText(this.scene, {
          text: '',
          style: { fontFamily: C.ui.read.stack, fontSize: `${T.key.px}px`, fontStyle: '700', color: C.ui.colors.onDark, resolution: stageScale(this.scene) },
        }).setOrigin(0.5, 0.5);
        this.tag.add(this.keyText);
      }
      this.keyText.setText(String(key)).setPosition(-w / 2, -T.pointer - h);
    } else if (this.keyText) {
      this.keyText.destroy();
      this.keyText = null;
    }
    this.tagArt.node.setVisible(true);
    this.tag.setAlpha(1);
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
