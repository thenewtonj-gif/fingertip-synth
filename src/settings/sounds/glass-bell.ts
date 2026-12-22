// =============================================================================
//  settings/sounds/glass-bell.ts  -  SOUND PRESET: GLASS BELL
// =============================================================================
//  New in v0.4. A glassy bell: a triangle wave through a ringing filter, a hard strike and
//  no held level, so each note dies away on its own, even with the finger up.
//
//  What every number means is described in synth/sound-preset.ts. You can
//  also shape a sound with the Sound maker in the app and download it.
// =============================================================================

import type { SoundPreset } from '../../synth/sound-preset';

export const glassBell: SoundPreset = {
  id: 'glass-bell',
  name: 'Glass bell',
  description: 'A bright, ringing bell. Notes die away by themselves.',

  wave: 'triangle',
  unison: 2,
  unisonSpreadCents: 6,

  envelope: {
    attack: 0.002,
    decay: 1.6,
    sustain: 0,
    release: 1.6,
  },

  filter: {
    darkHz: 1800,
    brightHz: 9000,
    resonance: 6,
  },

  glideSeconds: 0.0,
  vibrato: { rateHz: 4, maxCents: 15 },
  reverb: { seconds: 3.5, maxMix: 0.65 },
  volumeDb: -11,
};
