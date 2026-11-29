import Phaser from 'phaser';
import { RaceAppearance } from '../../../shared/models';
import { bridgeOf } from '../bridge';
import { C, cssHex } from '../engine/constants';
import { CHARACTERS, characterOf, isOwned, KARTS, kartOf } from '../look/catalogue';
import { drawRacer } from '../look/draw';
import { characterRow, kartRow } from '../look/picker';
import { SCENE } from './keys';
import { backdrop, Button, button, cornerButton, fit, label, setupStage, title, wrapText } from './widgets';

const UI = C.ui;
const CX = UI.stage.w / 2;

export type PickKind = 'character' | 'kart';

/**
 * One scene for both pickers: every driver, or every kart, as cards. A tap previews the card
 * in the racer above and saves nothing; Save asks the host to save it (`saveLook`) and waits,
 * returning to the Garage on success and saying why on the screen if it fails; Back returns to
 * the Garage and keeps the old choice. Started with `{ kind }`. A card of an item not owned is
 * greyed and locked: it previews, but Save is off while it is previewed, with a line saying why.
 */
export class PickScene extends Phaser.Scene {
  private kind: PickKind = 'character';
  private draft!: RaceAppearance;
  private cards!: Button[];
  private racer!: Phaser.GameObjects.Graphics;
  private names!: { character: Phaser.GameObjects.Text; kart: Phaser.GameObjects.Text };
  private note!: Phaser.GameObjects.Text;
  private saveButton!: Button;
  private backButton!: Button;
  private saving = false;
  /** The ids owned when the scene opened. */
  private owned: string[] = [];
  /** False once the scene is left, so a save that settles late does nothing. */
  private open = false;

  constructor() {
    super(SCENE.pick);
  }

  init(data: { kind?: PickKind }): void {
    this.kind = data.kind === 'kart' ? 'kart' : 'character';
  }

  create(): void {
    setupStage(this);
    backdrop(this);
    const bridge = bridgeOf(this);
    this.draft = { ...bridge.data.look };
    this.saving = false;
    this.open = true;
    // The game's destroy does not shut a scene down, so it closes the scene too. The handlers touch no object.
    const close = (): void => { this.open = false; };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, close);
    this.events.once(Phaser.Scenes.Events.DESTROY, close);

    title(this, UI.pad, UI.pad + 20, this.kind === 'character' ? 'CHARACTER' : 'KART', { originX: 0 });
    this.backButton = cornerButton(this, 'Back', () => this.scene.start(SCENE.garage));
    this.racer = this.add.graphics().setPosition(CX, UI.pick.groundY);
    this.names = {
      character: label(this, CX - 8, UI.pick.namesY, '', { size: UI.font.button, bold: true, originX: 1 }),
      kart: label(this, CX + 8, UI.pick.namesY, '', { size: UI.font.button, bold: true, color: cssHex(UI.colors.yellow), originX: 0 }),
    };
    this.owned = bridge.data.owned;
    this.cards = this.kind === 'character'
      ? characterRow(this, UI.pick.cardsY, this.draft, this.owned, characterId => this.preview({ ...this.draft, characterId }))
      : kartRow(this, UI.pick.cardsY, this.draft, this.owned, kartId => this.preview({ ...this.draft, kartId }));
    this.saveButton = button(this, CX, UI.pick.saveY, 'SAVE', () => this.save());
    this.note = wrapText(this, CX, UI.pick.noteY, '', UI.stage.w - 4 * UI.pad, { color: UI.colors.danger, size: UI.font.small });
    this.show();
  }

  /** A tap on a card: the racer shows it, the card is outlined, nothing is saved. */
  private preview(look: RaceAppearance): void {
    this.draft = look;
    this.show();
  }

  private show(): void {
    const ids = this.kind === 'character' ? CHARACTERS : KARTS;
    const chosen = this.kind === 'character' ? this.draft.characterId : this.draft.kartId;
    this.cards.forEach((card, i) => card.setSelected(ids[i].id === chosen));
    const item = ids.find(i => i.id === chosen);
    const locked = !!item && !isOwned(item, this.owned);
    if (!this.saving) this.saveButton.setDisabled(locked);
    this.note.setColor(UI.colors.muted).setText(locked ? `${item!.name} is ${item!.tier}. You do not own it yet: win it in Lucky Draw to save it.` : '');
    const character = characterOf(this.draft.characterId);
    const kart = kartOf(this.draft.kartId);
    this.racer.clear();
    drawRacer(this.racer, 0, 0, UI.pick.kartW, 0, character, kart, null, 'front');
    this.names.character.setText(character.name.toUpperCase());
    this.names.kart.setText(kart.name.toUpperCase());
  }

  /** True while the previewed item of this kind is not owned. */
  private locked(): boolean {
    const chosen = this.kind === 'character' ? this.draft.characterId : this.draft.kartId;
    const item = (this.kind === 'character' ? CHARACTERS : KARTS).find(i => i.id === chosen);
    return !!item && !isOwned(item, this.owned);
  }

  /** Save and Back wait while the host saves; a failure says why and leaves the screen as it was. */
  private save(): void {
    if (this.saving || this.locked()) return;
    this.saving = true;
    this.saveButton.setDisabled(true).setLabel('SAVING…');
    this.backButton.setDisabled(true);
    this.note.setText('');
    bridgeOf(this).calls.saveLook(this.draft).then(
      () => { if (this.open) this.scene.start(SCENE.garage); },
      (reason: unknown) => {
        if (!this.open) return;
        this.saving = false;
        this.saveButton.setDisabled(this.locked()).setLabel('SAVE');
        this.backButton.setDisabled(false);
        this.note.setColor(UI.colors.danger).setFontSize(UI.font.small).setText(String(reason));
        fit(this.note, [UI.font.small], 1);
      },
    );
  }
}
