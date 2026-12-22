// =============================================================================
//  synth/sound-library.ts  -  MODULE 7 (SYNTH): YOUR OWN SOUNDS
// =============================================================================
//  New in v0.4. The parts of the Sound maker that are not about the screen:
//
//    SOUND_FIELDS      every number of a sound, with a name, a sensible range
//                      and a one-line explanation. The Sound maker builds one
//                      slider per entry, so adding an entry here adds a slider.
//    cleanSound()      turns anything (a file someone loaded, an old saved
//                      sound) into a sound the engine can safely play: missing
//                      numbers get defaults, numbers out of range are clamped.
//    soundToJson()     a sound as a small text file, to share or keep
//    soundToPresetFile()  a sound as a TypeScript preset file, ready to drop
//                      into src/settings/sounds/ and make it built in
//    SoundLibrary      the sounds you saved. They are kept in the browser
//                      (localStorage), so they are still there next time you
//                      open the app on this computer and browser.
//
//  WHY THE BROWSER AND NOT A FILE
//    A web page may not write into your project folder. It can keep data in
//    the browser, and it can offer a file for download. The Sound maker does
//    both: saved sounds stay in the browser, and "Download" gives you a file.
//    To make a sound permanent and part of the code, download the preset
//    file (.ts) and follow the steps in docs/MANUAL.md, section 6.
// =============================================================================

import { clamp } from '../features/geometry';
import type { SoundPreset } from './sound-preset';

// -----------------------------------------------------------------------------
//  The fields of a sound, for sliders and for checking
// -----------------------------------------------------------------------------

/** The numeric fields of a sound, written as paths: 'envelope.attack'. */
export type SoundFieldPath =
  | 'unison'
  | 'unisonSpreadCents'
  | 'envelope.attack'
  | 'envelope.decay'
  | 'envelope.sustain'
  | 'envelope.release'
  | 'filter.darkHz'
  | 'filter.brightHz'
  | 'filter.resonance'
  | 'glideSeconds'
  | 'vibrato.rateHz'
  | 'vibrato.maxCents'
  | 'reverb.seconds'
  | 'reverb.maxMix'
  | 'volumeDb';

export type SoundField = {
  path: SoundFieldPath;
  /** The slider's name. */
  label: string;
  /** Which group of sliders it belongs to. */
  group: 'Tone' | 'Shape' | 'Brightness' | 'Movement' | 'Room and level';
  min: number;
  max: number;
  /** Smallest change. */
  step: number;
  /** Unit shown after the number. */
  unit: string;
  /**
   * true = the slider moves in ratios, not equal steps. Used for times and
   * frequencies, where 0.01 to 0.1 s matters as much as 1 to 10 s.
   */
  log?: boolean;
  /**
   * true = changing it rebuilds the sound (wave copies, room size). That
   * stops the notes sounding at that moment, so it happens when you let go of
   * the slider, not while you drag it.
   */
  rebuilds?: boolean;
  /** One line shown under the slider. */
  help: string;
};

