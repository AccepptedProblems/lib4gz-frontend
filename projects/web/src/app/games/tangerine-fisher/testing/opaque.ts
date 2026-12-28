import Phaser from 'phaser';
import { canvasPool } from '../look/canvas-pool';
import { SpecClock } from './spec-clock';

export const isOpaque = (c: HTMLCanvasElement | null | undefined): boolean => !!c && c.getContext('2d')!.getContextAttributes().alpha === false;

/** The pool's free canvases whose context is opaque. */
export const freeOpaque = (): HTMLCanvasElement[] => canvasPool().filter(c => !c.parent && isOpaque(c.canvas)).map(c => c.canvas);

/**
 * For specs only: leaves `n` free opaque canvases in Phaser's pool, as `n` other games in the tab
 * that used Phaser's default opaque canvas and were destroyed would. The pool's free canvases are
 * dropped first and the games run together, so each makes a canvas of its own (a game takes a free
 * pooled canvas when there is one, and a canvas keeps its first context for life).
 */
export async function plantOpaque(n: number): Promise<void> {
  const pool = canvasPool();
  pool.splice(0, pool.length, ...pool.filter(c => c.parent));
  class Other extends Phaser.Scene { constructor() { super('Other'); } }
  const games = Array.from({ length: n }, () => new Phaser.Game({ type: Phaser.CANVAS, width: 320, height: 180, transparent: false, audio: { noAudio: true }, banner: false, scene: [Other] }));
  const clocks = games.map(() => new SpecClock());
  for (let i = 0; i < n; i++) await clocks[i].take(games[i]);
  for (let i = 0; i < n; i++) await clocks[i].destroy(games[i]);
}
