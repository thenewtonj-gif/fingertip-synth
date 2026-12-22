// =============================================================================
//  settings/mappings/performance.ts  -  MAPPING PRESET: PERFORMANCE
// =============================================================================
//  One hand PLAYS, the other hand CONTROLS, a little like a theremin.
//
//    PLAYING HAND   every raised finger is a note on the on-screen keyboard,
//                   which covers only the playing hand's half of the screen.
//                   The palm's height picks the row.
//    CONTROL HAND   height      -> loudness (a volume pedal in the air)
//                   fist        -> sustain pedal
//                   thumb+index -> sharp   (notes a half step higher)
//                   thumb+middle-> flat    (notes a half step lower)
//                   thumb+ring  -> next key (hold for a moment)
//                   tilt        -> brightness
//                   nearness    -> amount of room (reverb)
//
//  Since v0.2 the fist and pinches must be held about 0.12 s before they
//  count (settings.ts, mapping.switchOnMs), and the fist only works as a
//  sustain pedal when a chord is sounding (settings.ts, sustainGate).
//
//  Which hand plays is chosen in the app ("Playing hand"), so this preset
//  uses the role names 'play' and 'control' instead of 'left' and 'right'.
//
//  HOW TO READ AND CHANGE IT
//    Each line in `routes` and `switches` is one connection. To retune a
//    connection, change its numbers. To remove one, delete its line. To add
//    one, copy a line and change the names. All gesture names are listed in
//    features/signals.ts, all control names in types.ts (CONTROL_DEFAULTS).
// =============================================================================

import type { MappingPreset } from '../../mapping/mapping';

export const performanceMapping: MappingPreset = {
  id: 'performance',
  name: 'Performance (one hand plays, one controls)',
  howToPlay: [
    'Playing hand: raise a finger over a note to play it. Curl it to stop. Your palm height picks the row.',
    'Control hand height: loudness. Fist (while a chord sounds): sustain pedal.',
    'Control hand pinch, thumb to index: sharp. Thumb to middle: flat.',
    'Thumb to ring, held briefly: next key. Tilt: brightness. Closer: more room.',
  ],

  whoPlays: 'play-hand',
  fingers: ['index', 'middle', 'ring', 'pinky'], // no thumb: set the Thumb menu in the app to add it
  noteMode: 'free',
  onMove: 'retrigger',
  // 8 columns, because the keyboard now only fills half the screen.
  startWith: { layout: 'double-rank', scale: 'major', columns: 8 },
  playArea: 'own-half',

  // ---------------------------------------------------------------------------
  //  ROUTES: a gesture number steers a control smoothly
  // ---------------------------------------------------------------------------
  routes: [
    // HEIGHT of the control hand -> LOUDNESS.
    // y is 0 at the top of the screen and 1 at the bottom, so the range runs
    // "backwards": hand low (y = 0.85) is silent, hand high (y = 0.25) is full.
    { from: 'control.y', to: 'dynamics', inMin: 0.85, inMax: 0.25 },

    // TILT of the control hand -> BRIGHTNESS.
    // Rolling the hand from "leaning left" to "leaning right" opens the filter.
    { from: 'control.tilt', to: 'brightness', inMin: -0.5, inMax: 0.5, outMin: 0.2, outMax: 1 },

    // NEARNESS of the control hand -> ROOM.
    // "size" grows as the hand approaches the camera. Push in for more reverb.
    // (To reverse it, swap the two "in" numbers.)
    { from: 'control.size', to: 'reverb', inMin: 0.14, inMax: 0.3, outMin: 0.05, outMax: 0.9 },
  ],

  // ---------------------------------------------------------------------------
  //  SWITCHES: a gesture past a threshold turns something on
  // ---------------------------------------------------------------------------
  //  The four gestures are deliberately different hand SHAPES, so the tracker
  //  cannot confuse a pedal with a key change:
  //    fist  = all four fingers curled
  //    pinch = thumb touches one finger while at least two others stay open
  // ---------------------------------------------------------------------------
  switches: [
    // FIST -> SUSTAIN PEDAL. "openness" is 0 for a fist and 1 for a flat hand.
    { when: 'control.openness', below: 0.2, does: 'sustain' },

    // THUMB to INDEX (an "OK" sign) -> SHARP while held.
    { when: 'control.pinch.index', above: 0.7, does: 'sharp' },

    // THUMB to MIDDLE -> FLAT while held.
    { when: 'control.pinch.middle', above: 0.7, does: 'flat' },

    // THUMB to RING, held for 0.4 seconds -> step to the NEXT KEY (once).
    // The hold time stops a passing gesture from changing key by accident.
    { when: 'control.pinch.ring', above: 0.7, holdMs: 400, does: 'nextKey' },
  ],
};
