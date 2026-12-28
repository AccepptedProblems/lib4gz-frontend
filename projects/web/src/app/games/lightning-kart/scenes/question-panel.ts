import Phaser from 'phaser';
import { RaceQuestion } from '../bridge';
import { C } from '../engine/constants';
import { DEPTH } from './depth';
import { reducedMotion } from './motion';
import { fit, label, plate, pressable, wrapText } from './widgets';

const UI = C.ui;
const COLORS = UI.colors;
const CARDS = UI.cards;
const LEFT = UI.pad;
const RIGHT = UI.stage.w - UI.pad;
const TAIL = 3; // room under a text's last line, whose canvas can end above the foot of a g or a dotted vowel; taken out of the pad under it
const HUD_BOTTOM = 134; // answers at the sides stay under the time card
const LIP = UI.card.lip;
const SIDE = { x: 217.5, y: 22.5, w: 525, ring: 63, left: 16.5, right: 21, top: 13.5, bottom: 18, r: 30 };
const WIDE = { x: LEFT, y: CARDS.wideTop, w: RIGHT - LEFT, ring: 45, left: 13.5, right: 18, top: 9, bottom: 13.5, r: 24 };
const RING_GAP = 15;
const DISC_GAP = 10.5;

interface Step { w: number; text: number; disc: number; question: number; h: number; gap: number; px: number; py: number }

interface Layout {
  board: typeof SIDE;
  boardH: number;
  step: Step;
  boxH: number;
  cardsTop: number;
}

export interface OpenQuestion {
  question: RaceQuestion;
  openedMs: number;
  container: Phaser.GameObjects.Container;
  countdown: Phaser.GameObjects.Text;
  ring: { g: Phaser.GameObjects.Graphics; x: number; y: number; r: number };
  /** One per option in reading order, each placed at its box's centre. */
  cards: Phaser.GameObjects.Container[];
  paint: ((chosen: boolean) => void)[];
  /** The question card's edges and the top edge of the first row of answers. */
  boardTop: number;
  boardBottom: number;
  boardRight: number;
  cardsTop: number;
  /** The question and its answers take the whole stage. */
  wide: boolean;
  /** Answered or timed out, waiting for the verdict: the countdown stands still and a tap answers nothing. */
  locked: boolean;
  /** The "Checking…" tag, once the verdict is slow; it goes with the panel. */
  checking: Phaser.GameObjects.Container | null;
}

/**
 * The question on a card at the top with a ring that empties on race time, and one box per
 * answer, two to a row in reading order. Every box has the size and the letter size the longest
 * answer needs, and no answer is ever cut: the boxes stand at the stage's sides with the kart
 * between them, grow, then spread over the whole stage and take smaller letters (`C.ui.cards`).
 * `onAnswer` gets the chosen index, or `null` on a timeout; the outcome is the scene's, which
 * locks the panel until its verdict comes and then closes it.
 */
export class QuestionPanel {
  private open: OpenQuestion | null = null;
  private readonly calm = reducedMotion();

  constructor(private readonly scene: Phaser.Scene, private readonly onAnswer: (index: number | null) => void) {}

  /** The question showing now, or null. */
  get question(): RaceQuestion | null {
    return this.open?.question ?? null;
  }

  /** This showing of the open question, or null: a new one per `show`, gone at `close`. A verdict is for one showing. */
  get showing(): object | null {
    return this.open;
  }

  /** True while the open question needs the whole stage. */
  get wide(): boolean {
    return this.open?.wide ?? false;
  }

  /** True while the open question waits for its verdict. */
  get locked(): boolean {
    return this.open?.locked ?? false;
  }

  /** The countdown's used time at race time `nowMs`: the full countdown less what the panel shows left, whole ms. */
  usedMs(nowMs: number): number {
    const total = C.questionCountdownS * 1000;
    return this.open ? Math.round(Math.min(total, Math.max(0, nowMs - this.open.openedMs))) : 0;
  }

