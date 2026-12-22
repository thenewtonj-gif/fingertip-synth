// =============================================================================
//  tests/theory.test.ts  -  CHECKS FOR THE MUSIC THEORY MODULE
// =============================================================================

import { describe, expect, it } from 'vitest';
import {
  KEY_CYCLE,
  KEY_NAMES,
  SCALES,
  SCALE_NAMES,
  isInScale,
  isTonic,
  midiToFrequency,
  midiToNoteName,
  nearestTonic,
  noteNameToMidi,
  scaleNote,
  stepKey,
  stepsForInterval,
} from '../src/music/theory';

describe('pitch', () => {
  it('tunes A4 (note 69) to 440 Hz', () => {
    expect(midiToFrequency(69)).toBe(440);
  });

  it('doubles the frequency every octave', () => {
    expect(midiToFrequency(81)).toBeCloseTo(880, 9);
    expect(midiToFrequency(57)).toBeCloseTo(220, 9);
  });

  it('puts middle C at about 261.63 Hz', () => {
    expect(midiToFrequency(60)).toBeCloseTo(261.626, 3);
  });
});

describe('note names', () => {
  it('names note 60 as C4 and note 69 as A4', () => {
    expect(midiToNoteName(60)).toBe('C4');
    expect(midiToNoteName(69)).toBe('A4');
  });

  it('writes black keys with sharps in sharp keys and flats in flat keys', () => {
    expect(midiToNoteName(61, 'D')).toBe('C#4');
    expect(midiToNoteName(61, 'Ab')).toBe('Db4');
    expect(midiToNoteName(70, 'F')).toBe('Bb4');
  });

  it('reads note names back into numbers', () => {
    expect(noteNameToMidi('C4')).toBe(60);
    expect(noteNameToMidi('C3')).toBe(48);
    expect(noteNameToMidi('F#4')).toBe(66);
    expect(noteNameToMidi('Bb2')).toBe(46);
    expect(noteNameToMidi('a4')).toBe(69);
  });

  it('agrees with itself in both directions for every note on a piano', () => {
    for (let midi = 21; midi <= 108; midi++) {
      expect(noteNameToMidi(midiToNoteName(midi, 'C'))).toBe(midi);
      expect(noteNameToMidi(midiToNoteName(midi, 'F'))).toBe(midi);
    }
  });

  it('refuses text that is not a note name', () => {
    expect(() => noteNameToMidi('H2')).toThrow();
    expect(() => noteNameToMidi('C')).toThrow();
    expect(() => noteNameToMidi('')).toThrow();
  });
});

describe('scales', () => {
  it('every scale starts on the key note and climbs within one octave', () => {
    for (const name of SCALE_NAMES) {
      const steps: readonly number[] = SCALES[name];
      expect(steps[0]).toBe(0);
      for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeGreaterThan(steps[i - 1]);
      expect(steps[steps.length - 1]).toBeLessThan(12);
    }
  });

  it('walks up C major: C D E F G A B C', () => {
    const notes = [0, 1, 2, 3, 4, 5, 6, 7].map((step) => midiToNoteName(scaleNote(60, 'major', step)));
    expect(notes).toEqual(['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5']);
  });

  it('walks downward too', () => {
    expect(scaleNote(60, 'major', -1)).toBe(59); // B3
    expect(scaleNote(60, 'major', -7)).toBe(48); // C3
    expect(scaleNote(60, 'pentatonic', -1)).toBe(57); // A3
  });

  it('finds how many scale steps make a fifth', () => {
    expect(stepsForInterval('major', 7)).toBe(4);
    expect(stepsForInterval('minor', 7)).toBe(4);
    expect(stepsForInterval('pentatonic', 7)).toBe(3);
    expect(stepsForInterval('chromatic', 7)).toBe(7);
  });

  it('knows which notes belong to a scale', () => {
    expect(isInScale(noteNameToMidi('F#4'), 'G', 'major')).toBe(true);
    expect(isInScale(noteNameToMidi('F4'), 'G', 'major')).toBe(false);
    expect(isInScale(noteNameToMidi('Bb3'), 'F', 'major')).toBe(true);
  });

  it('recognises the key note in every octave', () => {
    expect(isTonic(noteNameToMidi('D2'), 'D')).toBe(true);
    expect(isTonic(noteNameToMidi('D6'), 'D')).toBe(true);
    expect(isTonic(noteNameToMidi('E4'), 'D')).toBe(false);
  });
});

describe('keys', () => {
  it('lists twelve different keys', () => {
    expect(new Set(KEY_NAMES).size).toBe(12);
  });

  it('cycles through all twelve keys in fifths and comes back to C', () => {
    expect([...KEY_CYCLE].sort()).toEqual([...KEY_NAMES].sort());
    let key = KEY_CYCLE[0];
    const visited = [key];
    for (let i = 0; i < 12; i++) {
      key = stepKey(key, 1);
      visited.push(key);
    }
    expect(visited[1]).toBe('G'); // one fifth above C
    expect(visited[12]).toBe('C'); // full circle
  });

  it('steps backwards as well', () => {
    expect(stepKey('C', -1)).toBe('F');
    expect(stepKey(stepKey('E', 1), -1)).toBe('E');
  });

  it('finds the key note nearest to a given note', () => {
    expect(nearestTonic('C', 48)).toBe(48); // C3 itself
    expect(nearestTonic('G', 48)).toBe(43); // G2 is nearer to C3 than G3
    expect(nearestTonic('D', 48)).toBe(50); // D3
    expect(nearestTonic('F#', 48)).toBe(54); // exactly halfway: goes up
  });
});
