// =============================================================================
//  music/thumb-melody.ts  -  MODULE 6 (MUSIC): THE THUMB AS A MELODY FINGER
// =============================================================================
//  New in v0.3. Used by the finger = note mode (note-modes/finger-mode.ts)
//  when the app's "Thumb" menu is set to "Melody".
//
//  THE IDEA
//    In the chords preset the four fingers hold the chord. The thumb has no
//    job there, so it becomes a little melody slider of its own:
//
//      stick the thumb out    -> a melody note sounds
//      swing it up or down    -> the note moves up or down the scale
//      tuck it back in        -> the melody stops
//
//    "Up or down" is the thumb's ANGLE, measured against the hand itself
//    (features: thumbAngle). Thumb pointing up, close to the fingers = the
//    highest note. Thumb pointing out sideways and down toward the wrist = the
//    lowest note. Because the angle is measured against the hand, moving the
//    palm to another chord zone does not move the melody note.
//
//      thumb angle:   45 deg ......... 80 deg ......... 120 deg
//      melody note:   highest ........ middle ......... lowest
//
//  THE NOTES
//    By default 8 notes of the scale, from the key note an octave above the
//    chord zones up to the key note above that (C4 to C5 in C major, with the
//    chord zones starting at C3). With "followRow", the top row of chord
//    zones moves the melody up an octave too.
//
//  STEADY NOTES
//    Tracking makes the angle shake by a few degrees. Like the chord zones,
//    each melody note is "sticky": the angle must move a little past the
//    border before the next note is chosen (settings: stickiness).
// =============================================================================

import { clamp } from '../features/geometry';

/** Settings of the thumb melody (values live in settings/settings.ts, notes.thumbMelody). */
export type ThumbMelodySettings = {
  /** Thumb angle (degrees) that gives the HIGHEST melody note (thumb pointing up). */
  highAngle: number;
  /** Thumb angle (degrees) that gives the LOWEST melody note (thumb pointing out and down). */
  lowAngle: number;
  /** How many scale notes the thumb can reach. 8 = one octave of a major scale, top and bottom included. */
  notes: number;
  /**
   * Where the lowest melody note sits, in scale steps above the keyboard's
   * bottom-left note. 7 = one octave up in a 7-note scale (C4 if the chord
   * zones start at C3).
   */
  lowestStep: number;
  /** true = in the top row of chord zones the melody is an octave higher too. */
  followRow: boolean;
  /** How far past a border (in notes) the angle must go before the note changes. 0 = not sticky. */
  stickiness: number;
  /** The melody STARTS when the thumb's extension rises above this (0 = tucked in, 1 = out). */
  onAt: number;
  /** ...and STOPS when it falls below this. */
  offAt: number;
};

/**
 * Which melody note (0 = lowest ... notes - 1 = highest) does this thumb
 * angle choose?
 *
 *   melodySlot(45, null, settings)  -> 7  (the highest of 8 notes)
 *   melodySlot(120, null, settings) -> 0  (the lowest)
 *
 * @param angle     the thumb angle in degrees (features: thumbAngle)
 * @param previous  the note chosen last frame, for stickiness (null = none)
 * @param settings  the thumb melody settings
 */
export function melodySlot(angle: number, previous: number | null, settings: ThumbMelodySettings): number {
  const count = Math.max(1, Math.round(settings.notes));
  // Position along the range in "notes": 0 at lowAngle, `count` at highAngle.
  // (The range may run either way: lowAngle is usually the BIGGER angle.)
  const span = settings.highAngle - settings.lowAngle;
  const position = span === 0 ? 0 : ((angle - settings.lowAngle) / span) * count;

  let slot = clamp(Math.floor(position), 0, count - 1);

  // Stickiness: stay on the previous note until the angle is clearly past it.
  if (previous !== null && previous >= 0 && previous < count) {
    const reach = 0.5 + settings.stickiness;
    if (Math.abs(position - (previous + 0.5)) < reach) slot = previous;
  }
  return slot;
}

/**
 * Is the thumb out far enough to play the melody? Two thresholds, like the
 * fingers, so a thumb hovering near one value does not stutter.
 */
export function isThumbOut(extension: number, wasOut: boolean, settings: ThumbMelodySettings): boolean {
  return extension > (wasOut ? settings.offAt : settings.onAt);
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Melody notes that follow the chord (chord tones only, or the scale
//        starting from the chord's root).
//    [ ] Continuous thumb pitch (a small theremin on the thumb) instead of steps.
//    [ ] Thumb speed sets how loud each melody note is.
// =============================================================================
