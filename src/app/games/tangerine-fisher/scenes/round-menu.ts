import Phaser from 'phaser';
import { C } from '../constants';
import type { Player } from '../engine/room';
import { fishPortrait } from '../look/fish';
import { button, clipped, disc, iconButton, label, listRow, panel, plate, wrapText } from '../look/ui';
import { keepPress } from './press';
import { MEDALS } from './ranking';

const UI = C.ui;
const R = C.round;
const M = R.menu;
const STAGE = UI.stage;

type Drawn = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Depth;

/** One row of the menu's standings, as shown. */
export interface MenuRow {
  id: string;
  place: number | null;
  look: string;
  name: string;
  points: number;
  mine: boolean;
  /** Pinned under the rows shown, after a gap: the reader's own row when it falls below them. */
  pinned: boolean;
}

/** What the menu shows, but its clock line (`MenuDrawn.line`), which the scene sets every frame. */
export interface MenuModel {
  title: string;
  /** Over the standings: after which question they stand. */
  caption: string;
  rows: MenuRow[];
  host: boolean;
  /** Pause reads Resume. */
  paused: boolean;
  /** A host's command on its way: Pause or Resume shows its pending word and takes no press, nor does End game. */
  pending: 'pause' | 'resume' | 'end' | null;
  /** A pause lifted and nothing new yet: Resume shows Resuming… and takes no press. */
  resuming: boolean;
  /** A host's command on its way, worded: over the buttons. */
  note: string | null;
  /** End game asked, in place of the buttons. */
  confirming: boolean;
  /** Sound is on: the speaker shows its waves. */
  sound: boolean;
}

export interface MenuActions {
  close(): void;
  pause(): void;
  resume(): void;
  endGame(): void;
  keepPlaying(): void;
  confirmEnd(): void;
  quit(): void;
  /** The speaker: switches all sound. */
  sound(): void;
}

export interface MenuDrawn {
  objects: Drawn[];
  /** Under the title: which question, and its running clock. */
  line: Phaser.GameObjects.Text;
  /** The plate, in stage units: a press inside it is not a press on the scrim. */
  box: Phaser.Geom.Rectangle;
}

/**
 * The standings after the last finished question: by place (none yet last), then points, then name; at most `max`
 * rows, the reader's own always among them: pinned last, under a gap, when it falls below.
 */
