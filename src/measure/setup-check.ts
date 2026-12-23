// =============================================================================
//  measure/setup-check.ts  -  THE SETUP CHECK (CALIBRATION)
// =============================================================================
//  New in v0.8.
//
//  WHAT IT DOES
//    A 5-second check that the room and the camera are good enough to play
//    and to measure. It runs once by itself after Start, and again whenever
//    you press "Check setup" (or the C key). Hold both hands up, palms to the
//    camera, while it runs. It checks:
//
//      light         is the picture bright enough (and not blown out)?
//      frame rate    how many pictures per second really arrive?
//      both hands    are both hands found, most of the time?
//      distance      are the hands a good size: not too far, not too close?
//      in frame      do the hands stay inside the picture, away from the edges?
//      tracking      how sure is the tracker, and does it keep up?
//
//    Each check comes out good, so-so or poor, with a sentence on what to do
//    ("Too dark: add a lamp in front of you, not behind"). The results stay
//    listed in the panel, and every recording saves the latest check in its
//    info file (`setupCheck`), so an analysis can tell a poorly lit session
//    from a real change in the hands.
//
//  WHY IT MATTERS
//    The tracker loses fingers in dim light, and a low frame rate hides fast
//    movements such as tremor. A measurement is only as good as its setup.
//
//  The judging (judgeSetup) is a plain function, checked in
//  tests/setup-check.test.ts. The numbers it judges by are in
//  settings/settings.ts, "setupCheck".
// =============================================================================

import type { HandFrame, Side } from '../types';
import { SIDES } from '../types';
import type { TestView } from './guided-test';

export type SetupCheckSettings = {
  /** How long the check watches, in seconds. */
  seconds: number;
  /** Picture brightness (0 = black ... 255 = white, averaged): below `darkPoor` is poor, below `darkOk` so-so. */
  darkPoor: number;
  darkOk: number;
  /** Above this the picture is washed out (so-so). */
  tooBright: number;
  /** Frames per second: below `fpsPoor` is poor, below `fpsOk` so-so. */
  fpsPoor: number;
  fpsOk: number;
  /** Share of the time both hands must be found: below `handsPoor` poor, below `handsOk` so-so. */
  handsPoor: number;
  handsOk: number;
  /** Hand size (wrist to middle knuckle, in picture heights): smaller than this = too far ... */
  sizeFar: number;
  /** ... bigger than this = too close. */
  sizeNear: number;
  /** A hand point closer to the picture edge than this (fraction of the picture) counts as "at the edge". */
  edgeMargin: number;
  /** Share of hand-frames at the edge above which the check complains. */
  edgeShare: number;
  /** Average tracker confidence (0..1) below which tracking counts as unsure. */
  confidenceOk: number;
  /** Tracking time per frame (ms) above which the computer counts as struggling. */
  slowTrackingMs: number;
};

/** One measurement taken during the check (one per frame). */
export type SetupSample = {
  /** Picture brightness 0..255, or null if it could not be measured this frame. */
  brightness: number | null;
  /** The frame's time step, in seconds. */
  dt: number;
  /** How long the tracker took for this frame, in ms. */
  trackingMs: number;
  /** For each hand found: its size, the tracker's confidence and whether it touches the edge. */
  hands: Partial<Record<Side, { size: number; score: number; atEdge: boolean }>>;
};

export type CheckStatus = 'good' | 'so-so' | 'poor';

/** The verdict on one aspect of the setup. */
export type CheckResult = {
  id: 'light' | 'frameRate' | 'hands' | 'distance' | 'inFrame' | 'tracking';
  label: string;
  status: CheckStatus;
  /** The measured value, as text ("31 fps"). */
  value: string;
  /** What it means, and what to do. */
  advice: string;
};

/** The middle value of a list (NaN for an empty list). */
function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function mean(values: number[]): number {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : NaN;
}

