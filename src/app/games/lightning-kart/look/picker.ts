import Phaser from 'phaser';
import { RaceAppearance } from '../../../shared/models';
import { C } from '../engine/constants';
import { Button, button } from '../scenes/widgets';
import { CHARACTERS, characterOf, isOwned, KARTS, kartOf, Tier } from './catalogue';
import { drawPortrait, drawRacer } from './draw';
import { racerTop } from './head';

const UI = C.ui;
/** A character chip's portrait: as large as the icon square allows, 2 px clear all round. */
export const CHIP_PORTRAIT = UI.chip.icon - 4;

type Icon = (id: string, g: Phaser.GameObjects.Graphics) => void;

/** A character's icon on a card: the portrait in `look`'s kart colour, `CHIP_PORTRAIT` wide, about the origin. */
export function characterIcon(g: Phaser.GameObjects.Graphics, characterId: string, look: RaceAppearance): void {
  drawPortrait(g, CHIP_PORTRAIT, characterOf(characterId), kartOf(look.kartId));
}

/** A kart's icon on a card: the kart seen from behind with `look`'s driver aboard turned round, sized to fit the icon square about the origin. */
export function kartIcon(g: Phaser.GameObjects.Graphics, kartId: string, look: RaceAppearance): void {
  const character = characterOf(look.characterId);
  const s = Math.min(CHIP_PORTRAIT / (racerTop(character) + 0.08), UI.chip.kart);
  drawRacer(g, 0, UI.chip.icon / 2 - 2 - 0.08 * s, s, 0, character, kartOf(kartId), null, 'front');
}

/**
 * Cards `UI.chip.cols` to a row, each row centred on the stage, the first row's centre at `y`, rows `UI.chip.h + UI.chip.gap` apart; in the order of `entries`.
 * Every card ends in its tier's strip; one whose item is not in `owned` is greyed and locked but still taps.
 */
function row(scene: Phaser.Scene, y: number, entries: { id: string; name: string; tier: Tier }[], chosen: string, owned: readonly string[], icon: Icon, onPick: (id: string) => void): Button[] {
  return entries.map((entry, i) => {
    const inRow = Math.min(UI.chip.cols, entries.length - Math.floor(i / UI.chip.cols) * UI.chip.cols);
    const left = (UI.stage.w - inRow * (UI.chip.w + UI.chip.gap) + UI.chip.gap) / 2;
    const x = left + UI.chip.w / 2 + (i % UI.chip.cols) * (UI.chip.w + UI.chip.gap);
    return button(scene, x, y + Math.floor(i / UI.chip.cols) * (UI.chip.h + UI.chip.gap), entry.name, () => onPick(entry.id), {
      w: UI.chip.w, h: UI.chip.h, size: UI.font.small, selected: entry.id === chosen, icon: g => icon(entry.id, g), iconSize: UI.chip.icon, tier: entry.tier, locked: !isOwned(entry, owned),
    });
  });
}

/**
 * One card per character, `UI.chip.cols` to a row, the first row centred on the stage at `y`,
 * the chosen one outlined, each with its portrait in the chosen kart's colour and the cards of
 * drivers not in `owned` locked. Returns the cards in `CHARACTERS` order.
 */
export function characterRow(scene: Phaser.Scene, y: number, look: RaceAppearance, owned: readonly string[], onPick: (characterId: string) => void): Button[] {
  return row(scene, y, CHARACTERS, look.characterId, owned, (id, g) => characterIcon(g, id, look), onPick);
}

/**
 * One card per kart, laid out as `characterRow` does, the chosen one outlined, each seen from
 * behind with the chosen character aboard turned round to show the face, sized so the whole
 * drawing, headgear to shadow, fits the card's icon square with 2 px to spare at the top and
 * the bottom, the cards of karts not in `owned` locked. Returns the cards in `KARTS` order.
 */
export function kartRow(scene: Phaser.Scene, y: number, look: RaceAppearance, owned: readonly string[], onPick: (kartId: string) => void): Button[] {
  return row(scene, y, KARTS, look.kartId, owned, (id, g) => kartIcon(g, id, look), onPick);
}
