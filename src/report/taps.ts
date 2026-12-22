// =============================================================================
//  report/taps.ts  -  FINDING TAPS IN A RECORDING
// =============================================================================
//  The twin of analysis/python/taps.py: the same tap rule as the live test
//  (measure/taps.ts), run over a whole recording, plus the exact moment of
//  touching, which the rhythm report needs.
// =============================================================================

import { CLOSE_BELOW, OPEN_ABOVE } from '../measure/taps';
import type { Side } from '../types';
import type { Session } from './session';

/** Thumb tip to index tip in the picture, in palm lengths (NaN without the hand). */
export function tapGap(session: Session, hand: Side): Float64Array {
  const palm = session.pictureDistance(hand, 'middle_mcp', 'wrist');
  const present = session.present(hand);
  return session.pictureDistance(hand, 'thumb_tip', 'index_tip').map((gap, i) => (present[i] ? gap / palm[i] : NaN));
}

export type FoundTap = {
  /** When the gap closed (the app's tap time), seconds. */
  time: number;
  /** When the gap was smallest: the moment of touching, estimated between frames. */
  contact: number;
  /** Widest gap since the previous tap, palm lengths. */
  size: number;
  /** Row number of the closing frame. */
  frame: number;
};

export function findTaps(t: Float64Array, gap: Float64Array): FoundTap[] {
  const taps: FoundTap[] = [];
  let open = false;
  let widest = 0;
  for (let i = 0; i < gap.length; i++) {
    const g = gap[i];
    if (!Number.isFinite(g)) {
      open = false; // the hand was lost: the next tap needs a fresh opening
      widest = 0;
      continue;
    }
    widest = Math.max(widest, g);
    if (!open) {
      if (g > OPEN_ABOVE) open = true;
      continue;
    }
    if (g >= CLOSE_BELOW) continue;
    taps.push({ time: t[i], contact: contactTime(t, gap, i), size: widest, frame: i });
    open = false;
    widest = g;
  }
  return taps;
}

/** Time of the smallest gap from frame i until the fingers part again, refined between frames with a parabola. */
function contactTime(t: Float64Array, gap: Float64Array, i: number): number {
  let k = i;
  for (let j = i + 1; j < gap.length && gap[j] < CLOSE_BELOW; j++) if (gap[j] < gap[k]) k = j;
  if (k > 0 && k < gap.length - 1) {
    const [a, b, c] = [gap[k - 1], gap[k], gap[k + 1]];
    const bend = a - 2 * b + c;
    if (bend > 0) {
      const shift = Math.max(-1, Math.min(1, (0.5 * (a - c)) / bend));
      const other = shift > 0 ? k + 1 : k - 1;
      return t[k] + Math.abs(shift) * (t[other] - t[k]);
    }
  }
  return t[k];
}
