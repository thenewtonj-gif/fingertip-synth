// =============================================================================
//  tests/sustain-gate.test.ts  -  CHECKS FOR THE SUSTAIN GATE
// =============================================================================
//  The gate only lets the pedal (a fist) go down when a chord played on
//  purpose is sounding at the moment the fist closes.
// =============================================================================

import { describe, expect, it } from 'vitest';
import type { SustainGateSettings } from '../src/music/sustain-gate';
import { SustainGate } from '../src/music/sustain-gate';
import type { VoiceCommand } from '../src/types';

const SETTINGS: SustainGateSettings = { needs: 'chord', minNotes: 3, minHeldMs: 100, struckWithinMs: 4000 };

/** A made-up sounding note. */
function voice(voiceNumber: number, midi: number, attack = false, held = false): VoiceCommand {
  return {
    voice: voiceNumber,
    attack,
    midi,
    frequency: 0,
    level: 0.8,
    label: '',
    side: 'right',
    finger: 'index',
    column: 0,
    rank: 0,
    held,
  };
}

/** Strike C E G at time `at` and keep them sounding until `until`, frame by frame. */
function playChord(gate: SustainGate, notes: number[], at: number, until: number): void {
  for (let t = at; t <= until; t += 33) {
    gate.update(false, t);
    gate.noteVoices(notes.map((midi, i) => voice(6 + i, midi, t === at)), t);
  }
}

describe('the sustain gate', () => {
  it('lets the pedal down on a chord struck a moment ago', () => {
    const gate = new SustainGate(SETTINGS);
    playChord(gate, [60, 64, 67], 0, 500);
    const verdict = gate.update(true, 533);
    expect(verdict.sustain).toBe(true);
    expect(verdict.message).toBe('held C');
  });

  it('keeps the pedal down for as long as the fist stays closed, then lifts it', () => {
    const gate = new SustainGate(SETTINGS);
    playChord(gate, [60, 64, 67], 0, 500);
    gate.update(true, 533);
    gate.noteVoices([], 533); // the fingers curl: the notes are now only held
    expect(gate.update(true, 1000).sustain).toBe(true);
    expect(gate.update(false, 1033).sustain).toBe(false);
  });

  it('refuses a single note or two notes', () => {
    const gate = new SustainGate(SETTINGS);
    playChord(gate, [60, 64], 0, 500);
    const verdict = gate.update(true, 533);
    expect(verdict.sustain).toBe(false);
    expect(verdict.message).toContain('needs 3 notes');
  });

  it('refuses three notes that are not a chord', () => {
    const gate = new SustainGate(SETTINGS);
    playChord(gate, [60, 61, 62], 0, 500);
    expect(gate.update(true, 533)).toEqual({ sustain: false, message: 'ignored: no chord' });
  });

  it('refuses a chord that has been droning on for ages (a resting hand)', () => {
    // the first recording: a resting hand played F-A-C for about 25 seconds.
    const gate = new SustainGate(SETTINGS);
    playChord(gate, [53, 57, 60], 0, 25000);
    const verdict = gate.update(true, 25033);
    expect(verdict.sustain).toBe(false);
    expect(verdict.message).toContain('too old');
  });

  it('refuses a chord that only flickered on', () => {
    const gate = new SustainGate(SETTINGS);
    playChord(gate, [60, 64, 67], 0, 33); // sounded for 33 ms
    expect(gate.update(true, 66).sustain).toBe(false);
  });

  it('decides once per fist: a chord played after the fist closed does not count', () => {
    const gate = new SustainGate(SETTINGS);
    expect(gate.update(true, 0).sustain).toBe(false); // fist closes on silence: refused
    // The fist stays closed while a chord is struck and held...
    for (let t = 33; t <= 533; t += 33) {
      expect(gate.update(true, t).sustain).toBe(false); // ...the pedal stays up
      gate.noteVoices([voice(6, 60, t === 33), voice(7, 64, t === 33), voice(8, 67, t === 33)], t);
    }
    // Open the fist and close it again: NOW there is a chord, and the pedal goes down.
    gate.update(false, 566);
    expect(gate.update(true, 600).sustain).toBe(true);
  });

  it("lets everything through with needs: 'anything' (the v0.1 behaviour)", () => {
    const gate = new SustainGate({ ...SETTINGS, needs: 'anything' });
    expect(gate.update(true, 0).sustain).toBe(true);
  });

  it("counts any 3 notes with needs: 'notes'", () => {
    const gate = new SustainGate({ ...SETTINGS, needs: 'notes' });
    playChord(gate, [60, 61, 62], 0, 500);
    expect(gate.update(true, 533).sustain).toBe(true);
  });

  it('ignores notes that are only held by the pedal already', () => {
    const gate = new SustainGate(SETTINGS);
    for (let t = 0; t <= 500; t += 33) {
      gate.update(false, t);
      gate.noteVoices([voice(6, 60, t === 0, true), voice(7, 64, t === 0, true), voice(8, 67, t === 0, true)], t);
    }
    expect(gate.update(true, 533).sustain).toBe(false);
  });
});