export const SOUND_FIELDS: readonly SoundField[] = [
  { path: 'unison', label: 'Copies of the wave', group: 'Tone', min: 1, max: 7, step: 1, unit: '', rebuilds: true, help: '1 = clean. More = thicker, like several players.' },
  { path: 'unisonSpreadCents', label: 'Copies out of tune by', group: 'Tone', min: 0, max: 60, step: 1, unit: 'cents', rebuilds: true, help: 'How far apart the copies are tuned. 100 cents = a half step.' },
  { path: 'envelope.attack', label: 'Start (attack)', group: 'Shape', min: 0.001, max: 3, step: 0.001, unit: 's', log: true, help: 'Time to fade in. Short = a hit, long = a swell.' },
  { path: 'envelope.decay', label: 'Settle (decay)', group: 'Shape', min: 0.01, max: 4, step: 0.01, unit: 's', log: true, help: 'Time to fall from the peak to the held level.' },
  { path: 'envelope.sustain', label: 'Held level (sustain)', group: 'Shape', min: 0, max: 1, step: 0.01, unit: '', help: 'Loudness while the finger stays up. 0 = the note dies away by itself.' },
  { path: 'envelope.release', label: 'Fade out (release)', group: 'Shape', min: 0.01, max: 6, step: 0.01, unit: 's', log: true, help: 'Time to fade after the finger comes down.' },
  { path: 'filter.darkHz', label: 'Darkest', group: 'Brightness', min: 60, max: 8000, step: 1, unit: 'Hz', log: true, help: 'Filter opening at brightness 0. Lower = more muffled.' },
  { path: 'filter.brightHz', label: 'Brightest', group: 'Brightness', min: 200, max: 18000, step: 1, unit: 'Hz', log: true, help: 'Filter opening at brightness 1. The theremin always uses this one.' },
  { path: 'filter.resonance', label: 'Ring of the filter', group: 'Brightness', min: 0.1, max: 15, step: 0.1, unit: '', log: true, help: '0.7 = neutral, 4 = nasal, 10 = whistling.' },
  { path: 'glideSeconds', label: 'Slide between notes', group: 'Movement', min: 0, max: 1, step: 0.005, unit: 's', help: 'How long a note takes to slide to a new pitch.' },
  { path: 'vibrato.rateHz', label: 'Vibrato speed', group: 'Movement', min: 0.5, max: 12, step: 0.1, unit: 'per s', help: 'Wobbles per second.' },
  { path: 'vibrato.maxCents', label: 'Vibrato width', group: 'Movement', min: 0, max: 100, step: 1, unit: 'cents', help: 'Size of the wobble at full vibrato.' },
  { path: 'reverb.seconds', label: 'Room size', group: 'Room and level', min: 0.2, max: 10, step: 0.1, unit: 's', rebuilds: true, help: 'How long the room rings.' },
  { path: 'reverb.maxMix', label: 'Most room', group: 'Room and level', min: 0, max: 1, step: 0.01, unit: '', help: 'Share of room sound when the Room control is at the top.' },
  { path: 'volumeDb', label: 'Level', group: 'Room and level', min: -30, max: 0, step: 0.5, unit: 'dB', help: 'Overall loudness of this sound. Buzzy waves need lower levels.' },
];

/** The wave shapes, for the menu at the top of the Sound maker. */
export const WAVES: readonly SoundPreset['wave'][] = ['sine', 'triangle', 'square', 'sawtooth'];

/** Read one number of a sound by its path. */
export function getField(sound: SoundPreset, path: SoundFieldPath): number {
  const [first, second] = path.split('.');
  const value = second === undefined ? (sound as unknown as Record<string, number>)[first] : (sound as unknown as Record<string, Record<string, number>>)[first][second];
  return value;
}

/** A copy of the sound with one number changed (the original is left alone). */
export function setField(sound: SoundPreset, path: SoundFieldPath, value: number): SoundPreset {
  const copy = structuredClone(sound);
  const [first, second] = path.split('.');
  if (second === undefined) (copy as unknown as Record<string, number>)[first] = value;
  else (copy as unknown as Record<string, Record<string, number>>)[first][second] = value;
  return copy;
}

/** Slider position 0..1 for a value (for 'log' fields the scale is in ratios). */
export function sliderPosition(field: SoundField, value: number): number {
  if (field.log) return clamp(Math.log(value / field.min) / Math.log(field.max / field.min), 0, 1);
  return clamp((value - field.min) / (field.max - field.min), 0, 1);
}

/** The value for a slider position 0..1, rounded to the field's step. */
export function valueAtPosition(field: SoundField, position: number): number {
  const p = clamp(position, 0, 1);
  const raw = field.log ? field.min * Math.pow(field.max / field.min, p) : field.min + p * (field.max - field.min);
  return roundToStep(clamp(raw, field.min, field.max), field.step);
}

function roundToStep(value: number, step: number): number {
  const rounded = Math.round(value / step) * step;
  // Remove floating point dust: 0.30000000000000004 -> 0.3
  const decimals = Math.max(0, -Math.floor(Math.log10(step)));
  return Number(rounded.toFixed(decimals));
}

// -----------------------------------------------------------------------------
//  Making any input safe
// -----------------------------------------------------------------------------

/** A plain, middle-of-the-road sound used to fill in anything missing. */
const FALLBACK: SoundPreset = {
  id: 'my-sound',
  name: 'My sound',
  description: 'Made with the Sound maker.',
  wave: 'triangle',
  unison: 1,
  unisonSpreadCents: 0,
  envelope: { attack: 0.01, decay: 0.3, sustain: 0.6, release: 0.6 },
  filter: { darkHz: 500, brightHz: 7000, resonance: 0.8 },
  glideSeconds: 0.04,
  vibrato: { rateHz: 5.5, maxCents: 35 },
  reverb: { seconds: 2.4, maxMix: 0.6 },
  volumeDb: -9,
};

