// =============================================================================
//  tests/setup-check.test.ts  -  CHECKS FOR THE SETUP CHECK (v0.8)
// =============================================================================

import { describe, expect, it } from 'vitest';
import type { CheckResult, SetupSample } from '../src/measure/setup-check';
import { SetupCheck, judgeSetup, overallStatus, touchesEdge } from '../src/measure/setup-check';
import { SETTINGS } from '../src/settings/settings';
import type { HandFrame } from '../src/types';
import { CONTROL_DEFAULTS } from '../src/types';
import { fakeRawHand, openHand } from './helpers/fake-hand';

const S = SETTINGS.setupCheck;

/** Samples of a setup: brightness, frames per second, and the hands. */
function samples(count: number, options: { brightness?: number; fps?: number; hands?: 'both' | 'one' | 'none'; size?: number; score?: number; atEdge?: boolean; trackingMs?: number } = {}): SetupSample[] {
  const { brightness = 130, fps = 30, hands = 'both', size = 0.2, score = 0.95, atEdge = false, trackingMs = 12 } = options;
  const hand = { size, score, atEdge };
  return Array.from({ length: count }, () => ({
    brightness,
    dt: 1 / fps,
    trackingMs,
    hands: hands === 'both' ? { left: hand, right: hand } : hands === 'one' ? { right: hand } : {},
  }));
}

const find = (results: CheckResult[], id: CheckResult['id']) => results.find((r) => r.id === id)!;

describe('judging the setup', () => {
  it('calls a well-lit, 30 fps, two-hand setup good', () => {
    const results = judgeSetup(samples(150), S);
    expect(results.map((r) => r.status)).toEqual(['good', 'good', 'good', 'good', 'good', 'good']);
    expect(overallStatus(results)).toBe('good');
  });

  it('needs only the hand a test is about (i1.02)', () => {
    const rightOnly = samples(100).map((x) => ({ ...x, hands: { right: x.hands.right } }));
    expect(find(judgeSetup(rightOnly, S), 'hands').status).toBe('poor');
    expect(find(judgeSetup(rightOnly, S, ['right']), 'hands')).toMatchObject({ status: 'good', label: 'Right hand' });
    expect(find(judgeSetup(rightOnly, S, []), 'hands').status).toBe('good');
  });
  it('flags a dark room, and says to add light in front', () => {
    const dark = find(judgeSetup(samples(100, { brightness: 30 }), S), 'light');
    expect(dark.status).toBe('poor');
    expect(dark.advice).toMatch(/lamp in front/);
    expect(find(judgeSetup(samples(100, { brightness: 60 }), S), 'light').status).toBe('so-so');
    expect(find(judgeSetup(samples(100, { brightness: 240 }), S), 'light').status).toBe('so-so');
  });

  it('judges the frame rate', () => {
    expect(find(judgeSetup(samples(100, { fps: 15 }), S), 'frameRate').status).toBe('poor');
    expect(find(judgeSetup(samples(100, { fps: 24 }), S), 'frameRate').status).toBe('so-so');
    expect(find(judgeSetup(samples(100, { fps: 30 }), S), 'frameRate').value).toBe('30 fps');
  });

  it('notices a missing hand, hands too far or too close, and hands at the edge', () => {
    expect(find(judgeSetup(samples(100, { hands: 'one' }), S), 'hands').status).toBe('poor');
    expect(find(judgeSetup(samples(100, { size: 0.08 }), S), 'distance').advice).toMatch(/closer/);
    expect(find(judgeSetup(samples(100, { size: 0.4 }), S), 'distance').advice).toMatch(/back/);
    expect(find(judgeSetup(samples(100, { atEdge: true }), S), 'inFrame').status).toBe('so-so');
    expect(overallStatus(judgeSetup(samples(100, { hands: 'none' }), S))).toBe('poor');
  });

  it('notices unsure or slow tracking', () => {
    expect(find(judgeSetup(samples(100, { score: 0.6 }), S), 'tracking').status).toBe('so-so');
    expect(find(judgeSetup(samples(100, { trackingMs: 50 }), S), 'tracking').advice).toMatch(/slow/);
  });

  it('knows when points touch the picture edge', () => {
    expect(touchesEdge([{ x: 0.5, y: 0.5 }], 0.02)).toBe(false);
    expect(touchesEdge([{ x: 0.5, y: 0.995 }], 0.02)).toBe(true);
  });
});

describe('the setup check over time', () => {
  it('collects frames for its length, then judges once and offers a summary', () => {
    const check = new SetupCheck({ ...S, seconds: 1 });
    expect(check.summary()).toBeNull();
    check.start(1000);
    let finished = 0;
    for (let i = 0; i <= 40; i++) {
      const timeMs = 1000 + (i * 1000) / 30;
      const frame: HandFrame = {
        clock: { index: i, timeMs, dt: 1 / 30, timeSource: 'capture', arrivalMs: timeMs, cameraFrame: i },
        image: { width: 1280, height: 720, aspect: 16 / 9 },
        raw: { left: fakeRawHand('left', openHand({ wristX: 0.7 })), right: fakeRawHand('right', openHand({ wristX: 0.3 })) },
        hands: {},
        features: {},
        controls: { ...CONTROL_DEFAULTS },
        voices: [],
      };
      if (check.update(frame, 140, 10)) finished += 1;
      if (i === 5) expect(check.view(timeMs)?.phase).toBe('task');
    }
    expect(finished).toBe(1);
    expect(check.isRunning).toBe(false);
    expect(check.results).toHaveLength(6);
    expect(check.summary()).toMatchObject({ overall: expect.any(String) });
    expect(check.view(1000 + 40000 / 30)?.phase).toBe('done');
  });
});
