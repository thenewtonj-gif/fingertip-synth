// =============================================================================
//  signal/smoother.ts  -  MODULE 3: SIGNAL
// =============================================================================
//  WHAT THIS MODULE DOES
//    Splits the data into the project's TWO STREAMS:
//
//      RAW stream       untouched tracker output. Goes to the recorder.
//                       (This module does not change it. It only reads it.)
//
//      SMOOTHED stream  a steadied copy for playing and drawing. Two things
//                       happen to it here:
//                         1. MIRROR  x is flipped so that moving your hand to
//                            the right moves it to the right on screen.
//                         2. SMOOTH  every coordinate of every point runs
//                            through its own One Euro filter.
//
//  TAKES   BySide<RawHand> and the frame time
//  GIVES   BySide<PlayHand>
//
//  GOOD THINGS TO TWEAK  (in settings/settings.ts under "smoothing")
//    enabled     turn it off to SEE the raw jitter (there is a checkbox for it)
//    minCutoff   lower = steadier, laggier
//    beta        higher = snappier on fast moves
// =============================================================================

import type { BySide, PlayHand, Point3, RawHand, Side } from '../types';
import { SIDES } from '../types';
import { OneEuroFilter } from './one-euro-filter';

// -----------------------------------------------------------------------------
//  Settings this module understands
// -----------------------------------------------------------------------------

export type SmoothingSettings = {
  /** false = pass the raw points straight through (still mirrored). */
  enabled: boolean;
  /** Smoothing at rest, in Hz. Lower = steadier but laggier. Typical: 1 to 3. */
  minCutoff: number;
  /** How fast smoothing is dropped when moving. Higher = less lag. Typical: 2 to 15. */
  beta: number;
  /** Smoothing of the speed estimate, in Hz. Leave at 1. */
  dCutoff: number;
};

/** The three filters (x, y, z) that follow one landmark. */
type PointFilters = { x: OneEuroFilter; y: OneEuroFilter; z: OneEuroFilter };

// -----------------------------------------------------------------------------
//  HandSmoother: remembers the filters for both hands
// -----------------------------------------------------------------------------

export class HandSmoother {
  private settings: SmoothingSettings;

  /** For each hand that is currently in view: one set of filters per landmark. */
  private filters: BySide<PointFilters[]> = {};

  constructor(settings: SmoothingSettings) {
    this.settings = settings;
  }

  /** Change the settings while running (forgets the filters' history). */
  setSettings(settings: SmoothingSettings): void {
    this.settings = settings;
    this.filters = {};
  }

  /**
   * Make the smoothed stream for one frame.
   * @param raw          the untouched hands from the tracker
   * @param timeSeconds  the frame time in seconds
   * @param mirror       true = flip left/right like a mirror
   */
  update(raw: BySide<RawHand>, timeSeconds: number, mirror: boolean): BySide<PlayHand> {
    const smoothed: BySide<PlayHand> = {};

    for (const side of SIDES) {
      const hand = raw[side];

      // If this hand is not in view (or smoothing is off), throw its filters
      // away. When the hand comes back, it then starts fresh instead of being
      // dragged from where it used to be.
      if (!hand || !this.settings.enabled) delete this.filters[side];
      if (!hand) continue;

      // 1. MIRROR. The camera sees you like another person would; a mirror
      //    shows you the other way round. Flipping x (0 becomes 1, 1 becomes 0)
      //    fixes that. A new list is made, so the raw hand stays untouched.
      const mirrored: Point3[] = hand.landmarks.map((p) => ({ x: mirror ? 1 - p.x : p.x, y: p.y, z: p.z }));

      // 2. SMOOTH (unless switched off).
      smoothed[side] = {
        side,
        landmarks: this.settings.enabled ? this.smoothHand(side, mirrored, timeSeconds) : mirrored,
      };
    }

    return smoothed;
  }

  /** Run every coordinate of every point of one hand through its filter. */
  private smoothHand(side: Side, points: Point3[], timeSeconds: number): Point3[] {
    // Make the filters for this hand the first time we see it.
    let handFilters = this.filters[side];
    if (!handFilters || handFilters.length !== points.length) {
      handFilters = points.map(() => this.makePointFilters());
      this.filters[side] = handFilters;
    }

    return points.map((point, i) => ({
      x: handFilters[i].x.filter(point.x, timeSeconds),
      y: handFilters[i].y.filter(point.y, timeSeconds),
      z: handFilters[i].z.filter(point.z, timeSeconds),
    }));
  }

  private makePointFilters(): PointFilters {
    const { minCutoff, beta, dCutoff } = this.settings;
    return {
      x: new OneEuroFilter(minCutoff, beta, dCutoff),
      y: new OneEuroFilter(minCutoff, beta, dCutoff),
      z: new OneEuroFilter(minCutoff, beta, dCutoff),
    };
  }
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Prediction: push points slightly ahead in time to hide camera delay.
//    [ ] Outlier rejection: ignore a single frame where a point jumps wildly.
//    [ ] Separate filter settings for fingertips and for the palm.
//    [ ] Other filters to compare against (Kalman, Savitzky-Golay).
//    [ ] Resampling to an even time grid for measurement-grade live signals.
//  Reminder: analysis of recorded data should start from the RAW file and apply
//  its own filters there. The smoothing here is tuned for feel, not for science.
// =============================================================================
