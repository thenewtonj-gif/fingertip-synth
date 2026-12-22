// =============================================================================
//  signal/one-euro-filter.ts  -  THE SMOOTHING FILTER
// =============================================================================
//  WHAT THIS FILE IS
//    The "One Euro filter" (Casiez, Roussel and Vogel, 2012), the standard
//    way to steady a jittery tracked point. It follows one number over time.
//
//  THE IDEA IN PLAIN WORDS
//    A tracked fingertip shakes a little even when the finger is still.
//    Averaging over time removes the shake, but averaging also makes the point
//    lag behind when the finger really moves.
//    The One Euro filter adapts: when the point moves SLOWLY it smooths a lot
//    (steady), and when it moves FAST it smooths very little (responsive).
//
//  THE THREE KNOBS  (set in settings/settings.ts under "smoothing")
//    minCutoff   how much smoothing at rest. LOWER = steadier but laggier.
//    beta        how quickly smoothing is dropped when moving. HIGHER = less lag
//                on fast moves, but a bit more shake while moving.
//    dCutoff     smoothing of the speed estimate itself. Rarely needs changing.
//
//  HOW TO TUNE (from the authors)
//    1. Set beta to 0. Hold a finger still and lower minCutoff until the
//       shake is gone.
//    2. Move the finger quickly and raise beta until the lag is acceptable.
// =============================================================================

export class OneEuroFilter {
  // ----- the three knobs -----
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;

  // ----- what the filter remembers between calls -----
  private lastTime: number | null = null; // time of the previous sample, in seconds
  private lastRaw = 0; //                    previous unfiltered value
  private lastValue = 0; //                  previous filtered value
  private lastSpeed = 0; //                  previous filtered speed

  constructor(minCutoff: number, beta: number, dCutoff: number) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  /**
   * Feed in the newest raw value and its time; get back the smoothed value.
   * @param value        the jittery measurement
   * @param timeSeconds  when it was measured, in seconds
   */
  filter(value: number, timeSeconds: number): number {
    // First sample (or time went backwards): nothing to smooth against yet.
    if (this.lastTime === null || timeSeconds <= this.lastTime) {
      this.lastTime = timeSeconds;
      this.lastRaw = value;
      this.lastValue = value;
      this.lastSpeed = 0;
      return value;
    }

    const dt = timeSeconds - this.lastTime; // seconds since the previous sample

    // 1. How fast is the value changing? (units per second)
    const rawSpeed = (value - this.lastRaw) / dt;
    //    Smooth that speed a little, because speed estimates are noisy.
    const speed = blend(this.lastSpeed, rawSpeed, smoothingAmount(this.dCutoff, dt));

    // 2. Pick how much to smooth: little movement -> low cutoff -> heavy smoothing.
    const cutoff = this.minCutoff + this.beta * Math.abs(speed);

    // 3. Smooth the value itself with that cutoff.
    const smoothed = blend(this.lastValue, value, smoothingAmount(cutoff, dt));

    // Remember everything for the next call.
    this.lastTime = timeSeconds;
    this.lastRaw = value;
    this.lastValue = smoothed;
    this.lastSpeed = speed;
    return smoothed;
  }

  /** Forget the past, e.g. when a hand leaves the picture and comes back elsewhere. */
  reset(): void {
    this.lastTime = null;
  }
}

/**
 * Turn a cutoff frequency (in Hz) into "how much of the new value to let in",
 * a number between 0 (ignore the new value) and 1 (use only the new value).
 */
function smoothingAmount(cutoffHz: number, dt: number): number {
  const tau = 1 / (2 * Math.PI * cutoffHz); // the filter's time constant in seconds
  return 1 / (1 + tau / dt);
}

/** Move from `previous` toward `next` by the fraction `amount` (0..1). */
function blend(previous: number, next: number, amount: number): number {
  return previous + amount * (next - previous);
}
