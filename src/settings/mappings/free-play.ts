// =============================================================================
//  settings/mappings/free-play.ts  -  MAPPING PRESET: FREE PLAY
// =============================================================================
//  Both hands play. Every raised finger of either hand is its own note, up to
//  eight at once (ten with the Thumb menu on). There is no control hand, so nothing steers loudness
//  continuously; instead, how FAST a finger opens sets how loud its note is.
//
//  It starts on a pentatonic scale, where any group of notes sounds good,
//  which makes it the most forgiving way to explore.
// =============================================================================

import type { MappingPreset } from '../../mapping/mapping';

export const freePlayMapping: MappingPreset = {
  id: 'free-play',
  name: 'Free play (both hands)',
  howToPlay: [
    'Both hands play. Every raised finger is a note; curl a finger to stop it.',
    'Open a finger quickly for a loud note, slowly for a soft one.',
    'Spread your fingers for wide chords, bunch them for clusters.',
  ],

  whoPlays: 'both-hands',
  fingers: ['index', 'middle', 'ring', 'pinky'], // no thumb: set the Thumb menu in the app to add it
  noteMode: 'free',
  onMove: 'retrigger',
  startWith: { layout: 'double-rank', scale: 'pentatonic' },

  // No control hand here, so the controls simply rest at these values.
  controlDefaults: { dynamics: 0.85, brightness: 0.65, reverb: 0.35 },

  // Space for your own connections. Two ideas to try (remove the // to switch on):
  routes: [
    // The playing hand's openness brightens the sound:
    // { from: 'play.openness', to: 'brightness', inMin: 0.3, inMax: 1, outMin: 0.3, outMax: 1 },
    // Spreading the other hand's fingers adds vibrato:
    // { from: 'control.spread', to: 'vibrato', inMin: 0.5, inMax: 1 },
  ],
  switches: [],
};
