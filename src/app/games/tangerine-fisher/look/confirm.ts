import Phaser from 'phaser';
import { C } from '../constants';
import { button, panel, plate, wrapText } from './ui';

const UI = C.ui;
const K = UI.confirm;

/** A question asked once before something that cannot be undone, over a dimmed screen. */
export interface Confirm {
  /** The dim, the panel, the texts and both buttons: every object, for specs. */
  readonly objects: readonly Phaser.GameObjects.GameObject[];
  /** Ends the question and leaves its objects to the caller, which fades them out: no handler runs from now on. */
  settle(): void;
  destroy(): void;
}

export interface ConfirmOptions {
  text: string;
  /** A second line, smaller: what happens. */
  minor?: string;
  /** The caption of the button that acts, and of the one that does not. */
  yes: string;
  no: string;
  onYes(): void;
  onNo(): void;
  /** The depth of the dim; the rest sits just above it. */
  depth: number;
}

/**
 * Dims the whole stage, takes every tap on it (nothing behind can be pressed), and asks: the acting button on the
 * right in tangerine, the safe one on the left in teal. One press of either calls its handler once, a frame later;
 * the caller destroys the box, or settles it and fades it out.
 */
export function confirmBox(scene: Phaser.Scene, o: ConfirmOptions): Confirm {
  const { w, h } = UI.stage;
  const dim = plate(scene, -8, -8, w + 16, h + 16, K.dim, K.dimAlpha, K.dim);
  dim.setInteractive(new Phaser.Geom.Rectangle(-8, -8, w + 16, h + 16), Phaser.Geom.Rectangle.Contains);
  const x = (w - K.w) / 2;
  const y = (h - K.h) / 2;
  const box = panel(scene, x, y, K.w, K.h);
  const text = wrapText(scene, w / 2, y + K.textY, o.text, K.w - 2 * UI.pad, { size: UI.font.heading, bold: true });
  const minor = o.minor ? wrapText(scene, w / 2, y + K.minorY, o.minor, K.w - 2 * UI.pad, { size: K.minorPx, color: UI.colors.muted }) : null;
  let done = false;
  // The handler runs a frame later: the button pressed must outlive its own press, and the caller destroys it.
  const once = (fn: () => void) => (): void => {
    if (done) return;
    done = true;
    scene.time.delayedCall(0, fn);
  };
  const no = button(scene, w / 2 - K.gap / 2 - K.buttonW / 2, y + K.h - K.buttonH / 2 - K.pad, o.no, once(o.onNo), { w: K.buttonW, h: K.buttonH, quiet: true });
  const yes = button(scene, w / 2 + K.gap / 2 + K.buttonW / 2, y + K.h - K.buttonH / 2 - K.pad, o.yes, once(o.onYes), { w: K.buttonW, h: K.buttonH });
  const objects: Phaser.GameObjects.GameObject[] = [dim, box, text, ...(minor ? [minor] : []), no, yes];
  dim.setDepth(o.depth);
  box.setDepth(o.depth + 0.1);
  for (const t of [text, minor, no, yes]) t?.setDepth(o.depth + 0.2);
  return {
    objects,
    settle() {
      done = true;
    },
    destroy() {
      done = true;
      for (const obj of objects) obj.destroy();
    },
  };
}
