import Phaser from 'phaser';
import { RaceDrawResult } from '../../../shared/models';
import { bridgeOf, DrawCount, DrawKind } from '../bridge';
import { C, cssHex } from '../engine/constants';
import { CHARACTERS, KARTS } from '../look/catalogue';
import { characterIcon, kartIcon } from '../look/picker';
import { SCENE } from './keys';
import { reducedMotion } from './motion';
import { backdrop, Button, button, cornerButton, label, panel, setupStage, slant, slantSlice, title, wrapText } from './widgets';

const UI = C.ui;
const L = UI.lucky;
const CX = UI.stage.w / 2;
const BALANCE_X = UI.stage.w - UI.pad - 96 - 24; // right edge of the balance, left of the corner button

const COLLECTION_COMPLETE = 'Collection complete: every draw here turns into gold';

const itemsOf = (kind: DrawKind) => (kind === 'character' ? CHARACTERS : KARTS);
const draws = (n: number): string => `${n} draw${n === 1 ? '' : 's'}`;
const percent = (n: number): string => `${Math.round(n * 10) / 10}%`;

/**
 * Lucky Draw: two tabs (Character, Kart), the balance, the chances, the draws left until each
 * guarantee, and Draw 1 and Draw 10. A draw asks the host (`calls.draw`), once, and waits: the
 * tabs, both draw buttons and Back are locked meanwhile. The reply's results reveal one card each
 * in the order drawn, marked new or turned into gold. Too little gold says so and sends nothing.
 * The prices and chances shown are `C.draw`, copies of the server's: the server decides every draw.
 * Nothing runs once the reveal's tweens end; the cards stay until the next draw or tab.
 */
export class LuckyDrawScene extends Phaser.Scene {
  private kind: DrawKind = 'character';
  private balance!: Phaser.GameObjects.Text;
  private ownedCount!: Phaser.GameObjects.Text;
  private until!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private note!: Phaser.GameObjects.Text;
  private tabs!: Record<DrawKind, Button>;
  private drawButtons!: Record<DrawCount, Button>;
  private backButton!: Button;
  /** The reveal's cards of the last draw, in the order drawn. */
  private cards: Phaser.GameObjects.Container[] = [];
  private drawing = false;
  /** A line from a tap or a failed draw, shown until the next action; the collection note shows when there is none. */
  private notice: { text: string; colour: string } | null = null;
  /** False once the scene is left, so a draw that settles late, or a data change after it, does nothing. */
  private open = false;

  constructor() {
    super(SCENE.luckyDraw);
  }

