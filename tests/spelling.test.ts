// Checks the enharmonic spellings: C# or Db? (i1.02)

import { afterEach, describe, expect, it } from 'vitest';
import { KEY_NAMES, SCALES, midiToNoteName, nameChord, namesInKey, otherSpelling, scaleNote, setSpelling } from '../src/music/theory';
import type { KeyName, ScaleName } from '../src/music/theory';

afterEach(() => setSpelling('key', null));

const scaleIn = (key: KeyName, scale: ScaleName) => SCALES[scale].map((h) => namesInKey(key, scale)[(KEY_NAMES.indexOf(key) + h) % 12]).join(' ');

describe('names in a key and scale', () => {
  it('writes scales the way musicians do', () => {
    expect(scaleIn('C', 'minor')).toBe('C D Eb F G Ab Bb');
    expect(scaleIn('E', 'major')).toBe('E F# G# A B C# D#');
    expect(scaleIn('F#', 'major')).toBe('F# G# A# B C# D# E#');
    expect(scaleIn('Ab', 'minor')).toBe('G# A# B C# D# E F#'); // 5 sharps instead of 7 flats
    expect(scaleIn('Db', 'minor')).toBe('C# D# E F# G# A B');
    expect(scaleIn('C', 'blues')).toBe('C Eb F Gb G Bb');
  });
  it('uses seven different letters in every key', () => {
    for (const key of KEY_NAMES) for (const scale of ['major', 'minor', 'dorian', 'mixolydian', 'harmonic minor'] as const) {
      expect(new Set(scaleIn(key, scale).split(' ').map((n) => n[0])).size, `${key} ${scale}`).toBe(7);
    }
  });
});

describe('the Note names menu', () => {
  it('can write sharps, flats or both', () => {
    setSpelling('sharps', 'major');
    expect(midiToNoteName(70, 'F')).toBe('A#4');
    setSpelling('flats', 'major');
    expect(midiToNoteName(61, 'D')).toBe('Db4');
    setSpelling('both', 'major');
    expect(midiToNoteName(61, 'D')).toBe('C#/Db4');
    expect(midiToNoteName(60, 'D')).toBe('C4');
    expect(nameChord([61, 64, 68], 'D')?.name).toBe('C#m (Dbm)');
    expect(nameChord([60, 64, 67], 'D')?.name).toBe('C');
  });
  it('keeps the octave with the letter', () => {
    setSpelling('key', 'major');
    expect(midiToNoteName(65, 'F#')).toBe('E#4');
    setSpelling('key', 'minor');
    expect(midiToNoteName(59, 'Eb')).toMatch(/^(Cb4|B3)$/);
    expect(midiToNoteName(scaleNote(60, 'minor', 2), 'C')).toBe('Eb4');
  });
});

describe('the other name', () => {
  it('knows notes and chords', () => {
    expect(['C#', 'Bbm7', 'E#', 'Cb'].map(otherSpelling)).toEqual(['Db', 'A#m7', 'F', 'B']);
    expect(otherSpelling('Am')).toBeNull();
    expect(otherSpelling('')).toBeNull();
  });
});
