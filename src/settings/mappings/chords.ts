// =============================================================================
//  settings/mappings/chords.ts  -  MAPPING PRESET: CHORDS (FINGER = NOTE)
// =============================================================================
//  New in v0.2, and the preset the app starts with.
//
//    PLAYING HAND   the PALM picks a chord zone (C, Dm, Em, F, G, Am ...)
//                   each FINGER plays one note of that chord:
//                     index = root, middle = third, ring = fifth, pinky = octave
//                   (change this in settings.ts, notes.fingerTones)
//                   palm higher = the same chords an octave up
//    CONTROL HAND   exactly as in the performance preset:
//                   height -> loudness, fist -> sustain (only on a chord),
//                   thumb+index -> sharp, thumb+middle -> flat,
//                   thumb+ring held -> next key, tilt -> brightness,
//                   nearness -> room
//
//  WHY: with a keyboard grid, fingers could not reach every cell and
//  often landed two to a cell. Here fingertip positions do not matter, only
//  which fingers are raised and where the palm is. See
//  music/note-modes/finger-mode.ts for the details.
// =============================================================================

import type { MappingPreset } from '../../mapping/mapping';
import { performanceMapping } from './performance';

export const chordsMapping: MappingPreset = {
  id: 'chords',
  name: 'Chords: finger = note (one hand plays, one controls)',
  howToPlay: [
    'Playing hand: move your palm into a chord box. Raise fingers to play its notes.',
    'Index = root, middle = third, ring = fifth, pinky = octave. Palm higher = octave up.',
    'Control hand height: loudness. Fist (while a chord sounds): sustain pedal.',
    'Control hand pinch, thumb to index: sharp. Thumb to middle: flat. Thumb to ring, held: next key.',
  ],

  whoPlays: 'play-hand',
  fingers: ['index', 'middle', 'ring', 'pinky'], // the thumb joins through the Thumb menu (bass note or melody)
  noteMode: 'finger',
  onMove: 'retrigger', // moving to another chord re-strikes the raised fingers
  startWith: { layout: 'chord-zones', scale: 'major' },
  playArea: 'own-half',

  // The control hand does exactly what it does in the performance preset.
  // (Copied from there, so changing performance.ts changes both.)
  routes: performanceMapping.routes,
  switches: performanceMapping.switches,
};
