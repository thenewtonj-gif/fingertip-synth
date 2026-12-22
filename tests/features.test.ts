// =============================================================================
//  tests/features.test.ts  -  CHECKS FOR THE GESTURE MEASUREMENTS
// =============================================================================
//  These tests draw made-up hands (see helpers/fake-hand.ts), run them through
//  the real features module and check that the numbers mean what the
//  comments in types.ts promise.
// =============================================================================

import { describe, expect, it } from 'vitest';
import { FeatureExtractor } from '../src/features/features';
import { SETTINGS } from '../src/settings/settings';
import { FINGER_NAMES, PINCH_FINGERS } from '../src/types';
import { TEST_ASPECT, fakePlayHand, fingersUp, fist, measure, measureOne, openHand, pinching } from './helpers/fake-hand';

describe('finger extension', () => {
  it('reads an open hand as five straight fingers', () => {
    const hand = measureOne(openHand());
    for (const finger of FINGER_NAMES) expect(hand.fingers[finger].extension).toBe(1);
    expect(hand.openness).toBe(1);
  });

  it('reads a fist as five curled fingers', () => {
    const hand = measureOne(fist());
    for (const finger of FINGER_NAMES) expect(hand.fingers[finger].extension).toBe(0);
    expect(hand.openness).toBe(0);
  });

  it('tells a pointing hand from a victory sign', () => {
    const pointing = measureOne(fingersUp(['index']));
    expect(PINCH_FINGERS.map((f) => pointing.fingers[f].extension)).toEqual([1, 0, 0, 0]);
    expect(pointing.fingers.thumb.extension).toBe(0);

    const victory = measureOne(fingersUp(['index', 'middle']));
    expect(PINCH_FINGERS.map((f) => victory.fingers[f].extension)).toEqual([1, 1, 0, 0]);
    expect(victory.openness).toBe(0.5);
  });

  it('rises steadily as a finger uncurls', () => {
    let previous = -1;
    for (const curl of [1, 0.8, 0.6, 0.4, 0.2, 0]) {
      const value = measureOne({ curl: { index: curl } }).fingers.index.extension;
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
    expect(previous).toBe(1);
  });

  it('follows the thumb in and out', () => {
    expect(measureOne({ thumbOut: true }).fingers.thumb.extension).toBe(1);
    expect(measureOne({ thumbOut: false }).fingers.thumb.extension).toBe(0);
  });
});

describe('shape measurements do not depend on where or how big the hand is', () => {
  const reference = measureOne(fingersUp(['index', 'middle'], { wristX: 0.5, wristY: 0.8, size: 0.2 }));

  it('gives the same shape numbers for a hand that is nearer, farther or elsewhere', () => {
    const variants = [
      { wristX: 0.2, wristY: 0.5, size: 0.2 },
      { wristX: 0.7, wristY: 0.9, size: 0.35 }, // closer to the camera
      { wristX: 0.4, wristY: 0.6, size: 0.1 }, //  farther away
    ];
    for (const place of variants) {
      const hand = measureOne(fingersUp(['index', 'middle'], place));
      expect(hand.openness).toBeCloseTo(reference.openness, 9);
      expect(hand.spread).toBeCloseTo(reference.spread, 9);
      expect(hand.tilt).toBeCloseTo(reference.tilt, 9);
      for (const finger of FINGER_NAMES) {
        expect(hand.fingers[finger].extension).toBeCloseTo(reference.fingers[finger].extension, 9);
      }
    }
  });

  it('reports the size itself in screen heights', () => {
    expect(measureOne({ size: 0.2 }).size).toBeCloseTo(0.2, 9);
    expect(measureOne({ size: 0.35 }).size).toBeCloseTo(0.35, 9);
  });

  it('gives the same shape numbers for a leaning hand', () => {
    const leaning = measureOne(fingersUp(['index', 'middle'], { tiltDegrees: 40 }));
    expect(leaning.openness).toBeCloseTo(reference.openness, 9);
    expect(leaning.spread).toBeCloseTo(reference.spread, 9);
  });
});

describe('pinch', () => {
  it('is zero for an open hand', () => {
    const hand = measureOne(openHand());
    for (const finger of PINCH_FINGERS) expect(hand.pinch[finger]).toBe(0);
  });

  it('is one for the finger that touches the thumb, and zero for the others', () => {
    for (const finger of PINCH_FINGERS) {
      const hand = measureOne(pinching(finger));
      expect(hand.pinch[finger]).toBe(1);
      for (const other of PINCH_FINGERS) {
        if (other !== finger) expect(hand.pinch[other]).toBe(0);
      }
    }
  });

  it('does not flicker between two fingers that are equally near the thumb', () => {
    const extractor = new FeatureExtractor(SETTINGS.features);
    const dt = 1 / 30;
    // Start with a clear thumb-to-middle pinch ...
    extractor.update({ right: fakePlayHand('right', pinching('middle')) }, dt, TEST_ASPECT);
    // ... then slide the thumb to sit a hair CLOSER to the index tip than to the middle tip.
    const hand = fakePlayHand('right', { curl: { index: 0.3, middle: 0.3 } });
    const indexTip = hand.landmarks[8];
    const middleTip = hand.landmarks[12];
    hand.landmarks[4] = {
      x: indexTip.x * 0.52 + middleTip.x * 0.48,
      y: indexTip.y * 0.52 + middleTip.y * 0.48,
      z: 0,
    };
    const result = extractor.update({ right: hand }, dt, TEST_ASPECT).right!;
    // The middle finger keeps the pinch, because it had it a moment ago.
    expect(result.pinch.middle).toBeGreaterThan(0);
    expect(result.pinch.index).toBe(0);
  });

  it('fades as the tips move apart', () => {
    const touching = measureOne(pinching('index', { pinchGap: 0 })).pinch.index;
    const near = measureOne(pinching('index', { pinchGap: 0.3 })).pinch.index;
    const far = measureOne(pinching('index', { pinchGap: 0.6 })).pinch.index;
    expect(touching).toBe(1);
    expect(near).toBeGreaterThan(0);
    expect(near).toBeLessThan(1);
    expect(far).toBe(0);
  });

  it('never mistakes a fist for a pinch', () => {
    const hand = measureOne(fist());
    // In a fist the thumb really is close to the fingertips ...
    expect(hand.tipGaps[0][1]).toBeLessThan(0.5);
    // ... but with the other fingers curled it does not count as a pinch.
    for (const finger of PINCH_FINGERS) expect(hand.pinch[finger]).toBe(0);
  });
});

describe('whole-hand measurements', () => {
  it('measures spread: fanned fingers score higher than closed ones', () => {
    const closed = measureOne({ fan: 0 }).spread;
    const relaxed = measureOne({ fan: 1 }).spread;
    const wide = measureOne({ fan: 2.5 }).spread;
    expect(closed).toBeLessThan(relaxed);
    expect(relaxed).toBeLessThan(wide);
  });

  it('measures tilt: 0 upright, positive leaning right, negative leaning left', () => {
    expect(measureOne({ tiltDegrees: 0 }).tilt).toBeCloseTo(0, 9);
    expect(measureOne({ tiltDegrees: 45 }).tilt).toBeCloseTo(0.5, 9);
    expect(measureOne({ tiltDegrees: -45 }).tilt).toBeCloseTo(-0.5, 9);
    expect(measureOne({ tiltDegrees: 90 }).tilt).toBeCloseTo(1, 9);
  });

  it('reports the palm position in screen fractions', () => {
    const a = measureOne({ wristX: 0.3, wristY: 0.7 });
    const b = measureOne({ wristX: 0.5, wristY: 0.6 });
    expect(b.x - a.x).toBeCloseTo(0.2, 9);
    expect(b.y - a.y).toBeCloseTo(-0.1, 9);
    expect(a.y).toBeLessThan(0.7); // the palm centre is above the wrist
  });

  it('lists the gap between every pair of fingertips, in hand sizes', () => {
    const hand = measureOne(openHand());
    expect(hand.tipGaps.length).toBe(5);
    for (let a = 0; a < 5; a++) {
      expect(hand.tipGaps[a][a]).toBe(0); // a tip is no distance from itself
      for (let b = 0; b < 5; b++) expect(hand.tipGaps[a][b]).toBeCloseTo(hand.tipGaps[b][a], 12);
    }
    const sameHandCloser = measureOne(openHand({ size: 0.4 }));
    expect(sameHandCloser.tipGaps[1][2]).toBeCloseTo(hand.tipGaps[1][2], 9); // independent of distance
  });

  it('measures each hand separately and skips a missing one', () => {
    const both = measure({ left: openHand({ wristX: 0.25 }), right: fist({ wristX: 0.75 }) });
    expect(both.left?.openness).toBe(1);
    expect(both.right?.openness).toBe(0);
    const one = measure({ right: openHand() });
    expect(one.left).toBeUndefined();
  });
});

describe('motion', () => {
  const dt = 1 / 30;

  /** A features module with speed smoothing switched off, so speeds are exact. */
  function exactExtractor(): FeatureExtractor {
    return new FeatureExtractor({ ...SETTINGS.features, motionSmoothing: 0 });
  }

  it('reports zero speed on the first frame a hand appears', () => {
    const extractor = exactExtractor();
    const first = extractor.update({ right: fakePlayHand('right', openHand()) }, dt, TEST_ASPECT).right!;
    expect(first.speed).toBe(0);
    expect(first.fingers.index.speed).toBe(0);
  });

  it('measures speed in screen heights per second', () => {
    const extractor = exactExtractor();
    extractor.update({ right: fakePlayHand('right', openHand({ wristY: 0.8 })) }, dt, TEST_ASPECT);
    // Move the whole hand UP by 2% of the screen height in one frame.
    const moved = extractor.update({ right: fakePlayHand('right', openHand({ wristY: 0.78 })) }, dt, TEST_ASPECT).right!;
    expect(moved.vy).toBeCloseTo(-0.02 / dt, 6); // upward is negative
    expect(moved.vx).toBeCloseTo(0, 6);
    expect(moved.speed).toBeCloseTo(0.6, 6); // 0.02 x 30 frames = 0.6 screen heights per second
    expect(moved.fingers.index.speed).toBeCloseTo(0.6, 6);
  });

  it('measures sideways speed in the same unit as up-and-down speed', () => {
    const extractor = exactExtractor();
    extractor.update({ right: fakePlayHand('right', openHand({ wristX: 0.5 })) }, dt, TEST_ASPECT);
    // 2% of the screen WIDTH is a longer distance than 2% of its height.
    const moved = extractor.update({ right: fakePlayHand('right', openHand({ wristX: 0.52 })) }, dt, TEST_ASPECT).right!;
    expect(moved.vx).toBeCloseTo((0.02 * TEST_ASPECT) / dt, 6);
    expect(moved.vy).toBeCloseTo(0, 6);
  });

  it('measures how fast a finger opens', () => {
    const extractor = exactExtractor();
    extractor.update({ right: fakePlayHand('right', fingersUp([])) }, dt, TEST_ASPECT);
    const opened = extractor.update({ right: fakePlayHand('right', fingersUp(['index'])) }, dt, TEST_ASPECT).right!;
    expect(opened.fingers.index.extensionRate).toBeCloseTo(1 / dt, 6); // from 0 to 1 in one frame
    expect(opened.fingers.middle.extensionRate).toBeCloseTo(0, 6);
  });

  it('starts speeds from zero again after a long gap or a lost hand', () => {
    const extractor = exactExtractor();
    extractor.update({ right: fakePlayHand('right', openHand({ wristY: 0.8 })) }, dt, TEST_ASPECT);
    // A gap longer than maxGapSeconds: the jump is not turned into a speed.
    const afterGap = extractor.update({ right: fakePlayHand('right', openHand({ wristY: 0.5 })) }, 1.0, TEST_ASPECT).right!;
    expect(afterGap.speed).toBe(0);

    // The hand disappears for a frame and comes back somewhere else.
    extractor.update({}, dt, TEST_ASPECT);
    const back = extractor.update({ right: fakePlayHand('right', openHand({ wristY: 0.2 })) }, dt, TEST_ASPECT).right!;
    expect(back.speed).toBe(0);
  });
});
