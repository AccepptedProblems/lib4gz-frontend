/** The board's measures, in board points. The server holds the same numbers and refuses what breaks them. */
export const BOARD_WIDTH = 2000;
export const BOARD_HEIGHT = 1500;
export const NOTE_SIDE = 240;
export const NOTE_GAP = 20;

/** A note's centre. */
export interface Point {
  x: number;
  y: number;
}

const HALF = NOTE_SIDE / 2;
const clamp = (value: number, max: number) => Math.min(Math.max(Math.round(value), HALF), max - HALF);

/** The nearest centre that keeps the whole note on the board, in whole points. */
export function slideInward({ x, y }: Point): Point {
  return { x: clamp(x, BOARD_WIDTH), y: clamp(y, BOARD_HEIGHT) };
}

export function isValidCentre({ x, y }: Point): boolean {
  return Number.isInteger(x) && Number.isInteger(y)
    && x >= HALF && x <= BOARD_WIDTH - HALF && y >= HALF && y <= BOARD_HEIGHT - HALF;
}

/** The straight squares of two notes are at least the gap apart. Tilt does not count. */
export function apart(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) >= NOTE_SIDE + NOTE_GAP || Math.abs(a.y - b.y) >= NOTE_SIDE + NOTE_GAP;
}

export function fits(spot: Point, others: Point[]): boolean {
  return isValidCentre(spot) && others.every(other => apart(spot, other));
}
