// =============================================================================
//  measure/tapping-test.ts  -  THE FINGER TAPPING TEST (v0.9)
// =============================================================================
//  WHAT IT IS
//    The classic finger tapping test: tap the index finger on the thumb as
//    fast and as wide as possible. One hand at a time, right then left.
//    It measures:
//      speed   taps per second, and how even the rhythm is
//      size    how wide the fingers open on each tap ("amplitude")
//      fatigue whether the taps get smaller or slower towards the end (in
//              Parkinson's disease taps often shrink as the test goes on,
//              called the "decrement")
//
//  TO CHANGE THE TEST
//    Edit TAPPING_PROTOCOL: seconds per hand, wording, order. Keep the ids
//    tap-right and tap-left (the analysis reads the hand from the id).
//
//    The careful numbers come from analysis/python/tapping.py (or tapping.m).
// =============================================================================

import type { HandFrame, Side } from '../types';
import type { StepProtocol, StepTask, TaskEventSink } from './guided-test';
import { StepTest, mean, roundTo, standardDeviation } from './guided-test';
import type { Tap } from './taps';
import { CLOSE_BELOW, OPEN_ABOVE, TapDetector, palmLengthMm, tapGap } from './taps';

export const TAPPING_PROTOCOL: StepProtocol = {
  id: 'finger-tapping',
  version: '1.2', // raised in i1.04: a task starts with a button, not after a countdown
  setup:
    'Rest your elbow on the table and hold your hand up, palm towards the camera, about 50 cm away. ' +
    'Your thumb and index finger must stay in the picture.',
  settleSeconds: 1,
  tasks: [
    {
      id: 'tap-right',
      title: 'Tap: RIGHT hand',
      instruction: 'Tap your right index finger on your thumb as FAST and as WIDE as you can. Open fully every time. Keep going.',
      seconds: 15,
    },
    {
      id: 'tap-left',
      title: 'Tap: LEFT hand',
      instruction: 'Now the left hand. Tap your index finger on your thumb as FAST and as WIDE as you can. Keep going.',
      seconds: 15,
    },
  ],
};

/** The hand a tapping task is for, from its id ('tap-right' -> 'right'). */
export function tappingSide(taskId: string): Side {
  return taskId.endsWith('left') ? 'left' : 'right';
}

/** Numbers that describe a list of taps (shared with the rhythm test's live view). */
export function describeTaps(taps: readonly Tap[], seconds: number, mmPerPalm: number | null) {
  const intervals = taps.map((t) => t.intervalMs).filter((v): v is number => v !== null);
  const sizes = taps.map((t) => t.amplitude);
  const meanInterval = mean(intervals);
  const meanSize = mean(sizes);
  const third = Math.max(1, Math.floor(sizes.length / 3));
  const firstSize = mean(sizes.slice(0, third));
  const lastSize = mean(sizes.slice(-third));
  return {
    taps: taps.length,
    tapsPerSecond: meanInterval ? 1000 / meanInterval : seconds > 0 ? taps.length / seconds : null,
    meanAmplitude: meanSize,
    meanAmplitudeMm: meanSize !== null && mmPerPalm !== null ? meanSize * mmPerPalm : null,
    intervalCv: meanInterval && intervals.length > 2 ? (standardDeviation(intervals) ?? 0) / meanInterval : null,
    amplitudeCv: meanSize && sizes.length > 2 ? (standardDeviation(sizes) ?? 0) / meanSize : null,
    /** Size of the last third of taps compared with the first third, in % (negative = shrinking). */
    amplitudeChangePct: sizes.length >= 6 && firstSize ? ((lastSize ?? 0) / firstSize - 1) * 100 : null,
  };
}

export type TapEventSink = (details: { side: Side; amplitude: number }) => void;

type HandRecord = { detector: TapDetector; palmMm: number[]; seconds: number };

export class TappingTest extends StepTest {
  readonly id = 'tapping';
  private hands: Partial<Record<string, HandRecord>> = {}; // task id -> record
  private gapNow: number | null = null;
  private onTap: TapEventSink;

  constructor(onEvent: TaskEventSink, onTap: TapEventSink = () => {}, protocol: StepProtocol = TAPPING_PROTOCOL) {
    super(protocol, onEvent);
    this.onTap = onTap;
  }

