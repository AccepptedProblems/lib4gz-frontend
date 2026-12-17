import Phaser from 'phaser';
import { C } from '../constants';
import { motionOf } from '../device';
import { RankRow } from '../engine/wire';
import { fishPortrait } from '../look/fish';
import { backdrop, button, clipped, label, plate, setupStage } from '../look/ui';
import { visitsOf } from '../visit';
import { Fades } from './fade';
import { SCENE } from './keys';
import { countWords, ordinal } from './round';

const UI = C.ui;
const R = C.round;
const K = R.ranking;
const STAGE = UI.stage;

/** What the ranking screen shows: the end of a game on its visit, or a saved ranking read from Home. */
export interface RankingStart {
  title: string;
  early: boolean;
  /** In place order, as the server sends them. */
  rows: readonly RankRow[];
  /** Whose row is marked, or null. */
  me: string | null;
  /** True for a ranking read from Home, with no visit at all. */
  saved: boolean;
  /** When a saved game finished, ms since 1970. */
  finishedAt?: number;
  /** A notice over the ranking and the time after which the scene goes Home by itself, as Back does. Not set for the host, a full game or a saved ranking. */
  leave?: { notice: string; ms: number };
}

/** Gold, silver and bronze. */
export const MEDALS = [0xffc83d, 0xc9d3de, 0xe0995a] as const;

/**
 * The final ranking: the top three on a podium, the rest in columns, the player's own row marked. It reads only what
 * it was started with, so it stays through the server's close after `ended`. Back ends the visit, if any, then Home.
 */
export class RankingScene extends Phaser.Scene {
  shown: RankingStart | null = null;
  /** The podium as drawn, left to right: each row's id and its medal, which follows its place (a tie for first: two golds). */
  podiumShown: { id: string; medal: number }[] = [];
  /** The podium's portraits, which bob: the celebration. */
  private bobbing: { node: Phaser.GameObjects.Container; y: number; phase: number }[] = [];
  /** The notice's count, its start in the scene's time, and whether the scene has left: Back and the count's end in one frame leave once. */
  private count: Phaser.GameObjects.Text | null = null;
  private since: number | null = null;
  private leaving = false;
  /** The notice fades in (`fade.ts`), which owns it. */
  fades: Fades | null = null;

  constructor() {
    super(SCENE.ranking);
  }

  init(data: RankingStart): void {
    this.shown = data;
  }

  create(): void {
    this.bobbing = [];
    this.podiumShown = [];
    this.count = null;
    this.since = null;
    this.leaving = false;
    this.fades = new Fades(this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.fades?.clear());
    setupStage(this);
    this.draw(this.shown ?? { title: '', early: false, rows: [], me: null, saved: true });
  }

  private draw(d: RankingStart): void {
    backdrop(this);
    button(this, R.back.x, R.barY, 'Back', () => this.leave(), { w: R.back.w, h: R.touch, quiet: true });
    clipped(this, STAGE.w / 2, K.titleY, d.title, 1000, { size: UI.font.heading, bold: true, typed: true, color: UI.colors.text });
    const facts = ['Final ranking', d.early ? 'ended early' : '', d.finishedAt ? formatDate(d.finishedAt) : ''].filter(Boolean).join('  ·  ');
    label(this, STAGE.w / 2, K.factsY, facts, { size: R.small, bold: true, color: UI.colors.text });
    if (d.leave) this.notice(d.leave);
    const mine = d.rows.find(r => r.id === d.me);
    if (mine) {
      label(this, STAGE.w / 2, K.mineY, `You came ${ordinal(mine.place)} of ${d.rows.length} with ${points(mine.points)}`, { size: R.text, bold: true, color: UI.colors.text });
    }
    if (d.rows.length === 0) {
      label(this, STAGE.w / 2, STAGE.h / 2, 'Nobody played this game.', { size: UI.font.heading, color: UI.colors.text });
      return;
    }
    this.podium(d);
    this.columns(d);
  }

