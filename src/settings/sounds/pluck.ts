// =============================================================================
//  settings/sounds/pluck.ts  -  SOUND PRESET: PLUCK
// =============================================================================
//  A short, harp-like pluck. Each note is struck and dies away by itself, even
//  while the finger stays up (sustain is 0). Sliding a raised hand across the
//  keyboard strums through the notes like harp strings.
//
//  Because notes do not hold, this preset suits the 'retrigger' way of moving
//  between notes (the Performance and Free play presets) better than 'glide'.
//
//  What every number means is described in synth/sound-preset.ts.
// =============================================================================

import type { SoundPreset } from '../../synth/sound-preset';

export const pluck: SoundPreset = {
  id: 'pluck',
  name: 'Pluck',
  description: 'Short and harp-like. Each note is struck and dies away.',

  wave: 'sawtooth',
  unison: 1,
  unisonSpreadCents: 0,

  envelope: {
    attack: 0.004, //  an instant strike
    decay: 0.7, //     dies away over 0.7 seconds ...
    sustain: 0, //     ... to silence, even if the finger stays up
    release: 0.5,
  },

  filter: {
    darkHz: 600,
    brightHz: 5500,
    resonance: 2, //   a little ring at the filter's edge gives the "pluck" its bite
  },

  glideSeconds: 0.01, // practically no slide
  vibrato: { rateHz: 6, maxCents: 20 },
  reverb: { seconds: 2, maxMix: 0.55 },
  volumeDb: -11,
};
