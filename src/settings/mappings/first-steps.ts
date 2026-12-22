// =============================================================================
//  settings/mappings/first-steps.ts  -  MAPPING PRESET: FIRST STEPS
// =============================================================================
//  The simplest possible instrument, and the project's first milestone:
//  ONE finger. Point with the index finger of the playing hand.
//
//      left / right  -> which note      (a single row of notes)
//      up / down     -> how loud        (high = loud, low = silent)
//      make a fist   -> silence
//
//  Use it to check that everything works end to end, and as the smallest
//  example of a mapping preset: one route, no switches.
// =============================================================================

import type { MappingPreset } from '../../mapping/mapping';

export const firstStepsMapping: MappingPreset = {
  id: 'first-steps',
  name: 'First steps (one finger)',
  howToPlay: [
    'Point with the index finger of your playing hand.',
    'Move left and right to change the note, up and down to change the loudness.',
    'Curl the finger (or make a fist) to stop.',
  ],

  whoPlays: 'play-hand',
  fingers: ['index'], //   only the index finger plays
  noteMode: 'free',
  onMove: 'glide', //      slide between notes instead of restarting them
  startWith: { layout: 'single-row', scale: 'pentatonic' },

  routes: [
    // HEIGHT of the index fingertip -> LOUDNESS.
    // y runs from 0 (top) to 1 (bottom): fingertip low = silent, high = full.
    { from: 'play.index.y', to: 'dynamics', inMin: 0.9, inMax: 0.2 },
  ],
  switches: [],
};
