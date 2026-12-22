// =============================================================================
//  settings/sounds/theremin.ts  -  SOUND PRESET: THEREMIN (the melody voice)
// =============================================================================
//  New in v0.3. The starting sound of the theremin hand in "Theremin +
//  chords". Since v0.4 the "Theremin sound" menu can swap it for any other
//  sound; the "Sound" menu changes only the chords.
//
//  A singing tone: the note holds at full level as long as the hand stays
//  open (sustain 1), starts with a soft swell and fades quickly when the hand
//  closes. The vibrato numbers here set how fast and how wide
//  the wobble is at full depth; the hand decides how much of it is used.
//
//  What every number means is described in synth/sound-preset.ts.
//  Change the numbers to change the theremin's sound.
// =============================================================================

import type { SoundPreset } from '../../synth/sound-preset';

export const thereminSound: SoundPreset = {
  id: 'theremin',
  name: 'Theremin',
  description: 'A singing tone for the theremin hand. Fan your fingers to brighten it.',

  // Since v0.5 a sawtooth wave through a fairly closed filter instead of a
  // pure sine: at rest it sounds almost as soft, but it has overtones for the
  // brightness (finger spread) and the wah (hand roll) to work on. A pure
  // sine has none, so those would do nothing. The old sound is "Theremin
  // (pure)" below.
  wave: 'sawtooth',
  unison: 1,
  unisonSpreadCents: 0,

  envelope: {
    attack: 0.06, //   a soft swell, no click
    decay: 0.1,
    sustain: 1, //     holds at full level while the hand is open
    release: 0.25, //  fades quickly when the hand closes
  },

  filter: {
    darkHz: 350, //    fingers together: round and soft
    brightHz: 5000, // fingers fanned: bright and buzzy
    resonance: 1.2,
  },

  glideSeconds: 0.05, // only used if a command does not bring its own glide
  vibrato: { rateHz: 5.8, maxCents: 45 }, // full depth = almost half a half step either way
  reverb: { seconds: 2.4, maxMix: 0.6 }, //  not used: the room is shared with the chords
  volumeDb: -14,
};

/** The v0.3 theremin sound: a pure sine. Brightness and wah do almost nothing on it. */
export const thereminPure: SoundPreset = {
  ...thereminSound,
  id: 'theremin-pure',
  name: 'Theremin (pure)',
  description: 'A pure sine, like a classic theremin. Brightness and wah barely change it.',
  wave: 'sine',
  filter: { darkHz: 2000, brightHz: 3000, resonance: 0.7 },
  volumeDb: -6,
};
