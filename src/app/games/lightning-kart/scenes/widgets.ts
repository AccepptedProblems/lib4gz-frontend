import Phaser from 'phaser';
import { LeaderboardRow } from '../../../shared/models';
import { GameData } from '../bridge';
import { characterOf, Tier } from '../look/catalogue';
import { coin, icon, IconName } from '../look/scenery';
import { drawings, picture } from '../look/sprite';
import { C, cssHex } from '../engine/constants';
import { stageScale } from './stage';

export { backdrop } from '../look/scenery';
export { setupStage, stageScale } from './stage';

const UI = C.ui;
const COLORS = UI.colors;
const INK = cssHex(COLORS.ink);

export interface LabelOptions {
  size?: number;
  color?: string;
  /** 0 left, 0.5 centre, 1 right. Default 0.5. */
  originX?: number;
  originY?: number;
  /** In the display face, for titles, buttons and numbers; the reading face otherwise. */
  display?: boolean;
  /** A CSS font weight such as '600'. */
  weight?: string;
}

export function label(scene: Phaser.Scene, x: number, y: number, text: string, opts: LabelOptions = {}): Phaser.GameObjects.Text {
  const face = opts.display ? UI.font : UI.read;
  // Room over and under the letters: the canvas Phaser measures can end above the foot of a g or a dotted vowel.
  return scene.add
    .text(x, y, text, {
      fontFamily: face.stack,
      fontSize: `${opts.size ?? UI.font.body}px`,
      fontStyle: opts.weight ?? face.weight,
      color: opts.color ?? COLORS.text,
      resolution: stageScale(scene),
      padding: { x: 0, y: 3 },
    })
    .setOrigin(opts.originX ?? 0.5, opts.originY ?? 0.5);
}

/** A label that wraps at `width` stage units. */
export function wrapText(scene: Phaser.Scene, x: number, y: number, text: string, width: number, opts: LabelOptions = {}): Phaser.GameObjects.Text {
  return label(scene, x, y, text, opts).setWordWrapWidth(width, true).setAlign(opts.originX === 0 ? 'left' : 'center');
}

/**
 * Gives `text` the first of `sizes` at which it wraps to `maxLines` lines or fewer; past the
 * last size it keeps `maxLines` lines and ends the last with an ellipsis, so the text cannot grow
 * off the stage. Never for an answer option in the question panel: those are not cut.
 */
export function fit(text: Phaser.GameObjects.Text, sizes: readonly number[], maxLines: number): Phaser.GameObjects.Text {
  for (const size of sizes) {
    text.setFontSize(size);
    if (text.getWrappedText().length <= maxLines) return text;
  }
  const lines = text.getWrappedText().slice(0, maxLines);
  let last = lines.pop()!.trimEnd();
  const cut = (): Phaser.GameObjects.Text => text.setText([...lines, `${last}…`].join('\n'));
  cut();
  while (text.getWrappedText().length > maxLines && last) {
    last = last.slice(0, -1).trimEnd();
    cut();
  }
  return text;
}

/** Cuts a one-line label with an ellipsis until it is at most `width` wide. */
export function clip(text: Phaser.GameObjects.Text, width: number): Phaser.GameObjects.Text {
  let kept = text.text;
  while (kept && text.width > width) {
    kept = kept.slice(0, -1).trimEnd();
    text.setText(`${kept}…`);
  }
  return text;
}

/** Takes a one-line label's letters down to `min` px until it is at most `width` wide, then cuts it. */
export function shrink(text: Phaser.GameObjects.Text, width: number, min: number): Phaser.GameObjects.Text {
  for (let size = parseFloat(String(text.style.fontSize)); text.width > width && size > min; size -= 0.5) text.setFontSize(size - 0.5);
  return clip(text, width);
}

export function title(scene: Phaser.Scene, x: number, y: number, text: string, size: number = UI.font.title): Phaser.GameObjects.Text {
  return label(scene, x, y, text, { size, display: true, weight: UI.font.heavy, originX: 0 }).setLetterSpacing(-0.02 * size);
}

export interface PlateOptions {
  r?: number;
  fill?: number;
  /** The colour of the strip along the bottom, `lip` px tall. */
  shade?: number;
  lip?: number;
  /** The outline's width; 0 for none. */
  line?: number;
}

/** A rounded plate at `x, y` (top left): the ink outline, the shaded lip along the bottom, the face. */
export function plate(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, opts: PlateOptions = {}): Phaser.GameObjects.Graphics {
  const b = opts.line ?? UI.line;
  const lip = opts.lip ?? UI.card.lip;
  const r = Math.min(opts.r ?? UI.card.r, h / 2, w / 2);
  if (b) g.fillStyle(COLORS.line, 1).fillRoundedRect(x, y, w, h, r);
  const inner = Math.max(0, r - b);
  if (lip) g.fillStyle(opts.shade ?? COLORS.shade, 1).fillRoundedRect(x + b, y + b, w - 2 * b, h - 2 * b, inner);
  return g.fillStyle(opts.fill ?? COLORS.white, 1).fillRoundedRect(x + b, y + b, w - 2 * b, h - 2 * b - lip, Math.min(inner, (h - 2 * b - lip) / 2));
}

