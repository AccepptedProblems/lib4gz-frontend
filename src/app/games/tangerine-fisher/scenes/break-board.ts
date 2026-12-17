import Phaser from 'phaser';
import { C } from '../constants';
import type { Player, ScoreChange } from '../engine/room';
import { fishPortrait } from '../look/fish';
import { arrow, clipped, disc, label, listRow, plate } from '../look/ui';
import { MEDALS } from './ranking';
import { MenuRow, standingRows } from './round-menu';

const UI = C.ui;
const R = C.round;
const B = R.breakBoard;

type Part = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform & Phaser.GameObjects.Components.Depth;

/**
 * One row of the break's board: a standings row with the places it moved (null: none or unknown) and the points just
 * won. `from` is the y of its top before the reveal when it was among the rows shown then (null: it stands in place);
 * `fresh` marks a row that was not (it came from below them, or has no old place): it does not slide, and is not drawn
 * until the slide ends.
 */
export interface BoardRow extends MenuRow {
  moved: number | null;
  gain: number;
  from: number | null;
  fresh: boolean;
}

/**
 * The board's rows: the top `B.max`, or the top nine and the reader's own row when it stands below them. `change` null,
 * or with no place before for anyone (the first question): no movement known, every row stands in place. Else the rows
 * that were shown before the reveal are worked out from the old places exactly as `standingRows` shows them, and the
 * rest are fresh.
 */
export function boardRows(players: readonly Player[], me: string | null, change: ScoreChange | null): BoardRow[] {
  const rows = standingRows(players, me, B.max);
  const known = change !== null && Object.values(change.place).some(p => p !== null);
  let old: Map<string, number> | null = null;
  if (change !== null && known) {
    const before = players
      .filter(p => change.place[p.id] != null)
      .map(p => ({ ...p, place: change.place[p.id], points: p.points - (change.gained[p.id] ?? 0) }));
    old = new Map(standingRows(before, me, B.max).map((r, i) => [r.id, B.top + i * B.rowH + (r.pinned ? B.pinGap : 0)]));
  }
  return rows.map(r => {
    const was = known ? change?.place[r.id] ?? null : null;
    const moved = was !== null && r.place !== null ? was - r.place : null;
    const from = old?.get(r.id) ?? null;
    return { ...r, moved: moved === 0 ? null : moved, gain: change?.gained[r.id] ?? 0, from, fresh: old !== null && from === null };
  });
}

/** The top of row `i` on the stage, in its new place. */
export function rowTop(rows: readonly BoardRow[], i: number): number {
  return B.top + i * B.rowH + (rows[i].pinned ? B.pinGap : 0);
}

/** One row's objects, each with its offset under the row's top. */
export interface DrawnRow {
  parts: { o: Part; dy: number }[];
}

export interface BoardDrawn {
  objects: Part[];
  rows: DrawnRow[];
}

/**
 * The break's ranking board, composed as the menu's standings are: a white bar for each row (the reader's with a tangerine tint over it),
 * its place, an arrow with the places moved, the fish, the name, the points and the points just won. It draws nothing
 * itself. Each row is made with its top at y 0 and `setRowTop` puts it where it stands, so a slide only sets y.
 * `depth` is the scene's widget depth: the bars at it, the fish a quarter above, the texts half above.
 */
export function drawBoard(scene: Phaser.Scene, rows: readonly BoardRow[], depth: number): BoardDrawn {
  const objects: Part[] = [];
  const drawn: DrawnRow[] = [];
  const x0 = B.right - B.w;
  const mid = (B.rowH - B.rowGap) / 2;
  const h = B.rowH - B.rowGap;
  for (const r of rows) {
    const parts: { o: Part; dy: number }[] = [];
    const put = <T extends Part>(o: T, lift: number): T => {
      o.setDepth(depth + lift);
      parts.push({ o, dy: o.y });
      objects.push(o);
      return o;
    };
    put(listRow(scene, x0, 0, B.w, h), 0);
    if (r.mine) put(plate(scene, x0, 0, B.w, h, UI.colors.tangerine, 0.3, UI.colors.tangerine), 0.05);
    const medal = r.place !== null && r.place >= 1 && r.place <= MEDALS.length ? MEDALS[r.place - 1] : null;
    if (medal !== null) put(disc(scene, x0 + B.placeX, mid, B.medalR, medal), 0.1);
    put(label(scene, x0 + B.placeX, mid, r.place === null ? '–' : String(r.place), { size: B.px, bold: true, color: medal !== null || r.mine ? UI.colors.text : UI.colors.muted }), 0.5);
    if (r.moved !== null) {
      const up = r.moved > 0;
      put(arrow(scene, x0 + B.arrowX, mid, B.arrowPx, up, up ? B.up : B.down), 0.1);
      put(label(scene, x0 + B.arrowX + B.arrowPx / 2 + 4, mid, String(Math.abs(r.moved)), { size: B.smallPx, bold: true, color: UI.colors.text, originX: 0 }), 0.5);
    } else {
      put(label(scene, x0 + B.arrowX, mid, '–', { size: B.smallPx, bold: true, color: UI.colors.muted }), 0.5);
    }
    put(scene.add.existing(fishPortrait(scene, r.look, B.fishPx).setPosition(x0 + B.fishX, mid)), 0.25);
    const pointsRight = x0 + B.w - B.gainW;
    const nameX = x0 + B.nameX;
    const name = put(clipped(scene, nameX, mid, r.name, pointsRight - B.pointsW - 6 - nameX - (r.mine ? B.youW : 0), { size: B.px, typed: true, originX: 0 }), 0.5);
    if (r.mine) put(label(scene, nameX + name.width + 8, mid, 'YOU', { size: B.smallPx, bold: true, color: R.youInk, originX: 0 }), 0.5);
    put(label(scene, pointsRight, mid, r.points.toLocaleString('en-US'), { size: B.px, bold: true, originX: 1 }), 0.5);
    if (r.gain > 0) put(label(scene, x0 + B.w - B.edge, mid, `+${r.gain.toLocaleString('en-US')}`, { size: B.smallPx, bold: true, color: UI.colors.good, originX: 1 }), 0.5);
    drawn.push({ parts });
  }
  return { objects, rows: drawn };
}

/** Puts a row's objects under `top`, drawn or not. */
export function setRowTop(row: DrawnRow, top: number, visible: boolean): void {
  for (const { o, dy } of row.parts) {
    o.y = top + dy;
    (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(visible);
  }
}
