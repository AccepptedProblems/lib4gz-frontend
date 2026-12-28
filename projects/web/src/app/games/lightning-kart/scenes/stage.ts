import Phaser from 'phaser';
import { C } from '../engine/constants';

/** Canvas px per stage px: stage units are 960 by 540, the canvas is that times the pixel ratio. */
export function stageScale(scene: Phaser.Scene): number {
  return scene.scale.gameSize.width / C.ui.stage.w;
}

/** The camera zooms by the ratio, so every scene calls this first and then works in stage units. Returns the ratio for text resolution. */
export function setupStage(scene: Phaser.Scene): number {
  const ratio = stageScale(scene);
  scene.cameras.main.setZoom(ratio).centerOn(C.ui.stage.w / 2, C.ui.stage.h / 2);
  scene.cameras.main.setBackgroundColor(C.ui.colors.bg);
  return ratio;
}

/** Runs `leave` once when `scene` shuts down or the game is destroyed, which does not shut its scenes down; `leave` must touch no game object. */
export function onLeave(scene: Phaser.Scene, leave: () => void): void {
  const { SHUTDOWN, DESTROY } = Phaser.Scenes.Events;
  const once = (): void => {
    scene.events.off(SHUTDOWN, once).off(DESTROY, once);
    leave();
  };
  scene.events.once(SHUTDOWN, once).once(DESTROY, once);
}
