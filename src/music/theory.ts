// =============================================================================
//  music/theory.ts  -  MODULE 6 (MUSIC), PART A: MUSIC THEORY
// =============================================================================
//  WHAT THIS FILE DOES
//    Knows about notes, keys and scales, and nothing about hands or sound.
//    It answers questions such as "what is the 5th note of D major?" and
//    "how many vibrations per second is A4?".
//
//  NOTES AS NUMBERS (MIDI)
//    Every note gets a whole number, the standard MIDI note number:
//      60 = middle C (written C4), 61 = C#4, 62 = D4, ... 72 = C5.
//    Going up by 1 is one half step (the next key on a piano, black or white).
//    Going up by 12 is one octave. Numbers make the maths easy; names are only
//    for showing on screen.
//
//  GOOD THINGS TO TWEAK
//    SCALES      add a scale by adding one line (see below).
//    KEY_CYCLE   the order in which the "next key" gesture steps through keys.
//    TUNING_A4   the pitch of the A above middle C (440 Hz is the standard).
// =============================================================================

// -----------------------------------------------------------------------------
//  Tuning
// -----------------------------------------------------------------------------

/** Frequency of A4 (MIDI note 69) in hertz. */
export const TUNING_A4 = 440;

/** Turn a MIDI note number into a frequency in hertz. Fractions are allowed (for bends). */
export function midiToFrequency(midi: number): number {
  // Every 12 half steps up doubles the frequency.
  return TUNING_A4 * Math.pow(2, (midi - 69) / 12);
}

// -----------------------------------------------------------------------------
//  Scales
// -----------------------------------------------------------------------------
//  A scale is written as the half steps above the key note that belong to it.
//  Major: 0 2 4 5 7 9 11  ->  in C that is  C D E F G A B.
//  To add a scale, add a line. It appears in the app's scale menu by itself.
// -----------------------------------------------------------------------------

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 2, 4, 7, 9], //          five notes, hard to make sound bad
  'minor pentatonic': [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  'harmonic minor': [0, 2, 3, 5, 7, 8, 11],
  'whole tone': [0, 2, 4, 6, 8, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], // every half step
} satisfies Record<string, readonly number[]>;

/** The name of one scale: 'major' | 'minor' | ... */
export type ScaleName = keyof typeof SCALES;

/** All scale names, for menus. */
export const SCALE_NAMES = Object.keys(SCALES) as ScaleName[];

// -----------------------------------------------------------------------------
//  Keys
// -----------------------------------------------------------------------------

/** The twelve keys, in piano order starting from C. Position in this list = half steps above C. */
export const KEY_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/** The name of one key: 'C' | 'Db' | ... */
export type KeyName = (typeof KEY_NAMES)[number];

/**
 * The order the "next key" gesture walks through: the circle of fifths.
 * Each step changes only one note of the scale, so key changes sound smooth.
 */
export const KEY_CYCLE: readonly KeyName[] = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'Db', 'Ab', 'Eb', 'Bb', 'F'];

/** How many half steps a key note is above C (C = 0, Db = 1, ... B = 11). */
export function keyToPitchClass(key: KeyName): number {
  return KEY_NAMES.indexOf(key);
}

/** The key after (step = 1) or before (step = -1) the given one in KEY_CYCLE. */
export function stepKey(key: KeyName, step: number): KeyName {
  const position = KEY_CYCLE.indexOf(key);
  return KEY_CYCLE[wrap(position + step, KEY_CYCLE.length)];
}

// -----------------------------------------------------------------------------
//  Note names
// -----------------------------------------------------------------------------

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const LETTERS = 'CDEFGAB';

