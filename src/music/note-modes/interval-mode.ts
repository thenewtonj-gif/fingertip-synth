// =============================================================================
//  music/note-modes/interval-mode.ts  -  PLACEHOLDER: INTERVAL MODE
// =============================================================================
//  STATUS: not built yet. This file reserves the slot and records the plan.
//
//  THE IDEA
//    The DISTANCE between two fingertips sets the musical interval between two
//    notes. A narrow pinch is a third, a wide spread is an octave. This is the
//    mode that uses the "distances between fingertips" idea most directly.
//
//  A FIRST VERSION COULD WORK LIKE THIS
//    1. The thumb's position on the keyboard picks the lower note (the root).
//    2. The thumb-to-index distance, in hand sizes, picks how many scale steps
//       higher the second note is:
//         up to 0.4 -> a third,  0.4 to 0.7 -> a fifth,  above 0.7 -> an octave
//       (use sticky boundaries, as the keyboard cells do).
//    3. Thumb-to-middle distance could add a third note the same way.
//
//  WHAT IT CAN USE THAT ALREADY EXISTS
//    - hand.tipGaps[a][b]  every fingertip distance, already in hand sizes
//    - scaleNote()         walks any number of steps up the current scale
//
//  HOW TO BUILD IT
//    Copy the structure of free-mode.ts, keep its rules for starting and
//    stopping notes, and replace the pitch of the second voice with
//    "root plus the interval chosen by the distance".
//    Then set `ready: true` below and choose noteMode: 'interval' in a mapping preset.
// =============================================================================

import type { NoteMode } from './note-mode';

export function createIntervalMode(): NoteMode {
  return {
    id: 'interval',
    ready: false, // flip to true once update() really makes notes

    update() {
      // TODO: read tipGaps, choose the interval, return two or three notes.
      return []; // an empty list means silence
    },

    reset() {
      // TODO: forget which interval was sounding.
    },
  };
}
