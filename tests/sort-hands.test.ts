// =============================================================================
//  tests/sort-hands.test.ts  -  CHECKS FOR FILING HANDS UNDER LEFT AND RIGHT
// =============================================================================

import { describe, expect, it } from 'vitest';
import type { TrackerAnswer } from '../src/tracking/sort-hands';
import { sortIntoSides } from '../src/tracking/sort-hands';
import type { Point3 } from '../src/types';

/** 21 points that all sit at the same x, so hands are easy to tell apart. */
function pointsAt(x: number): Point3[] {
  return Array.from({ length: 21 }, (_, i) => ({ x, y: i / 21, z: 0 }));
}

/** Build a tracker answer from a list of (label, score, x) entries. */
function answer(...hands: [label: string, score: number, x: number][]): TrackerAnswer {
  return {
    landmarks: hands.map(([, , x]) => pointsAt(x)),
    worldLandmarks: hands.map(([, , x]) => pointsAt(x / 10)),
    handedness: hands.map(([label, score]) => [{ categoryName: label, score }]),
  };
}

describe('sortIntoSides', () => {
  it('returns nothing when the tracker saw no hands', () => {
    expect(sortIntoSides(answer(), false)).toEqual({});
  });

  it('files a hand under the side the tracker names', () => {
    const one = sortIntoSides(answer(['Left', 0.97, 0.7]), false);
    expect(one.left?.landmarks[0].x).toBe(0.7);
    expect(one.left?.score).toBe(0.97);
    expect(one.left?.relabeled).toBe(false);
    expect(one.right).toBeUndefined();
  });

  it('files two hands whatever order the tracker lists them in', () => {
    const a = sortIntoSides(answer(['Left', 0.9, 0.7], ['Right', 0.8, 0.3]), false);
    const b = sortIntoSides(answer(['Right', 0.8, 0.3], ['Left', 0.9, 0.7]), false);
    for (const result of [a, b]) {
      expect(result.left?.landmarks[0].x).toBe(0.7);
      expect(result.right?.landmarks[0].x).toBe(0.3);
    }
  });

  it('swaps the labels when asked to', () => {
    const swapped = sortIntoSides(answer(['Left', 0.9, 0.7]), true);
    expect(swapped.right?.landmarks[0].x).toBe(0.7);
    expect(swapped.left).toBeUndefined();
  });

  it('moves the less certain hand over when both get the same label', () => {
    const result = sortIntoSides(answer(['Right', 0.95, 0.3], ['Right', 0.6, 0.7]), false);
    expect(result.right?.landmarks[0].x).toBe(0.3); // the confident one keeps its label
    expect(result.right?.relabeled).toBe(false);
    expect(result.left?.landmarks[0].x).toBe(0.7); //  the doubtful one is moved
    expect(result.left?.relabeled).toBe(true);
    expect(result.left?.score).toBe(0.6);
  });

  it('keeps the world points with the right hand', () => {
    const result = sortIntoSides(answer(['Left', 0.9, 0.7], ['Right', 0.8, 0.3]), false);
    expect(result.left?.worldLandmarks[0].x).toBeCloseTo(0.07, 12);
    expect(result.right?.worldLandmarks[0].x).toBeCloseTo(0.03, 12);
  });

  it('copies only x, y and z, and does not hand back the tracker\'s own objects', () => {
    const raw = answer(['Left', 0.9, 0.7]);
    (raw.landmarks[0][0] as Point3 & { visibility?: number }).visibility = 0.5; // an extra field the tracker adds
    const result = sortIntoSides(raw, false);
    expect(result.left?.landmarks[0]).toEqual({ x: 0.7, y: 0, z: 0 });
    expect(result.left?.landmarks[0]).not.toBe(raw.landmarks[0][0]);
  });

  it('never returns more than two hands', () => {
    const result = sortIntoSides(answer(['Left', 0.9, 0.1], ['Right', 0.9, 0.5], ['Left', 0.9, 0.9]), false);
    expect(Object.keys(result).sort()).toEqual(['left', 'right']);
  });
});
