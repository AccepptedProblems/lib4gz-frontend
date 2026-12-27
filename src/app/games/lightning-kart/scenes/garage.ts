import Phaser from 'phaser';
import { RaceAppearance } from '../../../shared/models';
import { bridgeOf, DrawKind, GameData } from '../bridge';
import { C, cssHex } from '../engine/constants';
import { Character, CHARACTERS, characterOf, isOwned, Kart, KARTS, kartOf } from '../look/catalogue';
import { icon } from '../look/scenery';
import { drawings, Picture, picture, sidePicture } from '../look/sprite';
import { SCENE } from './keys';
import { reducedMotion } from './motion';
import { onLeave } from './stage';
import { backdrop, fit, GoldPill, goldPill, heading, label, plate, portrait, pressable, setupStage, shrink, Tabs, tabs, tierName, wrapText } from './widgets';

const UI = C.ui;
const G = UI.garage;
const CELL = G.cell;
const KINDS: readonly DrawKind[] = ['character', 'kart'];

const itemsOf = (kind: DrawKind): (Character | Kart)[] => (kind === 'character' ? CHARACTERS : KARTS);
const idIn = (look: RaceAppearance, kind: DrawKind): string => (kind === 'character' ? look.characterId : look.kartId);
const withItem = (look: RaceAppearance, kind: DrawKind, id: string): RaceAppearance => (kind === 'character' ? { ...look, characterId: id } : { ...look, kartId: id });

/**
 * The racer large at the left, every driver or every kart at the right. A tap on one the player
 * owns takes it at once and asks the host to save it (`saveLook`); a failed save puts the saved
 * look back and says why. A tap on a locked one only shows it on the racer, with a line on how
 * to win it. Taps while a save is out are saved after it, the last one winning.
 */
export class GarageScene extends Phaser.Scene {
  private kind: DrawKind = 'character';
  /** What the player races as, saved or being saved. */
  private look!: RaceAppearance;
  /** A locked item being looked at, or null. */
  private seen: string | null = null;
  private error = '';
  private saving = false;
  /** False once the scene is left, so a save that settles late does nothing. */
  private open = false;
  private racer!: Picture;
  private names!: { character: Phaser.GameObjects.Text; kart: Phaser.GameObjects.Text; note: Phaser.GameObjects.Text };
  private gold!: GoldPill;
  private tabs!: Tabs;
  private grid!: Phaser.GameObjects.Container;
  private drawn = '';

  constructor() {
    super(SCENE.garage);
  }

  create(): void {
    setupStage(this);
    backdrop(this, 'garage');
    const bridge = bridgeOf(this);
    this.kind = 'character';
    this.look = { ...bridge.data.look };
    this.seen = null;
    this.error = '';
    this.saving = false;
    this.open = true;
    this.drawn = '';
    heading(this, 'Garage', () => this.scene.start(SCENE.home));
    this.tabs = tabs(this, CELL.x, UI.top - 22, ['Drivers', 'Karts'], (i) => this.choose(KINDS[i]), { w: 194, h: 44, outlined: true });
    this.gold = goldPill(this, UI.stage.w - UI.pad, UI.top);
    this.racer = sidePicture(this, G.x, G.y, G.kartW, characterOf(this.look.characterId), kartOf(this.look.kartId));
    if (!reducedMotion()) this.tweens.add({ targets: this.racer, y: G.y - G.bobPx, duration: G.bobMs / 2, ease: 'Sine.easeInOut', yoyo: true, repeat: -1 });
    this.names = {
      character: label(this, 212, 460, '', { size: 21, display: true, weight: UI.font.heavy }),
      kart: label(this, 212, 484, '', { size: UI.font.body }),
      note: wrapText(this, 212, 514, '', 350, { size: 14 }),
    };
    this.grid = this.add.container(0, 0);

    const unsubscribe = bridge.onDataChanged((data) => this.render(data));
    onLeave(this, () => { this.open = false; unsubscribe(); });
    this.render(bridge.data);
  }

  private choose(kind: DrawKind): void {
    if (kind === this.kind) return;
    this.kind = kind;
    this.seen = null;
    this.error = '';
    this.render(bridgeOf(this).data);
  }

  /** A tap on item `id` of the open tab. */
  tap(id: string): void {
    const data = bridgeOf(this).data;
    const item = itemsOf(this.kind).find((i) => i.id === id);
    if (!item) return;
    this.error = '';
    if (isOwned(item, data.owned)) {
      this.seen = null;
      if (idIn(this.look, this.kind) !== id) {
        this.look = withItem(this.look, this.kind, id);
        this.save();
      }
    } else this.seen = id;
    this.render(data);
  }

  private save(): void {
    if (this.saving) return;
    this.saving = true;
    const sent = this.look;
    bridgeOf(this).calls.saveLook(sent).then(
      () => {
        if (!this.open) return;
        this.saving = false;
        if (this.look !== sent) this.save();
      },
      (reason: unknown) => {
        if (!this.open) return;
        this.saving = false;
        this.look = { ...bridgeOf(this).data.look };
        this.error = String(reason);
        this.render(bridgeOf(this).data);
      },
    );
  }

