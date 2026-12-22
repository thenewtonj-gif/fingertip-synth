// =============================================================================
//  settings/sounds/instruments.ts  -  RECORDED INSTRUMENTS (new in v0.4)
// =============================================================================
//  Sounds made from recordings of real instruments instead of a wave. Each
//  one names a folder in public/samples/ and the recorded notes in it. The
//  sampler plays the nearest recording, re-pitched, for every note.
//
//  WHAT YOU CAN CHANGE HERE
//    attack    seconds to fade in. Small = the instrument's own strike
//    release   seconds to fade out after the finger comes down
//    darkHz, brightHz   the range of the brightness control
//    room      how big the room is and how much of it the Room control adds
//    volumeDb  overall level (0 = full, -6 = half as strong)
//  The recording itself decides the rest: a piano note dies away by itself,
//  a violin note lasts a few seconds. There is no vibrato and no slide.
//
//  ADD ANOTHER INSTRUMENT
//    1. Make a folder public/samples/<name>/ with mp3 files named after their
//       notes: C4.mp3, Ds4.mp3 (D sharp 4), Fs4.mp3 ... A few notes per
//       octave is enough.
//    2. Copy one of the entries below, change the folder name and the notes.
//    3. Add it to the SOUNDS list in index.ts.
//
//  WHERE THE RECORDINGS COME FROM
//    The tonejs-instruments sample library by Nicholas Brosowsky, built from
//    public domain recordings. Licence: Creative Commons Attribution 3.0
//    (CC BY 3.0). See public/samples/CREDITS.md.
// =============================================================================

import type { SoundPreset } from '../../synth/sound-preset';

/** The few numbers that matter for a recorded instrument. */
type RecordedInstrument = {
  id: string;
  name: string;
  description: string;
  instrument: string;
  notes: string[];
  attack: number;
  release: number;
  darkHz: number;
  brightHz: number;
  room: { seconds: number; maxMix: number };
  volumeDb: number;
};

/**
 * Turn the short description into a full sound preset. The wave numbers are
 * filled with neutral values: the engine does not use them for recordings
 * (and the theremin, which cannot use recordings, never gets these sounds).
 */
function recorded(r: RecordedInstrument): SoundPreset {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    wave: 'triangle',
    unison: 1,
    unisonSpreadCents: 0,
    envelope: { attack: r.attack, decay: 0.3, sustain: 1, release: r.release },
    filter: { darkHz: r.darkHz, brightHz: r.brightHz, resonance: 0.7 },
    glideSeconds: 0,
    vibrato: { rateHz: 5, maxCents: 0 },
    reverb: r.room,
    volumeDb: r.volumeDb,
    samples: { instrument: r.instrument, notes: r.notes },
  };
}

export const piano: SoundPreset = recorded({
  id: 'rec-piano',
  name: 'Piano',
  description: 'A grand piano. Notes ring and fade by themselves.',
  instrument: 'piano',
  notes: ['A1', 'C2', 'Ds2', 'Fs2', 'A2', 'C3', 'Ds3', 'Fs3', 'A3', 'C4', 'Ds4', 'Fs4', 'A4', 'C5', 'Ds5', 'Fs5', 'A5', 'C6', 'Ds6', 'Fs6', 'A6', 'C7', 'Ds7'],
  attack: 0.005,
  release: 1.2,
  darkHz: 800,
  brightHz: 12000,
  room: { seconds: 2.4, maxMix: 0.5 },
  volumeDb: -4,
});

export const nylonGuitar: SoundPreset = recorded({
  id: 'rec-guitar-nylon',
  name: 'Nylon guitar',
  description: 'A classical guitar, plucked. Short and warm.',
  instrument: 'guitar-nylon',
  notes: ['B1', 'D2', 'Fs2', 'A2', 'Cs3', 'E3', 'G3', 'B3', 'Ds4', 'Fs4', 'A4', 'Cs5', 'E5', 'G5', 'As5'],
  attack: 0.005,
  release: 0.8,
  darkHz: 700,
  brightHz: 9000,
  room: { seconds: 2.0, maxMix: 0.45 },
  volumeDb: -2,
});

export const harp: SoundPreset = recorded({
  id: 'rec-harp',
  name: 'Harp',
  description: 'A concert harp. Bright plucks that ring on.',
  instrument: 'harp',
  notes: ['B1', 'D2', 'F2', 'A2', 'C3', 'E3', 'G3', 'B3', 'D4', 'F4', 'A4', 'C5', 'E5', 'G5', 'B5', 'D6', 'F6', 'A6', 'D7'],
  attack: 0.005,
  release: 1.5,
  darkHz: 800,
  brightHz: 12000,
  room: { seconds: 3.0, maxMix: 0.55 },
  volumeDb: -3,
});

