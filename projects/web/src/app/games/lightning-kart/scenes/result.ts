import Phaser from 'phaser';
import { RaceResultResponse } from '../../../shared/models';
import { bridgeOf, GameData, RaceQuestion, RaceSave } from '../bridge';
import { C, cssHex } from '../engine/constants';
import { characterOf, kartOf } from '../look/catalogue';
import { coin, icon } from '../look/scenery';
import { sidePicture } from '../look/sprite';
import { perfectRace, RaceOutcome } from './data';
import { SCENE } from './keys';
import { reducedMotion } from './motion';
import { onLeave } from './stage';
import { backdrop, boardNote, boardRows, button, fit, formatTime, label, leaderboard, panel, seconds, setupStage, wrapText } from './widgets';

const UI = C.ui;
const R = UI.result;
const PERFECT = R.perfect;
const LEFT = 42;
const VIEW = { x: R.list.x + 19.5, y: 82, w: R.list.w - 39 }; // the scrolling part of the list card
const ITEM = { padX: 16.5, padY: 5, gap: 9.5, tick: 24, fill: 0xe9f5ff };
/** The name of every fireworks object, so a spec can tell none was made. */
export const FIREWORK = 'firework';

function place(rank: number): string {
  const tens = rank % 100;
  const end = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][rank % 10] ?? 'th');
  return `${rank}${end}`;
}

/**
 * The time and what it changed, the server's right answers once the save replies, the best
 * streak and the gold at the left over the racer; at the right the questions to learn, each whole
 * with its right answer where the save's answer key holds one, on a card that scrolls (a perfect
 * race shows "Perfect!" there instead, with fireworks), then the player's row on the board with
 * its neighbours, Home and Race again. The Race scene fired `finished`; a failed save shows on
 * the board's card with Retry, which fires it again.
 */
export class ResultScene extends Phaser.Scene {
  private outcome!: RaceOutcome;
  private sheet!: Phaser.GameObjects.Container;
  /** What follows the bridge on the left and the board's card, made afresh on every change. */
  private live: Phaser.GameObjects.GameObject[] = [];
  /** The list of questions to learn: its card on the sheet, and the scrolling part over it. */
  private learn!: { card: Phaser.GameObjects.Container; view: Phaser.GameObjects.Container; window: Phaser.GameObjects.Graphics; shown: string };
  /** Stage px the list is scrolled, and how far it goes. */
  private scroll = { at: 0, max: 0 };
  /** "Perfect!" by the game's tally, and its fireworks; both go if the server's counts say otherwise. */
  private banner: Phaser.GameObjects.Container | null = null;
  private bursts: { tween: Phaser.Tweens.Tween; g: Phaser.GameObjects.Graphics }[] = [];
  /** The last save of this race seen on the bridge; another race's leaves it be. */
  private save: RaceSave | null = null;

  constructor() {
    super(SCENE.result);
  }

  init(outcome: RaceOutcome): void {
    this.outcome = outcome;
  }

