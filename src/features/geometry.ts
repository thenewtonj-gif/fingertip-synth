// =============================================================================
//  features/geometry.ts  -  SMALL MATH HELPERS
// =============================================================================
//  A handful of tiny functions used all over the project. Nothing here knows
//  about hands or sound; it is just arithmetic with friendly names.
// =============================================================================

/** A point on a flat surface (no depth). */
export type Flat = { x: number; y: number };

/** Straight-line distance between two flat points (Pythagoras). */
export function distance(a: Flat, b: Flat): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Keep a number inside a range: clamp(12, 0, 10) is 10. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Keep a number between 0 and 1. */
export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

/**
 * Stretch a number from one range onto another, and stop at the ends.
 *
 *   remap(5, 0, 10)            -> 0.5   (5 is halfway between 0 and 10)
 *   remap(5, 0, 10, 100, 200)  -> 150   (halfway between 100 and 200)
 *   remap(99, 0, 10)           -> 1     (stops at the end of the range)
 *   remap(2, 10, 0)            -> 0.8   (ranges may run backwards)
 *
 * This one function is how almost every gesture becomes a control value.
 */
export function remap(value: number, inMin: number, inMax: number, outMin = 0, outMax = 1): number {
  if (inMax === inMin) return outMin; // avoid dividing by zero
  const fraction = clamp01((value - inMin) / (inMax - inMin)); // 0..1 position inside the input range
  return outMin + fraction * (outMax - outMin);
}

/**
 * Mix an old value with a new one.
 * `keep` is how much of the OLD value survives: 0 = jump to the new value,
 * 0.9 = move only a tenth of the way (heavy smoothing).
 */
export function mix(oldValue: number, newValue: number, keep: number): number {
  return oldValue * keep + newValue * (1 - keep);
}

/** The average of a list of flat points. */
export function average(points: Flat[]): Flat {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return { x: x / points.length, y: y / points.length };
}
