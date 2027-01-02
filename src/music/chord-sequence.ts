// =============================================================================
//  music/chord-sequence.ts  -  A ROW OF CHORDS, WRITTEN AS TEXT (i1.09)
// =============================================================================
//  WHAT THIS MODULE DOES
//    1. Reads a chord sequence such as
//           C  Am  F x2  G7          chords by name: they stay as written
//           I  vi  IV x2  V7         chords by number: they follow the Key menu
//    2. Keeps the place in it: which chord is sounding, and when the next comes.
//
//  It knows nothing about hands (music/note-modes/sequence-mode.ts shapes the
//  chords) and keeps no time itself (synth/band.ts says when a beat falls).
//
//  HOW NUMBERS ARE READ
//    Plain numbers are steps of the chosen scale: VI in C minor is Ab.
//    With b or # in front they are counted from the MAJOR scale, as in most
//    chord books: bVII in C is Bb, whatever the scale.
//    Small letters mean minor (vi), capitals major (IV).
// =============================================================================

import type { KeyName, ScaleName } from './theory';
import { SCALES, keyToPitchClass, midiToNoteName } from './theory';

// -----------------------------------------------------------------------------
//  One chord
// -----------------------------------------------------------------------------

export type SequenceChord = {
  /** The name for the screen: "Am7". */
  name: string;
  /** As it was typed, if that was a number: "vi7". */
  numeral?: string;
  /** Pitch class of the root (0 = C ... 11 = B). */
  root: number;
  /** The chord's notes, as half steps above the root, each from 0 to 11, rising. */
  tones: number[];
  /** Pitch class of the lowest note, when written after a slash (C/G). */
  bass?: number;
  /** How many chord lengths it lasts: 2 for "F x2". */
  times: number;
};

/**
 * What can follow the root, as half steps above it. At most four notes, one per
 * finger: the ninth chords leave out the fifth, as players usually do.
 */
const QUALITIES: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '5': [0, 7],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  mmaj7: [0, 3, 7, 11],
  '7sus4': [0, 5, 7, 10],
  m7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9],
  add9: [0, 2, 4, 7],
  madd9: [0, 2, 3, 7],
  '9': [0, 2, 4, 10],
  maj9: [0, 2, 4, 11],
  m9: [0, 2, 3, 10],
};

/** Other ways to write the same thing. */
const SAME_AS: Record<string, string> = {
  maj: '', M: '', min: 'm', '-': 'm', '°': 'dim', o: 'dim', '+': 'aug', sus: 'sus4',
  M7: 'maj7', Maj7: 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7', min7: 'm7', '-7': 'm7', mM7: 'mmaj7', 'm(maj7)': 'mmaj7',
  'ø': 'm7b5', 'ø7': 'm7b5', '°7': 'dim7', o7: 'dim7', min6: 'm6', M9: 'maj9', min9: 'm9',
};

/** What a number in small letters turns its ending into: vi7 is a minor seventh chord. */
const IN_MINOR: Record<string, string> = { '': 'm', '6': 'm6', '7': 'm7', maj7: 'mmaj7', add9: 'madd9', '9': 'm9' };

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];
const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const wrap12 = (pitch: number) => ((pitch % 12) + 12) % 12;
const shiftOf = (sign: string) => (sign === '#' ? 1 : sign === 'b' ? -1 : 0);

function qualityOf(text: string): string | null {
  const quality = Object.hasOwn(SAME_AS, text) ? SAME_AS[text] : text;
  return Object.hasOwn(QUALITIES, quality) ? quality : null;
}

/** 10 -> "Bb", as the key writes it. (Only one name: a slash would look like a bass note.) */
function rootName(pitch: number, key: KeyName): string {
  return midiToNoteName(60 + pitch, key).split('/')[0].replace(/-?\d+$/, '');
}

