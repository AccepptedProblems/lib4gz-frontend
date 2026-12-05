import Phaser from 'phaser';

/**
 * Phaser's CanvasPool is shared by every game in the page. On the Canvas renderer a game's own
 * canvas comes from it with an opaque 2D context (`alpha: false`), and a canvas keeps its first
 * context for life. When that game is destroyed the canvas goes back to the pool, and the next
 * `Text` (a name) or bake takes it: setting its size clears it to opaque black. So before a game
 * starts, drop every free canvas whose context is opaque; another game in the tab can leave one.
 */
export function dropOpaqueCanvases(): void {
  const pool = canvasPool();
  for (let i = pool.length - 1; i >= 0; i--) {
    const { parent, canvas } = pool[i];
    if (parent) continue;
    const ctx = canvas.getContext('2d');
    if (ctx && ctx.getContextAttributes().alpha === false) pool.splice(i, 1);
  }
}

/** Phaser's pool as the source has it (`pool` is missing from its typings); a canvas is free when it has no `parent`. */
export function canvasPool(): { parent: unknown; canvas: HTMLCanvasElement }[] {
  return (Phaser.Display.Canvas.CanvasPool as unknown as { pool: { parent: unknown; canvas: HTMLCanvasElement }[] }).pool;
}
