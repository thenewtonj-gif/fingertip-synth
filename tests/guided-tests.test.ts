// =============================================================================
//  tests/guided-tests.test.ts  -  CHECKS FOR THE v0.9 TESTS
// =============================================================================
//  Tap finding, the tapping test, the rhythm test (with a pretend clock and
//  metronome), the finger independence test and the tremor recording timer.
//  The hands are built point by point, so the true answers are known.
// =============================================================================

import type { GuidedTest } from '../src/measure/guided-test';
import { describe, expect, it } from 'vitest';
import { CLOSE_BELOW, TapDetector, tapGap } from '../src/measure/taps';
import { TAPPING_PROTOCOL, TappingTest, describeTaps } from '../src/measure/tapping-test';
import { RhythmTest } from '../src/measure/rhythm-test';
import { INDEPENDENCE_PROTOCOL, IndependenceTest, independenceScore, movementRange, percentile } from '../src/measure/independence-test';
import { TremorSession } from '../src/measure/tremor-session';
import { fingerTotalFlexion, measureHandAngles, palmSide } from '../src/measure/hand-angles';
import type { LongFinger } from '../src/measure/hand-angles';
import type { HandFrame, Point3, RawHand, Side } from '../src/types';
import { CONTROL_DEFAULTS } from '../src/types';

// ----- Made-up hands -------------------------------------------------------------

const P = (x: number, y: number, z: number): Point3 => ({ x, y, z });

const ASPECT = 16 / 9;
/** World points as seen in the picture: x and y as fractions of its width and height. */
const inPicture = (world: Point3[]) => world.map((p) => P(0.5 + (p.x * 3) / ASPECT, 0.7 + p.y * 3, p.z));

/**
 * A hand whose thumb and index tips are `gap` palm lengths apart in the picture
 * (palm = 0.09 m). In depth they are always 0.35 palm lengths apart, as in the
 * first real rhythm recording, where the 3D tips never met.
 */
function tappingHand(side: Side, gap: number): RawHand {
  const world: Point3[] = Array.from({ length: 21 }, () => P(0, 0, 0));
  world[9] = P(0, -0.09, 0); //          middle knuckle, 9 cm above the wrist
  world[8] = P(0.02, -0.15, 0); //       index tip
  world[4] = P(0.02 + gap * 0.09, -0.15, -0.35 * 0.09); // thumb tip, `gap` palm lengths away
  return { side, score: 0.95, relabeled: false, landmarks: inPicture(world), worldLandmarks: world };
}

const FINGER_X: Record<LongFinger, number> = { index: 0.03, middle: 0.01, ring: -0.01, pinky: -0.03 };
const FINGER_BASE: Record<LongFinger, number> = { index: 5, middle: 9, ring: 13, pinky: 17 };
const BONES = [0.045, 0.025, 0.02];

/** A right hand, palm flat, with each long finger bent by `bend` degrees at each of its three joints. */
function bentHand(bend: Partial<Record<LongFinger, number>>, side: Side = 'right'): RawHand {
  const w: Point3[] = Array.from({ length: 21 }, () => P(0, 0, 0));
  for (const f of Object.keys(FINGER_X) as LongFinger[]) w[FINGER_BASE[f]] = P(FINGER_X[f], -0.09, 0);
  w[1] = P(0.025, -0.02, 0);
  w[2] = P(0.045, -0.04, 0);
  w[3] = P(0.06, -0.06, 0);
  w[4] = P(0.07, -0.075, 0);
  const palmar = palmSide(w, side); // the direction fingers curl towards
  for (const f of Object.keys(FINGER_X) as LongFinger[]) {
    const step = ((bend[f] ?? 0) * Math.PI) / 180;
    let p = w[FINGER_BASE[f]];
    let angle = 0;
    for (let j = 0; j < 3; j++) {
      angle += step;
      // Up the finger (-y) turned towards the palm side by `angle`.
      const dir = P(0, -Math.cos(angle), 0);
      const next = P(p.x + palmar.x * Math.sin(angle) * BONES[j], p.y + dir.y * BONES[j], p.z + palmar.z * Math.sin(angle) * BONES[j]);
      w[FINGER_BASE[f] + j + 1] = next;
      p = next;
    }
  }
  return { side, score: 0.95, relabeled: false, landmarks: w, worldLandmarks: w };
}

