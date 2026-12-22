// =============================================================================
//  settings/sounds/index.ts  -  THE LIST OF SOUND PRESETS
// =============================================================================
//  The presets appear in the app's "Sound" menu in this order.
//
//  TO ADD A SOUND
//    1. Copy one of the sound files in this folder and change the numbers.
//    2. Import it here and add it to the SOUNDS list.
// =============================================================================

import type { SoundPreset } from '../../synth/sound-preset';
import { pluck } from './pluck';
import { softKeys } from './soft-keys';
import { warmPad } from './warm-pad';
import { brightLead } from './bright-lead';
import { strings } from './strings';
import { organ } from './organ';
import { flute } from './flute';
import { glassBell } from './glass-bell';
import { deepBass } from './deep-bass';
import { deepHouseChord, houseOrgan, housePad } from './house-pads';
import { thereminPure, thereminSound } from './theremin';
import { RECORDED_SOUNDS } from './instruments';

/**
 * The built-in sounds. Sounds you make with the Sound maker in the app are
 * added after these while the app runs (see synth/sound-library.ts).
 * Since v0.4 the theremin's own sound is in the list too, so the chords can
 * use it and the theremin can use any other.
 */
export const SOUNDS: SoundPreset[] = [
  // Synth sounds (made from waves; they can slide, so the theremin can use them)
  softKeys,
  warmPad,
  pluck,
  brightLead,
  strings,
  organ,
  flute,
  glassBell,
  deepBass,
  housePad, // v0.8: house music sounds (house-pads.ts)
  deepHouseChord,
  houseOrgan,
  thereminSound,
  thereminPure,
  // Recorded instruments (v0.4, settings/sounds/instruments.ts)
  ...RECORDED_SOUNDS,
];

/** Find a sound preset by its id. Complains loudly about ids that do not exist. */
export function findSound(id: string): SoundPreset {
  const sound = SOUNDS.find((s) => s.id === id);
  if (!sound) throw new Error(`No sound preset is called "${id}". Known sounds: ${SOUNDS.map((s) => s.id).join(', ')}.`);
  return sound;
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//  New sounds are new files in this folder, added to the SOUNDS list above.
//    [x] A bell, a bass, an organ, strings, a flute, a lead (v0.4).
//    [x] Make your own in the app: the Sound maker (v0.4).
//    [ ] Sampled instruments (piano, strings): need new fields in
//        synth/sound-preset.ts and a sampler in synth/engine.ts first.
//    [~] A different sound for each hand: the theremin hand has its own
//        sound since v0.3 (the "Theremin sound" menu since v0.4).
// =============================================================================