/** One frame's sample: what the check needs to know about it. */
export function sampleSetup(frame: HandFrame, brightness: number | null, trackingMs: number, edgeMargin: number): SetupSample {
  const hands: SetupSample['hands'] = {};
  for (const side of SIDES) {
    const raw = frame.raw[side];
    if (!raw) continue;
    hands[side] = { size: frame.features[side]?.size ?? NaN, score: raw.score, atEdge: touchesEdge(raw.landmarks, edgeMargin) };
  }
  return { brightness, dt: frame.clock.dt, trackingMs, hands };
}

/**
 * Judge the setup from the samples collected during the check.
 * @param needed  the hands that must be seen: both, or the one a test is about ([] = any one hand)
 */
export function judgeSetup(samples: SetupSample[], s: SetupCheckSettings, needed: readonly Side[] = SIDES): CheckResult[] {
  const results: CheckResult[] = [];

  // ----- light ------------------------------------------------------------------
  const light = median(samples.map((x) => x.brightness).filter((b): b is number => b !== null));
  if (Number.isNaN(light)) {
    results.push({ id: 'light', label: 'Light', status: 'so-so', value: 'not measured', advice: 'The picture brightness could not be read.' });
  } else if (light < s.darkPoor) {
    results.push({ id: 'light', label: 'Light', status: 'poor', value: `${light.toFixed(0)} of 255`, advice: 'Too dark: the tracker will lose fingers. Add a lamp in front of you (not behind you), or face a window.' });
  } else if (light < s.darkOk) {
    results.push({ id: 'light', label: 'Light', status: 'so-so', value: `${light.toFixed(0)} of 255`, advice: 'A bit dark. More light in front of you makes tracking steadier and lets the camera run faster.' });
  } else if (light > s.tooBright) {
    results.push({ id: 'light', label: 'Light', status: 'so-so', value: `${light.toFixed(0)} of 255`, advice: 'Very bright, maybe washed out. Avoid a bright window or lamp shining straight into the camera.' });
  } else {
    results.push({ id: 'light', label: 'Light', status: 'good', value: `${light.toFixed(0)} of 255`, advice: 'Good light.' });
  }

  // ----- frame rate ---------------------------------------------------------------
  const steps = samples.map((x) => x.dt).filter((dt) => dt > 0);
  const fps = steps.length ? 1 / median(steps) : NaN;
  if (Number.isNaN(fps)) {
    results.push({ id: 'frameRate', label: 'Frame rate', status: 'poor', value: 'no frames', advice: 'No camera pictures arrived. Check the camera.' });
  } else if (fps < s.fpsPoor) {
    results.push({ id: 'frameRate', label: 'Frame rate', status: 'poor', value: `${fps.toFixed(0)} fps`, advice: 'Low: fast movements will be missed. More light usually helps (cameras slow down in the dark); close other apps that use the camera or a lot of power.' });
  } else if (fps < s.fpsOk) {
    results.push({ id: 'frameRate', label: 'Frame rate', status: 'so-so', value: `${fps.toFixed(0)} fps`, advice: 'Fine for playing. For tremor, 30 or more is better: add light, or use a faster camera.' });
  } else {
    results.push({ id: 'frameRate', label: 'Frame rate', status: 'good', value: `${fps.toFixed(0)} fps`, advice: 'Good. (For fast tremor, a 60 fps camera would see even more.)' });
  }

  // ----- the hands: both, or fewer when a test needs fewer (i1.02) ---------------------
  const seen = (x: SetupSample) => (needed.length ? needed.every((side) => x.hands[side]) : !!(x.hands.left || x.hands.right));
  const bothShare = samples.length ? samples.filter(seen).length / samples.length : 0;
  const pct = `${Math.round(bothShare * 100)}% of the time`;
  if (needed.length < 2) {
    const label = needed.length === 0 ? 'Hand' : needed[0] === 'left' ? 'Left hand' : 'Right hand';
    const status = bothShare < s.handsPoor ? 'poor' : bothShare < s.handsOk ? 'so-so' : 'good';
    results.push({ id: 'hands', label, status, value: pct, advice: status === 'good' ? `${label} found.` : `${label} not always found. Keep the whole hand in the picture and check the light.` });
  } else if (bothShare < s.handsPoor) {
    results.push({ id: 'hands', label: 'Both hands', status: 'poor', value: pct, advice: 'Both hands were rarely found. Hold both hands up, palms to the camera, with the whole hand in the picture.' });
  } else if (bothShare < s.handsOk) {
    results.push({ id: 'hands', label: 'Both hands', status: 'so-so', value: pct, advice: 'Hands were sometimes lost. Keep them in the picture and check the light.' });
  } else {
    results.push({ id: 'hands', label: 'Both hands', status: 'good', value: pct, advice: 'Both hands found.' });
  }

  // ----- distance (hand size) ----------------------------------------------------------
  const sizes = samples.flatMap((x) => SIDES.map((side) => x.hands[side]?.size).filter((v): v is number => v !== undefined));
  const size = median(sizes);
  if (Number.isNaN(size)) {
    results.push({ id: 'distance', label: 'Distance', status: 'poor', value: 'no hands', advice: 'No hands seen, so the distance could not be judged.' });
  } else if (size < s.sizeFar) {
    results.push({ id: 'distance', label: 'Distance', status: 'so-so', value: `hand ${size.toFixed(2)} of the picture height`, advice: 'Hands look small: move closer to the camera (or the camera closer to you).' });
  } else if (size > s.sizeNear) {
    results.push({ id: 'distance', label: 'Distance', status: 'so-so', value: `hand ${size.toFixed(2)} of the picture height`, advice: 'Hands look large: move back a little so they cannot leave the picture.' });
  } else {
    results.push({ id: 'distance', label: 'Distance', status: 'good', value: `hand ${size.toFixed(2)} of the picture height`, advice: 'Good distance.' });
  }

  // ----- in frame -------------------------------------------------------------------------
  const handFrames = samples.flatMap((x) => SIDES.map((side) => x.hands[side]).filter((h) => h !== undefined));
  const edgeShare = handFrames.length ? handFrames.filter((h) => h!.atEdge).length / handFrames.length : 0;
  if (handFrames.length && edgeShare > s.edgeShare) {
    results.push({ id: 'inFrame', label: 'In the picture', status: 'so-so', value: `at the edge ${Math.round(edgeShare * 100)}% of the time`, advice: 'Hands often touch the edge of the picture: move them toward the middle, or move back.' });
  } else {
    results.push({ id: 'inFrame', label: 'In the picture', status: handFrames.length ? 'good' : 'so-so', value: handFrames.length ? 'inside' : 'no hands', advice: handFrames.length ? 'Hands stay inside the picture.' : 'No hands seen.' });
  }

  // ----- tracking ---------------------------------------------------------------------------
  const confidence = mean(handFrames.map((h) => h!.score));
  const trackingMs = median(samples.map((x) => x.trackingMs));
  const value = `${Number.isNaN(confidence) ? '-' : Math.round(confidence * 100) + '% sure'}, ${Number.isNaN(trackingMs) ? '-' : trackingMs.toFixed(0) + ' ms per frame'}`;
  if (!Number.isNaN(trackingMs) && trackingMs > s.slowTrackingMs) {
    results.push({ id: 'tracking', label: 'Tracking', status: 'so-so', value, advice: 'The tracker is slow on this computer: close other apps, or plug in the power.' });
  } else if (!Number.isNaN(confidence) && confidence < s.confidenceOk) {
    results.push({ id: 'tracking', label: 'Tracking', status: 'so-so', value, advice: 'The tracker is unsure: more light and a plain background help.' });
  } else {
    results.push({ id: 'tracking', label: 'Tracking', status: Number.isNaN(confidence) ? 'so-so' : 'good', value, advice: Number.isNaN(confidence) ? 'No hands seen.' : 'Tracking is sure and keeps up.' });
  }

  return results;
}