  /** The podium's portraits bob, except under reduced motion, where they stand still. A notice's count runs on this scene's time. */
  override update(time: number): void {
    this.fades?.tick(time);
    const motion = motionOf(this);
    for (const b of this.bobbing) b.node.y = motion ? b.y + Math.sin(time / 320 + b.phase) * K.bob : b.y;
    const L = this.shown?.leave;
    if (!L || this.leaving) return;
    this.since ??= time;
    const left = Math.ceil((L.ms - (time - this.since)) / 1000);
    if (left <= 0) this.leave();
    else this.count?.setText(countWords(left));
  }

  /** The host's notice on a dark plate under the columns, and "Back to Home in N" under it: the count's text is set every frame, never drawn again. */
  private notice(L: NonNullable<RankingStart['leave']>): void {
    const P = K.leave;
    const x = (STAGE.w - P.w) / 2;
    const objects = [
      plate(this, x, P.y, P.w, P.h, R.dark, P.alpha, 0xffffff),
      label(this, STAGE.w / 2, P.y + P.noticeDy, L.notice, { size: R.small, bold: true, color: UI.colors.onAccent }),
      (this.count = label(this, STAGE.w / 2, P.y + P.countDy, countWords(Math.ceil(L.ms / 1000)), { size: R.small, color: UI.colors.onAccent })),
    ];
    this.fades?.draw('ranking', { notice: objects }, this.time.now);
  }

  /** The top three in the server's order, the first in the middle and raised, each with its place's medal colour. */
  private podium(d: RankingStart): void {
    const W = K.card.w;
    const H = K.card.h;
    const slots = [{ i: 1, x: STAGE.w / 2 - W - 30, rise: 0 }, { i: 0, x: STAGE.w / 2, rise: K.rise }, { i: 2, x: STAGE.w / 2 + W + 30, rise: 0 }];
    for (const { i, x, rise } of slots) {
      const row = d.rows[i];
      if (!row) continue;
      const top = K.podiumTop - rise;
      const own = row.id === d.me;
      const medal = MEDALS[Math.min(MEDALS.length, Math.max(1, row.place)) - 1];
      this.podiumShown.push({ id: row.id, medal });
      plate(this, x - W / 2, top, W, H, own ? UI.colors.tangerine : medal, own ? 0.95 : 0.9, own ? 0xffffff : medal);
      label(this, x - W / 2 + 34, top + 32, ordinal(row.place), { size: 36, bold: true, color: UI.colors.text });
      const portrait = fishPortrait(this, row.look, K.portrait).setPosition(x + 40, top + 54);
      this.add.existing(portrait);
      this.bobbing.push({ node: portrait, y: portrait.y, phase: i * 1.3 });
      clipped(this, x, top + H - 60, row.name, W - 30, { size: R.text, bold: true, typed: true });
      label(this, x, top + H - 24, points(row.points), { size: R.small, color: UI.colors.text });
    }
  }

  /** Fourth place on, in columns of `K.perColumn`. */
  private columns(d: RankingStart): void {
    const rest = d.rows.slice(3);
    const used = Math.ceil(rest.length / K.perColumn);
    const left = (STAGE.w - used * K.columnW - (used - 1) * K.columnGap) / 2;
    rest.forEach((row, i) => {
      const col = Math.floor(i / K.perColumn);
      const x = left + col * (K.columnW + K.columnGap);
      const y = K.rowsY + (i % K.perColumn) * (K.rowH + K.rowGap);
      const own = row.id === d.me;
      plate(this, x, y, K.columnW, K.rowH, own ? UI.colors.tangerine : 0xffffff, own ? 0.95 : 0.85, own ? 0xffffff : 0xffffff);
      label(this, x + 32, y + K.rowH / 2, ordinal(row.place), { size: R.small, bold: true, color: UI.colors.text });
      this.add.existing(fishPortrait(this, row.look, K.rowH - 8).setPosition(x + 92, y + K.rowH / 2));
      clipped(this, x + 124, y + K.rowH / 2, row.name, K.columnW - 124 - 134, { size: R.small, typed: true, originX: 0, bold: own });
      label(this, x + K.columnW - 16, y + K.rowH / 2, points(row.points), { size: R.small, originX: 1, color: UI.colors.text });
    });
  }

  private leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    if (!this.shown?.saved) visitsOf(this).end();
    this.scene.start(SCENE.home, { fresh: false });
  }
}

function points(n: number): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? 'point' : 'points'}`;
}

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
