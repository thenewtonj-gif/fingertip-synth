// =============================================================================
//  addons/addon.ts  -  THE SLOT THAT LATER MODULES PLUG INTO
// =============================================================================
//  WHAT AN ADD-ON IS
//    A self-contained extra that watches the finished frames and does
//    something of its own with them: measure, count, send data elsewhere, run
//    an exercise. It sits BESIDE the instrument, not inside it:
//
//      camera -> tracking -> signal -> features -> mapping -> music -> synth
//                                                                 |
//                                               finished frame ---+--> add-ons
//
//    An add-on can read everything in the frame (raw hands, smoothed hands,
//    features, controls, notes) but the instrument never depends on it.
//    Remove an add-on and the instrument plays exactly as before.
//
//  WHEN TO WRITE AN ADD-ON, AND WHEN NOT
//    Add-on:        "also do X with the data"  (tap test, tremor meter, MIDI out,
//                   streaming to Python, practice games)
//    Not an add-on: changing how the instrument itself works. That belongs in
//                   the module concerned (a new note mode, a new feature ...).
//
//  THE CONTRACT
//    An add-on is an object with a name and any of the optional functions
//    below. Leave out the ones you do not need.
// =============================================================================

import type { HandFrame } from '../types';

export type AddOn = {
  /** Short name used in settings, e.g. 'tap-counter'. */
  id: string;
  /** Name shown on screen. */
  name: string;

  /** Called after every camera frame, with everything the pipeline produced. */
  onFrame?(frame: HandFrame): void;

  /**
   * Lines of text to show in the "Show numbers" panel. Called a few times a
   * second, so keep it cheap.
   */
  report?(): string[];

  /**
   * A summary to save into the session info file when a recording stops.
   * Return any plain data (numbers, text, lists).
   */
  summary?(): Record<string, unknown>;

  /** Called when a recording starts, and whenever the add-on should start over. */
  reset?(): void;
};
