import type Phaser from 'phaser';

/**
 * What the game asks of the device it runs on. The host gives the browser's answers (`matchMedia`); specs give their
 * own. Read every frame, so a phone turned or a setting changed takes effect at once, with no reload.
 */
export interface Device {
  /** A small screen held upright: the game is covered with "Turn your phone sideways". */
  portrait(): boolean;
  /** The person asked for less motion: drawings stand still, fade in place and never shake. Fish still swim. */
  reducedMotion(): boolean;
  /** The device has a precise pointer (a mouse or a trackpad: the `(pointer: fine)` media query), so a tag shows its key's number; a phone shows none. Keys work either way. */
  finePointer(): boolean;
  /** Loads the page again: the way out of a game stopped by an error (`scenes/guard.ts`). */
  reload(): void;
}

/** The game registry's key for the `Device`. */
export const DEVICE_KEY = 'fisherDevice';

/** A device held sideways, motion on: what a game with no `Device` in its registry gets. */
export const PLAIN_DEVICE: Device = { portrait: () => false, reducedMotion: () => false, finePointer: () => false, reload: () => window.location.reload() };

/** The `Device` of a scene's game, or of the game itself: both hold the game's registry. */
export function deviceOf(holder: { registry: Phaser.Data.DataManager }): Device {
  return (holder.registry.get(DEVICE_KEY) as Device | undefined) ?? PLAIN_DEVICE;
}

/** Whether drawings may move: false under reduced motion. */
export function motionOf(scene: Phaser.Scene): boolean {
  return !deviceOf(scene).reducedMotion();
}

/** Whether the game is covered for being held upright: a scene takes no tap while it is. */
export function upright(scene: Phaser.Scene): boolean {
  return deviceOf(scene).portrait();
}

/** Whether tags show their key's number: a precise pointer, read live. */
export function finePointer(scene: Phaser.Scene): boolean {
  return deviceOf(scene).finePointer();
}
