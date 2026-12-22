// =============================================================================
//  tests/piano-strip.test.ts  -  CHECKS FOR THE PIANO KEYS' GEOMETRY (v0.7)
// =============================================================================

import { describe, expect, it } from 'vitest';
import { PIANO_COLORS, isBlackKey, noteColour, pianoKeys, pitchPosition, whiteKeyCount, widenRange } from '../src/visuals/piano-strip';
import { FINGER_COLORS } from '../src/visuals/overlay';
import type { VoiceCommand } from '../src/types';

describe('piano keys', () => {
  it('knows the black keys', () => {
    expect([60, 61, 62, 63, 64, 65, 66].map(isBlackKey)).toEqual([false, true, false, true, false, false, true]);
  });

  it('lays out one octave C4..C5 as 8 white and 5 black keys', () => {
    const keys = pianoKeys(60, 72);
    expect(whiteKeyCount(keys)).toBe(8);
    expect(keys.filter((k) => k.isBlack)).toHaveLength(5);
    const cSharp = keys.find((k) => k.midi === 61)!;
    expect(cSharp.x + cSharp.width / 2).toBe(1); // on the line between C and D
    const f = keys.find((k) => k.midi === 65)!;
    expect(f.x).toBe(3); // C D E F: F is the fourth white key
  });

  it('draws the white keys first, so black keys end up on top', () => {
    const keys = pianoKeys(60, 72);
    const firstBlack = keys.findIndex((k) => k.isBlack);
    expect(keys.slice(firstBlack).every((k) => k.isBlack)).toBe(true);
  });

  it('moves an end that falls on a black key out to a white key', () => {
    const keys = pianoKeys(61, 70);
    expect(keys[0].midi).toBe(60);
    expect(Math.max(...keys.map((k) => k.midi))).toBe(71);
  });

  it('places a sliding pitch between the key centres', () => {
    const keys = pianoKeys(60, 72);
    expect(pitchPosition(keys, 60)).toBe(0.5);
    expect(pitchPosition(keys, 62)).toBe(1.5);
    expect(pitchPosition(keys, 60.5)).toBeCloseTo(0.75, 9); // halfway from C to C#
  });

  it('widens the range by whole octaves for notes outside it, never shrinking', () => {
    expect(widenRange([36, 96], [60, 72])).toEqual([36, 96]);
    expect(widenRange([36, 96], [30])).toEqual([24, 96]);
    expect(widenRange([36, 96], [100.4])).toEqual([36, 108]);
  });

  it('colours notes by what plays them', () => {
    const base = { voice: 0, attack: false, midi: 60, frequency: 261.6, level: 1, label: 'C4', side: 'right', finger: 'ring', column: 0, rank: 0, held: false } as VoiceCommand;
    expect(noteColour(base)).toBe(FINGER_COLORS.ring);
    expect(noteColour({ ...base, source: 'theremin' })).toBe(PIANO_COLORS.theremin);
    expect(noteColour({ ...base, source: 'drone' })).toBe(PIANO_COLORS.drone);
  });
});