export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, opts: PlateOptions = {}): Phaser.GameObjects.Graphics {
  return plate(scene.add.graphics(), x, y, w, h, opts);
}

export interface Button extends Phaser.GameObjects.Container {
  setDisabled(disabled: boolean): Button;
  setSelected(selected: boolean): Button;
  setLabel(text: string): Button;
  readonly w: number;
}

export interface ButtonOptions {
  /** The width; by default the caption's with room at both ends. */
  w?: number;
  h?: number;
  size?: number;
  /** Which part of the button `x` is: 0 its left end, 0.5 its middle, 1 its right end. Default 0.5. */
  originX?: number;
  /** The one thing to do on the screen: yellow. */
  primary?: boolean;
  disabled?: boolean;
  /** After the caption. */
  icon?: IconName;
  /** A price in gold after the caption, with its coin. */
  price?: number;
}

interface Press {
  setLive(live: boolean): void;
}

/** Hover, press and release on `target`, `w` by `h` about its origin: a press and release on it calls `onTap`. No keyboard handling by design. */
export function pressable(target: Phaser.GameObjects.Container, w: number, h: number, onTap: () => void, onHover: (hovered: boolean) => void = () => undefined): Press {
  let live = true;
  let pressed = false;
  let hovered = false;
  target.setSize(w, h).setInteractive({ useHandCursor: true });
  target.on('pointerover', () => { hovered = true; onHover(true); });
  target.on('pointerout', () => { hovered = false; pressed = false; onHover(false); });
  target.on('pointerdown', () => { pressed = true; });
  target.on('pointerup', () => {
    const tap = pressed;
    pressed = false;
    if (tap) onTap();
  });
  return {
    setLive: (value) => {
      if (value === live) return;
      live = value;
      const under = hovered; // turned off under the pointer it gets no pointerout, so its hand cursor is put back here
      hovered = false;
      pressed = false;
      if (live) target.setInteractive({ useHandCursor: true }); else target.disableInteractive(under);
      onHover(false);
    },
  };
}

/** A pill with its caption. A disabled one is pale, without an outline, and ignores the pointer. */
export function button(scene: Phaser.Scene, x: number, y: number, text: string, onTap: () => void, opts: ButtonOptions = {}): Button {
  const h = opts.h ?? UI.button.h;
  const size = opts.size ?? Math.round(h * 0.36);
  const g = scene.add.graphics();
  const caption = label(scene, 0, -UI.button.lip / 2, text, { size, display: true, weight: opts.primary ? UI.font.heavy : UI.font.weight });
  const mark = opts.icon ? icon(scene, 0, -UI.button.lip / 2, opts.icon, size * 1.35, INK) : null;
  const price = opts.price === undefined ? null : [coin(scene, 0, -UI.button.lip / 2, size * 1.2), label(scene, 0, -UI.button.lip / 2, gold(opts.price), { size, display: true, weight: UI.font.heavy })] as const;
  const gap = mark || price ? size * 0.5 : 0;
  const markW = mark ? size * 1.35 : price ? size * 1.2 + size * 0.35 + price[1].width : 0;
  const w = opts.w ?? Math.ceil(caption.width + gap + markW + h * 0.95);
  const container = scene.add.container(x + (0.5 - (opts.originX ?? 0.5)) * w, y, [g, caption, ...(mark ? [mark] : []), ...(price ?? [])]) as Button & { w: number };
  container.w = w;
  container.setName(text);
  let disabled = false;
  let selected = false;
  let hovered = false;

  const place = (): void => {
    caption.setX(-(gap + markW) / 2);
    const left = caption.x + caption.width / 2 + gap;
    mark?.setX(left + markW / 2);
    price?.[0].setX(left + size * 0.6);
    price?.[1].setX(left + markW - price[1].width / 2);
  };
  const paint = (): void => {
    const yellow = !!opts.primary !== selected;
    g.clear();
    if (disabled) plate(g, -w / 2, -h / 2, w, h, { r: h / 2, fill: COLORS.pale, line: 0, lip: 0 });
    else {
      plate(g, -w / 2, -h / 2, w, h, {
        r: h / 2, lip: UI.button.lip, fill: yellow ? COLORS.yellow : hovered ? COLORS.pale : COLORS.white, shade: yellow ? COLORS.yellowDeep : COLORS.shade,
      });
      if (yellow && hovered) g.fillStyle(COLORS.white, 0.25).fillRoundedRect(-w / 2 + UI.line, -h / 2 + UI.line, w - 2 * UI.line, h - 2 * UI.line - UI.button.lip, (h - 2 * UI.line - UI.button.lip) / 2);
    }
    caption.setColor(disabled ? COLORS.muted : COLORS.text);
    mark?.setAlpha(disabled ? 0.5 : 1);
  };
  const press = pressable(container, w, h, onTap, (over) => { hovered = over; paint(); });

  container.setDisabled = (value) => {
    disabled = value;
    press.setLive(!value);
    paint();
    return container;
  };
  container.setSelected = (value) => {
    selected = value;
    paint();
    return container;
  };
  container.setLabel = (value) => {
    caption.setText(value);
    place();
    return container;
  };
  place();
  if (opts.disabled) container.setDisabled(true); else paint();
  return container;
}

