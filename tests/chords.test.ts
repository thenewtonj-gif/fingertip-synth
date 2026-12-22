// =============================================================================
//  tests/chords.test.ts  -  CHECKS FOR CHORDS (theory) AND CHORD ZONES (layout)
// =============================================================================

import { describe, expect, it } from 'vitest';
import { areaForHand, buildLayout } from '../src/music/layout';
import { chordToneSteps, nameChord, romanNumeral } from '../src/music/theory';
import { findLayout } from '../src/settings/layouts';

describe('naming chords', () => {
  it('names major, minor and diminished triads in any order and octave', () => {
    expect(nameChord([60, 64, 67])?.name).toBe('C'); //        C E G
    expect(nameChord([64, 67, 72])?.name).toBe('C'); //        E G C (an inversion)
    expect(nameChord([57, 60, 64, 69])?.name).toBe('Am'); //   A C E A (a doubled note)
    expect(nameChord([59, 62, 65])?.name).toBe('Bdim'); //     B D F
  });

  it('names seventh chords', () => {
    expect(nameChord([55, 59, 62, 65])?.name).toBe('G7');
    expect(nameChord([60, 64, 67, 71])?.name).toBe('Cmaj7');
    expect(nameChord([62, 65, 69, 72])?.name).toBe('Dm7');
  });

  it('spells the root the way the key does', () => {
    expect(nameChord([70, 74, 77], 'F')?.name).toBe('Bb');
    expect(nameChord([70, 74, 77], 'B')?.name).toBe('A#');
  });

  it('says "no chord" for notes that are not one', () => {
    expect(nameChord([60, 62])).toBeNull(); //     C D: a step, not a chord
    expect(nameChord([60, 61, 62])).toBeNull(); // a cluster
    expect(nameChord([])).toBeNull();
  });

  it('counts the different notes, ignoring octaves', () => {
    expect(nameChord([60, 64, 67, 72])?.size).toBe(3);
    expect(nameChord([60, 67])?.name).toBe('C5'); // root and fifth: a "power chord" of 2 notes
  });
});

describe('chord tones and numerals', () => {
  it('counts chord tones in scale steps', () => {
    expect(chordToneSteps('root', 'major')).toBe(0);
    expect(chordToneSteps('third', 'major')).toBe(2);
    expect(chordToneSteps('fifth', 'major')).toBe(4);
    expect(chordToneSteps('octave', 'major')).toBe(7);
    expect(chordToneSteps('bass', 'major')).toBe(-7);
    expect(chordToneSteps('octave', 'pentatonic')).toBe(5); // 5 notes per octave
  });

  it('writes Roman numerals in upper case for major and lower case for minor', () => {
    expect(romanNumeral(0, '')).toBe('I');
    expect(romanNumeral(1, 'm')).toBe('ii');
    expect(romanNumeral(6, 'dim')).toBe('vii°');
    expect(romanNumeral(3, 'maj7')).toBe('IV'); // "maj7" is not minor
  });
});

describe('the chord zones layout', () => {
  const layout = buildLayout(findLayout('chord-zones'), 'C', 'major');

  it('has the chords of the key, left to right: C Dm Em F G Am', () => {
    expect(layout.cells[0].map((c) => c.label)).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am']);
    expect(layout.cells[0].map((c) => c.caption)).toEqual(['I', 'ii', 'iii', 'IV', 'V', 'vi']);
  });

  it('has the same chords an octave higher in the top row, marked with an arrow', () => {
    expect(layout.cells[1].map((c) => c.label)).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am']);
    expect(layout.cells[1][0].midi - layout.cells[0][0].midi).toBe(12);
    expect(layout.cells[1][1].caption).toBe('ii \u2191');
  });

  it('follows the key: in G major the first chords are G, Am, Bm', () => {
    const g = buildLayout(findLayout('chord-zones'), 'G', 'major');
    expect(g.cells[0].slice(0, 3).map((c) => c.label)).toEqual(['G', 'Am', 'Bm']);
  });

  it('finds notes by scale step: a cell plus 2 steps is its chord\'s third', () => {
    const d = layout.cells[0][1]; // Dm, root D3 = 50
    expect(d.midi).toBe(50);
    expect(layout.noteAtStep(d.step + 2)).toBe(53); // F3
    expect(layout.noteAtStep(d.step + 4)).toBe(57); // A3
  });

  it('keeps the note names on ordinary keyboards', () => {
    const keys = buildLayout(findLayout('double-rank'), 'C', 'major');
    expect(keys.cells[0][0].label).toBe('C3');
    expect(keys.cells[0][0].caption).toBeUndefined();
  });
});

describe('giving the playing hand its own half of the screen', () => {
  const area = { left: 0.05, right: 0.95, top: 0.08, bottom: 0.92 };

  it('puts a right playing hand on the right half', () => {
    expect(areaForHand(area, 'right', 0.5)).toEqual({ left: 0.5, right: 0.95, top: 0.08, bottom: 0.92 });
  });

  it('puts a left playing hand on the left half', () => {
    expect(areaForHand(area, 'left', 0.5)).toEqual({ left: 0.05, right: 0.5, top: 0.08, bottom: 0.92 });
  });

  it('moves the split where the settings say', () => {
    expect(areaForHand(area, 'right', 0.4).left).toBe(0.4);
  });
});
