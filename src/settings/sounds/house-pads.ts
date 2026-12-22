// =============================================================================
//  settings/sounds/house-pads.ts  -  SOUND PRESETS: HOUSE MUSIC PADS AND CHORDS
// =============================================================================
//  New in v0.8. Three sounds in the style of house music:
//
//    House pad          a wide, lush saw pad, like the long chords under a
//                       vocal house track. Hold chords and let them breathe.
//    Deep house chord   the short, warm, filtered chord stab of deep house:
//                       play a chord on the off-beat and let it bounce.
//    Organ stab         a bright, punchy 90s house organ: short, hollow and
//                       bouncy (square waves), great for rhythmic chords.
//
//  They are ordinary synth sounds (no recordings), so the theremin can use
//  them too, and the Sound maker can change them. What every number means is
//  described in synth/sound-preset.ts.
// =============================================================================

import type { SoundPreset } from '../../synth/sound-preset';

export const housePad: SoundPreset = {
  id: 'house-pad',
  name: 'House pad',
  description: 'Wide, lush saw pad for long house chords. Swells in, rings on.',
  wave: 'sawtooth',
  unison: 5, //             five detuned saws: the big, shimmering "supersaw" width
  unisonSpreadCents: 30,
  envelope: { attack: 0.12, decay: 0.9, sustain: 0.75, release: 1.4 },
  filter: { darkHz: 400, brightHz: 5200, resonance: 2.5 },
  glideSeconds: 0.08,
  vibrato: { rateHz: 4.5, maxCents: 15 },
  reverb: { seconds: 3.8, maxMix: 0.65 },
  volumeDb: -20, //         five saws are loud: trimmed down
};

export const deepHouseChord: SoundPreset = {
  id: 'deep-house-chord',
  name: 'Deep house chord',
  description: 'Short, warm, filtered chord stab. Play chords on the off-beat.',
  wave: 'sawtooth',
  unison: 3,
  unisonSpreadCents: 12,
  envelope: { attack: 0.008, decay: 0.35, sustain: 0.3, release: 0.45 },
  filter: { darkHz: 300, brightHz: 2600, resonance: 4.5 }, // a resonant, muffled filter: the deep house "wow"
  glideSeconds: 0.04,
  vibrato: { rateHz: 5, maxCents: 10 },
  reverb: { seconds: 2.6, maxMix: 0.5 },
  volumeDb: -16,
};

export const houseOrgan: SoundPreset = {
  id: 'house-organ',
  name: 'Organ stab',
  description: 'Bright, punchy 90s house organ. Short and bouncy.',
  wave: 'square',
  unison: 2,
  unisonSpreadCents: 7,
  envelope: { attack: 0.004, decay: 0.22, sustain: 0.25, release: 0.22 },
  filter: { darkHz: 700, brightHz: 6500, resonance: 2 },
  glideSeconds: 0.03,
  vibrato: { rateHz: 6, maxCents: 8 },
  reverb: { seconds: 1.8, maxMix: 0.4 },
  volumeDb: -19, //          square waves are loud: trimmed down
};
