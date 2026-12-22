// =============================================================================
//  settings/sounds/bright-lead.ts  -  SOUND PRESET: BRIGHT LEAD
// =============================================================================
//  New in v0.4. A brassy, synth-lead tone: two slightly detuned sawtooth waves, a fast
//  start and a quick fade. Loud and clear enough to carry a tune over chords.
//
//  What every number means is described in synth/sound-preset.ts. You can
//  also shape a sound with the Sound maker in the app and download it.
// =============================================================================

import type { SoundPreset } from '../../synth/sound-preset';

export const brightLead: SoundPreset = {
  id: 'bright-lead',
  name: 'Bright lead',
  description: 'Buzzy and bold, cuts through. Good for melodies.',

  wave: 'sawtooth',
  unison: 2,
  unisonSpreadCents: 12,

  envelope: {
    attack: 0.01,
    decay: 0.2,
    sustain: 0.8,
    release: 0.25,
  },

  filter: {
    darkHz: 900,
    brightHz: 9000,
    resonance: 2.5,
  },

  glideSeconds: 0.06,
  vibrato: { rateHz: 5.5, maxCents: 40 },
  reverb: { seconds: 1.8, maxMix: 0.45 },
  volumeDb: -14,
};
