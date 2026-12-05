import { Point } from './wire';

/**
 * The swim and points arithmetic, a copy of the backend's `engine/Swim.kt` and `points` in `engine/Round.kt`, held to
 * the same results by `cases.json`. Every time is the server's clock in ms.
 */

/** One swim: the fish leaves `from` at `at` and swims straight to `to`. */
export interface Swim { from: Point; to: Point; at: number }

/** A swim's length in time, unrounded: `sqrt(dx * dx + dy * dy) * 1000 / speed`, in that order (never `hypot`). */
export function durationMs(from: Point, to: Point, speed: number): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return Math.sqrt(dx * dx + dy * dy) * 1000 / speed;
}

/** The first whole millisecond at which the fish is at its target. */
export function arrivesAt(swim: Swim, speed: number): number {
  return swim.at + Math.ceil(durationMs(swim.from, swim.to, speed));
}

export function hasArrived(swim: Swim, t: number, speed: number): boolean {
  return t >= arrivesAt(swim, speed);
}

/** Where the fish of `swim` is at `t`: `from` up to `at`, `to` from the arrival on, in a straight line between. */
export function positionAt(swim: Swim, t: number, speed: number): Point {
  if (t <= swim.at) return swim.from;
  if (t >= arrivesAt(swim, speed)) return swim.to;
  const k = (t - swim.at) / durationMs(swim.from, swim.to, speed);
  return { x: swim.from.x + (swim.to.x - swim.from.x) * k, y: swim.from.y + (swim.to.y - swim.from.y) * k };
}

/**
 * A right answer's points: `500 + round(500 * max(0, 1 - elapsedMs / clockMs))`, worked out in whole numbers with a
 * half rounding up. Floating point gives one point less at some halves.
 */
export function points(elapsedMs: number, clockMs: number): number {
  const e = Math.min(Math.max(elapsedMs, 0), clockMs);
  return 500 + Math.floor((1000 * (clockMs - e) + clockMs) / (2 * clockMs));
}

/** A player's slot on the sea, by join order 0 to 29: the plan's Slots row, which the server does not send. */
export function slotPoint(slot: number): Point {
  return { x: 125 + 150 * (slot % 10), y: 560 + 110 * Math.floor(slot / 10) };
}
