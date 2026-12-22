// =============================================================================
//  settings/sounds/soft-keys.ts  -  SOUND PRESET: SOFT KEYS
// =============================================================================
//  A mellow, electric-piano-like tone. Notes speak at once, settle to a held
//  level while the finger stays up, and fade gently when it comes down.
//  A good all-rounder, and the default.
//
//  What every number means is described in synth/sound-preset.ts.
// =============================================================================

import type { SoundPreset } from '../../synth/sound-preset';

export const softKeys: SoundPreset = {
  id: 'soft-keys',
  name: 'Soft keys',
  description: 'Mellow and clear. Notes start at once and fade gently.',

  wave: 'triangle', //       soft wave shape
  unison: 1, //              a single clean wave
  unisonSpreadCents: 0,

  envelope: {
    attack: 0.01, //   starts almost instantly
    decay: 0.35, //    settles in a third of a second ...
    sustain: 0.6, //   ... to 60% while the finger is up
    release: 0.6, //   fades over 0.6 seconds after the finger comes down
  },

  filter: {
    darkHz: 500, //     brightness control at 0: quite muffled
    brightHz: 7000, //  brightness control at 1: open and clear
    resonance: 0.8, //  neutral
  },

  glideSeconds: 0.04, // a quick slide between notes
  vibrato: { rateHz: 5.5, maxCents: 35 },
  reverb: { seconds: 2.4, maxMix: 0.6 },
  volumeDb: -9,
};
