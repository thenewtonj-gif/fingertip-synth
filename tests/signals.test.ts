// =============================================================================
//  tests/signals.test.ts  -  CHECKS FOR THE GESTURE NAMES
// =============================================================================

import { describe, expect, it } from 'vitest';
import { listSignals, readSignal, resolveHand } from '../src/features/signals';
import { fist, measure, openHand, pinching } from './helpers/fake-hand';

describe('hand roles', () => {
  it("turns 'play' and 'control' into real sides", () => {
    expect(resolveHand('play', 'right')).toBe('right');
    expect(resolveHand('control', 'right')).toBe('left');
    expect(resolveHand('play', 'left')).toBe('left');
    expect(resolveHand('control', 'left')).toBe('right');
  });

  it("leaves 'left' and 'right' alone", () => {
    expect(resolveHand('left', 'right')).toBe('left');
    expect(resolveHand('right', 'left')).toBe('right');
  });
});

describe('readSignal', () => {
  const features = measure({
    left: fist({ wristX: 0.25, wristY: 0.6 }),
    right: pinching('index', { wristX: 0.75, wristY: 0.9 }),
  });

  it('reads whole-hand numbers', () => {
    expect(readSignal('left.openness', features, 'right')).toBe(0);
    expect(readSignal('right.openness', features, 'right')).toBeGreaterThan(0.5);
    expect(readSignal('left.y', features, 'right')).toBe(features.left!.y);
    expect(readSignal('right.size', features, 'right')).toBeCloseTo(0.2, 9);
  });

  it('reads finger numbers', () => {
    expect(readSignal('right.middle.extension', features, 'right')).toBe(1);
    expect(readSignal('left.middle.extension', features, 'right')).toBe(0);
    expect(readSignal('right.index.x', features, 'right')).toBe(features.right!.fingers.index.x);
  });

  it('reads pinches', () => {
    expect(readSignal('right.pinch.index', features, 'right')).toBe(1);
    expect(readSignal('left.pinch.index', features, 'right')).toBe(0);
  });

  it('follows the roles when the playing hand changes', () => {
    expect(readSignal('control.openness', features, 'right')).toBe(0); //            control = left = the fist
    expect(readSignal('control.openness', features, 'left')).toBeGreaterThan(0.5); // control = right
    expect(readSignal('play.pinch.index', features, 'right')).toBe(1);
  });

  it("answers 'present' with 1 or 0, and everything else with undefined for a missing hand", () => {
    const onlyRight = measure({ right: openHand() });
    expect(readSignal('right.present', onlyRight, 'right')).toBe(1);
    expect(readSignal('left.present', onlyRight, 'right')).toBe(0);
    expect(readSignal('left.y', onlyRight, 'right')).toBeUndefined();
    expect(readSignal('control.pinch.ring', onlyRight, 'right')).toBeUndefined();
    expect(readSignal('left.index.speed', onlyRight, 'right')).toBeUndefined();
  });
});

describe('listSignals', () => {
  it('lists every name once: 8 hand numbers, 5 x 6 finger numbers and 4 pinches', () => {
    const names = listSignals('play');
    expect(names.length).toBe(9 + 5 * 6 + 4); // 9 hand signals since v0.3 (thumbAngle)
    expect(new Set(names).size).toBe(names.length);
  });

  it('only lists names that readSignal can answer', () => {
    const features = measure({ left: openHand({ wristX: 0.25 }), right: openHand({ wristX: 0.75 }) });
    for (const hand of ['left', 'right', 'play', 'control'] as const) {
      for (const name of listSignals(hand)) {
        const value = readSignal(name, features, 'right');
        expect(typeof value, name).toBe('number');
        expect(Number.isFinite(value), name).toBe(true);
      }
    }
  });
});
