import { C } from '../constants';

/**
 * Names are measured in Open Sans, the host's face for typed text, never in the Arial fallback
 * (its label is 1.31 units shorter). Loads the host's three subset files and checks the
 * `document.fonts` entries themselves: `document.fonts.check()` is true for a face nobody registered.
 */
export async function openSans(): Promise<void> {
  const faces = document.fonts as unknown as Set<FontFace>;
  const loaded = (): FontFace[] => Array.from(faces).filter(f => f.family.replace(/"/g, '') === C.ui.read.family && f.status === 'loaded');
  if (loaded().length < 3) {
    for (const subset of ['latin', 'latin-ext', 'vietnamese']) {
      const face = new FontFace(C.ui.read.family, `url(/fonts/open-sans-${subset}.woff2)`, { weight: '300 800' });
      faces.add(await face.load());
    }
  }
  if (loaded().length < 3) throw new Error('Open Sans is not loaded: names would be measured in Arial');
}

