import Phaser from 'phaser';
import { C } from '../constants';
import { motionOf } from '../device';
import { createSea } from '../look/sea';
import { BACKDROP } from '../look/ui';

/** The sea with nobody in it, behind a screen's widgets: made once, it stays through `clearScene` and moves as the round's does. */
export function backdrop(scene: Phaser.Scene): void {
  if (scene.children.getByName(BACKDROP)) return;
  const sea = createSea(scene, C.sea);
  scene.add.existing(sea.object).setName(BACKDROP);
  const tick = (time: number): void => sea.tick(time, motionOf(scene));
  scene.events.on(Phaser.Scenes.Events.UPDATE, tick);
  sea.object.once(Phaser.GameObjects.Events.DESTROY, () => scene.events.off(Phaser.Scenes.Events.UPDATE, tick));
}
