// =============================================================================
//  music/note-modes/index.ts  -  THE LIST OF NOTE MODES
// =============================================================================
//  One place that knows every note mode. A mapping preset names the mode it
//  wants ("noteMode: 'free'") and this file hands over the matching one.
//
//  TO ADD A MODE
//    1. Write it in its own file in this folder (copy free-mode.ts).
//    2. Add its name to NoteModeId in note-mode.ts.
//    3. Add one line to the `switch` below.
// =============================================================================

import { createFingerMode } from './finger-mode';
import { createFreeMode } from './free-mode';
import { createIntervalMode } from './interval-mode';
import type { NoteMode, NoteModeId } from './note-mode';
import { createSequenceMode } from './sequence-mode';
import { createShapeMode } from './shape-mode';

export function createNoteMode(id: NoteModeId): NoteMode {
  switch (id) {
    case 'free':
      return createFreeMode();
    case 'finger':
      return createFingerMode(); // finger = note: the palm picks a chord
    case 'shape':
      return createShapeMode(); // placeholder: silent until it is built
    case 'sequence':
      return createSequenceMode(); // written chords, shaped by the hand (i1.09)
    case 'interval':
      return createIntervalMode(); // placeholder: silent until it is built
  }
}

export type { NoteMode, NoteModeId, NoteModeInput, NoteSettings } from './note-mode';