  private render(data: GameData): void {
    if (!this.saving) this.look = { ...data.look };
    const shown = this.seen ? withItem(this.look, this.kind, this.seen) : this.look;
    const character = characterOf(shown.characterId);
    const kart = kartOf(shown.kartId);
    this.racer.put(drawings.side(character, kart));
    this.names.character.setText(character.name);
    this.names.kart.setText(`in the ${kart.name} kart`);
    const seen = this.seen ? itemsOf(this.kind).find((i) => i.id === this.seen)! : null;
    this.names.note.setColor(this.error ? UI.colors.danger : UI.colors.muted)
      .setText(this.error || (seen ? `${seen.name} is ${seen.tier}. Win it in Lucky Draw.` : ''));
    if (this.error) fit(this.names.note, [14, 12.5], 2);
    this.gold.setGold(data.balance);
    this.tabs.choose(KINDS.indexOf(this.kind));

    const key = JSON.stringify([this.kind, this.look, this.seen, data.owned]);
    if (key === this.drawn) return;
    this.drawn = key;
    this.grid.removeAll(true);
    const items = itemsOf(this.kind);
    items.forEach((item, i) => this.grid.add(this.cell(item, i, isOwned(item, data.owned))));
    this.grid.add(this.drawTile(items.length, items.filter((item) => !isOwned(item, data.owned)).length));
  }

  private cell(item: Character | Kart, i: number, owned: boolean): Phaser.GameObjects.Container {
    const { w, h } = CELL;
    const chosen = item.id === idIn(this.look, this.kind);
    const tier = UI.tier[item.tier];
    const g = this.add.graphics();
    const paint = (hovered: boolean): void => {
      g.clear();
      if (chosen) plate(g, -w / 2, -h / 2, w, h, { r: 19, fill: UI.colors.yellow, shade: UI.colors.yellowDeep });
      else if (owned) plate(g, -w / 2, -h / 2, w, h, { r: 19, fill: hovered ? 0xf1f9ff : UI.colors.white });
      else {
        const looking = this.seen === item.id;
        plate(g, -w / 2, -h / 2, w, h, { r: 19, fill: hovered || looking ? 0xeef8ff : UI.colors.pale, line: looking ? UI.line : 0, lip: 0 });
      }
    };
    paint(false);
    const disc = chosen ? UI.colors.white : tier.disc;
    const art = 'cast' in item
      ? [portrait(this, 0, -20.5, item.id, 54, disc)]
      : [this.add.graphics().fillStyle(disc, 1).fillCircle(0, -20.5, 27), picture(this, 0, -24, 68, drawings.kart(item))];
    const parts: Phaser.GameObjects.GameObject[] = [
      g, ...art, shrink(label(this, 0, 17.5, item.name, { size: 14.5, weight: '700' }), w - 8, 11),
      label(this, 0, 35, chosen ? 'Driving' : tierName(item.tier), { size: 11.5, weight: '700', color: chosen ? UI.colors.text : tier.text }),
    ];
    if (!owned) parts.push(this.add.graphics().fillStyle(UI.colors.ink, 1).fillCircle(18.5, -4.5, 11.5), icon(this, 18.5, -4.5, 'lock', 13, cssHex(UI.colors.white), 2.6));
    const cell = this.add.container(CELL.x + (i % CELL.cols) * CELL.dx + w / 2, CELL.y + Math.floor(i / CELL.cols) * CELL.dy + h / 2, parts).setName(item.name);
    pressable(cell, w, h, () => this.tap(item.id), paint);
    return cell;
  }

  /** The dark tile that fills the last row after `at` cells and leads to Lucky Draw. */
  private drawTile(at: number, left: number): Phaser.GameObjects.Container {
    const free = CELL.cols - (at % CELL.cols);
    const w = free * CELL.dx - (CELL.dx - CELL.w);
    const { h } = CELL;
    const g = this.add.graphics();
    const paint = (hovered: boolean): void => { g.clear().fillStyle(hovered ? 0x1c3a6b : UI.colors.ink, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 19); };
    paint(false);
    const x = -w / 2 + 16;
    const top = left ? `Win the other ${left}` : `You have every ${this.kind === 'character' ? 'driver' : 'kart'}`;
    const link = label(this, x, 13.5, 'Lucky Draw', { originX: 0, size: 15, weight: '800', color: UI.colors.shout });
    const tile = this.add.container(CELL.x + (at % CELL.cols) * CELL.dx + w / 2, CELL.y + Math.floor(at / CELL.cols) * CELL.dy + h / 2, [
      g, shrink(label(this, x, -13, top, { originX: 0, size: 15, weight: '700', color: UI.colors.onDark }), w - 28, 12), link, icon(this, x + link.width + 17, 13.5, 'arrow', 18, UI.colors.shout, 3),
    ]).setName('Lucky Draw');
    pressable(tile, w, h, () => this.scene.start(SCENE.luckyDraw), paint);
    return tile;
  }
}
