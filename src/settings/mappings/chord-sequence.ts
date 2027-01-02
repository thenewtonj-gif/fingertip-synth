// =============================================================================
//  settings/mappings/chord-sequence.ts  -  MAPPING PRESET: CHORD SEQUENCE (i1.09)
// =============================================================================
//    The chords are written down beforehand ("Chord sequence" in the panel).
//    PLAYING HAND   the SHAPE of each chord: how high, how spread, which notes
//                   (music/note-modes/sequence-mode.ts)
//    CONTROL HAND   the DYNAMICS, as in the performance preset:
//                   height -> loudness, tilt -> brightness, nearness -> room
//                   (without the pinches and the pedal: the chords are fixed)
// =============================================================================

import type { MappingPreset } from '../../mapping/mapping';
import { performanceMapping } from './performance';

export const chordSequenceMapping: MappingPreset = {
  id: 'chord-sequence',
  name: 'Chord sequence (chords play, hands shape them)',
  howToPlay: [
    'Write or pick the chords under Chord sequence, then press Play sequence (A).',
    'Playing hand height: the chord moves lower or higher. Fan your fingers: its notes spread apart.',
    'Each finger is one note, index lowest. A fist is silence. One finger after another: a broken chord.',
    'Control hand height: loudness. Tilt: brightness. Closer: more room.',
    'Change chords "By hand": close your playing hand and open it for the next chord.',
  ],

  whoPlays: 'play-hand',
  fingers: ['index', 'middle', 'ring', 'pinky'], // the thumb adds the bass note through the Thumb menu
  noteMode: 'sequence',
  onMove: 'retrigger',
  startWith: { layout: 'chord-zones', scale: 'major' }, // (the keyboard is not drawn in this mode)
  playArea: 'own-half',

  routes: performanceMapping.routes,
  switches: [],
};
