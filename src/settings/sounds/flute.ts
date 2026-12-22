// =============================================================================
//  settings/sounds/flute.ts  -  SOUND PRESET: FLUTE
// =============================================================================
//  New in v0.4. A flute-like tone: a pure sine wave with a short soft start, held at full
//  level, and a fast vibrato that is nice to add with the vibrato control.
//
//  What every number means is described in synth/sound-preset.ts. You can
//  also shape a sound with the Sound maker in the app and download it.
// =============================================================================

import type { SoundPreset } from '../../synth/sound-preset';

export const flute: SoundPreset = {
  id: 'flute',
  name: 'Flute',
  description: 'Pure and breathy. Soft start, gentle vibrato.',

  wave: 'sine',
  unison: 1,
  unisonSpreadCents: 0,

  envelope: {
    attack: 0.07,
    decay: 0.1,
    sustain: 0.95,
    release: 0.3,
  },

  filter: {
    darkHz: 1500,
    brightHz: 6000,
    resonance: 0.7,
  },

  glideSeconds: 0.08,
  vibrato: { rateHz: 5.2, maxCents: 35 },
  reverb: { seconds: 2.2, maxMix: 0.5 },
  volumeDb: -6,
};
