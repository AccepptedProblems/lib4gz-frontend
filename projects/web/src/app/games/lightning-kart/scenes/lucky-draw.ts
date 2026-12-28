import Phaser from 'phaser';
import { RaceDrawResult } from '../../../shared/models';
import { bridgeOf, DrawCount, DrawKind } from '../bridge';
import { C } from '../engine/constants';
import { Character, CHARACTERS, Kart, KARTS } from '../look/catalogue';
import { coin } from '../look/scenery';
import { drawings, picture } from '../look/sprite';
import { SCENE } from './keys';
import { reducedMotion } from './motion';
import { onLeave } from './stage';
import { backdrop, Button, button, fit, GoldPill, goldPill, heading, label, panel, portrait, RoundButton, setupStage, shrink, Tabs, tabs, tierName, wrapText } from './widgets';

const UI = C.ui;
const L = UI.lucky;
const KINDS: readonly DrawKind[] = ['character', 'kart'];
const SIDE = { x: UI.pad, y: 102, w: 240, h: 306, left: 58.5, right: 253.5 };
const AREA = { x: L.card.x + (4 * L.card.dx + L.card.w) / 2, y: L.card.y + (L.card.dy + L.card.h) / 2 };
const BUTTONS_Y = 484.5;
const COLLECTION_COMPLETE = 'You have them all. Every draw here turns into gold.';
const RARE = 0x6a3fd0;

const itemsOf = (kind: DrawKind): (Character | Kart)[] => (kind === 'character' ? CHARACTERS : KARTS);
const nounOf = (kind: DrawKind): string => (kind === 'character' ? 'drivers' : 'karts');
const priceOf = (count: DrawCount): number => (count === 1 ? C.draw.price.one : C.draw.price.ten);
const percent = (n: number): string => `${Math.round(n * 10) / 10}%`;
const within = (what: string, n: number): string => (n <= 1 ? `${what} on the next draw` : `${what} in ${n} draws`);

/**
 * Lucky Draw: at the left the two tabs, the draws left until each guarantee, the chances and how
 * much of the tab is won; at the right the last draw's results, or the best prizes before one;
 * the gold and the two draws. A draw asks the host (`calls.draw`), once, and waits: the tabs,
 * both draw buttons and Back are locked meanwhile. The reply's results reveal one card each in
 * the order drawn, marked new or turned into gold. A draw the gold does not reach is off and says
 * how much is missing. The prices and chances shown are `C.draw`, copies of the server's: the
 * server decides every draw. Nothing runs once the reveal's tweens end; the cards stay until the
 * next draw or tab.
 */
export class LuckyDrawScene extends Phaser.Scene {
  private kind: DrawKind = 'character';
  private gold!: GoldPill;
  private tabs!: Tabs;
  private backButton!: RoundButton;
  private until!: { rare: Phaser.GameObjects.Text; legendary: Phaser.GameObjects.Text; bars: Phaser.GameObjects.Graphics };
  private wonCount!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private note!: Phaser.GameObjects.Text;
  private drawButtons: Partial<Record<DrawCount, Button>> = {};
  private buttonsShown = '';
  /** The best items of the tab, shown before a draw. */
  private prizes: Phaser.GameObjects.Container[] = [];
  /** The reveal's cards of the last draw, in the order drawn. */
  private cards: Phaser.GameObjects.Container[] = [];
  /** How many a draw still out will make, or null. */
  private drawing: DrawCount | null = null;
  /** What a failed draw said, shown until the next action. */
  private failed = '';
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
    this.prizes = [];
    this.drawButtons = {};
    this.buttonsShown = '';
    this.drawing = null;
    this.failed = '';
    this.open = true;

    this.backButton = heading(this, 'Lucky Draw', () => this.scene.start(SCENE.garage));
    this.gold = goldPill(this, UI.stage.w - UI.pad, UI.top);
    panel(this, SIDE.x, SIDE.y, SIDE.w, SIDE.h);
    this.tabs = tabs(this, SIDE.left, 124.5, ['Drivers', 'Karts'], (i) => this.chooseTab(KINDS[i]), { w: SIDE.right - SIDE.left, h: 39 });
    this.until = {
      rare: label(this, SIDE.left, 191, '', { originX: 0, size: 14.5 }),
      legendary: label(this, SIDE.left, 243.5, '', { originX: 0, size: 14.5 }),
      bars: this.add.graphics(),
    };
    const { legendary, rare } = C.draw.chances;
    ([['legendary', legendary], ['rare', rare], ['common', 100 - legendary - rare]] as const).forEach(([tier, chance], i) => {
      const y = 296 + i * 21.75;
      label(this, SIDE.left, y, tierName(tier), { originX: 0, size: 14.5, color: UI.tier[tier].text });
      label(this, SIDE.right, y, percent(chance), { originX: 1, size: 14.5 });
    });
    this.wonCount = label(this, SIDE.left, 374, '', { originX: 0, size: 14.5 });
    this.hint = wrapText(this, AREA.x, AREA.y + 118, '', 520, { size: 16.5, weight: '700' });
    this.note = wrapText(this, UI.pad, BUTTONS_Y, '', 300, { originX: 0, size: 14.5 });