export const violin: SoundPreset = recorded({
  id: 'rec-violin',
  name: 'Violin',
  description: 'A bowed violin. Best for high melodies.',
  instrument: 'violin',
  notes: ['G3', 'C4', 'E4', 'G4', 'C5', 'E5', 'G5', 'C6', 'E6', 'G6', 'C7'],
  attack: 0.06,
  release: 0.6,
  darkHz: 700,
  brightHz: 10000,
  room: { seconds: 2.6, maxMix: 0.55 },
  volumeDb: -6,
});

export const cello: SoundPreset = recorded({
  id: 'rec-cello',
  name: 'Cello',
  description: 'A bowed cello. Deep and warm, for low chords.',
  instrument: 'cello',
  notes: ['C2', 'Ds2', 'G2', 'As2', 'Cs3', 'E3', 'G3', 'As3', 'Cs4', 'E4', 'G4', 'As4'],
  attack: 0.05,
  release: 0.6,
  darkHz: 400,
  brightHz: 7000,
  room: { seconds: 2.6, maxMix: 0.5 },
  volumeDb: -4,
});

export const sampledFlute: SoundPreset = recorded({
  id: 'rec-flute',
  name: 'Flute (recorded)',
  description: 'A real flute. Breathy and clear.',
  instrument: 'flute',
  notes: ['C4', 'E4', 'A4', 'C5', 'E5', 'A5', 'C6', 'E6', 'A6', 'C7'],
  attack: 0.04,
  release: 0.4,
  darkHz: 900,
  brightHz: 10000,
  room: { seconds: 2.4, maxMix: 0.5 },
  volumeDb: -5,
});

export const clarinet: SoundPreset = recorded({
  id: 'rec-clarinet',
  name: 'Clarinet',
  description: 'A clarinet. Round and woody.',
  instrument: 'clarinet',
  notes: ['D3', 'F3', 'As3', 'D4', 'F4', 'As4', 'D5', 'F5', 'As5', 'D6', 'Fs6'],
  attack: 0.03,
  release: 0.4,
  darkHz: 600,
  brightHz: 9000,
  room: { seconds: 2.2, maxMix: 0.45 },
  volumeDb: -5,
});

export const saxophone: SoundPreset = recorded({
  id: 'rec-saxophone',
  name: 'Saxophone',
  description: 'An alto saxophone. Warm and reedy.',
  instrument: 'saxophone',
  notes: ['Cs3', 'E3', 'G3', 'As3', 'Cs4', 'E4', 'G4', 'As4', 'Cs5', 'E5', 'G5'],
  attack: 0.02,
  release: 0.4,
  darkHz: 600,
  brightHz: 9000,
  room: { seconds: 2.0, maxMix: 0.4 },
  volumeDb: -6,
});

export const trumpet: SoundPreset = recorded({
  id: 'rec-trumpet',
  name: 'Trumpet',
  description: 'A trumpet. Bright and bold.',
  instrument: 'trumpet',
  notes: ['C3', 'F3', 'A3', 'Ds4', 'G4', 'D5', 'F5', 'A5', 'C6'],
  attack: 0.02,
  release: 0.35,
  darkHz: 700,
  brightHz: 10000,
  room: { seconds: 2.2, maxMix: 0.45 },
  volumeDb: -7,
});

export const xylophone: SoundPreset = recorded({
  id: 'rec-xylophone',
  name: 'Xylophone',
  description: 'A xylophone. Short, wooden, bright.',
  instrument: 'xylophone',
  notes: ['G4', 'C5', 'G5', 'C6', 'G6', 'C7'],
  attack: 0.002,
  release: 0.6,
  darkHz: 1000,
  brightHz: 14000,
  room: { seconds: 1.8, maxMix: 0.4 },
  volumeDb: -4,
});

export const electricBass: SoundPreset = recorded({
  id: 'rec-bass-electric',
  name: 'Electric bass',
  description: 'An electric bass guitar. Low and punchy.',
  instrument: 'bass-electric',
  notes: ['As1', 'Cs2', 'E2', 'G2', 'As2', 'Cs3', 'E3', 'G3', 'As3', 'Cs4', 'E4', 'G4', 'As4', 'Cs5'],
  attack: 0.005,
  release: 0.4,
  darkHz: 200,
  brightHz: 5000,
  room: { seconds: 1.2, maxMix: 0.2 },
  volumeDb: -2,
});

/** All recorded instruments, in menu order. */
export const RECORDED_SOUNDS: SoundPreset[] = [piano, nylonGuitar, harp, violin, cello, sampledFlute, clarinet, saxophone, trumpet, xylophone, electricBass];