/** Turn a name into an id: "My Warm Bell!" -> "my-warm-bell". */
export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'my-sound';
}

/** An id based on `name` that is not in `taken`: "bell", "bell-2", "bell-3" ... */
export function uniqueId(name: string, taken: readonly string[]): string {
  const base = slugify(name);
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.includes(candidate)) return candidate;
  }
}

/**
 * Turn anything into a sound the engine can play safely.
 * Missing numbers are filled in, numbers outside the sliders' ranges are
 * pulled inside, the darkest filter setting is kept below the brightest, and
 * texts are shortened. Never throws for odd numbers; throws only if `input`
 * is not an object at all (for example, a file that is not a sound).
 */
export function cleanSound(input: unknown): SoundPreset {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new Error('This is not a sound file: it should contain one sound with settings such as "wave" and "envelope".');
  }
  const source = input as Record<string, unknown>;
  const text = (value: unknown, fallback: string, max: number) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : fallback);

  const name = text(source.name, FALLBACK.name, 40);
  let sound: SoundPreset = {
    ...structuredClone(FALLBACK),
    id: typeof source.id === 'string' && source.id.trim() ? slugify(source.id) : slugify(name),
    name,
    description: text(source.description, FALLBACK.description, 120),
    wave: WAVES.includes(source.wave as SoundPreset['wave']) ? (source.wave as SoundPreset['wave']) : FALLBACK.wave,
  };

  for (const field of SOUND_FIELDS) {
    const [first, second] = field.path.split('.');
    const holder = second === undefined ? source : (source[first] as Record<string, unknown> | undefined);
    const raw = holder && typeof holder === 'object' ? (holder as Record<string, unknown>)[second ?? first] : undefined;
    const value = typeof raw === 'number' && Number.isFinite(raw) ? raw : getField(FALLBACK, field.path);
    let safe = clamp(value, field.min, field.max);
    if (field.step === 1) safe = Math.round(safe);
    sound = setField(sound, field.path, safe);
  }

  // A recorded instrument: keep its folder and notes, if they look right.
  const samples = source.samples as { instrument?: unknown; notes?: unknown } | undefined;
  if (samples && typeof samples === 'object' && typeof samples.instrument === 'string' && /^[a-z0-9-]+$/.test(samples.instrument) && Array.isArray(samples.notes)) {
    const notes = samples.notes.filter((n): n is string => typeof n === 'string' && /^[A-G]s?\d$/.test(n));
    if (notes.length > 0) sound.samples = { instrument: samples.instrument, notes };
  }

  // The darkest setting must be below the brightest.
  if (sound.filter.darkHz >= sound.filter.brightHz) {
    sound = setField(sound, 'filter.darkHz', Math.max(60, Math.round(sound.filter.brightHz / 4)));
  }
  return sound;
}

// -----------------------------------------------------------------------------
//  Files
// -----------------------------------------------------------------------------

/** A sound as a small JSON text file (what "Download sound file" saves). */
export function soundToJson(sound: SoundPreset): string {
  return JSON.stringify({ fingertipSynthSound: 1, ...sound }, null, 2) + '\n';
}

/** Read a JSON sound file. Throws a readable error if it is not one. */
export function soundFromJson(textContent: string): SoundPreset {
  let parsed: unknown;
  try {
    parsed = JSON.parse(textContent);
  } catch {
    throw new Error('This file could not be read as a sound file (it is not JSON text).');
  }
  return cleanSound(parsed);
}

/** A name usable in code: "glass-bell" -> "glassBell", "2nd sound" -> "sound2ndSound". */
function variableName(id: string): string {
  const camel = id.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
  return /^[a-z]/.test(camel) ? camel : `sound${camel.charAt(0).toUpperCase()}${camel.slice(1)}`;
}

/**
 * A sound as a TypeScript preset file, in the same form as the built-in
 * sounds in src/settings/sounds/. Drop it into that folder and list it in
 * index.ts to make it built in.
 */