export function standingRows(players: readonly Player[], me: string | null, max: number): MenuRow[] {
  const all = [...players]
    .sort((a, b) => (a.place ?? Infinity) - (b.place ?? Infinity) || b.points - a.points || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .map(p => ({ id: p.id, place: p.place, look: p.look, name: p.name, points: p.points, mine: p.id === me, pinned: false }));
  if (all.length <= max) return all;
  const mine = all.findIndex(r => r.mine);
  if (mine < max) return all.slice(0, max);
  return [...all.slice(0, max - 1), { ...all[mine], pinned: true }];
}

/** How tall the footer is: the buttons, a pending note over them, or End game's question in their place. */
function footHeight(m: Pick<MenuModel, 'confirming' | 'note'>): number {
  return m.confirming ? M.confirmH : M.footH + (m.note ? M.noteH : 0);
}

/**
 * How many standings rows fit the plate at its tallest, whatever its footer: the rows stay put when End game asks.
 * A class of 30 shows its top rows and the reader's own.
 */
export function rowsThatFit(): number {
  const foot = Math.max(M.confirmH, M.footH + M.noteH);
  return Math.max(1, Math.floor((M.maxH - 2 * M.pad - M.headH - M.captionH - M.pinGap - foot) / M.rowH));
}

/**
 * The menu over the running game, laid out as a game's pause menu: one cream plate, centred, as tall as its rows need.
 * Its header holds the quiz and the live question with its clock, a close button at its right; its middle the
 * standings, the top three on medals and the reader's own row in tangerine; along its bottom the commands: for a host
 * Pause and Quit on the left and, set apart on the right in red, End game, whose question takes the buttons' place;
 * for a player Quit alone. Under it a scrim dims the whole stage and takes every press there: one released on it, off
 * the plate, closes. Everything is at `M.depth` and above; the buttons keep a press through a redraw (`keepPress`).
 * The scrim is made last: a headless game hit-tests in making order (`testing/scene.ts`), a browser by depth.
 */
export function drawMenu(scene: Phaser.Scene, m: MenuModel, act: MenuActions): MenuDrawn {
  const objects: Drawn[] = [];
  const put = <T extends Drawn>(o: T, lift = 0.2): T => {
    o.setDepth(M.depth + lift);
    objects.push(o);
    return o;
  };
  const pinGap = m.rows.some(r => r.pinned) ? M.pinGap : 0;
  const h = 2 * M.pad + M.headH + M.captionH + m.rows.length * M.rowH + pinGap + footHeight(m);
  const left = (STAGE.w - M.w) / 2;
  const top = Math.max(M.edge, (STAGE.h - h) / 2);
  const right = left + M.w;
  const inner = M.w - 2 * M.pad;
  put(panel(scene, left, top, M.w, h), 0.1);

  // the header: the quiz, the question and its clock; close at the top right
  let y = top + M.pad;
  put(keepPress(scene, 'menu-close', iconButton(scene, right - M.pad - M.close / 2 + M.closeIn, y + M.close / 2 - M.closeIn - 8, M.close, 'close', act.close)));
  put(keepPress(scene, 'sound', iconButton(scene, right - M.pad - M.close * 1.5 + M.closeIn - M.soundGap, y + M.close / 2 - M.closeIn - 8, M.close, m.sound ? 'sound-on' : 'sound-off', act.sound)));
  const textW = inner - 2 * M.close - M.soundGap - M.gap;
  put(clipped(scene, left + M.pad, y + M.titlePx * 0.7, m.title, textW, { size: M.titlePx, typed: true, bold: true, originX: 0 }));
  const line = put(label(scene, left + M.pad, y + M.headH - M.linePx * 0.9, '', { size: M.linePx, bold: true, color: UI.colors.muted, originX: 0 }));
  y += M.headH;
  put(scene.add.graphics().fillStyle(UI.colors.creamEdge, 1).fillRect(left + M.pad, y + 4, inner, 3), 0.15);
  put(label(scene, left + M.pad, y + M.captionH / 2 + 4, m.caption.toUpperCase(), { size: M.captionPx, bold: true, color: UI.colors.muted, originX: 0 }));
  y += M.captionH;

  // the standings
  const rowH = M.rowH - M.rowGap;
  for (const r of m.rows) {
    if (r.pinned) {
      put(label(scene, left + M.w / 2, y + M.pinGap / 2 - 3, '• • •', { size: M.captionPx, bold: true, color: UI.colors.muted }));
      y += M.pinGap;
    }
    const mid = y + rowH / 2;
    put(r.mine ? plate(scene, left + M.pad, y, inner, rowH, UI.colors.tangerine, 0.3, UI.colors.tangerine) : listRow(scene, left + M.pad, y, inner, rowH), 0.15);
    const placeX = left + M.pad + M.placeW / 2 + 4;
    const medal = r.place !== null && r.place >= 1 && r.place <= MEDALS.length ? MEDALS[r.place - 1] : null;
    if (medal !== null) put(disc(scene, placeX, mid, M.medalR, medal), 0.18);
    put(label(scene, placeX, mid, r.place === null ? '–' : String(r.place), { size: M.rowPx, bold: true, color: medal !== null || r.mine ? UI.colors.text : UI.colors.muted }));
    const fishX = left + M.pad + M.placeW + M.fishPx / 2 + 12;
    put(scene.add.existing(fishPortrait(scene, r.look, M.fishPx).setPosition(fishX, mid)));
    const nameX = fishX + M.fishPx / 2 + 16;
    const pointsX = right - M.pad - 18;
    const name = put(clipped(scene, nameX, mid, r.name, pointsX - M.pointsW - nameX - (r.mine ? M.youW : 0), { size: M.rowPx, typed: true, originX: 0 }));
    if (r.mine) put(label(scene, nameX + name.width + 12, mid, 'YOU', { size: M.captionPx, bold: true, color: R.youInk, originX: 0 }));
    put(label(scene, pointsX, mid, r.points.toLocaleString('en-US'), { size: M.pointsPx, bold: true, originX: 1 }));
    y += M.rowH;
  }

  // the bottom: End game's question in place of the commands, or the commands
  const bottom = top + h - M.pad;
  const by = bottom - R.touch / 2;
  const B = { h: R.touch, size: M.buttonPx, w: M.buttonW };
  if (m.confirming) {
    const ask = y + M.pad / 2 + M.askPx * 0.6;
    put(label(scene, left + M.w / 2, ask, 'End the game for everyone?', { size: M.askPx, bold: true, color: UI.colors.danger }));
    put(wrapText(scene, left + M.w / 2, ask + M.askPx * 0.6 + 10, 'The ranking is saved as it stands and marked "ended early". This cannot be undone.', inner, { size: M.captionPx, color: UI.colors.muted }).setOrigin(0.5, 0));
    put(keepPress(scene, 'menu-keep', button(scene, left + M.w / 2 - M.gap / 2 - M.buttonW / 2, by, 'Keep playing', act.keepPlaying, { ...B, quiet: true })));
    put(keepPress(scene, 'menu-yes', button(scene, left + M.w / 2 + M.gap / 2 + M.buttonW / 2, by, 'End', act.confirmEnd, { ...B, danger: true })));
  } else {
    if (m.note) put(label(scene, left + M.w / 2, bottom - R.touch - M.noteH / 2, m.note, { size: M.captionPx, bold: true, color: UI.colors.muted }));
    if (!m.host) {
      put(keepPress(scene, 'menu-quit', button(scene, left + M.w / 2, by, 'Quit', act.quit, { ...B, quiet: true })));
    } else {
      const caption = m.pending === 'pause' ? 'Pausing…' : m.pending === 'resume' || m.resuming ? 'Resuming…' : m.paused ? 'Resume' : 'Pause';
      const x0 = left + M.pad + M.buttonW / 2;
      put(keepPress(scene, m.paused ? 'menu-resume' : 'menu-pause', button(scene, x0, by, caption, m.paused ? act.resume : act.pause, { ...B, quiet: true, disabled: m.pending !== null || m.resuming })));
      put(keepPress(scene, 'menu-quit', button(scene, x0 + M.buttonW + M.gap, by, 'Quit', act.quit, { ...B, quiet: true })));
      put(keepPress(scene, 'menu-end', button(scene, right - M.pad - M.buttonW / 2, by, m.pending === 'end' ? 'Ending…' : 'End game', act.endGame, { ...B, danger: true, disabled: m.pending !== null })));
    }
  }

  const box = new Phaser.Geom.Rectangle(left, top, M.w, h);
  put(scrim(scene, box, act.close), 0);
  return { objects, line, box };
}

/** The stage dimmed, taking every press there: one pressed and released on it, both off the plate, closes. */
function scrim(scene: Phaser.Scene, box: Phaser.Geom.Rectangle, close: () => void): Phaser.GameObjects.Graphics {
  const s = plate(scene, -8, -8, STAGE.w + 16, STAGE.h + 16, R.dark, M.scrim, R.dark);
  s.setInteractive(new Phaser.Geom.Rectangle(-8, -8, STAGE.w + 16, STAGE.h + 16), Phaser.Geom.Rectangle.Contains);
  let pressed = false;
  const off = (p?: Phaser.Input.Pointer): boolean => p === undefined || !box.contains(p.worldX, p.worldY);
  s.on('pointerdown', (p?: Phaser.Input.Pointer) => { pressed = off(p); });
  s.on('pointerout', () => { pressed = false; });
  s.on('pointerup', (p?: Phaser.Input.Pointer) => {
    const tap = pressed && off(p);
    pressed = false;
    if (tap) close();
  });
  return s;
}
