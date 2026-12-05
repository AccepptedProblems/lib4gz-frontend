import Phaser from 'phaser';
import { C } from '../constants';
import { upright } from '../device';
import { plate, setupStage, wrapText } from '../look/ui';
import { guarded } from './guard';
import { SCENE } from './keys';

const UI = C.ui;
const S = C.round.sideways;

/**
 * Runs over every other scene from the start, last in the scene list so it is drawn on top and takes the pointer
 * first. While the device says it is held upright (`Device.portrait`, read every frame) it covers the whole stage
 * with "Turn your phone sideways" and takes every tap; otherwise it shows nothing and takes none.
 */
export class SidewaysScene extends Phaser.Scene {
  /** The cover's objects while it shows. */
  cover: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super({ key: SCENE.sideways, active: true });
  }

  // Phaser runs this on the game's READY, outside the step `catchSteps` wraps (`guard.ts`)
  create(): void {
    guarded(this, () => this.begin());
  }

  private begin(): void {
    setupStage(this);
    // Over every scene: its camera must not paint the stage's sea colour over them.
    this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
    this.cover = [];
    this.update();
  }

  /** Shows the cover while the device is upright, and takes it away when not. */
  override update(): void {
    const wanted = upright(this);
    if (wanted === this.cover.length > 0) return;
    if (!wanted) {
      for (const o of this.cover) o.destroy();
      this.cover = [];
      return;
    }
    const { w, h } = UI.stage;
    const back = plate(this, -8, -8, w + 16, h + 16, S.color, 1, S.color);
    back.setInteractive(new Phaser.Geom.Rectangle(-8, -8, w + 16, h + 16), Phaser.Geom.Rectangle.Contains);
    this.cover = [
      back,
      wrapText(this, w / 2, S.textY, 'Turn your phone sideways', w - 2 * UI.pad, { size: S.textPx, bold: true, color: UI.colors.onAccent }),
      wrapText(this, w / 2, S.minorY, 'Tangerine Fisher plays with the phone held sideways.', w - 2 * UI.pad, { size: S.minorPx, color: UI.colors.onAccent }),
      // a phone with its rotation locked never turns the page, so it would stay here with no clue why
      wrapText(this, w / 2, S.lockY, 'If the screen does not turn, switch off rotation lock.', w - 2 * UI.pad, { size: S.lockPx, color: UI.colors.onAccent }),
    ];
  }
}
