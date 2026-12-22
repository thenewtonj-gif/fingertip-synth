// =============================================================================
//  tests/beat-clock.test.ts  -  CHECKS FOR THE BEATS AND THE DRUM KIT (v0.10)
// =============================================================================

import { describe, expect, it } from 'vitest';
import type { BeatPattern, Tick } from '../src/music/beat-clock';
import { BeatClock, DRUM_NAMES, beatFrames, hitsAt } from '../src/music/beat-clock';
import { BEATS, findBeat } from '../src/settings/beats';
import { SETTINGS } from '../src/settings/settings';
import { makeDrum } from '../src/synth/drum-kit';

const RATE = 48000;
const four: BeatPattern = { id: 'a', name: 'a', beatsPerBar: 4, stepsPerBeat: 4, rows: { kick: 'X...|x...|o...|....', hat: '.x..|....|....|....' } };
const three: BeatPattern = { id: 'b', name: 'b', beatsPerBar: 3, stepsPerBeat: 4, rows: { kick: 'X...|....|....' } };
const beatsOf = (ticks: Tick[]) => ticks.filter((t) => t.beat).map((t) => t.frame);

describe('the beats in settings/beats.ts', () => {
  it('have one character per step, known letters and different ids', () => {
    for (const beat of BEATS) {
      for (const [drum, row] of Object.entries(beat.rows)) {
        const steps = row.replaceAll('|', '');
        expect(steps, `${beat.id} ${drum}`).toMatch(/^[Xxo.]+$/);
        expect(steps.length, `${beat.id} ${drum}`).toBe(beat.beatsPerBar * beat.stepsPerBeat);
        expect(DRUM_NAMES).toContain(drum);
      }
    }
    expect(new Set(BEATS.map((b) => b.id)).size).toBe(BEATS.length);
  });

  it('include the one the app starts with, and a tempo on the slider', () => {
    const s = SETTINGS.band;
    expect(() => findBeat(s.beat)).not.toThrow();
    expect(s.bpm).toBeGreaterThanOrEqual(s.slowestBpm);
    expect(s.bpm).toBeLessThanOrEqual(s.fastestBpm);
    expect(s.loopBarChoices).toContain(s.loopBars);
  });
});

describe('BeatClock', () => {
  it('reads loud, normal, soft and nothing', () => {
    expect(hitsAt(four, 0)).toEqual([{ drum: 'kick', level: 1 }]);
    expect(hitsAt(four, 4)[0].level).toBeLessThan(1);
    expect(hitsAt(four, 8)[0].level).toBeLessThan(hitsAt(four, 4)[0].level);
    expect(hitsAt(four, 12)).toEqual([]);
  });

  it('puts beats exactly one beat apart, however it is asked', () => {
    const clock = new BeatClock(RATE, four, 97);
    clock.start(1000);
    const ticks: Tick[] = [];
    for (let until = 0; until < RATE * 60; until += 1237) ticks.push(...clock.advance(until));
    const beats = beatsOf(ticks);
    const length = beatFrames(97, RATE);
    expect(beats.length).toBeGreaterThan(90);
    beats.forEach((frame, i) => expect(frame).toBe(1000 + i * length));
    ticks.slice(1).forEach((tick, i) => expect(tick.frame).toBeGreaterThan(ticks[i].frame)); // in order, none twice
  });

  it('delays every second step when it swings', () => {
    const at = (swing: number) => {
      const clock = new BeatClock(RATE, { ...four, swing }, 120);
      clock.start(0);
      return clock.advance(23999).find((t) => t.hits.some((h) => h.drum === 'hat'))?.frame;
    };
    expect(at(0)).toBe(6000);
    expect(at(1)).toBe(8000); // two thirds of the way through the pair, as in a triplet
  });

  it('finds the next bar line, and arrives there', () => {
    const clock = new BeatClock(RATE, four, 100);
    clock.start(0);
    clock.advance(30000);
    const bar = clock.nextBar(50000);
    expect(bar).toBe(4 * beatFrames(100, RATE));
    expect(clock.nextBar(bar)).toBe(bar);
    expect(clock.nextBar(bar + 1)).toBe(2 * bar);
    expect(clock.advance(bar).at(-1)).toMatchObject({ frame: bar, beat: { inBar: 0 } });
  });

  it('changes tempo from the next beat on', () => {
    const clock = new BeatClock(RATE, four, 120);
    clock.start(0);
    clock.advance(100);
    clock.bpm = 60;
    expect(beatsOf(clock.advance(130000))).toEqual([24000, 72000, 120000]);
  });

  it('waits for the bar line before a beat with another bar length', () => {
    const clock = new BeatClock(RATE, four, 60);
    clock.start(0);
    clock.advance(RATE);
    clock.setPattern(three);
    expect(clock.nextBar(5 * RATE)).toBe(7 * RATE); // a bar of 4, then bars of 3
    const beats = clock.advance(10 * RATE).filter((t) => t.beat).map((t) => t.beat?.inBar);
    expect(beats).toEqual([2, 3, 0, 1, 2, 0, 1, 2, 0]);
  });
});

describe('the drum kit', () => {
  it('makes every drum: audible, never too loud, ending in silence', () => {
    for (const drum of DRUM_NAMES) {
      const samples = makeDrum(drum, RATE);
      const peak = samples.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
      expect(peak, drum).toBeGreaterThan(0.1);
      expect(peak, drum).toBeLessThanOrEqual(1);
      expect(Math.abs(samples[samples.length - 1]), drum).toBeLessThan(1e-6);
    }
  });
});