  create(): void {
    setupStage(this);
    backdrop(this, 'result');
    const bridge = bridgeOf(this);
    const o = this.outcome;
    const calm = reducedMotion();
    this.bursts = [];
    this.save = null;
    this.live = [];
    this.scroll = { at: 0, max: 0 };
    const banner = this.banner = perfectRace(o) ? this.perfectBanner() : null;
    const window = this.make.graphics({}, false);
    this.learn = { card: this.add.container(0, 0), view: this.add.container(0, 0).setDepth(1).setMask(window.createGeometryMask()), window, shown: '' };

    const { look } = bridge.data;
    const best = !!o.before && o.finishMs < o.before.bestMs;
    const again = button(this, UI.stage.w - UI.pad, 498, 'Race again', () => this.raceAgain(), { primary: true, h: 51, size: 18.5, originX: 1 });
    const sheet = this.sheet = this.add.container(0, 0, [
      label(this, LEFT, 46.5, best ? 'New best time' : 'Finished', { originX: 0, size: 18.5, display: true }),
      label(this, LEFT - 4, 105, formatTime(o.finishMs), { originX: 0, size: 84, display: true, weight: '900' }).setLetterSpacing(-4),
      sidePicture(this, R.x, R.y, R.kartW, characterOf(look.characterId), kartOf(look.kartId)),
      this.learn.card,
      ...(banner ? [banner] : []),
      again,
      button(this, UI.stage.w - UI.pad - again.w - 13.5, 498, 'Home', () => this.goHome(), { h: 51, size: 14.5, originX: 1 }),
    ]);
    // The result slides in from below, then the word pops and the fireworks go off. Reduced
    // motion keeps the word still and has no fireworks.
    if (!calm) {
      sheet.setY(UI.stage.h);
      this.learn.view.setY(UI.stage.h);
      window.setY(UI.stage.h);
      this.tweens.add({ targets: [sheet, this.learn.view, window], y: 0, duration: R.slideMs, ease: 'Cubic.easeOut' });
      if (banner) {
        banner.setScale(PERFECT.popFrom).setAlpha(0);
        this.tweens.add({ targets: banner, scale: 1, alpha: 1, delay: R.slideMs, duration: PERFECT.popMs, ease: 'Back.easeOut' });
        this.fireworks(banner, R.slideMs + PERFECT.popMs / 2);
      }
    }
    this.setupScroll();

    onLeave(this, bridge.onDataChanged((data) => this.render(data)));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => window.destroy());
    this.render(bridge.data);
  }

  /** Through the loading panel, which deals a new race: one race per attempt. */
  raceAgain(): void {
    this.scene.start(SCENE.ready, { ...this.outcome.choice, again: true });
  }

  goHome(): void {
    this.scene.start(SCENE.home);
  }

  /** Fires `finished` again after a failed save. The race itself is not replayed. */
  retrySave(): void {
    const o = this.outcome;
    bridgeOf(this).intent('finished', { scope: o.choice.scope, raceId: o.raceId, finishMs: o.finishMs });
  }

  /** The word and its line in the middle of the list card. */
  private perfectBanner(): Phaser.GameObjects.Container {
    const { x, y, w, bottom } = R.list;
    const word = label(this, 0, -8, 'Perfect!', { size: PERFECT.size, display: true, weight: '900', color: UI.colors.shout }).setStroke(cssHex(UI.colors.line), PERFECT.stroke).setPadding(6);
    return this.add.container(x + w / 2, (y + bottom) / 2 + 30, [word, label(this, 0, 36, 'You got every question right.', { size: 16.5, weight: '700' })]);
  }

  /**
   * `bursts` bursts of sparks over the list card, under the word so it stays readable, never
   * reaching out of the card. The
   * first goes off `startMs` from now, once the sheet is in place. Each burst is one Graphics
   * redrawn by its own tween and destroyed when it ends, so nothing keeps running on a Result
   * left open.
   */
  private fireworks(banner: Phaser.GameObjects.Container, startMs: number): void {
    const { x: left, y: top, w, bottom } = R.list;
    for (let b = 0; b < PERFECT.bursts; b++) {
      // Spread across the board and alternating sides, so no two bursts in a row sit together.
      const x = left + PERFECT.burstR + ((w - 2 * PERFECT.burstR) * (((b * 3) % PERFECT.bursts) + 0.5)) / PERFECT.bursts;
      const y = Phaser.Math.Linear(top + PERFECT.burstR + 6, bottom - PERFECT.burstR - PERFECT.fall, Math.random());
      const sparks = Array.from({ length: PERFECT.sparks }, (_, i) => {
        const a = ((i + Math.random() * 0.5) / PERFECT.sparks) * 2 * Math.PI;
        const r = PERFECT.burstR * (0.6 + 0.4 * Math.random());
        return { dx: r * Math.cos(a), dy: r * Math.sin(a), colour: i % 2 ? UI.colors.yellowDeep : PERFECT.colours[b % PERFECT.colours.length] };
      });
      const g = this.add.graphics().setName(FIREWORK);
      this.sheet.addAt(g, this.sheet.getIndex(banner));
      const flight = { t: 0 };
      // Flung out fast and slowing, falling more and more, fading only toward the end.
      const at = (dx: number, dy: number, t: number): [number, number] => {
        const out = Phaser.Math.Easing.Cubic.Out(t);
        return [x + dx * out, y + dy * out + PERFECT.fall * t * t];
      };
      const tween = this.tweens.add({
        targets: flight, t: 1, delay: startMs + b * PERFECT.burstGapMs, duration: PERFECT.sparkMs,
        onUpdate: () => {
          const t = flight.t;
          g.clear();
          for (const s of sparks) {
            const [x0, y0] = at(s.dx, s.dy, Math.max(0, t - PERFECT.trail));
            const [x1, y1] = at(s.dx, s.dy, t);
            g.lineStyle(PERFECT.sparkW, s.colour, 1 - t ** 3).lineBetween(x0, y0, x1, y1);
          }
        },
        onComplete: () => g.destroy(),
      });
      this.bursts.push({ tween, g });
    }
  }

  /** The server's counts say the race was not perfect: PERFECT and its fireworks go. The fanfare has played. */
  private dropBanner(): void {
    this.bursts.forEach(({ tween, g }) => { tween.remove(); g.destroy(); });
    this.bursts = [];
    if (this.banner) this.tweens.killTweensOf(this.banner);
    this.banner?.destroy();
    this.banner = null;
  }

  // ── The list ──

  /** The wheel over the card and a drag on it move the list; a hold elsewhere does nothing. */
  private setupScroll(): void {
    const { x, y, w, bottom } = R.list;
    const over = (pointer: Phaser.Input.Pointer): boolean => {
      const p = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      return p.x >= x && p.x <= x + w && p.y >= y && p.y <= bottom;
    };
    let from: { y: number; at: number } | null = null;
    const zoom = (): number => this.cameras.main.zoom;
    this.input.on('wheel', (pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => { if (over(pointer)) this.scrollTo(this.scroll.at + dy * 0.6); });
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => { from = over(pointer) ? { y: pointer.y, at: this.scroll.at } : null; });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => { if (from && pointer.isDown) this.scrollTo(from.at - (pointer.y - from.y) / zoom()); });
    this.input.on('pointerup', () => { from = null; });
    this.input.keyboard?.on('keydown-DOWN', () => this.scrollTo(this.scroll.at + 60));
    this.input.keyboard?.on('keydown-UP', () => this.scrollTo(this.scroll.at - 60));
  }

  scrollTo(at: number): void {
    this.scroll.at = Phaser.Math.Clamp(at, 0, this.scroll.max);
    const content = this.learn.view.list[0] as Phaser.GameObjects.Container | undefined;
    content?.setY(VIEW.y - this.scroll.at);
  }

  /**
   * The list's card: its heading and the first `list.shown` questions judged wrong, whole, with
   * the right option of each that `key` (the save's answer key) has an entry for; the server
   * fills only the first questions it judged wrong, null elsewhere. Then how many more there
   * were, and, when the server counted `unseen` more wrong answers than the game did, why.
   */
  private showList(key: (number | null)[] | null, unseen: number): void {
    const { x, y, w, bottom, shown: most } = R.list;
    const { missed } = this.outcome;
    const id = JSON.stringify([key, unseen, !!this.banner]);
    if (id === this.learn.shown) return;
    this.learn.shown = id;
    const { card, view, window } = this.learn;
    card.removeAll(true);
    view.removeAll(true);
    card.add(panel(this, x, y, w, bottom - y, { r: 25 }));
    if (this.banner) return;

    const content = this.add.container(VIEW.x, VIEW.y);
    let at = 0;
    for (const question of missed.slice(0, most)) at += this.item(content, question, key, at) + ITEM.gap;
    const line = (text: string): void => {
      const made = wrapText(this, 4, at, text, VIEW.w - 8, { originX: 0, originY: 0, size: 14, color: UI.colors.muted });
      content.add(made);
      at += made.height + ITEM.gap;
    };
    if (missed.length > most) line(`and ${missed.length - most} more`);
    if (unseen) line(`${unseen === 1 ? 'One answer' : `${unseen} answers`} reached the server after your screen moved on. The server's count is the one that is saved.`);
    if (!missed.length && !unseen) line('You answered no questions in this race. Hit a balloon to get one.');
    view.add(content);

    const viewH = bottom - UI.card.lip - UI.line - 6 - VIEW.y;
    window.clear().fillStyle(0xffffff, 1).fillRoundedRect(VIEW.x, VIEW.y, VIEW.w, viewH, 15);
    this.scroll.max = Math.max(0, at - ITEM.gap - viewH);
    this.scrollTo(this.scroll.at);
    const heading = missed.length ? `${missed.length} to learn before next time` : unseen ? 'Your answers' : 'Nothing to learn yet';
    card.add(label(this, x + 27, y + 31, heading, { originX: 0, size: 17, display: true, weight: UI.font.heavy }));
    if (!this.scroll.max) return;
    const hint = label(this, x + w - 45, y + 31, 'Scroll', { originX: 1, size: 13.5, weight: '700' });
    card.add([hint, icon(this, x + w - 34, y + 31, 'up', 15, UI.colors.text, 3).setAngle(180)]);
  }

  /** One question on its pale plate at `top` in `content`, the right answer under it. Returns its height. */
  private item(content: Phaser.GameObjects.Container, question: RaceQuestion, key: (number | null)[] | null, top: number): number {
    const text = wrapText(this, ITEM.padX, top + ITEM.padY, question.content, VIEW.w - 2 * ITEM.padX, { originX: 0, originY: 0, size: 15 });
    const entry = key?.[question.seq]; // null or missing: no right option for this question
    const right = entry === null || entry === undefined ? undefined : question.options[entry];
    let bottom = text.y + text.height;
    const parts: Phaser.GameObjects.GameObject[] = [text];
    if (right !== undefined) {
      const answer = wrapText(this, ITEM.padX + ITEM.tick, bottom - 4, right, VIEW.w - 2 * ITEM.padX - ITEM.tick, { originX: 0, originY: 0, size: 16, weight: '700', color: UI.colors.good });
      parts.push(answer, icon(this, ITEM.padX + 8.5, bottom - 4 + 13, 'check', 18, UI.colors.good, 3.4));
      bottom = answer.y + answer.height;
    }
    const h = bottom + ITEM.padY - top;
    content.add([this.add.graphics().fillStyle(ITEM.fill, 1).fillRoundedRect(0, top, VIEW.w, h, 16.5), ...parts]);
    return h;
  }

  // ── What follows the save ──

  private render(data: GameData): void {
    const o = this.outcome;
    if (data.save?.raceId === o.raceId) this.save = data.save;
    const { save } = this;
    const result: RaceResultResponse | null = save?.state === 'saved' ? save.result : null;

    // Once the save is in, the server's counts decide the perfect race, and say how many wrong answers the list lacks.
    if (result && this.banner && !perfectRace(result)) this.dropBanner();
    this.showList(result?.answerKey ?? null, result ? Math.max(0, result.wrongCount - o.missed.length) : 0);

    this.live.forEach((obj) => obj.destroy());
    this.live = [...this.change(data, save?.state === 'saved'), ...this.stats(result, save), ...this.boardCard(data, save)];
    this.sheet.add(this.live);
  }

  /** The pill under the time: how much faster than the old best and the places gained, or how far behind it. Nothing without an old best. */
  private change(data: GameData, saved: boolean): Phaser.GameObjects.GameObject[] {
    const { before, finishMs } = this.outcome;
    if (!before) return [];
    const by = before.bestMs - finishMs;
    const faster = by > 0;
    const board = saved ? data.leaderboard : null;
    const at = board ? board.rows.findIndex((row) => row.userId === data.user.id) : -1;
    const now = at < 0 || board!.rows[at].finishMs !== finishMs ? null : at + 1;
    const climbed = faster && now !== null && now !== before.rank ? (before.rank === null ? `, now ${place(now)}` : `, ${place(before.rank)} to ${place(now)}`) : '';
    const text = faster ? `${seconds(by)} faster${climbed}` : by === 0 ? 'The same as your best' : `${seconds(by)} behind your best`;
    const colour = faster ? UI.colors.good : UI.colors.muted;
    const caption = label(this, LEFT + (faster ? 34.5 : 16.5), 171, text, { originX: 0, size: 15, weight: '700', color: colour });
    const w = caption.x + caption.width + 15 - LEFT;
    return [
      this.add.graphics().fillStyle(UI.colors.white, 1).fillRoundedRect(LEFT, 154.5, w, 33, 16.5), caption,
      ...(faster ? [icon(this, LEFT + 19.5, 171, 'up', 16.5, colour, 3.2)] : []),
    ];
  }

  /** Right answers, best streak and gold in a row, and a line on the save while it is out or when it brought no counts. */
  private stats(result: RaceResultResponse | null, save: RaceSave | null): Phaser.GameObjects.GameObject[] {
    const o = this.outcome;
    const right = result?.correctCount ?? o.correctCount;
    const wrong = result?.wrongCount ?? o.wrongCount;
    const out: Phaser.GameObjects.GameObject[] = [];
    let x = LEFT;
    const stat = (value: string, caption: string, mark = false): void => {
      const number = label(this, x + (mark ? 25.5 : 0), 222, value, { originX: 0, size: 19.5, display: true, weight: UI.font.heavy });
      const under = label(this, x, 246, caption, { originX: 0, size: 14 });
      out.push(number, under, ...(mark ? [coin(this, x + 10.5, 222, 21)] : []));
      x = Math.max(number.x + number.width, under.x + under.width) + 27;
    };
    stat(`${right} of ${right + wrong}`, 'right');
    if (o.bestStreak > 1) stat(`×${o.bestStreak}`, 'best streak');
    if (result) stat(`+${result.gold}`, result.goldLimitReached ? 'daily gold limit reached' : 'gold', true);
    const line = !save || save.state === 'saving' ? 'Saving your time…' : save.state === 'saved' && !result ? 'Your time is saved.' : '';
    if (line) out.push(label(this, LEFT, 271, line, { originX: 0, size: 13.5, color: UI.colors.muted }));
    return out;
  }

  /** The player's row with the rows round it; a failed save, with Retry where sending it again can help, takes its place. */
  private boardCard(data: GameData, save: RaceSave | null): Phaser.GameObjects.GameObject[] {
    const { x, w } = R.list;
    const { y, h, rowH } = R.board;
    const out: Phaser.GameObjects.GameObject[] = [panel(this, x, y, w, h, { r: 25 })];
    const middle = y + (h - UI.card.lip) / 2;
    if (save?.state === 'failed') {
      const retry = save.retry ? button(this, x + w - 24, middle, 'Retry', () => this.retrySave(), { originX: 1, size: 14.5 }) : null;
      out.push(fit(wrapText(this, x + 27, middle, save.error, w - 54 - (retry ? retry.w + 15 : 0), { color: UI.colors.danger, originX: 0 }), R.note.sizes, R.note.lines), ...(retry ? [retry] : []));
      return out;
    }
    const note = boardNote(data);
    if (note) {
      out.push(wrapText(this, x + w / 2, middle, note.text, w - 60, { color: note.color }));
      return out;
    }
    const rows = boardRows(data);
    const mine = rows.findIndex(({ row }) => row.userId === data.user.id);
    const from = Phaser.Math.Clamp(mine - 1, 0, Math.max(0, rows.length - 3));
    const near = rows.slice(from, from + 3);
    out.push(...leaderboard(this, data, near, x + 15, middle - (near.length * rowH) / 2, w - 30, { rowH, short: true }));
    return out;
  }
}
