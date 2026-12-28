import Phaser from 'phaser';
import { C } from '../constants';

export const SUBSETS = ['latin', 'latin-ext', 'vietnamese'];

/** Where a text's lines are, without the room above and below them for stacked marks (`accentRoom`). */
export function linesOf(t: Phaser.GameObjects.Text): Phaser.Geom.Rectangle {
  const b = t.getBounds();
  const top = (t.padding.top ?? 0) * t.scaleY;
  return new Phaser.Geom.Rectangle(b.x, b.y + top, b.width, b.height - top - (t.padding.bottom ?? 0) * t.scaleY);
}

/**
 * Text is measured in the host's own faces, never in a fallback. Loads their subset files and checks the
 * `document.fonts` entries themselves: `document.fonts.check()` is true for a face nobody registered.
 */
export async function gameFonts(): Promise<void> {
  const faces = document.fonts as unknown as Set<FontFace>;
  for (const { family, files } of [C.ui.font, C.ui.read]) {
    const loaded = (): number => Array.from(faces).filter(f => f.family.replace(/"/g, '') === family && f.status === 'loaded').length;
    if (loaded() < SUBSETS.length) {
      for (const subset of SUBSETS) faces.add(await new FontFace(family, `url(/fonts/${files}-${subset}.woff2)`, { weight: '100 900' }).load());
    }
    if (loaded() < SUBSETS.length) throw new Error(`${family} is not loaded: text would be measured in a fallback`);
  }
}