/** "Bb" -> 10. null if it is not a note. */
function readNote(text: string): number | null {
  const match = /^([A-Ga-g])([#b]?)$/.exec(text);
  return match ? wrap12(LETTERS[match[1].toUpperCase()] + shiftOf(match[2])) : null;
}

/** Read one chord. null if it cannot be read. */
export function readChord(text: string, key: KeyName, scale: ScaleName): Omit<SequenceChord, 'times'> | null {
  const [main, bassText, ...rest] = text.split('/');
  if (rest.length > 0) return null;
  let bass: number | undefined;
  if (bassText !== undefined) {
    const note = readNote(bassText);
    if (note === null) return null;
    bass = note;
  }
  const slash = bassText === undefined ? '' : `/${bassText[0].toUpperCase()}${bassText.slice(1)}`;

  // ----- by number: vi, V7, bVII -----
  const roman = /^([#b]?)([iv]+|[IV]+)(.*)$/.exec(main);
  const degree = roman ? ROMAN.indexOf(roman[2].toLowerCase()) : -1;
  if (roman && degree >= 0) {
    const small = roman[2] === roman[2].toLowerCase();
    const written = qualityOf(roman[3]);
    if (written === null) return null;
    const quality = small ? (IN_MINOR[written] ?? written) : written;
    const ownScale: readonly number[] = SCALES[scale];
    const steps = !roman[1] && ownScale.length === 7 ? ownScale : SCALES.major;
    const root = wrap12(keyToPitchClass(key) + steps[degree] + shiftOf(roman[1]));
    return { name: rootName(root, key) + quality + slash, numeral: main, root, tones: QUALITIES[quality], bass };
  }

  // ----- by name: Am7, F#, Bb -----
  const named = /^([A-Ga-g][#b]?)(.*)$/.exec(main);
  if (!named) return null;
  const root = readNote(named[1]);
  const quality = qualityOf(named[2]);
  if (root === null || quality === null) return null;
  return { name: named[1][0].toUpperCase() + named[1].slice(1) + quality + slash, root, tones: QUALITIES[quality], bass };
}

export type ReadSequence = { chords: SequenceChord[]; /** The pieces of text that are not chords. */ unknown: string[] };

/** Read a whole sequence. Spaces, commas, bar lines and " - " between chords are all fine. */
export function readSequence(text: string, key: KeyName, scale: ScaleName): ReadSequence {
  const chords: SequenceChord[] = [];
  const unknown: string[] = [];
  const tidy = text
    .replaceAll('♭', 'b')
    .replaceAll('♯', '#')
    .replace(/\s*[x×*]\s*(\d+)(?=[\s,|]|$)/g, '*$1') // "F x2" -> "F*2"
    .replace(/\s[-–]+\s/g, ' ');
  for (const piece of tidy.split(/[\s,|]+/)) {
    if (!piece) continue;
    const [name, count] = piece.split('*');
    const times = count === undefined ? 1 : Number(count);
    const chord = readChord(name, key, scale);
    if (chord && times >= 1 && times <= 16) chords.push({ ...chord, times });
    else unknown.push(piece.replace('*', ' x'));
  }
  return { chords, unknown };
}

/** The everyday three-note chords of a key, for the buttons that add a chord. */
export function chordsOfKey(key: KeyName, scale: ScaleName): string[] {
  // Scales without seven notes borrow the chords of plain minor or major.
  const own: readonly number[] = SCALES[scale];
  const steps: readonly number[] = own.length === 7 ? own : own.includes(3) && !own.includes(4) ? SCALES.minor : SCALES.major;
  return steps.map((step, i) => {
    const above = [2, 4].map((n) => wrap12(steps[(i + n) % 7] - step)).join();
    const quality = Object.keys(QUALITIES).find((q) => QUALITIES[q].join() === `0,${above}`) ?? '';
    return rootName(wrap12(keyToPitchClass(key) + step), key) + quality;
  });
}

// -----------------------------------------------------------------------------
//  The place in the sequence
// -----------------------------------------------------------------------------

export const CHORD_LENGTHS = [
  { id: '1-beat', name: '1 beat' },
  { id: '2-beats', name: '2 beats' },
  { id: '1-bar', name: '1 bar' },
  { id: '2-bars', name: '2 bars' },
] as const;
export type ChordLength = (typeof CHORD_LENGTHS)[number]['id'];

function beatsIn(length: ChordLength, beatsPerBar: number): number {
  return length === '1-beat' ? 1 : length === '2-beats' ? 2 : length === '1-bar' ? beatsPerBar : 2 * beatsPerBar;
}

export class ChordSequencer {
  length: ChordLength = '1-bar';
  private list: SequenceChord[] = [];
  private place = 0;
  /** True until the first chord has been played: the next step is then chord 1, not chord 2. */
  private fresh = true;
  private beatsLeft = 0;

  get chords(): readonly SequenceChord[] {
    return this.list;
  }

  get index(): number {
    return this.place;
  }

  /** The chord to play now. null = the sequence is empty. */
  get chord(): SequenceChord | null {
    return this.list[this.place] ?? null;
  }

  /** Other chords. The place is kept where possible, so the sequence can be edited while it plays. */
  setChords(chords: SequenceChord[]): void {
    this.list = chords;
    if (this.place >= chords.length) this.place = 0;
  }

  /** Back to the beginning. */
  rewind(): void {
    this.place = 0;
    this.fresh = true;
    this.beatsLeft = 0;
  }

  /** Go to the next chord (the first time: to chord 1). After the last comes the first. */
  next(): void {
    if (this.fresh) this.fresh = false;
    else this.place = this.list.length ? (this.place + 1) % this.list.length : 0;
  }

  /** The present chord has been heard (the hand played it), so the next step leads to the one after it. */
  begin(): void {
    this.fresh = false;
  }

  /** A beat falls. Returns true if a chord must be struck on it. */
  beat(beatsPerBar: number): boolean {
    if (this.list.length === 0) return false;
    const strike = this.beatsLeft <= 0;
    if (strike) {
      this.next();
      this.beatsLeft = beatsIn(this.length, beatsPerBar) * this.list[this.place].times;
    }
    this.beatsLeft -= 1;
    return strike;
  }
}