/** The worst status in a list of results: the overall verdict. */
export function overallStatus(results: CheckResult[]): CheckStatus {
  if (results.some((r) => r.status === 'poor')) return 'poor';
  if (results.some((r) => r.status === 'so-so')) return 'so-so';
  return 'good';
}

/** Is a hand point close to the picture edge? (Raw image coordinates, 0..1.) */
export function touchesEdge(points: { x: number; y: number }[], margin: number): boolean {
  return points.some((p) => p.x < margin || p.x > 1 - margin || p.y < margin || p.y > 1 - margin);
}

// -----------------------------------------------------------------------------
//  The check itself: collects samples for a few seconds, then judges
// -----------------------------------------------------------------------------

export class SetupCheck {
  private settings: SetupCheckSettings;
  private running = false;
  private startMs = 0;
  private samples: SetupSample[] = [];
  private finishedAtMs: number | null = null;
  /** The latest results (null until the first check ends). */
  results: CheckResult[] | null = null;
  /** When the latest check ended (wall-clock, ISO text), for the recordings. */
  checkedAt: string | null = null;

  constructor(settings: SetupCheckSettings) {
    this.settings = settings;
  }

  get isRunning(): boolean {
    return this.running;
  }

  start(nowMs: number): void {
    this.running = true;
    this.startMs = nowMs;
    this.samples = [];
    this.finishedAtMs = null;
  }

