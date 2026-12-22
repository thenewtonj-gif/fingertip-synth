// =============================================================================
//  settings/sounds/warm-pad.ts  -  SOUND PRESET: WARM PAD
// =============================================================================
//  A slow, wide, string-like wash. Notes swell in and ring on after the finger
//  comes down, so chords blend into each other. Forgiving of small timing and
//  tracking wobbles, and the best match for the sustain pedal.
//
//  What every number means is described in synth/sound-preset.ts.
// =============================================================================

import type { SoundPreset } from '../../synth/sound-preset';

export const warmPad: SoundPreset = {
  id: 'warm-pad',
  name: 'Warm pad',
  description: 'Slow, wide and string-like. Notes swell in and ring on.',

  wave: 'sawtooth', //        bright, string-like wave ...
  unison: 3, //               ... three of them, slightly out of tune, for width
  unisonSpreadCents: 22,

  envelope: {
    attack: 0.25, //   swells in over a quarter of a second
    decay: 0.6,
    sustain: 0.8, //   stays strong while the finger is up
    release: 1.8, //   rings on for almost two seconds
  },

  filter: {
    darkHz: 250, //     very soft and distant
    brightHz: 3800, //  never harsh, even fully open
    resonance: 1.2,
  },

  glideSeconds: 0.12, // a slower, singing slide between notes
  vibrato: { rateHz: 5, maxCents: 25 },
  reverb: { seconds: 4.5, maxMix: 0.75 },
  volumeDb: -17, //      buzzy waves sound louder, so this preset is trimmed down
};
