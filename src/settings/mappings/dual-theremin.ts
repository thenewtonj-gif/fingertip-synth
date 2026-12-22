// =============================================================================
//  settings/mappings/dual-theremin.ts  -  MAPPING PRESET: DUAL THEREMIN
// =============================================================================
//  New in v0.7.
//
//    BOTH HANDS     a theremin each. Every theremin gesture works on both:
//                     height           -> pitch (slides, with a gentle pull
//                                         toward the notes of the scale)
//                     open / close     -> sound on / off
//                     nearer / farther -> louder / softer
//                     shake sideways   -> vibrato
//                     pinch            -> harmony notes
//                     fan the fingers  -> brighter
//                     roll the hand    -> wah
//
//    The LEFT hand sings lower than the right, like the two ends of a piano:
//    by default the left hand's lowest note is C3, the right hand's C4, and
//    each covers two octaves (the "dualTheremin" block in
//    settings/settings.ts). The middle octave is shared, so the two hands
//    can sing in unison or in close harmony.
//
//    Each hand keeps to its own half of the screen; the note lines for each
//    hand are drawn on its half.
//
//  WHAT IS FIXED
//    As in Theremin + chords: key, sound, brightness and room come from the
//    panel. Both theremins use the "Theremin sound".
// =============================================================================

import type { MappingPreset } from '../../mapping/mapping';

export const dualThereminMapping: MappingPreset = {
  id: 'dual-theremin',
  name: 'Dual theremin (both hands sing)',
  howToPlay: [
    'Both hands are theremins: open a hand to sing, close it to stop.',
    'Higher hand = higher note. The left hand sings lower than the right.',
    'Nearer the camera = louder. Shake sideways for vibrato.',
    'Pinch: thumb+index = third above, thumb+middle = fifth above, thumb+ring = octave below.',
    'Fan the fingers = brighter, roll the hand = wah.',
    'Press D (or "Add drone") to keep the notes you are singing as a drone.',
  ],

  whoPlays: 'play-hand',
  fingers: [], // no finger notes: both hands are theremins
  noteMode: 'finger',
  onMove: 'retrigger',
  startWith: { layout: 'chord-zones', scale: 'major' },
  playArea: 'own-half',

  controlHand: 'theremin',
  playHand: 'theremin',

  routes: [],
  switches: [],
};