    const unsubscribe = bridge.onDataChanged(() => this.render());
    onLeave(this, () => { this.open = false; unsubscribe(); });
    this.showPrizes();
    this.render();
  }

  private chooseTab(kind: DrawKind): void {
    if (this.drawing || kind === this.kind) return;
    this.kind = kind;
    this.failed = '';
    this.clearCards();
    this.showPrizes();
    this.render();
  }

  /** Draws, once; with too little gold it sends nothing. The buttons are locked until the host answers. */
  draw(count: DrawCount): void {
    const bridge = bridgeOf(this);
    if (this.drawing || bridge.data.balance < priceOf(count)) return;
    this.failed = '';
    this.clearCards();
    this.setDrawing(count);
    bridge.calls.draw(this.kind, count).then(
      (results) => {
        if (!this.open) return;
        this.reveal(results);
        this.setDrawing(null);
      },
      (reason: unknown) => {
        if (!this.open) return;
        this.failed = String(reason);
        this.showPrizes();
        this.setDrawing(null);
      },
    );
  }

  /** Locks the tabs, both draw buttons and Back while a draw of `count` is out; `null` gives them back. */
  private setDrawing(count: DrawCount | null): void {
    this.drawing = count;
    this.tabs.setDisabled(count !== null);
    this.backButton.setDisabled(count !== null);
    this.render();
  }

  /** The results as cards in the order drawn, each rising and fading in `reveal.stepMs` after the one before; at once under reduced motion. */
  private reveal(results: RaceDrawResult[]): void {
    const { w, h, dx, dy, x, y, perRow } = L.card;
    const rows = Math.ceil(results.length / perRow);
    results.forEach((result, i) => {
      const item = itemsOf(this.kind).find((it) => it.id === result.itemId);
      const cx = results.length === 1 ? AREA.x : x + (i % perRow) * dx + w / 2;
      const cy = rows === 1 ? AREA.y : y + Math.floor(i / perRow) * dy + h / 2;
      const card = this.itemCard(item, cx, cy, result);
      this.cards.push(card);
      if (reducedMotion()) return;
      card.setAlpha(0).setY(cy + L.reveal.rise);
      this.tweens.add({ targets: card, alpha: 1, y: cy, duration: L.reveal.popMs, delay: i * L.reveal.stepMs, ease: 'Cubic.easeOut' });
    });
  }

  /** The tab's legendary and rare items in a row over the hint. */
  private showPrizes(): void {
    this.prizes.forEach((card) => card.destroy());
    const best = itemsOf(this.kind).filter((item) => item.tier === 'rare' || item.tier === 'legendary').reverse();
    this.prizes = best.map((item, i) => this.itemCard(item, AREA.x + (i - (best.length - 1) / 2) * L.card.dx, AREA.y - 22, null));
  }

  /** An item's face or kart, its name and tier, and what the draw made of it; the background follows the tier. */
  private itemCard(item: Character | Kart | undefined, x: number, y: number, result: RaceDrawResult | null): Phaser.GameObjects.Container {
    const { w, h } = L.card;
    const tier = result?.tier ?? item?.tier ?? 'common';
    const top = tier === 'legendary';
    const colours = top ? { fill: UI.colors.yellow, shade: UI.colors.yellowDeep } : tier === 'rare' ? { fill: 0xefe6fe, shade: 0xb79cf0 } : {};
    const text = top ? UI.colors.text : UI.tier[tier].text;
    const parts: Phaser.GameObjects.GameObject[] = [panel(this, -w / 2, -h / 2, w, h, { r: 21, ...colours })];
    const disc = top ? UI.colors.white : UI.tier[tier].disc;
    if (item && 'cast' in item) parts.push(portrait(this, 0, -33, item.id, 67.5, disc));
    else {
      parts.push(this.add.graphics().fillStyle(disc, 1).fillCircle(0, -33, 33.75));
      if (item) parts.push(picture(this, 0, -37, 92, drawings.kart(item)));
    }
    parts.push(shrink(label(this, 0, 15.5, item?.name ?? 'New item', { size: 16, weight: '700' }), w - 14, 12), label(this, 0, 35.5, tierName(tier), { size: 12.5, weight: '700', color: text }));
    if (result?.isNew) parts.push(label(this, 0, 53, 'New', { size: 12.5, weight: '800', color: top ? UI.colors.text : UI.colors.good }));
    else if (result) {
      const refund = label(this, 0, 53, `+${result.refund}, owned`, { size: 12.5, weight: '700' });
      parts.push(refund.setX(9), coin(this, -refund.width / 2 - 1, 53, 13.5));
    } else if (item) {
      const won = bridgeOf(this).data.owned.includes(item.id);
      parts.push(label(this, 0, 53, won ? 'Won' : 'Not won yet', { size: 12.5, weight: '700', color: won ? (top ? UI.colors.text : UI.colors.good) : top ? UI.colors.text : UI.colors.muted }));
    }
    return this.add.container(x, y, parts).setName(item?.name ?? 'New item');
  }

  /** Takes the shown cards off; a tween still running on one stops first, or it would move a destroyed object. */
  private clearCards(): void {
    this.tweens.killTweensOf(this.cards);
    for (const card of [...this.cards, ...this.prizes]) card.destroy();
    this.cards = [];
    this.prizes = [];
  }

  /** Redraws everything that follows the bridge or a tap: the gold, the open tab, what is won and left, the buttons, the lines. */
  private render(): void {
    if (!this.open) return;
    const data = bridgeOf(this).data;
    const items = itemsOf(this.kind).filter((i) => i.tier !== 'starter');
    const won = items.filter((i) => data.owned.includes(i.id)).length;
    const left = data.draws[this.kind];
    this.gold.setGold(data.balance);
    this.tabs.choose(KINDS.indexOf(this.kind));
    this.wonCount.setText(`${won} of ${items.length} ${nounOf(this.kind)} won`);
    this.until.rare.setText(within('Rare or better', left.untilRare));
    this.until.legendary.setText(within('Legendary', left.untilLegendary));
    const bars = this.until.bars.clear();
    const width = SIDE.right - SIDE.left;
    ([[207, left.untilRare, C.draw.guarantee.rare, RARE], [258.5, left.untilLegendary, C.draw.guarantee.legendary, UI.colors.gold]] as const).forEach(([y, until, of, colour]) => {
      const done = Phaser.Math.Clamp((of - until) / of, 0, 1);
      bars.fillStyle(UI.colors.track, 1).fillRoundedRect(SIDE.left, y, width, 10.5, 5.25);
      if (done > 0) bars.fillStyle(colour, 1).fillRoundedRect(SIDE.left, y, Math.max(10.5, width * done), 10.5, 5.25);
    });

    this.hint.setVisible(this.cards.length === 0).setY(this.drawing ? AREA.y : AREA.y + 88)
      .setText(this.drawing ? 'Drawing…' : `Win new ${nounOf(this.kind)}. One you already have turns into gold.`);
    const complete = won === items.length;
    this.note.setColor(this.failed ? UI.colors.danger : UI.colors.good).setText(this.failed || (complete ? COLLECTION_COMPLETE : ''));
    fit(this.note, [14.5, 13], 3);
    this.showButtons(data.balance);
  }

  /** Both draws at the bottom right, the ten first; made afresh when what they say changes. */
  private showButtons(balance: number): void {
    const short = (count: DrawCount): number => Math.max(0, priceOf(count) - balance);
    const key = JSON.stringify([this.drawing, short(1), short(10)]);
    if (key === this.buttonsShown) return;
    this.buttonsShown = key;
    let right = UI.stage.w - UI.pad;
    for (const count of [1, 10] as const) {
      this.drawButtons[count]?.destroy();
      const lacks = short(count);
      const busy = this.drawing === count;
      const text = busy ? 'Drawing…' : lacks ? `Draw ${count} needs ${lacks.toLocaleString('en-US')} more gold` : `Draw ${count}`;
      const made = button(this, right, BUTTONS_Y, text, () => this.draw(count), {
        h: 51, size: lacks && !busy ? 12.5 : 18, originX: 1, primary: count === 1, disabled: !!this.drawing || lacks > 0, ...(busy || lacks ? {} : { price: priceOf(count) }),
      });
      this.drawButtons[count] = made;
      right -= made.w + 13.5;
    }
  }
}
