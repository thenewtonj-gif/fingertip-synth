// =============================================================================
//  music/note-modes/shape-mode.ts  -  PLACEHOLDER: SHAPE MODE
// =============================================================================
//  STATUS: not built yet. This file reserves the slot and records the plan.
//
//  THE IDEA
//    The control hand picks the CHORD, the playing hand PLAYS it. The easiest
//    mode to sound musical in, because every note is already part of a chord.
//
//  A FIRST VERSION COULD WORK LIKE THIS
//    1. Count the raised fingers of the control hand:
//         1 finger -> chord I,  2 -> IV,  3 -> V,  4 -> vi   (in the current key)
//    2. Build that chord with the music theory module (a triad: scale steps
//       0, 2 and 4 above the chord's root).
//    3. Each raised finger of the playing hand plays one chord note; the
//       height of the playing hand picks the octave, or strums through them.
//    4. Spreading the playing hand adds the 7th.
//
//  WHAT IT NEEDS THAT DOES NOT EXIST YET
//    - a chord builder in music/theory.ts (see its "space for later" list)
//    - a count of raised fingers (easy: count extension values above raiseOn)
//
//  HOW TO BUILD IT
//    Copy the structure of free-mode.ts. Replace the "which cell is the
//    fingertip over" step with "which chord note does this finger get".
//    Then set `ready: true` below and choose noteMode: 'shape' in a mapping preset.
// =============================================================================

import type { NoteMode } from './note-mode';

export function createShapeMode(): NoteMode {
  return {
    id: 'shape',
    ready: false, // flip to true once update() really makes notes

    update() {
      // TODO: build the chord and hand out its notes (see the plan above).
      return []; // an empty list means silence
    },

    reset() {
      // TODO: forget which chord and which notes were sounding.
    },
  };
}
