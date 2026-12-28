/**
 * Where one upright line of a fish goes. It stays upright, only moved: leaning lines would cross in the long fins and
 * show them cut.
 */
export interface Column { x: number; y: number }

/** The front's and the rear's width through a turn: 1 as drawn, below 0 still facing the old way. */
export interface Turn { front: number; rear: number }
export const FACING: Turn = { front: 1, rear: 1 };

/** Radians of the wave along one body length, nose to tail. */
const ALONG = 4.2;
/** The swing at the nose, and what it gains by one body length, as shares of the length. A long tail gains no more past `LAST`. */
const NOSE = 0.01;
const GAIN = 0.068;
const LAST = 1.45;

/** How far a line has moved when its share of the turn goes smoothly from the rear's to the front's over the body's middle half. */
const blend = (t: number): number => (t <= 0 ? 0 : t >= 1 ? t - 0.5 : t * t * t * (1 - t / 2));

/** The swing of the wave at `x`, up or down from the middle. */
export function swingAt(x: number, length: number, effort: number): number {
  const far = Math.min(LAST, Math.max(0, 0.5 - x / length));
  return length * effort * (NOSE + GAIN * far * far);
}

/**
 * The wave that runs down a swimming fish from its nose, wider toward the tail, and its turn. `length` is the body's own;
 * the nose is at half of it, to the right. `effort` 0 leaves the fish straight, 1 is a fast swim.
 */
export function columnAt(x: number, length: number, phase: number, effort: number, turn: Turn, out: Column): Column {
  out.y = swingAt(x, length, effort) * Math.sin(phase - ALONG * Math.max(0, 0.5 - x / length));
  out.x = turn.rear * x + (turn.front - turn.rear) * (length / 2) * (blend(0.5 + (2 * x) / length) - blend(0.5));
  return out;
}
