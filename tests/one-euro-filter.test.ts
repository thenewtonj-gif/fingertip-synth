// =============================================================================
//  tests/one-euro-filter.test.ts  -  CHECKS FOR THE SMOOTHING FILTER
// =============================================================================
//  HOW TO READ A TEST
//    describe('thing', ...)   groups the checks for one thing
//    it('does X', ...)        one check, named in plain words
//    expect(a).toBe(b)        fails the check unless a equals b
//  Run all tests with:  npm test
// =============================================================================

import { describe, expect, it } from 'vitest';
import { OneEuroFilter } from '../src/signal/one-euro-filter';

/** A repeatable stand-in for random jitter: the same "random" numbers on every run. */
function makeNoise(seed = 1): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296 - 0.5; // between -0.5 and +0.5
  };
}

/** How much a list of numbers wobbles around its own average. */
function spread(values: number[]): number {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
}

describe('OneEuroFilter', () => {
  it('passes the very first value through unchanged', () => {
    const filter = new OneEuroFilter(1.5, 8, 1);
    expect(filter.filter(0.42, 0)).toBe(0.42);
  });

  it('leaves a perfectly still value perfectly still', () => {
    const filter = new OneEuroFilter(1.5, 8, 1);
    for (let i = 0; i < 100; i++) {
      expect(filter.filter(0.3, i / 30)).toBeCloseTo(0.3, 12);
    }
  });

  it('removes most of the jitter from a still, shaky point', () => {
    const filter = new OneEuroFilter(1.0, 0, 1); // beta 0 = plain steadying
    const noise = makeNoise();
    const raw: number[] = [];
    const smooth: number[] = [];
    for (let i = 0; i < 600; i++) {
      const shaky = 0.5 + noise() * 0.01; // a point at 0.5 that shakes by up to half a percent
      raw.push(shaky);
      smooth.push(filter.filter(shaky, i / 60));
    }
    // Ignore the first second while the filter settles.
    expect(spread(smooth.slice(60))).toBeLessThan(spread(raw.slice(60)) * 0.4);
  });

  it('lags less on a fast move when beta is higher', () => {
    const lazy = new OneEuroFilter(1.0, 0, 1);
    const snappy = new OneEuroFilter(1.0, 20, 1);
    let lazyOut = 0;
    let snappyOut = 0;
    let target = 0;
    for (let i = 0; i < 30; i++) {
      target = i * 0.02; // moving steadily: 0.6 of the screen per second at 30 fps
      lazyOut = lazy.filter(target, i / 30);
      snappyOut = snappy.filter(target, i / 30);
    }
    const lazyLag = target - lazyOut;
    const snappyLag = target - snappyOut;
    expect(lazyLag).toBeGreaterThan(0); // the plain filter trails behind
    expect(snappyLag).toBeLessThan(lazyLag * 0.5); // the adaptive one keeps up far better
  });

  it('never overshoots a simple jump from one value to another', () => {
    const filter = new OneEuroFilter(1.5, 8, 1);
    filter.filter(0, 0);
    for (let i = 1; i <= 60; i++) {
      const out = filter.filter(1, i / 60);
      expect(out).toBeGreaterThanOrEqual(0);
      expect(out).toBeLessThanOrEqual(1);
    }
  });

  it('starts fresh after reset()', () => {
    const filter = new OneEuroFilter(1.5, 8, 1);
    filter.filter(0, 0);
    filter.filter(0, 0.033);
    filter.reset();
    // Without the reset this would be dragged toward the old value 0.
    expect(filter.filter(0.9, 0.066)).toBe(0.9);
  });

  it('copes with a timestamp that does not move forward', () => {
    const filter = new OneEuroFilter(1.5, 8, 1);
    filter.filter(0.2, 1.0);
    const out = filter.filter(0.7, 1.0); // same time again: must not divide by zero
    expect(Number.isFinite(out)).toBe(true);
    expect(out).toBe(0.7);
  });
});
