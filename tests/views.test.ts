// Checks the parts of the views that can be checked without a screen (i1.02).

import { describe, expect, it } from 'vitest';
import { stepView, viewFromAddress } from '../src/views/index';
import { nowPlaying } from '../src/views/musician';
import { handsText } from '../src/views/medical';
import { fingertipDistances, strongestHz } from '../src/views/larp';
import type { RawHand, Side, VoiceCommand } from '../src/types';

const voice = (midi: number, extra: Partial<VoiceCommand> = {}): VoiceCommand => ({
  voice: 5, attack: false, midi, frequency: 440, level: 1, label: `n${midi}`, side: 'right', finger: 'index', column: 0, rank: 0, held: false, ...extra,
});

describe('choosing a view', () => {
  it('opens Standard unless the address names another view', () => {
    expect(viewFromAddress('')).toBe('standard');
    expect(viewFromAddress('#larp')).toBe('larp');
    expect(viewFromAddress('#Medical')).toBe('medical');
    expect(viewFromAddress('#nonsense')).toBe('standard');
  });
  it('goes round in both directions', () => {
    expect(stepView('standard', 1)).toBe('musician');
    expect(stepView('larp', 1)).toBe('standard');
    expect(stepView('standard', -1)).toBe('larp');
  });
});

describe('Musician: what is playing', () => {
  it('names the chord and lists its notes from low to high', () => {
    expect(nowPlaying([voice(64), voice(57), voice(60)], 'C')).toEqual({ chord: 'Am', notes: 'A3 C4 E4', melody: '' });
  });
  it('keeps the theremin out of the chord', () => {
    const now = nowPlaying([voice(60), voice(64), voice(67), voice(74, { voice: 10, source: 'theremin', label: 'D5' })], 'C');
    expect(now.chord).toBe('C');
    expect(now.melody).toBe('D5');
  });
  it('says nothing in silence', () => {
    expect(nowPlaying([], 'C')).toEqual({ chord: '', notes: '', melody: '' });
  });
});

describe('Medical: the hand being tested', () => {
  it('puts the hands into words', () => {
    expect([handsText(['left']), handsText(['left', 'right']), handsText([])]).toEqual(['Left hand', 'Both hands', 'Either hand']);
  });
});

describe('Larp: the numbers are real', () => {
  // A flat hand: 10 cm from wrist to middle knuckle, which is 0.2 of the picture height.
  const hand = (side: Side, x: number): RawHand => {
    const world = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
    const image = Array.from({ length: 21 }, () => ({ x, y: 0.5, z: 0 }));
    world[9] = { x: 0, y: -0.1, z: 0 };
    image[9] = { x, y: 0.3, z: 0 };
    world[8] = { x: 0.03, y: 0, z: 0.04 }; // the index tip, 5 cm from the thumb tip
    return { side, score: 1, relabeled: false, landmarks: image, worldLandmarks: world };
  };
  it('measures fingertip distances in centimetres', () => {
    const d = fingertipDistances({ left: hand('left', 0.25), right: hand('right', 0.75) }, { width: 200, height: 100, aspect: 2 });
    expect(d[0][1]).toBeCloseTo(5); //  within a hand
    expect(d[0][5]).toBeCloseTo(50); // between the hands: one picture height, at 10 cm per 0.2
  });
  it('has no number for a hand that is not there', () => {
    const d = fingertipDistances({ left: hand('left', 0.25) }, { width: 200, height: 100, aspect: 2 });
    expect(d[0][1]).not.toBeNull();
    expect(d[0][5]).toBeNull();
  });
  it('finds the strongest frequency, and silence', () => {
    const spectrum = new Float32Array(2048).fill(-120);
    spectrum[43] = -40;
    spectrum[42] = spectrum[44] = -50;
    expect(strongestHz(spectrum, 40960)).toBeCloseTo(430);
    expect(strongestHz(new Float32Array(2048).fill(-120), 40960)).toBeNull();
  });
});
