// =============================================================================
//  notion-tempo/beat-detector.ts  -  FINDING BEATS IN A CONDUCTING HAND
// =============================================================================
//  A beat is the bottom of a downward stroke, like a conductor's ictus.
//
//  Waiting until the hand visibly goes back up would cost at least one camera
//  picture (about 33 ms). So the beat fires while the hand is still braking:
//  when its speed has dropped to a set fraction of the stroke's top speed.
//  `earliness` is that fraction. 0 waits for the hand to stop.
//
//  Heights are in PALM LENGTHS and grow DOWNWARD, as in the camera picture.
//  Once the stroke is over, the real bottom is known, and `bottom` reports it,
//  so the page can show how far each beat was from it.
// =============================================================================

export type BeatSettings = {
  /** How far the hand must drop to count as a beat, in palm lengths. */
  minStroke: number;
  /** 0..0.8: fire when the speed falls to this fraction of its peak. */
  earliness: number;
};

export type BeatEvent = { type: 'beat' } | { type: 'bottom'; timeMs: number };

const MIN_SPEED = 1.5; //       palm lengths per second: slower drops are not beats
const STILL_SPEED = 0.3; //     below this the hand counts as resting
const MIN_GAP_MS = 200; //      no two beats closer than this (300 a minute)
const LOST_AFTER_MS = 200; //   a longer gap in the tracking starts afresh

type Sample = { y: number; t: number };

export class BeatDetector {
  settings: BeatSettings;
  private last: Sample | null = null;
  private beforeLast: Sample | null = null;
  private top = 0; //            highest point of this stroke
  private peak = 0; //           fastest downward speed of this stroke
  private armed = true; //       false from a beat until the hand has gone up again
  private lowest: Sample | null = null; // lowest point since the beat
  private bottomTime = 0;
  private bottomSent = true;
  private lastBeat = -Infinity;

  constructor(settings: BeatSettings) {
    this.settings = settings;
  }

  /** Feed in the hand's height for one camera picture. */
  update(y: number, t: number): BeatEvent[] {
    const events: BeatEvent[] = [];
    const last = this.last;
    if (last && t <= last.t) return events;
    if (!last || t - last.t > LOST_AFTER_MS) {
      this.reset();
      this.last = { y, t };
      this.top = y;
      return events;
    }

    const speed = ((y - last.y) / (t - last.t)) * 1000;

    if (this.armed) {
      this.top = Math.min(this.top, y);
      this.peak = Math.max(this.peak, speed);
      const isStroke = last.y - this.top >= this.settings.minStroke || y - this.top >= this.settings.minStroke;
      const braking = speed <= this.settings.earliness * this.peak;
      if (isStroke && this.peak >= MIN_SPEED && braking && t - this.lastBeat >= MIN_GAP_MS) {
        events.push({ type: 'beat' });
        this.armed = false;
        this.lastBeat = t;
        this.bottomSent = false;
        // The hand may already be on its way up: the lowest point can be the picture before.
        this.lowest = null;
        if (y < last.y) this.noteLowest(this.beforeLast, last, { y, t });
      } else if (speed < STILL_SPEED) {
        // Resting or rising: a new stroke would start from here.
        this.top = y;
        this.peak = 0;
      }
    }

    if (!this.armed) {
      if (!this.lowest || y >= this.lowest.y) {
        this.lowest = { y, t };
        this.bottomTime = t;
      } else if (last.t === this.lowest.t) {
        this.noteLowest(this.beforeLast, last, { y, t });
      }
      const rise = this.lowest.y - y;
      if (rise > 0.1 && !this.bottomSent) {
        this.bottomSent = true;
        events.push({ type: 'bottom', timeMs: this.bottomTime });
      }
      if (rise > 0.3 * this.settings.minStroke) {
        this.armed = true;
        this.top = y;
        this.peak = 0;
      }
    }

    this.beforeLast = last;
    this.last = { y, t };
    return events;
  }

  /** The true bottom lies between pictures: put a parabola through three of them. */
  private noteLowest(a: Sample | null, b: Sample, c: Sample): void {
    this.lowest = b;
    this.bottomTime = b.t;
    if (!a) return;
    const left = (b.y - a.y) / (b.t - a.t);
    const right = (c.y - b.y) / (c.t - b.t);
    if (left <= 0 || right >= 0) return;
    const midLeft = (a.t + b.t) / 2;
    const midRight = (b.t + c.t) / 2;
    this.bottomTime = midLeft + ((midRight - midLeft) * left) / (left - right);
  }

  reset(): void {
    this.last = this.beforeLast = this.lowest = null;
    this.peak = 0;
    this.armed = true;
    this.bottomSent = true;
  }
}
