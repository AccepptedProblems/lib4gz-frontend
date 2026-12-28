import Phaser from 'phaser';
import { C } from '../constants';
import { bridgeOf, GameData } from '../bridge';
import { button, clearScene, setupStage, wrapText } from '../look/ui';
import { backdrop } from './backdrop';
import { guarded } from './guard';
import { DEMO_KEY, SCENE } from './keys';

const UI = C.ui;

/** "Loading…" until the host has the first load; an error shows with Retry; then Home. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENE.boot);
  }

  // Phaser runs the first scene's create on the game's READY, outside the step `catchSteps` wraps (`guard.ts`)
  create(): void {
    guarded(this, () => this.begin());
  }

  private begin(): void {
    setupStage(this);
    const bridge = bridgeOf(this);
    const unsubscribe = bridge.onDataChanged(data => this.render(data));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
    this.render(bridge.data);
  }

  private render(data: GameData): void {
    clearScene(this);
    backdrop(this);
    const cx = UI.stage.w / 2;
    const cy = UI.stage.h / 2;
    if (data.loading) {
      wrapText(this, cx, cy, 'Loading…', UI.stage.w - 2 * UI.pad, { size: UI.font.heading, halo: true });
      return;
    }
    if (data.error) {
      wrapText(this, cx, cy - 60, data.error, UI.stage.w - 4 * UI.pad, { color: UI.colors.danger, size: UI.font.heading, halo: true });
      button(this, cx, cy + 60, 'Retry', () => bridgeOf(this).intent('retry'));
      return;
    }
    if (this.registry.get(DEMO_KEY) === true && data.room) {
      this.scene.start(SCENE.lobby, { room: data.room });
      return;
    }
    this.scene.start(SCENE.home, { fresh: true }); // the load just read the room
  }
}