/** How many half steps each note letter is above C. */
const LETTER_HALF_STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Keys whose notes are normally written with flats (Bb) instead of sharps (A#). */
const FLAT_KEYS: readonly KeyName[] = ['F', 'Bb', 'Eb', 'Ab', 'Db'];

/**
 * ENHARMONIC SPELLINGS (i1.02). One piano key can have two names: C# and Db
 * sound the same. Which one is shown (the "Note names" menu):
 *   'key'     the one a musician would write in this key and scale: Eb in
 *             C minor, D# in E major, even E# in F# major
 *   'sharps'  always C#        'flats'  always Db
 *   'both'    C#/Db
 */
export type Spelling = 'key' | 'sharps' | 'flats' | 'both';
export const SPELLINGS: readonly { id: Spelling; name: string }[] = [
  { id: 'key', name: 'As the key writes them' },
  { id: 'both', name: 'Both: C#/Db' },
  { id: 'sharps', name: 'Sharps: C#' },
  { id: 'flats', name: 'Flats: Db' },
];

/** The spelling in use, and the scale it follows. One for the whole app, because names are made in many places. */
let spelling: Spelling = 'key';
let spellingScale: ScaleName | null = null;

export function setSpelling(newSpelling: Spelling, scale: ScaleName | null): void {
  spelling = newSpelling;
  spellingScale = scale;
}

/**
 * The twelve note names as written in a key and scale. The seven notes of a
 * scale use the seven letters once each (that is why F# major has an E#, not
 * an F). If the key's own name would need double sharps or flats, its other
 * name is used: "Db minor" is written as C# minor.
 */
export function namesInKey(key: KeyName, scale: ScaleName): string[] {
  const steps: readonly number[] = SCALES[scale];
  // Shorter and longer scales are written like the seven-note scale they come from.
  const minor = steps.includes(3) && !steps.includes(4);
  const seven: readonly number[] = steps.length === 7 ? steps : minor ? SCALES.minor : SCALES.major;
  const root = keyToPitchClass(key);

  let best: { names: Map<number, string>; accidentals: number; flats: boolean } | null = null;
  for (const tonic of new Set([key, FLAT_NAMES[root], SHARP_NAMES[root]])) {
    const names = new Map<number, string>();
    let accidentals = 0;
    let flats = false;
    let writable = true;
    seven.forEach((halfSteps, i) => {
      const letter = LETTERS[(LETTERS.indexOf(tonic[0]) + i) % 7];
      const pitch = wrap(root + halfSteps, 12);
      const shift = wrap(pitch - LETTER_HALF_STEPS[letter] + 6, 12) - 6; // -1 = flat, +1 = sharp
      if (Math.abs(shift) > 1) writable = false;
      if (shift < 0) flats = true;
      accidentals += Math.abs(shift);
      names.set(pitch, letter + (shift > 0 ? '#' : shift < 0 ? 'b' : ''));
    });
    if (writable && (!best || accidentals < best.accidentals)) best = { names, accidentals, flats };
  }
  const flats = best ? best.flats : FLAT_KEYS.includes(key);
  // Notes outside the scale take sharps or flats, like the notes inside it.
  return (flats ? FLAT_NAMES : SHARP_NAMES).map((plain, pitch) => best?.names.get(pitch) ?? plain);
}

/**
 * The other name of a note or chord: "C#" -> "Db", "Bbm7" -> "A#m7", "E#" -> "F".
 * null for plain C, D, E ..., which need no second name.
 */
export function otherSpelling(name: string): string | null {
  const match = /^([A-G])([#b])(.*)$/.exec(name);
  if (!match) return null;
  const [, letter, accidental, rest] = match;
  const pitch = wrap(LETTER_HALF_STEPS[letter] + (accidental === '#' ? 1 : -1), 12);
  return (accidental === '#' ? FLAT_NAMES : SHARP_NAMES)[pitch] + rest;
}

/** A pitch class (0 = C ... 11 = B) in the spelling in use, without the octave. */
function pitchName(pitch: number, key: KeyName): string {
  if (spelling === 'sharps') return SHARP_NAMES[pitch];
  if (spelling === 'flats') return FLAT_NAMES[pitch];
  if (spellingScale) return namesInKey(key, spellingScale)[pitch];
  return (FLAT_KEYS.includes(key) ? FLAT_NAMES : SHARP_NAMES)[pitch];
}

/**
 * The name of a note for the screen, e.g. 61 -> "C#4" (or "Db4" in a flat key).
 * @param midi  the note number (rounded to the nearest whole note)
 * @param key   the current key, used only to choose between sharps and flats
 */
export function midiToNoteName(midi: number, key: KeyName = 'C'): string {
  const whole = Math.round(midi);
  const name = pitchName(wrap(whole, 12), key);
  // The octave number goes with the LETTER: Cb4 is the key just below C4, and B#3 is C4 itself.
  const natural = whole - (name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0);
  const octave = Math.floor(natural / 12) - 1; // MIDI 60 is C4
  const other = spelling === 'both' ? otherSpelling(name) : null;
  return `${name}${other ? `/${other}` : ''}${octave}`;
}

/**
 * Read a note name such as "C3", "F#4" or "Bb2" and return its MIDI number.
 * Throws an error for text that is not a note name, so typos in settings show up at once.
 */
export function noteNameToMidi(name: string): number {
  // One letter A-G, an optional # or b, then the octave number.
  const match = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(name.trim());
  if (!match) throw new Error(`"${name}" is not a note name. Examples: C3, F#4, Bb2.`);

  const letter = match[1].toUpperCase();
  const accidental = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  const octave = Number(match[3]);

  return (octave + 1) * 12 + LETTER_HALF_STEPS[letter] + accidental;
}

// -----------------------------------------------------------------------------
//  Walking up and down a scale
// -----------------------------------------------------------------------------

/**
 * The note that is `step` scale steps above a key note.
 *
 *   scaleNote(60, 'major', 0)  -> 60  (C4, the key note itself)
 *   scaleNote(60, 'major', 4)  -> 67  (G4, the fifth note of C major)
 *   scaleNote(60, 'major', 7)  -> 72  (C5, one octave up)
 *   scaleNote(60, 'major', -1) -> 59  (B3, one step below)
 *
 * @param tonicMidi  MIDI number of the key note to count from
 * @param scale      which scale
 * @param step       how many scale steps up (negative = down)
 */
export function scaleNote(tonicMidi: number, scale: ScaleName, step: number): number {
  const halfSteps: readonly number[] = SCALES[scale];
  const notesPerOctave = halfSteps.length;
  const octave = Math.floor(step / notesPerOctave); //      how many whole octaves up
  const within = wrap(step, notesPerOctave); //             which note inside the octave
  return tonicMidi + 12 * octave + halfSteps[within];
}

/**
 * How many SCALE steps come closest to a jump of `semitones` half steps?
 * The keyboard layout uses this to move its top row "a fifth up" (7 half steps)
 * in any scale: that is 4 steps in a major scale, 3 in a pentatonic, 7 in chromatic.
 */
export function stepsForInterval(scale: ScaleName, semitones: number): number {
  let best = 0;
  let bestError = Infinity;
  // Try steps from 0 up to two octaves and keep the closest.
  for (let step = 0; step <= SCALES[scale].length * 2; step++) {
    const error = Math.abs(scaleNote(0, scale, step) - semitones);
    if (error < bestError) {
      best = step;
      bestError = error;
    }
  }
  return best;
}

/**
 * The MIDI number of the key note closest to `nearMidi`.
 * Example: nearestTonic('G', 48) -> 43 (G2 is 5 below C3; G3 would be 7 above).
 */
export function nearestTonic(key: KeyName, nearMidi: number): number {
  const up = wrap(keyToPitchClass(key) - nearMidi, 12); // half steps up to the next key note
  return up <= 6 ? nearMidi + up : nearMidi + up - 12;
}

/** Does this note belong to the given key and scale? */
export function isInScale(midi: number, key: KeyName, scale: ScaleName): boolean {
  const aboveKeyNote = wrap(Math.round(midi) - keyToPitchClass(key), 12);
  return (SCALES[scale] as readonly number[]).includes(aboveKeyNote);
}

/** Is this note the key note itself (in any octave)? */
export function isTonic(midi: number, key: KeyName): boolean {
  return wrap(Math.round(midi) - keyToPitchClass(key), 12) === 0;
}

// -----------------------------------------------------------------------------
//  Chords
// -----------------------------------------------------------------------------
//  A chord built "on a scale step" stacks every other note of the scale:
//  in C major, step 0 gives C E G (C major), step 1 gives D F A (D minor).
//  That is what musicians call the chords "of the key": I ii iii IV V vi vii.
//
//  The finger = note mode gives each finger one CHORD TONE:
//    bass     the chord's root, one octave down
//    root     the note the chord is named after
//    third    two scale steps above the root
//    fifth    four scale steps above the root
//    seventh  six scale steps above the root
//    octave   the root, one octave up
//    ninth    the note one step above the octave
//  (In scales with 5 or 6 notes, "every other note" still works, but the
//  results are not always classic major or minor chords.)
// -----------------------------------------------------------------------------

export type ChordTone = 'bass' | 'root' | 'third' | 'fifth' | 'seventh' | 'octave' | 'ninth';
export const CHORD_TONES: readonly ChordTone[] = ['bass', 'root', 'third', 'fifth', 'seventh', 'octave', 'ninth'];

/**
 * How many scale steps above the chord's root a chord tone is.
 *   chordToneSteps('fifth', 'major')  -> 4
 *   chordToneSteps('octave', 'major') -> 7  (a major scale has 7 notes per octave)
 *   chordToneSteps('bass', 'pentatonic') -> -5
 */
export function chordToneSteps(tone: ChordTone, scale: ScaleName): number {
  const perOctave = SCALES[scale].length;
  switch (tone) {
    case 'bass':
      return -perOctave;
    case 'root':
      return 0;
    case 'third':
      return 2;
    case 'fifth':
      return 4;
    case 'seventh':
      return 6;
    case 'octave':
      return perOctave;
    case 'ninth':
      return perOctave + 1;
  }
}

/** Roman numerals for scale steps 0..6, used as small captions ("ii", "V"). */
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/**
 * The Roman numeral of a chord: upper case for major-sounding chords,
 * lower case for minor ones, with a ° for diminished. Example: 'ii', 'V', 'vii°'.
 * @param step     which scale step the chord is built on (any octave)
 * @param quality  the chord's quality, from nameChord() (e.g. 'm', '', 'dim')
 */
export function romanNumeral(step: number, quality: string): string {
  const numeral = ROMAN[wrap(step, 7)] ?? String(step + 1);
  if (quality.startsWith('dim') || quality === 'm7b5') return `${numeral.toLowerCase()}°`;
  if (quality.startsWith('m') && !quality.startsWith('maj')) return numeral.toLowerCase();
  return numeral;
}

/**
 * Chord types the recogniser knows, written as half steps above the root.
 * The text is what goes after the root's name: '' = major, 'm' = minor ...
 * The list is searched in order, so the common chords come first.
 */
const CHORD_SHAPES: { suffix: string; halfSteps: number[] }[] = [
  { suffix: '', halfSteps: [0, 4, 7] }, //        major          C
  { suffix: 'm', halfSteps: [0, 3, 7] }, //       minor          Cm
  { suffix: 'dim', halfSteps: [0, 3, 6] }, //     diminished     Cdim
  { suffix: 'aug', halfSteps: [0, 4, 8] }, //     augmented      Caug
  { suffix: 'sus4', halfSteps: [0, 5, 7] }, //    suspended 4th  Csus4
  { suffix: 'sus2', halfSteps: [0, 2, 7] }, //    suspended 2nd  Csus2
  { suffix: '7', halfSteps: [0, 4, 7, 10] }, //   dominant 7th   C7
  { suffix: 'maj7', halfSteps: [0, 4, 7, 11] }, //major 7th      Cmaj7
  { suffix: 'm7', halfSteps: [0, 3, 7, 10] }, //  minor 7th      Cm7
  { suffix: 'm7b5', halfSteps: [0, 3, 6, 10] }, //half-diminished
  { suffix: 'dim7', halfSteps: [0, 3, 6, 9] }, // diminished 7th
  { suffix: '5', halfSteps: [0, 7] }, //          "power chord": root and fifth only
];

/** What nameChord() finds out about a group of notes. */
export type ChordName = {
  /** The full name for the screen, e.g. "Am" or "G7". */
  name: string;
  /** Pitch class of the root (0 = C ... 11 = B). */
  root: number;
  /** The part after the root's name: '' (major), 'm', 'dim', '7' ... */
  suffix: string;
  /** How many DIFFERENT notes (ignoring octaves) the chord has. */
  size: number;
};

/**
 * Is this group of notes a recognisable chord? Octaves and doubled notes do
 * not matter, and neither does the order (C E G, E G C and G C E G are all
 * "C"). Returns null when the notes do not form a chord the list above knows.
 *
 *   nameChord([60, 64, 67])      -> { name: 'C',  ... }
 *   nameChord([57, 60, 64, 69])  -> { name: 'Am', ... }
 *   nameChord([60, 62])          -> null  (two notes a step apart are not a chord)
 *
 * When the same notes can be read two ways (C E G A is C6 or Am7), the
 * reading whose root is the LOWEST note wins.
 */
export function nameChord(midis: readonly number[], key: KeyName = 'C'): ChordName | null {
  if (midis.length === 0) return null;
  const rounded = midis.map((m) => Math.round(m));
  const pitchClasses = [...new Set(rounded.map((m) => wrap(m, 12)))];
  const lowest = wrap(Math.min(...rounded), 12);

  // Try the lowest note as the root first, then the others.
  const candidates = [lowest, ...pitchClasses.filter((pc) => pc !== lowest)];
  for (const root of candidates) {
    const above = pitchClasses.map((pc) => wrap(pc - root, 12)).sort((a, b) => a - b);
    for (const shape of CHORD_SHAPES) {
      const same = shape.halfSteps.length === above.length && shape.halfSteps.every((h, i) => h === above[i]);
      if (same) {
        // Name the root the way this key spells it (Bb in F major, A# in B major).
        const rootName = pitchName(root, key);
        // Both spellings, in brackets: a slash would look like a chord with another bass note.
        const other = spelling === 'both' ? otherSpelling(rootName + shape.suffix) : null;
        return { name: rootName + shape.suffix + (other ? ` (${other})` : ''), root, suffix: shape.suffix, size: pitchClasses.length };
      }
    }
  }
  return null;
}

/**
 * Wrap a number into the range 0..size-1, also for negatives.
 * wrap(13, 12) -> 1,  wrap(-1, 12) -> 11.  (JavaScript's % gives -1 for the second.)
 */
function wrap(value: number, size: number): number {
  return ((value % size) + size) % size;
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [x] Chords on any scale step and chord naming (built in v0.2, above).
//    [ ] Chords from OUTSIDE the key (borrowed chords, secondary dominants).
//    [ ] Other tunings (just intonation, quarter tones, A4 = 432).
//    [ ] Song mode: a list of keys or chords that a gesture steps through.
// =============================================================================
