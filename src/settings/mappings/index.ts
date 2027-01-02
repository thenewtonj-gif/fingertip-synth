// =============================================================================
//  settings/mappings/index.ts  -  THE LIST OF MAPPING PRESETS
// =============================================================================
//  The presets appear in the app's "Way of playing" menu in this order.
//
//  TO ADD A PRESET
//    1. Copy one of the preset files in this folder and change it.
//    2. Import it here and add it to the MAPPINGS list.
// =============================================================================

import type { MappingPreset } from '../../mapping/mapping';
import { chordSequenceMapping } from './chord-sequence';
import { chordsMapping } from './chords';
import { dualThereminMapping } from './dual-theremin';
import { firstStepsMapping } from './first-steps';
import { freePlayMapping } from './free-play';
import { performanceMapping } from './performance';
import { thereminChordsMapping } from './theremin-chords';

// New presets go at the end, so the number keys keep picking the same ways of
// playing: Theremin + chords is key 5 (v0.3), Dual theremin key 6 (v0.7),
// Chord sequence key 7 (i1.09).
export const MAPPINGS: MappingPreset[] = [
  chordsMapping,
  performanceMapping,
  freePlayMapping,
  firstStepsMapping,
  thereminChordsMapping,
  dualThereminMapping,
  chordSequenceMapping,
];

/** Find a mapping preset by its id. Complains loudly about ids that do not exist. */
export function findMapping(id: string): MappingPreset {
  const mapping = MAPPINGS.find((m) => m.id === id);
  if (!mapping) throw new Error(`No mapping preset is called "${id}". Known presets: ${MAPPINGS.map((m) => m.id).join(', ')}.`);
  return mapping;
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//  New ways of playing are new files in this folder, added to the MAPPINGS
//  list above. Ideas:
//    [x] Chords, finger = note (built in v0.2: chords.ts).
//    [ ] Chords picked by the CONTROL hand, played by the other (waits
//        for music/note-modes/shape-mode.ts).
//    [x] Theremin + chords (built in v0.3: theremin-chords.ts).
//    [x] Theremin only: both hands sing (built in v0.7: dual-theremin.ts).
//    [ ] One hand sings, the other shapes its sound.
//    [ ] Drum pads: each finger tap triggers a different drum.
//    [ ] Measurement only: no sound, just an on-screen task (tap as fast as
//        you can, hold still) for recording sessions.
// =============================================================================
