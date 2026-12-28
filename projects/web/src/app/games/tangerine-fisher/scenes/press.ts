import Phaser from 'phaser';

/** Which button each pointer pressed, and on which press of that pointer. */
const held = new WeakMap<Phaser.Input.Pointer, { id: string; at: number }>();

/**
 * A scene that draws its buttons again while one is pressed (a countdown ticks every second, a player joins) would lose
 * the tap: the press lands on the old button and the release on the new one, which was never pressed. `keepPress` names
 * the button; one drawn with the name of a button a pointer still holds down starts pressed, so the release taps it.
 * The name is the action, not the place: a button whose action changed under the finger (Pause become Resume) has
 * another name, so the release does nothing rather than what the finger never pressed.
 */
export function keepPress<T extends Phaser.GameObjects.Container>(scene: Phaser.Scene, id: string, b: T): T {
  b.on('pointerdown', (p?: Phaser.Input.Pointer) => {
    if (p) held.set(p, { id, at: p.downTime });
  });
  for (const p of scene.input.manager.pointers) {
    const h = held.get(p);
    if (p.isDown && h?.id === id && h.at === p.downTime) b.emit('pointerdown', p);
  }
  return b;
}

/**
 * Phaser makes a new interactive object pressable only at its next step, so a button drawn in `update` is dead for a
 * frame, and a widget set drawn again every second (a countdown) would drop a press landing in that frame. Called
 * after a scene drew its widgets, the new ones take a press at once: `preUpdate` moves the objects Phaser queued into
 * its hit list, and does nothing when none wait.
 */
export function pressableNow(scene: Phaser.Scene): void {
  (scene.input as unknown as { preUpdate(): void }).preUpdate();
}
