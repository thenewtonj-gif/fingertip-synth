// =============================================================================
//  measure/independence-test.ts  -  THE FINGER INDEPENDENCE TEST (v0.9)
// =============================================================================
//  WHAT IT IS
//    Bend and straighten ONE finger again and again, while the other fingers
//    stay straight and still. Then the next finger. Both hands at once.
//    It measures how much the other fingers move along ("enslaving"), giving
//    an independence score per finger:
//
//        independence = 1 - (average movement of the other three fingers)
//                           / (movement of the finger you were moving)
//
//    1.0 = perfectly independent, 0 = everything moves together. Movement is
//    the range of a finger's total bend (its three joints added up), from the
//    5th to the 95th percentile so a single bad frame does not count.
//
//    Healthy hands are not perfect: the ring finger is the least independent
//    (it shares tendons with its neighbours), often around 0.5 to 0.7, while
//    the index is the most (often above 0.85). Lower scores than that, or a
//    big difference between hands, can follow a stroke, nerve or tendon
//    injury, and improve with training (musicians score high).
//
//  TO CHANGE THE TEST
//    Edit INDEPENDENCE_PROTOCOL. Keep the ids move-index, move-middle,
//    move-ring, move-pinky (the analysis reads the finger from the id).
//
//    The careful numbers come from analysis/python/independence.py (or .m).
// =============================================================================

import type { HandFrame, Side } from '../types';
import { SIDES } from '../types';
import type { StepProtocol, StepTask, TaskEventSink } from './guided-test';
import { REPORT_HINT, StepTest, roundTo } from './guided-test';
import type { LongFinger } from './hand-angles';
import { LONG_FINGERS, fingerTotalFlexion, measureHandAngles } from './hand-angles';

const task = (finger: LongFinger): StepTask => ({
  id: `move-${finger}`,
  title: `Move only your ${finger.toUpperCase()} fingers`,
  instruction: `Bend and straighten only your ${finger} fingers, on both hands, again and again. Keep the other fingers straight and still.`,
  seconds: 8,
});

export const INDEPENDENCE_PROTOCOL: StepProtocol = {
  id: 'finger-independence',
  version: '1.1', // raised in i1.04: a task starts with a button, not after a countdown
  setup:
    'Rest your elbows on the table. Hold both hands up, palms towards the camera, fingers straight and pointing up. ' +
    'Both whole hands must stay in the picture.',
  settleSeconds: 1,
  tasks: LONG_FINGERS.map(task),
};

/** The finger a task is about, from its id ('move-ring' -> 'ring'). */
export function instructedFinger(taskId: string): LongFinger | null {
  const finger = taskId.replace('move-', '') as LongFinger;
  return LONG_FINGERS.includes(finger) ? finger : null;
}

/** The value below which `fraction` of the numbers lie (0.95 = 95th percentile). */
export function percentile(values: readonly number[], fraction: number): number {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * fraction;
  const below = Math.floor(position);
  const above = Math.min(sorted.length - 1, below + 1);
  return sorted[below] + (sorted[above] - sorted[below]) * (position - below);
}

/** Range of movement, 5th to 95th percentile, in degrees. */
export const movementRange = (values: readonly number[]) => (values.length ? percentile(values, 0.95) - percentile(values, 0.05) : 0);

/** Independence score: 1 - mean(other ranges) / instructed range, kept within 0..1. */
export function independenceScore(ranges: Record<LongFinger, number>, finger: LongFinger): number | null {
  const moved = ranges[finger];
  if (!(moved > 10)) return null; // the finger hardly moved: no score
  const others = LONG_FINGERS.filter((f) => f !== finger).map((f) => ranges[f]);
  const otherMean = others.reduce((s, v) => s + v, 0) / others.length;
  return Math.max(0, Math.min(1, 1 - otherMean / moved));
}

type Bends = Record<LongFinger, number[]>;
const emptyBends = (): Bends => ({ index: [], middle: [], ring: [], pinky: [] });

export class IndependenceTest extends StepTest {
  readonly id = 'independence';
  private bends: Record<string, Partial<Record<Side, Bends>>> = {}; // task id -> hand -> finger -> bends

  constructor(onEvent: TaskEventSink, protocol: StepProtocol = INDEPENDENCE_PROTOCOL) {
    super(protocol, onEvent);
  }

  protected reset(): void {
    this.bends = {};
  }

  protected onFrame(frame: HandFrame, task: StepTask | null): void {
    if (!task) return;
    const perHand = (this.bends[task.id] ??= {});
    for (const side of SIDES) {
      const hand = frame.raw[side];
      if (!hand) continue;
      const angles = measureHandAngles(hand.worldLandmarks, side);
      const bends = (perHand[side] ??= emptyBends());
      for (const finger of LONG_FINGERS) bends[finger].push(fingerTotalFlexion(angles, finger));
    }
  }

  private ranges(taskId: string, side: Side): Record<LongFinger, number> | null {
    const bends = this.bends[taskId]?.[side];
    if (!bends || bends.index.length < 5) return null;
    return {
      index: movementRange(bends.index),
      middle: movementRange(bends.middle),
      ring: movementRange(bends.ring),
      pinky: movementRange(bends.pinky),
    };
  }

  protected liveLines(task: StepTask): string[] {
    const finger = instructedFinger(task.id);
    if (!finger) return [];
    const lines: string[] = [];
    for (const side of SIDES) {
      const r = this.ranges(task.id, side);
      if (!r) continue;
      const others = LONG_FINGERS.filter((f) => f !== finger).map((f) => r[f]);
      const score = independenceScore(r, finger);
      lines.push(
        `${side === 'left' ? 'Left ' : 'Right'}  ${finger} moved ${r[finger].toFixed(0)}°   others ${(others.reduce((s, v) => s + v, 0) / 3).toFixed(0)}°   independence ${score === null ? '-' : score.toFixed(2)}`,
      );
    }
    return lines;
  }

  protected resultLines(): string[] {
    const lines: string[] = [];
    for (const side of SIDES) {
      const parts = this.protocol.tasks.flatMap((t) => {
        const finger = instructedFinger(t.id);
        const r = this.ranges(t.id, side);
        const score = finger && r ? independenceScore(r, finger) : null;
        return finger ? [`${finger} ${score === null ? '-' : score.toFixed(2)}`] : [];
      });
      lines.push(`${side === 'left' ? 'Left ' : 'Right'}  ${parts.join('   ')}`);
    }
    return lines;
  }

  protected doneText(): string {
    return `Independence: 1.0 = only that finger moved. ${REPORT_HINT}`;
  }

  protected result(): Record<string, unknown> {
    const live: Record<string, unknown> = {};
    for (const t of this.protocol.tasks) {
      const finger = instructedFinger(t.id);
      const hands: Record<string, unknown> = {};
      for (const side of SIDES) {
        const r = this.ranges(t.id, side);
        if (!r || !finger) continue;
        hands[side] = {
          rangesDeg: Object.fromEntries(LONG_FINGERS.map((f) => [f, roundTo(r[f], 1)])),
          independence: roundTo(independenceScore(r, finger), 3),
        };
      }
      live[t.id] = hands;
    }
    return { live };
  }

  measurementInfo(): Record<string, unknown> {
    return {
      angles: {
        source: 'world landmarks',
        signal: 'total bend of each long finger = MCP + PIP + DIP flexion, degrees',
        range: '95th minus 5th percentile within the task',
        independence: '1 - mean(range of the other three fingers) / range of the instructed finger, clipped to 0..1',
      },
    };
  }
}