  protected reset(): void {
    this.hands = {};
    this.gapNow = null;
  }

  protected onTaskStart(task: StepTask): void {
    this.hands[task.id] = { detector: new TapDetector(), palmMm: [], seconds: 0 };
  }

  protected onTaskEnd(task: StepTask, timeMs: number): void {
    const record = this.hands[task.id];
    if (record) record.seconds = this.stepElapsedMs(timeMs) / 1000;
  }

  protected onFrame(frame: HandFrame, task: StepTask | null): void {
    if (!task) return;
    const side = tappingSide(task.id);
    const record = this.hands[task.id];
    const hand = frame.raw[side];
    if (!record) return;
    if (!hand) {
      record.detector.lost();
      this.gapNow = null;
      return;
    }
    const gap = tapGap(hand, frame.image.aspect);
    this.gapNow = gap;
    if (record.palmMm.length < 300) record.palmMm.push(palmLengthMm(hand.worldLandmarks));
    const tap = record.detector.update(frame.clock.timeMs, gap);
    if (tap) this.onTap({ side, amplitude: Math.round(tap.amplitude * 1000) / 1000 });
  }

  protected watchedSides(task: StepTask): readonly Side[] {
    return [tappingSide(task.id)];
  }

  private numbers(taskId: string) {
    const record = this.hands[taskId];
    if (!record) return null;
    const mm = mean(record.palmMm);
    return describeTaps(record.detector.taps, record.seconds, mm);
  }

  protected liveLines(task: StepTask, timeMs: number): string[] {
    const record = this.hands[task.id];
    if (!record) return [];
    const n = describeTaps(record.detector.taps, this.stepElapsedMs(timeMs) / 1000, mean(record.palmMm));
    const bar = this.gapNow === null ? '' : '█'.repeat(Math.max(0, Math.min(30, Math.round(this.gapNow * 25))));
    return [
      `taps ${n.taps}   speed ${n.tapsPerSecond?.toFixed(1) ?? '-'} per second   size ${n.meanAmplitudeMm?.toFixed(0) ?? '-'} mm`,
      `opening ${bar}`,
    ];
  }

  protected resultLines(): string[] {
    const lines: string[] = [];
    for (const task of this.protocol.tasks) {
      const n = this.numbers(task.id);
      if (!n) continue;
      const name = tappingSide(task.id) === 'left' ? 'Left ' : 'Right';
      const change = n.amplitudeChangePct === null ? '' : `   size change ${n.amplitudeChangePct >= 0 ? '+' : ''}${n.amplitudeChangePct.toFixed(0)}%`;
      lines.push(`${name}  ${n.taps} taps   ${n.tapsPerSecond?.toFixed(1) ?? '-'} per s   ${n.meanAmplitudeMm?.toFixed(0) ?? '-'} mm${change}`);
    }
    return lines.length ? lines : ['No taps were seen.'];
  }

  protected result(): Record<string, unknown> {
    const live: Record<string, unknown> = {};
    for (const task of this.protocol.tasks) {
      const n = this.numbers(task.id);
      if (!n) continue;
      live[task.id] = {
        side: tappingSide(task.id),
        taps: n.taps,
        tapsPerSecond: roundTo(n.tapsPerSecond, 2),
        meanAmplitude: roundTo(n.meanAmplitude, 3),
        meanAmplitudeMm: roundTo(n.meanAmplitudeMm, 1),
        intervalCv: roundTo(n.intervalCv, 3),
        amplitudeCv: roundTo(n.amplitudeCv, 3),
        amplitudeChangePct: roundTo(n.amplitudeChangePct, 1),
      };
    }
    return { live };
  }

  measurementInfo(): Record<string, unknown> {
    return {
      taps: {
        signal: 'thumb tip to index tip distance / palm length (wrist to middle knuckle), both in the picture (image x and y, corrected for the picture shape)',
        closeBelow: CLOSE_BELOW,
        openAbove: OPEN_ABOVE,
        rule: 'a tap = the gap opens above openAbove, then closes below closeBelow; time = closing frame; size = widest gap since the previous tap',
      },
    };
  }
}