function frameAt(timeMs: number, raw: HandFrame['raw'], arrivalMs = timeMs): HandFrame {
  return {
    clock: { index: 0, timeMs, dt: 1 / 30, timeSource: 'capture', arrivalMs, cameraFrame: null },
    image: { width: 1280, height: 720, aspect: 16 / 9 },
    raw,
    hands: {},
    features: {},
    controls: { ...CONTROL_DEFAULTS },
    voices: [],
  };
}

/** Thumb-index gap of a tapper: opens to `size` and closes `rate` times a second. */
const tapWave = (tMs: number, rate: number, size: number) => 0.12 + (size - 0.12) * (0.5 - 0.5 * Math.cos(2 * Math.PI * rate * (tMs / 1000)));

// ----- Taps ------------------------------------------------------------------------

describe('tap finding', () => {
  it('measures the gap in palm lengths, in the picture', () => {
    expect(tapGap(tappingHand('right', 0.5), ASPECT)).toBeCloseTo(0.5, 6);
    // The same gap up and down as sideways, although the picture is wider than tall.
    const hand = tappingHand('right', 0);
    hand.landmarks[4] = { ...hand.landmarks[8], y: hand.landmarks[8].y - 0.5 * 0.09 * 3 };
    expect(tapGap(hand, ASPECT)).toBeCloseTo(0.5, 6);
  });

  it('sees touching fingertips as touching, even when the tracker keeps them apart in depth', () => {
    // v0.9.0 measured in 3D: this gap was above the closing line, so no tap ever counted.
    expect(tapGap(tappingHand('right', 0.12), ASPECT)).toBeLessThan(CLOSE_BELOW);
  });

  it('counts each close after an opening, with its size and interval', () => {
    const detector = new TapDetector();
    for (let t = 0; t <= 5000; t += 1000 / 60) detector.update(t, tapWave(t, 4, 0.8));
    // 4 taps a second for 5 s; the first close (t = 0) is not a tap because nothing opened before it.
    expect(detector.taps.length).toBeGreaterThanOrEqual(19);
    expect(detector.taps.length).toBeLessThanOrEqual(20);
    const n = describeTaps(detector.taps, 5, 90);
    expect(n.tapsPerSecond!).toBeCloseTo(4, 1);
    expect(n.meanAmplitude!).toBeCloseTo(0.8, 1);
    expect(Math.abs(n.meanAmplitudeMm! - 72)).toBeLessThan(1.5);
    expect(n.intervalCv!).toBeLessThan(0.05);
  });

  it('ignores jitter around one threshold', () => {
    const detector = new TapDetector();
    for (let i = 0; i < 300; i++) detector.update(i * 33, 0.25 + (i % 2 ? 0.03 : -0.03));
    expect(detector.taps.length).toBe(0);
  });

  it('sees shrinking taps as a negative size change', () => {
    const detector = new TapDetector();
    for (let t = 0; t <= 10000; t += 1000 / 60) detector.update(t, tapWave(t, 3, 0.9 - 0.04 * (t / 1000)));
    const n = describeTaps(detector.taps, 10, null);
    expect(n.amplitudeChangePct!).toBeLessThan(-25);
  });
});

/** Press Start whenever a test waits for it, then feed the frame. */
function play(test: GuidedTest, frame: HandFrame): boolean {
  if (test.view(frame.clock.timeMs)?.waitingFor === 'start') test.ready?.(frame.clock.timeMs);
  return test.update(frame);
}

// ----- The tapping test --------------------------------------------------------

