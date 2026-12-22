// =============================================================================
//  measure/taps.ts  -  FINDING THUMB-TO-INDEX TAPS (v0.9)
// =============================================================================
//  WHAT IT DOES
//    The tapping and rhythm tests both watch the gap between the thumb tip and
//    the index fingertip. This file measures that gap and finds the taps in it.
//
//  THE GAP
//    Distance from thumb tip to index tip AS SEEN IN THE PICTURE, in PALM
//    LENGTHS (wrist to middle knuckle, also in the picture), from the raw image
//    landmarks. Palm lengths make it the same for big and small hands and for
//    any distance from the camera. One palm length is about 10 cm on an adult,
//    so a gap of 0.6 is about 6 cm.
//
//    WHY NOT THE 3D (WORLD) POINTS? Version 0.9.0 used them and missed every
//    tap of the first real rhythm test. The tracker has to guess depth, and
//    with the fingertips touching it still placed them 3 to 4 cm apart (a gap
//    of 0.35 or more), so the gap never "closed". In the picture the same taps
//    close to about 0.15. The price: a gap that opens straight towards the
//    camera cannot be seen, so the palm should face the camera.
//
//  A TAP
//    The gap has to open wider than OPEN_ABOVE, then close below CLOSE_BELOW.
//    The moment it closes is the tap's time. The widest gap since the last tap
//    is the tap's size ("amplitude"). Two thresholds instead of one (called
//    hysteresis) stop tracker jitter around one line from counting extra taps.
//
//    The fingertip points sit at the very ends of the fingers, so even with
//    the pads pressed together they are about 0.1 to 0.2 palm lengths apart.
//
//    The analysis (analysis/python/taps.py, analysis/matlab/find_taps.m) uses
//    exactly the same rule on the saved recording, so live and saved counts
//    agree.
// =============================================================================

import type { Point3, RawHand } from '../types';

/** The gap must close below this (palm lengths) for a tap to count. */
export const CLOSE_BELOW = 0.25;
/** ...after having opened wider than this. */
export const OPEN_ABOVE = 0.33;

const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;

const distance = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * Thumb tip to index tip in the picture, in palm lengths. `aspect` is the
 * picture's width / height: x and y are fractions of the width and the height,
 * so x has to be stretched before the two can be combined.
 */
export function tapGap(hand: RawHand, aspect: number): number {
  const points = hand.landmarks;
  const flat = (a: Point3, b: Point3) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  const palm = flat(points[WRIST], points[MIDDLE_MCP]);
  return palm > 0 ? flat(points[THUMB_TIP], points[INDEX_TIP]) / palm : 0;
}

/** Wrist to middle knuckle in millimetres (the tracker's estimate), to turn gaps into mm. */
export function palmLengthMm(world: Point3[]): number {
  return distance(world[WRIST], world[MIDDLE_MCP]) * 1000;
}

export type Tap = {
  /** When the gap closed (the frame clock, ms). */
  timeMs: number;
  /** Widest gap since the previous tap, palm lengths. */
  amplitude: number;
  /** Time since the previous tap, or null for the first one. */
  intervalMs: number | null;
};

/** Finds taps in one hand's gap, one frame at a time. */
export class TapDetector {
  private open = false; //            has the gap opened since the last tap?
  private widest = 0; //              widest gap since the last tap
  private lastTapMs: number | null = null;
  readonly taps: Tap[] = [];
  private closeBelow: number;
  private openAbove: number;

  constructor(closeBelow = CLOSE_BELOW, openAbove = OPEN_ABOVE) {
    this.closeBelow = closeBelow;
    this.openAbove = openAbove;
  }

  /** Feed one gap value. Returns the tap if this frame completed one. */
  update(timeMs: number, gap: number): Tap | null {
    this.widest = Math.max(this.widest, gap);
    if (!this.open) {
      if (gap > this.openAbove) this.open = true;
      return null;
    }
    if (gap >= this.closeBelow) return null;

    const tap: Tap = {
      timeMs,
      amplitude: this.widest,
      intervalMs: this.lastTapMs === null ? null : timeMs - this.lastTapMs,
    };
    this.taps.push(tap);
    this.lastTapMs = timeMs;
    this.open = false;
    this.widest = gap;
    return tap;
  }

  /** The hand left the picture: the next tap needs a fresh opening. */
  lost(): void {
    this.open = false;
    this.widest = 0;
  }

  reset(): void {
    this.open = false;
    this.widest = 0;
    this.lastTapMs = null;
    this.taps.length = 0;
  }
}
