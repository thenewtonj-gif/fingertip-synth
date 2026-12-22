// =============================================================================
//  settings/sounds/organ.ts  -  SOUND PRESET: ORGAN
// =============================================================================
//  New in v0.4. A hollow, steady organ tone: a square wave that sounds at full level for as
//  long as the finger is up and stops almost at once when it comes down.
//
//  What every number means is described in synth/sound-preset.ts. You can
//  also shape a sound with the Sound maker in the app and download it.
// =============================================================================

import type { SoundPreset } from '../../synth/sound-preset';

export const organ: SoundPreset = {
  id: 'organ',
  name: 'Organ',
  description: 'Steady and hollow, like a small electric organ.',

  wave: 'square',
  unison: 1,
  unisonSpreadCents: 0,

  envelope: {
    attack: 0.008,
    decay: 0.05,
    sustain: 1,
    release: 0.08,
  },

  filter: {
    darkHz: 700,
    brightHz: 5000,
    resonance: 0.8,
  },

  glideSeconds: 0.03,
  vibrato: { rateHz: 6.5, maxCents: 25 },
  reverb: { seconds: 1.6, maxMix: 0.4 },
  volumeDb: -15,
};
