// Checks the parts of the views that can be checked without a screen (i1.02).

import { describe, expect, it } from 'vitest';
import { stepView, viewFromAddress } from '../src/views/index';
import { nowPlaying } from '../src/views/musician';
import { handsText } from '../src/views/medical';
import { fingertipDistances, strongestHz } from '../src/views/engineering';
import { bendNumbers, DETAIL_IDS, DETAILS, pairNumbers, pointNumbers, spectrumNumbers, speedNumbers, strongestPeaks, waveNumbers } from '../src/views/engineering-details';
import page from '../index.html?raw';
import type { RawHand, Side, VoiceCommand } from '../src/types';

const voice = (midi: number, extra: Partial<VoiceCommand> = {}): VoiceCommand => ({
  voice: 5, attack: false, midi, frequency: 440, level: 1, label: `n${midi}`, side: 'right', finger: 'index', column: 0, rank: 0, held: false, ...extra,
});

describe('choosing a view', () => {
  it('opens Standard unless the address names another view', () => {
    expect(viewFromAddress('')).toBe('standard');
    expect(viewFromAddress('#engineering')).toBe('engineering');
    expect(viewFromAddress('#larp')).toBe('engineering'); // its name in i1.02
    expect(viewFromAddress('#constructor')).toBe('standard');
    expect(viewFromAddress('#Medical')).toBe('medical');
    expect(viewFromAddress('#nonsense')).toBe('standard');
  });
  it('goes round in both directions', () => {
    expect(stepView('standard', 1)).toBe('musician');
    expect(stepView('engineering', 1)).toBe('standard');
    expect(stepView('standard', -1)).toBe('engineering');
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

describe('Engineering: the numbers are real', () => {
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

describe('Engineering: the tables of an open section (i1.03)', () => {
  it('has a button on the page for every section, and a text for every button', () => {
    const buttons = [...page.matchAll(/data-detail="([^"]+)"/g)].map((match) => match[1]);
    expect(buttons.sort()).toEqual([...DETAIL_IDS].sort());
    for (const detail of Object.values(DETAILS)) for (const text of Object.values(detail)) expect(text).not.toBe('');
  });
  it('gives speed now, on average and at its top, and skips pictures without the hand', () => {
    const at = (time: number, speed: number | null) => ({ at: time, speeds: { left: speed === null ? null : [speed, 0, 0, 0, 0], right: null } });
    const history = [at(0, 1), at(33, null), at(66, 3), at(99, 2)];
    expect(speedNumbers(history, 'left', 40).rows[0].cells).toEqual(['thumb', '2.00', '2.00', '3.00', '120']);
    expect(speedNumbers(history, 'right', null).rows[0].cells).toEqual(['thumb', '--', '--', '--', '--']);
    expect(speedNumbers([], 'left', null).rows).toHaveLength(5);
  });
  it('finds the closest and the farthest fingertips', () => {
    const distances = Array.from({ length: 10 }, (_, a) => Array.from({ length: 10 }, (_, b) => (a < 5 && b < 5 ? Math.abs(a - b) * 2 + 1 : null)));
    distances[1][0] = distances[0][1] = 0.5;
    const rows = pairNumbers(distances).rows.map((row) => row.cells);
    expect(rows[0]).toEqual(['closest', 'left thumb, left index', '0.5']);
    expect(rows[2]).toEqual(['farthest', 'left thumb, left pinky', '9.0']);
    expect(rows[4][2]).toBe('--'); // no right hand
    expect(pairNumbers(distances.map((row) => row.map(() => null))).rows[0].cells).toEqual(['closest', '--', '--']);
  });
  it('measures loudness: a full sine is 3 dB below its peak', () => {
    const wave = Float32Array.from({ length: 4800 }, (_, i) => 0.5 * Math.sin((i / 48) * 2 * Math.PI));
    const rows = waveNumbers({ wave, spectrum: new Float32Array(2048), sampleRate: 48000 }).rows;
    expect(rows[0].cells[1]).toBe('-9.0');
    expect(rows[1].cells[1]).toBe('-6.0');
    expect(waveNumbers({ wave: new Float32Array(4096), spectrum: new Float32Array(2048), sampleRate: 48000 }).rows[0].cells[1]).toBe('silent');
  });
  it('names the peaks of a sound, the strongest first', () => {
    const spectrum = new Float32Array(2048).fill(-120); // 10 Hz per step
    const peak = (bin: number, db: number) => spectrum.set([db - 10, db, db - 10], bin - 1);
    peak(44, -40); // 440 Hz
    peak(88, -30); // 880 Hz
    peak(200, -85); // too quiet
    expect(strongestPeaks(spectrum, 40960, 6).map((p) => Math.round(p.hz))).toEqual([880, 440]);
    const rows = spectrumNumbers({ wave: new Float32Array(4096), spectrum, sampleRate: 40960 }, 'C').rows.map((row) => row.cells);
    expect(rows[0]).toEqual(['peak 1', '880.0', '-30', 'A5', '0']);
    expect(rows[2]).toEqual(['peak 3', '--', '--', '--', '--']);
    expect(strongestPeaks(new Float32Array(2048).fill(-Infinity), 40960, 6)).toEqual([]);
  });
  it('keeps its shape when no hand is there', () => {
    for (const table of [bendNumbers({}), pointNumbers({})]) for (const row of table.rows) expect(row.cells).toHaveLength(table.heads.length);
  });
});