export function soundToPresetFile(sound: SoundPreset): string {
  const s = cleanSound(sound);
  const quote = (value: string) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  return `// =============================================================================
//  settings/sounds/${s.id}.ts  -  SOUND PRESET: ${s.name.toUpperCase()}
// =============================================================================
//  Made with the Sound maker in the app.
//
//  TO MAKE IT BUILT IN
//    1. Put this file in src/settings/sounds/
//    2. In src/settings/sounds/index.ts add the line
//         import { ${variableName(s.id)} } from './${s.id}';
//       and add ${variableName(s.id)} to the SOUNDS list.
//
//  What every number means is described in synth/sound-preset.ts.
// =============================================================================

import type { SoundPreset } from '../../synth/sound-preset';

export const ${variableName(s.id)}: SoundPreset = {
  id: ${quote(s.id)},
  name: ${quote(s.name)},
  description: ${quote(s.description)},

  wave: ${quote(s.wave)},
  unison: ${s.unison},
  unisonSpreadCents: ${s.unisonSpreadCents},

  envelope: {
    attack: ${s.envelope.attack},
    decay: ${s.envelope.decay},
    sustain: ${s.envelope.sustain},
    release: ${s.envelope.release},
  },

  filter: {
    darkHz: ${s.filter.darkHz},
    brightHz: ${s.filter.brightHz},
    resonance: ${s.filter.resonance},
  },

  glideSeconds: ${s.glideSeconds},
  vibrato: { rateHz: ${s.vibrato.rateHz}, maxCents: ${s.vibrato.maxCents} },
  reverb: { seconds: ${s.reverb.seconds}, maxMix: ${s.reverb.maxMix} },
  volumeDb: ${s.volumeDb},${
    s.samples ? `\n  samples: { instrument: ${quote(s.samples.instrument)}, notes: [${s.samples.notes.map(quote).join(', ')}] },` : ''
  }
};
`;
}

// -----------------------------------------------------------------------------
//  The library of saved sounds
// -----------------------------------------------------------------------------

/** The part of the browser's localStorage the library uses (tests pass a fake). */
export type KeyValueStore = { getItem(key: string): string | null; setItem(key: string, value: string): void };

export class SoundLibrary {
  private store: KeyValueStore | null;
  private key: string;
  private sounds: SoundPreset[] = [];

  /**
   * @param store  where to keep the sounds (the browser's localStorage), or
   *               null to keep them only while the page is open
   * @param key    the name they are stored under
   */
  constructor(store: KeyValueStore | null, key = 'fingertip-synth.sounds') {
    this.store = store;
    this.key = key;
    this.sounds = this.read();
  }

  /** The saved sounds, in the order they were saved. */
  list(): SoundPreset[] {
    return [...this.sounds];
  }

  /** Is this one of the saved (your own) sounds? */
  has(id: string): boolean {
    return this.sounds.some((s) => s.id === id);
  }

  /**
   * Save a sound. A sound with the same id replaces the old one. Returns the
   * sound as stored (cleaned).
   */
  save(sound: SoundPreset): SoundPreset {
    const clean = cleanSound(sound);
    const index = this.sounds.findIndex((s) => s.id === clean.id);
    if (index >= 0) this.sounds[index] = clean;
    else this.sounds.push(clean);
    this.write();
    return clean;
  }

  /** Remove a saved sound. */
  remove(id: string): void {
    this.sounds = this.sounds.filter((s) => s.id !== id);
    this.write();
  }

  private read(): SoundPreset[] {
    if (!this.store) return [];
    try {
      const parsed: unknown = JSON.parse(this.store.getItem(this.key) ?? '[]');
      if (!Array.isArray(parsed)) return [];
      const result: SoundPreset[] = [];
      for (const item of parsed) {
        try {
          result.push(cleanSound(item));
        } catch {
          // skip anything that is not a sound
        }
      }
      return result;
    } catch {
      return []; // unreadable: start with an empty library
    }
  }

  private write(): void {
    try {
      this.store?.setItem(this.key, JSON.stringify(this.sounds));
    } catch {
      // Storage full or blocked (private browsing): the sounds still work
      // until the page is closed.
    }
  }
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] More sound numbers: a second oscillator, noise, a filter envelope.
//        Add the field to synth/sound-preset.ts, teach synth/engine.ts to use
//        it, and add one entry to SOUND_FIELDS: the slider appears by itself.
//    [ ] Random sound button ("surprise me").
//    [ ] Share sounds between computers through a file folder or a link.
// =============================================================================
