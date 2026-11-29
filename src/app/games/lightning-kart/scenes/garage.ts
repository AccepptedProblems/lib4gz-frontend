import Phaser from 'phaser';
import { RaceAppearance } from '../../../shared/models';
import { bridgeOf, GameData } from '../bridge';
import { C, cssHex } from '../engine/constants';
import { characterOf, kartOf } from '../look/catalogue';
import { drawRacer } from '../look/draw';
import { PickKind } from './pick';
import { SCENE } from './keys';
import { reducedMotion } from './motion';
import { backdrop, button, cornerButton, label, setupStage, slant, title } from './widgets';

const UI = C.ui;
const G = UI.garage;
const LEFT_X = 260; // the balance and the buttons, left of the racer, as on Home
const RACER_X = 700;
const GROUND_Y = 430; // the racer's bottom centre, on the stand at the horizon
const NAMES_Y = 496;

/**
 * The chosen look large on a slanted stand, bobbing gently (still under reduced motion), its
 * names under the stand. On the left the gold balance and the Character and Kart buttons,
 * each of which opens the picker, and the Lucky Draw button; Back returns Home. Nothing here saves: the picker does.
 */
export class GarageScene extends Phaser.Scene {
  private preview!: { racer: Phaser.GameObjects.Graphics; character: Phaser.GameObjects.Text; kart: Phaser.GameObjects.Text };
  private balance!: Phaser.GameObjects.Text;

  constructor() {
    super(SCENE.garage);
  }

  create(): void {
    setupStage(this);
    backdrop(this);
    const bridge = bridgeOf(this);
    title(this, UI.pad, UI.pad + 20, 'GARAGE', { originX: 0 });
    cornerButton(this, 'Back', () => this.scene.start(SCENE.home));
    this.balance = label(this, LEFT_X, 250, '', { size: UI.font.title, bold: true, color: cssHex(UI.colors.yellow) });
    this.pick(LEFT_X, 330, 'CHARACTER', 'character');
    this.pick(LEFT_X, 330 + UI.button.h + 16, 'KART', 'kart');
    button(this, LEFT_X, 330 + 2 * (UI.button.h + 16), 'LUCKY DRAW', () => this.scene.start(SCENE.luckyDraw));
    this.preview = this.stand();

    const unsubscribe = bridge.onDataChanged(data => this.render(data));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
    this.render(bridge.data);
  }

  /** A button to the picker for one kind. */
  private pick(x: number, y: number, text: string, kind: PickKind): void {
    button(this, x, y, text, () => this.scene.start(SCENE.pick, { kind }));
  }

  /** The stand, the names under it and the racer's Graphics, which bobs: drawn at its full size, never scaled, since a head must not be. */
  private stand(): GarageScene['preview'] {
    // a slab: the lighter top face the kart stands on, the front face under it with the
    // accent stripe, a hard shadow below
    const { w, h, top, face } = G.stand;
    const left = RACER_X - w / 2;
    const front = GROUND_Y + top / 2;
    this.add.graphics()
      .fillStyle(UI.colors.bg, 1).fillPoints(slant(left + 6, front + 6, w, h), true)
      .fillStyle(face, 1).fillPoints(slant(left + UI.button.skew / 2, front - top, w, top), true)
      .fillStyle(UI.colors.panel, 1).fillPoints(slant(left, front, w, h), true)
      .fillStyle(UI.colors[UI.accent.panel], 1).fillPoints(slant(left, front, w, h, UI.button.stripe), true)
      .fillStyle(UI.colors.cyan, 1).fillPoints(slant(left, front, w, 2), true);
    const racer = this.add.graphics().setPosition(RACER_X, GROUND_Y);
    if (!reducedMotion()) {
      this.tweens.add({ targets: racer, y: GROUND_Y - G.bobPx, duration: G.bobMs / 2, ease: 'Sine.easeInOut', yoyo: true, repeat: -1 });
    }
    return {
      racer,
      character: label(this, RACER_X - 8, NAMES_Y, '', { size: UI.font.button, bold: true, originX: 1 }),
      kart: label(this, RACER_X + 8, NAMES_Y, '', { size: UI.font.button, bold: true, color: cssHex(UI.colors.yellow), originX: 0 }),
    };
  }

  private show(look: RaceAppearance): void {
    const character = characterOf(look.characterId);
    const kart = kartOf(look.kartId);
    this.preview.racer.clear();
    drawRacer(this.preview.racer, 0, 0, G.kartW, 0, character, kart, null, 'front'); // posing for the camera: the face
    this.preview.character.setText(character.name.toUpperCase());
    this.preview.kart.setText(kart.name.toUpperCase());
  }

  private render(data: GameData): void {
    this.show(data.look);
    this.balance.setText(`${data.balance} gold`);
  }
}
