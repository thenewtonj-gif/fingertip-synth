// =============================================================================
//  settings/mappings/theremin-chords.ts  -  MAPPING PRESET: THEREMIN + CHORDS
// =============================================================================
//  New in v0.3.
//
//    PLAYING HAND   chords, exactly as in the chords preset: the palm picks a
//                   chord zone, each finger plays one note of it.
//                   (With "Thumb: Melody" the thumb adds a second melody.)
//    OTHER HAND     a THEREMIN: a smooth melody, no keys.
//                     height           -> pitch (slides, with a gentle pull
//                                         toward the notes of the scale)
//                     open / close     -> sound on / off
//                     nearer / farther -> louder / softer
//                     shake sideways   -> vibrato
//                     pinch (v0.5)     -> harmony: thumb+index a third above,
//                                         thumb+middle a fifth above,
//                                         thumb+ring an octave below
//                     fan the fingers  -> brighter (v0.5)
//                     roll the hand    -> wah (v0.5)
//                   Details and numbers: music/theremin.ts and the "theremin"
//                   block in settings/settings.ts.
//
//  WHAT IS FIXED
//    The other hand no longer controls anything, so loudness, brightness,
//    room and key do not change while playing. They come from the panel:
//    the Key menu, the Sound menu, and the Brightness and Room sliders under
//    Sound. There is no sustain pedal: each chord note rings out as long as
//    the chosen sound's release (Warm pad rings longest). Change them
//    between songs.
// =============================================================================

import type { MappingPreset } from '../../mapping/mapping';

export const thereminChordsMapping: MappingPreset = {
  id: 'theremin-chords',
  name: 'Theremin + chords (one hand sings, one plays chords)',
  howToPlay: [
    'Chord hand: move your palm into a chord box. Raise fingers to play its notes.',
    'Theremin hand: open it to sing, close it to stop. Higher hand = higher note.',
    'Theremin hand nearer the camera = louder. Shake it sideways for vibrato.',
    'Theremin hand pinch: thumb+index = third above, thumb+middle = fifth above, thumb+ring = octave below.',
    'Theremin hand: fan the fingers = brighter, roll the hand = wah.',
    'Key, sound, brightness and room stay fixed: change them in the panel.',
  ],

  whoPlays: 'play-hand',
  fingers: ['index', 'middle', 'ring', 'pinky'], // the thumb joins through the Thumb menu
  noteMode: 'finger',
  onMove: 'retrigger',
  startWith: { layout: 'chord-zones', scale: 'major' },
  playArea: 'own-half',

  // The other hand plays the theremin instead of controlling.
  controlHand: 'theremin',

  // No gesture controls anything: the panel's sliders set brightness and room.
  routes: [],
  switches: [],
};
