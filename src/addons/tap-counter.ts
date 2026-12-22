// =============================================================================
//  addons/tap-counter.ts  -  EXAMPLE ADD-ON: A THUMB-TO-INDEX TAP COUNTER
// =============================================================================
//  WHY THIS FILE EXISTS
//    Mostly as a worked example of how a later module plugs in. Copy it to
//    start a new add-on.
//
//    It is also a first seed of the biomedical side: tapping the index finger
//    against the thumb as fast as possible is a classic clinical movement
//    test. This toy version counts taps and measures their rhythm. A real
//    test module would add a fixed duration, amplitude and slowing over time,
//    and would compute them from the RAW recording.
//
//  WHAT IT DOES
//    Watches how close the index fingertip is to the thumb tip on each hand.
//    The features module already measures that as `pinch.index` (0 = apart,
//    1 = touching, and 0 for a fist, so closing the hand is not a tap).
//    A "tap" is counted each time the tips come together after being apart.
//
//  WHERE IT SHOWS UP
//    In the "Show numbers" panel, and in the session info file under "addOns".
// =============================================================================

import type { HandFrame, Side } from '../types';
import { SIDES } from '../types';
import type { AddOn } from './addon';

/** A pinch amount above this counts as "the tips are touching". */
const TOUCH_ABOVE = 0.7;
/** The pinch amount must fall below this before the next tap can count. */
const APART_BELOW = 0.3;

/** What we remember about one hand. */
type TapState = {
  touching: boolean; //       are the tips together right now?
  count: number; //           taps so far
  lastTapMs: number | null; // when the latest tap happened
  intervalsMs: number[]; //   time between consecutive taps
};

function newTapState(): TapState {
  return { touching: false, count: 0, lastTapMs: null, intervalsMs: [] };
}

export function createTapCounter(): AddOn {
  let taps: Record<Side, TapState> = { left: newTapState(), right: newTapState() };

  return {
    id: 'tap-counter',
    name: 'Tap counter (example)',

    // Runs after every camera frame.
    onFrame(frame: HandFrame) {
      for (const side of SIDES) {
        const hand = frame.features[side];
        if (!hand) continue; // this hand is not in view

        const state = taps[side];
        const pinch = hand.pinch.index; // 0 = apart ... 1 = touching

        if (!state.touching && pinch > TOUCH_ABOVE) {
          // The tips just came together: that is one tap.
          state.touching = true;
          state.count += 1;
          if (state.lastTapMs !== null) {
            state.intervalsMs.push(frame.clock.timeMs - state.lastTapMs);
          }
          state.lastTapMs = frame.clock.timeMs;
        } else if (state.touching && pinch < APART_BELOW) {
          // The tips have clearly separated: ready for the next tap.
          state.touching = false;
        }
      }
    },

    // Text for the "Show numbers" panel.
    report() {
      return SIDES.map((side) => {
        const state = taps[side];
        const rate = tapsPerSecond(state);
        return `taps ${side}: ${state.count}` + (rate === null ? '' : `  (${rate.toFixed(1)} per second)`);
      });
    },

    // Saved into the session info file when a recording stops.
    summary() {
      return {
        left: { taps: taps.left.count, tapsPerSecond: tapsPerSecond(taps.left) },
        right: { taps: taps.right.count, tapsPerSecond: tapsPerSecond(taps.right) },
      };
    },

    reset() {
      taps = { left: newTapState(), right: newTapState() };
    },
  };
}

/** Average tapping rate over the last few taps, or null if there are too few. */
function tapsPerSecond(state: TapState): number | null {
  const recent = state.intervalsMs.slice(-8); // the latest 8 gaps between taps
  if (recent.length < 2) return null;
  const meanMs = recent.reduce((sum, ms) => sum + ms, 0) / recent.length;
  return meanMs > 0 ? 1000 / meanMs : null;
}