  /** Opens `question` at race time `nowMs`. */
  show(question: RaceQuestion, nowMs: number): void {
    const captions = question.options.map((option) => wrapText(this.scene, 0, 0, option.replace(/\s+/g, ' '), 100, { originX: 0 }).setPadding(0, 0, 0, TAIL));
    const text = wrapText(this.scene, 0, 0, question.content, 100, { originX: 0 }).setPadding(0, 0, 0, TAIL);
    const { board, boardH, step, boxH, cardsTop } = this.layOut(text, captions);
    const middle = board.y + board.top + (boardH - board.top - board.bottom) / 2;
    const ringX = board.x + board.left + board.ring / 2;
    text.setPosition(ringX + board.ring / 2 + RING_GAP, middle + TAIL / 2);
    const ring = { g: this.scene.add.graphics(), x: ringX, y: middle, r: board.ring * 0.43 };
    const countdown = label(this.scene, ringX, middle, String(C.questionCountdownS), { size: board.ring * 0.34, display: true, weight: UI.font.heavy });

    const cards: Phaser.GameObjects.Container[] = [];
    const paint: OpenQuestion['paint'] = [];
    captions.forEach((caption, i) => {
      const x = i % 2 === 0 ? LEFT + step.w / 2 : RIGHT - step.w / 2;
      const made = this.answerBox(i, x, cardsTop + Math.floor(i / 2) * (boxH + step.gap) + boxH / 2, step, boxH, caption);
      cards.push(made.card);
      paint.push(made.paint);
      if (this.calm) return;
      made.card.setScale(CARDS.popFrom);
      this.scene.tweens.add({ targets: made.card, scale: 1, duration: CARDS.popMs, delay: i * CARDS.popStaggerMs, ease: 'Back.easeOut' });
    });
    const container = this.scene.add.container(0, 0, [plate(this.scene.add.graphics(), board.x, board.y, board.w, boardH, { r: board.r }), ring.g, text, countdown, ...cards]).setDepth(DEPTH.overlay);
    this.open = {
      question, openedMs: nowMs, container, countdown, ring, cards, paint, cardsTop, wide: board === WIDE,
      boardTop: board.y, boardBottom: board.y + boardH, boardRight: board.x + board.w, locked: false, checking: null,
    };
    this.tick(nowMs);
  }

  /** Sizes `text` and `captions` to the first step whose block fits and gives the block's measures. Past the last step the question is cut to the lines left over the answers. */
  private layOut(text: Phaser.GameObjects.Text, captions: Phaser.GameObjects.Text[]): Layout {
    const rows = Math.ceil(captions.length / 2);
    const measure = (board: typeof SIDE, step: Step): Layout => {
      const boxH = Math.max(step.h, ...captions.map((caption) => Math.ceil(caption.height) - TAIL + 2 * step.py + LIP));
      const boardH = Math.max(board.ring, text.height - TAIL) + board.top + board.bottom;
      const cardsTop = board === WIDE ? board.y + boardH + step.gap : CARDS.sideBottom - rows * (boxH + step.gap) + step.gap;
      return { board, boardH, step, boxH, cardsTop };
    };
    const size = (board: typeof SIDE, step: Step): Layout => {
      captions.forEach((caption) => caption.setWordWrapWidth(step.w - 2 * step.px - step.disc - DISC_GAP - UI.line, true).setFontSize(step.text));
      text.setWordWrapWidth(board.w - board.left - board.ring - RING_GAP - board.right, true).setFontSize(step.question);
      return measure(board, step);
    };
    for (const step of CARDS.side) {
      const layout = size(SIDE, step);
      if (layout.boxH <= step.maxH && layout.cardsTop >= Math.max(SIDE.y + layout.boardH + CARDS.minGap, HUD_BOTTOM)) return layout;
    }
    const over = (layout: Layout): number => layout.cardsTop + rows * (layout.boxH + layout.step.gap) - layout.step.gap - CARDS.wideBottom;
    let last!: Layout;
    for (const step of CARDS.wide) {
      last = size(WIDE, { ...step, w: (WIDE.w - step.gap) / 2 });
      if (over(last) <= 0) return last;
    }
    const lines = text.getWrappedText().length;
    fit(text, [last.step.question], Math.max(1, lines - Math.ceil(over(last) / (text.height / lines))));
    return measure(WIDE, last.step);
  }