  create(): void {
    setupStage(this);
    backdrop(this);
    const bridge = bridgeOf(this);
    this.kind = 'character';
    this.cards = [];
    this.drawing = false;
    this.notice = null;
    this.open = true;

    title(this, UI.pad, UI.pad + 20, 'LUCKY DRAW', { originX: 0 });
    this.backButton = cornerButton(this, 'Back', () => this.scene.start(SCENE.garage));
    this.balance = label(this, BALANCE_X, UI.pad + 18, '', { size: UI.font.hudBig, bold: true, color: cssHex(UI.colors.yellow), originX: 1 });

    const tab = (kind: DrawKind, caption: string, i: number): Button =>
      button(this, UI.pad + L.tabs.w / 2 + i * (L.tabs.w + L.tabs.gap), L.tabs.y, caption, () => this.chooseTab(kind), { w: L.tabs.w, h: L.tabs.h, size: UI.font.body });
    this.tabs = { character: tab('character', 'CHARACTER', 0), kart: tab('kart', 'KART', 1) };

    const { y, h, line } = L.info;
    panel(this, UI.pad, y, UI.stage.w - 2 * UI.pad, h);
    const left = UI.pad + 6 + 18;
    const { legendary, rare } = C.draw.chances;
    label(this, left, y + h / 2 - line / 2, `Chances: Legendary ${percent(legendary)}, Rare ${percent(rare)}, Common ${percent(100 - legendary - rare)}`, { size: UI.font.small, originX: 0 });
    this.until = label(this, left, y + h / 2 + line / 2, '', { size: UI.font.small, originX: 0, color: UI.colors.muted });
    this.ownedCount = label(this, UI.stage.w - UI.pad - 20, y + h / 2 - line / 2, '', { size: UI.font.small, bold: true, originX: 1 });

    this.hint = wrapText(this, CX, this.middleY(), '', 620, { size: UI.font.body, color: UI.colors.muted });
    this.note = wrapText(this, CX, L.noteY, '', UI.stage.w - 4 * UI.pad, { size: UI.font.small });
    const drawButton = (count: DrawCount, i: number): Button =>
      button(this, CX + (i - 0.5) * (L.draw.w + L.draw.gap), L.draw.y, this.caption(count), () => this.draw(count), { w: L.draw.w });
    this.drawButtons = { 1: drawButton(1, 0), 10: drawButton(10, 1) };

    // The game's destroy does not shut a scene down, so it closes the scene too. The handlers touch no object.
    const unsubscribe = bridge.onDataChanged(() => this.render());
    const close = (): void => { this.open = false; unsubscribe(); };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, close);
    this.events.once(Phaser.Scenes.Events.DESTROY, close);
    this.render();
  }

  private caption(count: DrawCount): string {
    return `DRAW ${count} · ${count === 1 ? C.draw.price.one : C.draw.price.ten} GOLD`;
  }

  /** The vertical middle of the result area: a lone card and the idle hint stand here. */
  private middleY(): number {
    return L.card.y + (L.card.h + L.card.rowGap) / 2;
  }

  private chooseTab(kind: DrawKind): void {
    if (this.drawing || kind === this.kind) return;
    this.kind = kind;
    this.notice = null;
    this.clearCards();
    this.render();
  }

  /** Draws, once: with too little gold it says so and sends nothing. The buttons are locked until the host answers. */
  private draw(count: DrawCount): void {
    if (this.drawing) return;
    const bridge = bridgeOf(this);
    const price = count === 1 ? C.draw.price.one : C.draw.price.ten;
    if (bridge.data.balance < price) {
      this.notice = { text: `You need ${price} gold for this draw and have ${bridge.data.balance}.`, colour: UI.colors.danger };
      this.render();
      return;
    }
    this.notice = null;
    this.clearCards();
    this.setDrawing(count);
    bridge.calls.draw(this.kind, count).then(
      results => {
        if (!this.open) return;
        this.setDrawing(null);
        this.reveal(results);
        this.render();
      },
      (reason: unknown) => {
        if (!this.open) return;
        this.setDrawing(null);
        this.notice = { text: String(reason), colour: UI.colors.danger };
        this.render();
      },
    );
  }

  /** Locks the tabs, both draw buttons and Back while a draw of `count` is out; `null` gives them back. */
  private setDrawing(count: DrawCount | null): void {
    this.drawing = count !== null;
    for (const b of Object.values(this.tabs)) b.setDisabled(this.drawing);
    this.backButton.setDisabled(this.drawing);
    for (const n of [1, 10] as const) this.drawButtons[n].setDisabled(this.drawing).setLabel(n === count ? 'DRAWING…' : this.caption(n));
    this.render();
  }

  /** The results as cards in the order drawn, each rising and fading in `reveal.stepMs` after the one before; at once under reduced motion. */
  private reveal(results: RaceDrawResult[]): void {
    const { w, h, gap, perRow, y, rowGap } = L.card;
    const rows = Math.ceil(results.length / perRow);
    results.forEach((result, i) => {
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, results.length - row * perRow);
      const x = CX + ((i % perRow) - (inRow - 1) / 2) * (w + gap);
      const cy = rows === 1 ? this.middleY() : y + row * (h + rowGap);
      const card = this.resultCard(result, x, cy);
      this.cards.push(card);
      if (reducedMotion()) return;
      card.setAlpha(0).setY(cy + L.reveal.rise);
      this.tweens.add({ targets: card, alpha: 1, y: cy, duration: L.reveal.popMs, delay: i * L.reveal.stepMs, ease: 'Cubic.easeOut' });
    });
  }

  /**
   * One result on a dark ground: the item's icon and name, a line saying new or turned into gold
   * with the amount, and the tier named in a band of its colour at the bottom, the card's border
   * in that colour too. An item already owned shows its icon dimmed.
   */
  private resultCard(result: RaceDrawResult, x: number, y: number): Phaser.GameObjects.Container {
    const { w, h, band, border } = L.card;
    const colour = UI.tier[result.tier] ?? UI.tier.common;
    const ink = cssHex(UI.colors.bg);
    const look = bridgeOf(this).data.look;
    const bg = this.add.graphics()
      .fillStyle(UI.colors.bg, 1).fillPoints(slant(-w / 2, -h / 2, w, h), true)
      .fillStyle(colour, 1).fillPoints(slantSlice(-w / 2, -h / 2, w, h, h - band, h), true)
      .lineStyle(border, colour, 1).strokePoints(slant(-w / 2, -h / 2, w, h), true);
    const icon = this.add.graphics().setPosition(-w / 2 + 16 + UI.chip.icon / 2, L.card.iconY);
    if (this.kind === 'character') characterIcon(icon, result.itemId, look); else kartIcon(icon, result.itemId, look);
    if (!result.isNew) icon.setAlpha(L.card.ownedAlpha);
    const name = label(this, icon.x + UI.chip.icon / 2 + 10, icon.y, itemsOf(this.kind).find(i => i.id === result.itemId)?.name ?? 'New item', { size: UI.font.small, bold: true, originX: 0 });
    const nameMax = w / 2 - 12 - name.x;
    if (name.width > nameMax) name.setScale(nameMax / name.width);
    const mark = result.isNew
      ? label(this, 0, L.card.markY, 'NEW!', { size: L.card.markSize, bold: true, color: UI.colors.good })
      : label(this, 0, L.card.markY, `Turned into ${result.refund} gold`, { size: L.card.markSize, bold: true, color: cssHex(UI.colors.yellow) });
    const tier = label(this, 0, h / 2 - band / 2, result.tier.toUpperCase(), { size: UI.font.small, bold: true, color: ink });
    return this.add.container(x, y, [bg, icon, name, mark, tier]);
  }

  /** Destroys the last reveal's cards; a tween still running on one stops first, or it would move a destroyed object. */
  private clearCards(): void {
    this.tweens.killTweensOf(this.cards);
    this.cards.forEach(c => c.destroy());
    this.cards = [];
  }

  /** Redraws everything that follows the bridge or a tap: the balance, the open tab, what is owned and left, the note. */
  private render(): void {
    if (!this.open) return;
    const data = bridgeOf(this).data;
    const items = itemsOf(this.kind).filter(i => i.tier !== 'starter');
    const owned = items.filter(i => data.owned.includes(i.id)).length;
    const complete = owned === items.length;
    const left = data.draws[this.kind];
    this.balance.setText(`${data.balance} gold`);
    this.ownedCount.setText(`Owned ${owned} of ${items.length}`);
    this.until.setText(`Rare or better within ${draws(left.untilRare)}. Legendary within ${draws(left.untilLegendary)}.`);
    this.tabs.character.setSelected(this.kind === 'character');
    this.tabs.kart.setSelected(this.kind === 'kart');
    this.hint.setVisible(this.cards.length === 0)
      .setText(this.drawing ? 'Drawing…' : `Draw to win new ${this.kind === 'character' ? 'drivers' : 'karts'}. Anything you already own turns into gold.`);
    const line = this.notice ?? (complete ? { text: COLLECTION_COMPLETE, colour: UI.colors.good } : null);
    this.note.setColor(line?.colour ?? UI.colors.text).setText(line?.text ?? '');
  }
}