export interface RoundButton extends Phaser.GameObjects.Container {
  setDisabled(disabled: boolean): RoundButton;
  setIcon(name: IconName): RoundButton;
}

/** A round white button with an icon; `name` says what it does, for whoever looks it up. */
export function roundButton(scene: Phaser.Scene, x: number, y: number, name: string, mark: IconName, onTap: () => void, d = 42): RoundButton {
  const g = scene.add.graphics();
  const draw = (which: IconName): Phaser.GameObjects.Image => icon(scene, 0, -UI.button.lip / 2, which, d * 0.5, INK);
  let image = draw(mark);
  const container = scene.add.container(x, y, [g, image]).setName(name) as RoundButton;
  let off = false;
  const paint = (hovered: boolean): void => {
    g.clear();
    if (off) g.fillStyle(COLORS.pale, 1).fillCircle(0, 0, d / 2);
    else plate(g, -d / 2, -d / 2, d, d, { r: d / 2, lip: UI.button.lip, fill: hovered ? COLORS.pale : COLORS.white });
    image.setAlpha(off ? 0.35 : 1);
  };
  const press = pressable(container, d, d, onTap, paint);
  container.setDisabled = (disabled) => {
    off = disabled;
    press.setLive(!disabled);
    return container;
  };
  container.setIcon = (which) => {
    image.destroy();
    container.add(image = draw(which));
    return container;
  };
  paint(false);
  return container;
}

export interface Tabs extends Phaser.GameObjects.Container {
  choose(index: number): Tabs;
  setDisabled(disabled: boolean): Tabs;
}

/** A pill of tabs, its top left at `x`, `y`, the chosen one dark; each tab answers to its caption as a name. */
export function tabs(scene: Phaser.Scene, x: number, y: number, captions: readonly string[], onTap: (index: number) => void, opts: { w: number; h: number; outlined?: boolean }): Tabs {
  const { w, h, outlined } = opts;
  const pad = outlined ? 5 : 3;
  const each = (w - 2 * pad) / captions.length;
  const g = scene.add.graphics();
  const texts = captions.map((caption, i) => label(scene, pad + (i + 0.5) * each, h / 2, caption, { size: Math.min(14.5, h * 0.34), display: true }));
  const presses: Press[] = [];
  const zones = captions.map((caption, i) => {
    const zone = scene.add.container(pad + (i + 0.5) * each, h / 2).setName(caption);
    presses.push(pressable(zone, each, h, () => onTap(i)));
    return zone;
  });
  const container = scene.add.container(x, y, [g, ...texts, ...zones]) as Tabs;
  container.choose = (index) => {
    g.clear();
    if (outlined) plate(g, 0, 0, w, h, { r: h / 2, lip: 0 });
    else g.fillStyle(COLORS.pale, 1).fillRoundedRect(0, 0, w, h, h / 2);
    g.fillStyle(COLORS.ink, 1).fillRoundedRect(pad + index * each, pad, each, h - 2 * pad, h / 2 - pad);
    texts.forEach((text, i) => text.setColor(i === index ? COLORS.onDark : COLORS.text));
    return container;
  };
  container.setDisabled = (disabled) => {
    presses.forEach((press) => press.setLive(!disabled));
    return container.setAlpha(disabled ? 0.6 : 1);
  };
  return container.choose(0);
}

/** The top row of a menu screen: Back and the title. */
export function heading(scene: Phaser.Scene, text: string, onBack: () => void): RoundButton {
  title(scene, UI.pad + 60, UI.top, text);
  return roundButton(scene, UI.pad + 21, UI.top, 'Back', 'back', onBack);
}

export interface GoldPill extends Phaser.GameObjects.Container {
  setGold(gold: number): GoldPill;
  readonly w: number;
}

export const gold = (n: number): string => n.toLocaleString('en-US');