  /** The countdown runs on race time and stops when the panel locks; at zero `onAnswer(null)`. */
  tick(nowMs: number): void {
    const open = this.open;
    if (!open || open.locked) return;
    const total = C.questionCountdownS * 1000;
    const left = total - (nowMs - open.openedMs);
    if (left <= 0) {
      this.onAnswer(null);
      return;
    }
    const secondsLeft = Math.ceil(left / 1000);
    const hurry = secondsLeft <= CARDS.hurryS;
    open.countdown.setText(String(secondsLeft)).setColor(hurry ? COLORS.danger : COLORS.text);
    const { g, x, y, r } = open.ring;
    const w = r * 0.28;
    const from = -Math.PI / 2;
    const to = from + 2 * Math.PI * (left / total);
    g.clear().lineStyle(w, COLORS.track, 1).strokeCircle(x, y, r);
    g.lineStyle(w, hurry ? COLORS.red : COLORS.blue, 1).beginPath().arc(x, y, r, from, to).strokePath();
    g.fillStyle(hurry ? COLORS.red : COLORS.blue, 1);
    for (const a of [from, to]) g.fillCircle(x + r * Math.cos(a), y + r * Math.sin(a), w / 2);
  }

  /**
   * An answer given (`index`) or the time run out (`null`): the countdown stops, the chosen box
   * turns yellow and the rest dim. The boxes stay interactive, so a tap on one is not taken for a
   * hold of that half of the stage; the scene ignores an answer while locked.
   */
  lock(index: number | null): void {
    const open = this.open;
    if (!open || open.locked) return;
    open.locked = true;
    open.cards.forEach((card, i) => {
      open.paint[i](i === index);
      card.setAlpha(i === index ? 1 : CARDS.lockedAlpha);
      if (card.input) card.input.cursor = false; // no hand: a tap answers nothing now
    });
    const canvas = this.scene.input.manager.canvas;
    if (canvas) canvas.style.cursor = ''; // a hand shown on the card under the pointer goes too
  }

  /** The verdict is slow: "Checking…" on the question card's bottom edge, right, pulsing on race time `nowMs` (standing at full under reduced motion). Call every frame while it should show. */
  checking(nowMs: number): void {
    const open = this.open;
    if (!open) return;
    if (!open.checking) {
      const caption = label(this.scene, 0, 0, 'Checking…', { size: UI.font.small, color: COLORS.onDark });
      const w = caption.width + 24;
      const h = 24;
      open.checking = this.scene.add.container(open.boardRight - w / 2 - 24, open.boardBottom - 2, [
        this.scene.add.graphics().fillStyle(COLORS.ink, 1).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2), caption,
      ]);
      open.container.add(open.checking);
    }
    open.checking.setAlpha(this.calm ? 1 : 0.7 + 0.3 * Math.cos((nowMs / 1000) * CARDS.checkingHz * 2 * Math.PI));
  }

  /** Takes the panel down. */
  close(): void {
    if (this.open) {
      this.scene.tweens.killTweensOf(this.open.cards);
      this.open.container.destroy();
    }
    this.open = null;
  }

  /** Answer `i`'s box centred at `x, y`: its number on a disc, the answer beside it; a tap answers `i`. */
  private answerBox(i: number, x: number, y: number, step: Step, h: number, caption: Phaser.GameObjects.Text): { card: Phaser.GameObjects.Container; paint: (chosen: boolean) => void } {
    const { w, px, disc, text } = step;
    const g = this.scene.add.graphics();
    const middle = -LIP / 2;
    const discX = -w / 2 + UI.line + px + disc / 2 - 2;
    const paint = (chosen: boolean, hovered = false): void => {
      plate(g.clear(), -w / 2, -h / 2, w, h, { r: Math.min(24, h / 2.8), fill: chosen ? COLORS.yellow : hovered ? 0xf1f9ff : COLORS.white, shade: chosen ? COLORS.yellowDeep : COLORS.shade });
      g.fillStyle(chosen ? COLORS.white : COLORS.pale, 1).fillCircle(discX, middle, disc / 2);
    };
    const key = label(this.scene, discX, middle, String(i + 1), { size: Math.max(9, disc * 0.42, text * 0.7), display: true });
    caption.setPosition(discX + disc / 2 + DISC_GAP, middle + TAIL / 2);
    const card = this.scene.add.container(x, y, [g, caption, key]);
    pressable(card, w, h, () => this.onAnswer(i), (hovered) => { if (!this.locked) paint(false, hovered); });
    paint(false);
    return { card, paint };
  }
}
