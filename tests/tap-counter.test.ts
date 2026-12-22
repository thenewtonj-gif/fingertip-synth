// =============================================================================
//  tests/tap-counter.test.ts  -  CHECKS FOR THE EXAMPLE ADD-ON
// =============================================================================
//  Also a model for testing your own add-ons: build frames out of made-up
//  hands, feed them to the add-on, and look at what it reports.
// =============================================================================

import { describe, expect, it } from 'vitest';
import { createTapCounter } from '../src/addons/tap-counter';
import type { HandFrame } from '../src/types';
import { CONTROL_DEFAULTS } from '../src/types';
import type { FakeHandOptions } from './helpers/fake-hand';
import { fist, measure, openHand, pinching } from './helpers/fake-hand';

/** A finished frame at a given time, containing only what the add-on reads. */
function frameAt(timeMs: number, hands: { left?: FakeHandOptions; right?: FakeHandOptions }): HandFrame {
  return {
    clock: { index: 0, timeMs, dt: 1 / 30, timeSource: 'capture', arrivalMs: timeMs, cameraFrame: null },
    image: { width: 1280, height: 720, aspect: 16 / 9 },
    raw: {},
    hands: {},
    features: measure(hands),
    controls: { ...CONTROL_DEFAULTS },
    voices: [],
  };
}

type Summary = Record<'left' | 'right', { taps: number; tapsPerSecond: number | null }>;

describe('tap counter add-on', () => {
  it('counts one tap each time thumb and index come together', () => {
    const counter = createTapCounter();
    let time = 0;
    for (let tap = 0; tap < 5; tap++) {
      // Each tap: three frames apart, three frames together.
      for (let i = 0; i < 3; i++) counter.onFrame?.(frameAt((time += 33), { right: openHand() }));
      for (let i = 0; i < 3; i++) counter.onFrame?.(frameAt((time += 33), { right: pinching('index') }));
    }
    const summary = counter.summary?.() as Summary;
    expect(summary.right.taps).toBe(5);
    expect(summary.left.taps).toBe(0);
  });

  it('works out the tapping rate', () => {
    const counter = createTapCounter();
    // One tap every 250 ms = 4 taps per second.
    for (let tap = 0; tap < 8; tap++) {
      const start = tap * 250;
      counter.onFrame?.(frameAt(start, { left: pinching('index') }));
      counter.onFrame?.(frameAt(start + 125, { left: openHand() }));
    }
    const summary = counter.summary?.() as Summary;
    expect(summary.left.taps).toBe(8);
    expect(summary.left.tapsPerSecond).toBeCloseTo(4, 6);
    expect(counter.report?.().join('\n')).toContain('taps left: 8  (4.0 per second)');
  });

  it('does not count a hand that simply stays pinched', () => {
    const counter = createTapCounter();
    for (let i = 0; i < 30; i++) counter.onFrame?.(frameAt(i * 33, { right: pinching('index') }));
    expect((counter.summary?.() as Summary).right.taps).toBe(1);
  });

  it('does not count making a fist as a tap', () => {
    const counter = createTapCounter();
    for (let i = 0; i < 5; i++) {
      counter.onFrame?.(frameAt(i * 200, { right: openHand() }));
      counter.onFrame?.(frameAt(i * 200 + 100, { right: fist() }));
    }
    expect((counter.summary?.() as Summary).right.taps).toBe(0);
  });

  it('does not count a pinch with another finger', () => {
    const counter = createTapCounter();
    counter.onFrame?.(frameAt(0, { right: openHand() }));
    counter.onFrame?.(frameAt(100, { right: pinching('ring') }));
    expect((counter.summary?.() as Summary).right.taps).toBe(0);
  });

  it('starts from zero again on reset()', () => {
    const counter = createTapCounter();
    counter.onFrame?.(frameAt(0, { right: pinching('index') }));
    counter.reset?.();
    expect((counter.summary?.() as Summary).right.taps).toBe(0);
  });
});