describe('tapping test', () => {
  it('times each hand, counts taps per hand, and fires events', () => {
    const tasks: string[] = [];
    const tapEvents: Side[] = [];
    const test = new TappingTest(({ phase, task }) => tasks.push(`${phase} ${task}`), ({ side }) => tapEvents.push(side));
    test.start(0);
    let finished = false;
    const total = TAPPING_PROTOCOL.tasks.reduce((s, t) => s + t.seconds + TAPPING_PROTOCOL.settleSeconds, 0) * 1000;
    for (let t = 0; t < total + 1000; t += 1000 / 30) {
      // Right hand taps 5 per second, left hand 3 per second, both always visible.
      finished ||= play(test, frameAt(t, { right: tappingHand('right', tapWave(t, 5, 0.7)), left: tappingHand('left', tapWave(t, 3, 0.5)) }));
    }
    expect(finished).toBe(true);
    expect(tasks).toEqual(['start tap-right', 'end tap-right', 'start tap-left', 'end tap-left']);
    const live = (test.summary() as { live: Record<string, { taps: number; tapsPerSecond: number; meanAmplitude: number }> }).live;
    expect(live['tap-right'].tapsPerSecond).toBeCloseTo(5, 0);
    expect(live['tap-left'].tapsPerSecond).toBeCloseTo(3, 0);
    expect(live['tap-right'].meanAmplitude).toBeCloseTo(0.7, 1);
    // Only the hand of the running task is watched.
    expect(tapEvents.filter((s) => s === 'right').length).toBe(live['tap-right'].taps);
    expect(tapEvents.filter((s) => s === 'left').length).toBe(live['tap-left'].taps);
    expect(live['tap-right'].taps).toBeGreaterThan(70);
  });
});

// ----- The rhythm test ----------------------------------------------------------

describe('rhythm test', () => {
  function run(readyAtMs: number, bpm = 120) {
    let now = 0;
    const clicks: number[] = [];
    const beats: number[] = [];
    const tasks: string[] = [];
    const test = new RhythmTest(
      ({ phase, task }) => tasks.push(`${phase} ${task}`),
      { scheduleClick: (t) => clicks.push(t), markBeat: (t) => beats.push(t) },
      () => {},
      () => now,
    );
    test.setTempo(bpm);
    test.start(0);
    let finishedAt: number | null = null;
    let flashes = 0;
    for (now = 0; now < 60000 && finishedAt === null; now += 1000 / 30) {
      // The player taps 2 per second (120 BPM) throughout.
      if (play(test, frameAt(now, { right: tappingHand('right', tapWave(now, 2, 0.6)) }))) finishedAt = now;
      if (Math.abs(now - readyAtMs) < 17) test.ready(now);
      if (test.view(now)?.flash) flashes += 1;
    }
    return { test, clicks, beats, tasks, finishedAt, flashes };
  }

  it('plays the metronome until Ready, then lets the player continue alone', () => {
    const { test, clicks, beats, tasks, finishedAt, flashes } = run(1000 + 12000);
    expect(tasks).toEqual(['start sync', 'end sync', 'start continue', 'end continue']);
    expect(clicks).toEqual(beats);
    // Beats every 500 ms, the first 600 ms after the sync task started (1 s after Start).
    expect(beats[0]).toBeCloseTo(1600, -2);
    for (let i = 1; i < beats.length; i++) expect(beats[i] - beats[i - 1]).toBeCloseTo(500, 6);
    // No beats booked after Ready (plus the short booking-ahead window).
    expect(beats[beats.length - 1]).toBeLessThan(13000 + 300);
    expect(finishedAt! / 1000).toBeCloseTo(13 + 12, 0);
    expect(flashes).toBeGreaterThan(10);

    const s = test.summary() as { tempoBpm: number; live: { continueTempoBpm: number; continueTaps: number; syncTaps: number } };
    expect(s.tempoBpm).toBe(120);
    expect(s.live.continueTempoBpm).toBeCloseTo(120, 0);
    expect(s.live.continueTaps).toBeGreaterThanOrEqual(22);
  });

  it('ignores Ready before the minimum time, and stops by itself at the maximum', () => {
    const early = run(1000 + 3000);
    // Ready too early: the sync task runs to its 40 s limit.
    expect(early.finishedAt! / 1000).toBeCloseTo(1 + 40 + 12, 0);
  });
});

