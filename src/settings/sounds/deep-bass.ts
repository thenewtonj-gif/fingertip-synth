// =============================================================================
//  settings/sounds/deep-bass.ts  -  SOUND PRESET: DEEP BASS
// =============================================================================
//  New in v0.4. A round bass tone: a single sawtooth wave with most of its top end filtered
//  away, a firm start and a short fade. Sounds best on low chords.
//
//  What every number means is described in synth/sound-preset.ts. You can
//  also shape a sound with the Sound maker in the app and download it.
// =============================================================================

import type { SoundPreset } from '../../synth/sound-preset';

export const deepBass: SoundPreset = {
  id: 'deep-bass',
  name: 'Deep bass',
  description: 'Round and low-ish, with a firm start.',

  wave: 'sawtooth',
  unison: 1,
  unisonSpreadCents: 0,

  envelope: {
    attack: 0.005,
    decay: 0.25,
    sustain: 0.7,
    release: 0.2,
  },

  filter: {
    darkHz: 150,
    brightHz: 1500,
    resonance: 3,
  },

  glideSeconds: 0.03,
  vibrato: { rateHz: 5, maxCents: 20 },
  reverb: { seconds: 1.2, maxMix: 0.2 },
  volumeDb: -10,
};