  /**
   * Add one frame. Returns true on the frame where the check finishes.
   * @param brightness  picture brightness 0..255 (null if not measured)
   * @param trackingMs  how long the tracker took for this frame
   */
  update(frame: HandFrame, brightness: number | null, trackingMs: number): boolean {
    if (!this.running) return false;
    this.samples.push(sampleSetup(frame, brightness, trackingMs, this.settings.edgeMargin));
    if (frame.clock.timeMs - this.startMs < this.settings.seconds * 1000) return false;

    this.running = false;
    this.finishedAtMs = frame.clock.timeMs;
    this.results = judgeSetup(this.samples, this.settings);
    this.checkedAt = new Date().toISOString();
    return true;
  }

  /** Stop without a verdict. */
  cancel(): void {
    this.running = false;
  }

  /** What to save in a recording's info file. */
  summary(): Record<string, unknown> | null {
    if (!this.results) return null;
    return {
      checkedAt: this.checkedAt,
      overall: overallStatus(this.results),
      results: this.results.map(({ id, status, value }) => ({ id, status, value })),
    };
  }

  /**
   * The banner on the picture (the same look as the guided tests): while
   * running, the instruction and a countdown; for 6 seconds after, the verdict.
   */
  view(nowMs: number): TestView | null {
    if (this.running) {
      const left = Math.max(0, Math.ceil(this.settings.seconds - (nowMs - this.startMs) / 1000));
      const missing = SIDES.filter((side) => !(this.samples.at(-1)?.hands[side]));
      return {
        phase: 'task',
        title: 'Checking your setup',
        instruction: 'Hold both hands up, palms to the camera, and keep them still. The sound is off for a moment.',
        secondsLeft: left,
        taskNumber: 1,
        taskCount: 1,
        lines: [],
        missing,
      };
    }
    if (this.results && this.finishedAtMs !== null && nowMs - this.finishedAtMs < 6000) {
      const overall = overallStatus(this.results);
      return {
        phase: 'done',
        title: overall === 'good' ? 'Setup looks good' : overall === 'so-so' ? 'Setup is OK, with notes' : 'Setup needs attention',
        instruction: 'Details are listed under "Setup check" in the panel. Press C to check again.',
        secondsLeft: 0,
        taskNumber: 1,
        taskCount: 1,
        lines: this.results.map((r) => `${r.status === 'good' ? 'ok  ' : r.status === 'so-so' ? 'note' : 'FIX '}  ${r.label}: ${r.value}`),
        missing: [],
      };
    }
    return null;
  }
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Background check: a busy or skin-coloured background confuses the tracker.
//    [ ] Camera angle: are the palms facing the camera (palm normal vs camera)?
//    [ ] Remember each person's hand size and range, and scale the theremin's
//        pitch band and the keyboard to it.
// =============================================================================