// ----- Finger independence ------------------------------------------------------

describe('finger independence', () => {
  it('builds hands whose bends the angle code reads back', () => {
    const angles = measureHandAngles(bentHand({ index: 30, ring: 10 }).worldLandmarks, 'right');
    expect(fingerTotalFlexion(angles, 'index')).toBeCloseTo(90, 0);
    expect(fingerTotalFlexion(angles, 'ring')).toBeCloseTo(30, 0);
    expect(fingerTotalFlexion(angles, 'middle')).toBeCloseTo(0, 0);
  });

  it('computes percentiles, ranges and the score', () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(movementRange([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100])).toBeCloseTo(90, 6);
    expect(independenceScore({ index: 100, middle: 20, ring: 10, pinky: 0 }, 'index')).toBeCloseTo(0.9, 6);
    expect(independenceScore({ index: 5, middle: 20, ring: 10, pinky: 0 }, 'index')).toBeNull();
  });

  it('scores a hand where neighbours move along', () => {
    const test = new IndependenceTest(() => {});
    test.start(0);
    const total = INDEPENDENCE_PROTOCOL.tasks.reduce((s, t) => s + t.seconds + INDEPENDENCE_PROTOCOL.settleSeconds, 0) * 1000;
    for (let t = 0; t < total + 500; t += 1000 / 30) {
      const cycle = 0.5 - 0.5 * Math.cos(2 * Math.PI * 1 * (t / 1000)); // 0..1, once a second
      const task = (test.view(t)?.title ?? '').toLowerCase();
      const bend: Partial<Record<LongFinger, number>> = {};
      // The moved finger bends 30° per joint (90° in all); the ring finger drags
      // its neighbours along by a third; others drag the ring by a quarter.
      for (const f of ['index', 'middle', 'ring', 'pinky'] as LongFinger[]) {
        if (task.includes(`only your ${f}`)) {
          bend[f] = 30 * cycle;
          if (f === 'ring') {
            bend.middle = 10 * cycle;
            bend.pinky = 10 * cycle;
          } else bend.ring = 7.5 * cycle;
        }
      }
      play(test, frameAt(t, { right: bentHand(bend), left: bentHand(bend, 'left') }));
    }
    const live = (test.summary() as { live: Record<string, Record<string, { independence: number }>> }).live;
    // index: others 22.5°, 0, 0 -> mean 7.5 of 90 -> 0.917
    expect(live['move-index'].right.independence).toBeCloseTo(1 - 7.5 / 90, 1);
    // ring: others 30, 30, 0 -> mean 20 of 90 -> 0.78
    expect(live['move-ring'].right.independence).toBeCloseTo(1 - 20 / 90, 1);
    expect(live['move-ring'].left.independence).toBeCloseTo(1 - 20 / 90, 1);
  });
});

// ----- Tremor recording timer -----------------------------------------------------

describe('tremor recording', () => {
  it('ends after the chosen minutes and keeps the music on', () => {
    const session = new TremorSession();
    session.setMinutes(1);
    expect(session.silencesMusic).toBe(false);
    session.start(500);
    let endedAt: number | null = null;
    for (let t = 500; t < 70000 && endedAt === null; t += 33) {
      if (session.update(frameAt(t, t < 30500 ? { right: tappingHand('right', 0.5) } : {}))) endedAt = t;
    }
    expect((endedAt! - 500) / 1000).toBeCloseTo(60, 0);
    const s = session.summary() as { completed: boolean; handSeenFraction: { right: number; left: number } };
    expect(s.completed).toBe(true);
    expect(s.handSeenFraction.right).toBeCloseTo(0.5, 1);
    expect(s.handSeenFraction.left).toBe(0);
    expect(session.view(endedAt! + 100)?.compact).toBe(true);
  });
});
