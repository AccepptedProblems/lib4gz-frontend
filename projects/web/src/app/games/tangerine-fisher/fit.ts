import Phaser from 'phaser';

/**
 * Fits the canvas to its parent now. Phaser's own check (`ScaleManager.step`, every half second) misses a change that a
 * window resize or a turn of the phone set off: its `refresh` fits the canvas to the parent size it last read and only
 * then reads the new one (`updateScale` ends in `getParentBounds`), so the next check finds nothing changed and the
 * canvas stays the old size. Reading the parent first, then refreshing, fits it to the size the parent has.
 */
export function refit(game: Phaser.Game): void {
  const scale = game.scale;
  if (!scale?.parent || !game.canvas) return;
  scale.getParentBounds();
  scale.refresh();
}

/** Refits the canvas whenever `parent` changes size, a phone's turn and the end of the upright cover included. Returns the stop. */
export function watchFit(parent: HTMLElement, game: Phaser.Game): () => void {
  if (typeof ResizeObserver === 'undefined') return () => undefined;
  const observer = new ResizeObserver(() => refit(game));
  observer.observe(parent);
  return () => observer.disconnect();
}
