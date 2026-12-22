// =============================================================================
//  settings/sounds/strings.ts  -  SOUND PRESET: STRINGS
// =============================================================================
//  New in v0.4. An ensemble of strings: five slightly out-of-tune sawtooth waves, a slow
//  bowed start and a long fade, with the top end rounded off.
//
//  What every number means is described in synth/sound-preset.ts. You can
//  also shape a sound with the Sound maker in the app and download it.
// =============================================================================

import type { SoundPreset } from '../../synth/sound-preset';

export const strings: SoundPreset = {
  id: 'strings',
  name: 'Strings',
  description: 'A slow, soft string section. Notes bow in gently.',

  wave: 'sawtooth',
  unison: 5,
  unisonSpreadCents: 28,

  envelope: {
    attack: 0.35,
    decay: 0.6,
    sustain: 0.85,
    release: 1.4,
  },

  filter: {
    darkHz: 400,
    brightHz: 4500,
    resonance: 0.7,
  },

  glideSeconds: 0.15,
  vibrato: { rateHz: 5, maxCents: 30 },
  reverb: { seconds: 3.2, maxMix: 0.7 },
  volumeDb: -16,
};