/** The purse, its right end at `right`. */
export function goldPill(scene: Phaser.Scene, right: number, y: number): GoldPill {
  const h = UI.button.h;
  const g = scene.add.graphics();
  const amount = label(scene, 0, -2, '', { size: 15, display: true, originX: 1 });
  const mark = coin(scene, 0, -2, 21);
  const container = scene.add.container(right, y, [g, amount, mark]) as GoldPill & { w: number };
  container.setGold = (n) => {
    amount.setText(gold(n)).setX(-16);
    mark.setX(-16 - amount.width - 7 - 10.5);
    container.w = 16 + amount.width + 7 + 21 + 12;
    plate(g.clear(), -container.w, -h / 2, container.w, h, { r: h / 2, lip: UI.button.lip });
    return container;
  };
  return container.setGold(0);
}

/** A driver's face on a disc in the colour of their tier. */
export function portrait(scene: Phaser.Scene, x: number, y: number, characterId: string | undefined, size: number, disc?: number): Phaser.GameObjects.Container {
  const character = characterOf(characterId);
  const back = scene.add.graphics().fillStyle(disc ?? UI.tier[character.tier].disc, 1).fillCircle(0, 0, size / 2);
  return scene.add.container(x, y, [back, picture(scene, 0, 0, size * 0.88, drawings.face(character, size < 45))]);
}

/** A tier's name as people read it. */
export function tierName(tier: Tier): string {
  return tier[0].toUpperCase() + tier.slice(1);
}

export interface BoardRow {
  /** Null for the caller's own row below the best ones, whose place the server does not say. */
  rank: number | null;
  row: LeaderboardRow;
}

/** The board's rows in order, the caller's own last when it is not among the best. */
export function boardRows(data: GameData): BoardRow[] {
  const board = data.leaderboard;
  if (!board) return [];
  const rows: BoardRow[] = board.rows.map((row, i) => ({ rank: i + 1, row }));
  if (board.mine && !board.rows.some(r => r.userId === board.mine!.userId)) rows.push({ rank: null, row: board.mine });
  return rows;
}

export interface BoardOptions {
  rowH: number;
  /** Leaves out how many answers were right, for a narrow board. */
  short?: boolean;
}

/** Rows of a leaderboard from `top`, `rowH` tall each, the caller's own on yellow. Returns what it drew so the scene can destroy it. */
export function leaderboard(scene: Phaser.Scene, data: GameData, rows: BoardRow[], x: number, top: number, width: number, { rowH, short = false }: BoardOptions): Phaser.GameObjects.GameObject[] {
  const out: Phaser.GameObjects.GameObject[] = [];
  const size = Math.min(15, rowH * 0.44);
  const right = x + width - 15;
  const timeRight = short ? right : right - 84;
  rows.forEach(({ rank, row }, i) => {
    const y = top + (i + 0.5) * rowH;
    const mine = row.userId === data.user.id;
    if (mine) out.push(scene.add.graphics().fillStyle(COLORS.mine, 1).fillRoundedRect(x, y - rowH / 2, width, rowH, rowH / 2));
    const strong = mine || (rank !== null && rank <= 3);
    out.push(label(scene, x + 42, y, rank === null ? '–' : String(rank), { display: true, originX: 1, size: size * 0.92, color: strong ? COLORS.text : COLORS.muted }));
    out.push(portrait(scene, x + 53 + rowH * 0.43, y, row.appearance?.characterId, rowH * 0.86));
    const nameX = x + 64 + rowH * 0.86;
    const time = label(scene, timeRight, y, formatTime(row.finishMs), { display: true, originX: 1, size: size * 0.92 });
    out.push(clip(label(scene, nameX, y, mine ? 'You' : row.name, { originX: 0, size }), time.x - time.width - 12 - nameX), time);
    if (!short) out.push(label(scene, right, y, `${row.correctCount} right`, { originX: 1, size: size * 0.92, color: mine ? COLORS.text : COLORS.muted }));
  });
  return out;
}

/** Why there are no rows to show, or null when there are some. */
export function boardNote(data: GameData): { text: string; color: string } | null {
  if (data.leaderboardError) return { text: data.leaderboardError, color: COLORS.danger };
  if (!data.leaderboard) return { text: 'Loading the best times…', color: COLORS.muted };
  return data.leaderboard.rows.length || data.leaderboard.mine ? null : { text: 'No finished race here yet. Be the first.', color: COLORS.muted };
}

/** `m:ss.d` */
export function formatTime(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  const tenths = Math.floor((ms % 1000) / 100);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

/** A gap between two times in words, `2.2 seconds`. */
export function seconds(ms: number): string {
  const s = (Math.round(Math.abs(ms) / 100) / 10).toFixed(1);
  return `${s} second${s === '1.0' ? '' : 's'}`;
}
