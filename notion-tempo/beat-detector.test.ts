import { describe, expect, it } from 'vitest';
import { BeatDetector } from './beat-detector';

/** Conduct a smooth up-and-down for a while; return the beats and the errors in ms against the true bottoms. */
function conduct(bpm: number, options: { fps?: number; earliness?: number; size?: number; noise?: number; phase?: number } = {}) {
  const { fps = 30, earliness = 0.4, size = 1.5, noise = 0.02, phase = 0 } = options;
  const period = 60000 / bpm;
  const detector = new BeatDetector({ minStroke: 0.5, earliness });
  const beats: number[] = [];
  const bottoms: number[] = [];
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  for (let i = 0; i < fps * 20; i++) {
    const t = (i * 1000) / fps + phase;
    const y = 5 - (size / 2) * Math.cos((2 * Math.PI * t) / period) + noise * random(); // bottom at half periods
    for (const e of detector.update(y, t)) e.type === 'beat' ? beats.push(t) : bottoms.push(e.timeMs);
  }
  const offset = (t: number) => ((((t - period / 2) % period) + period * 1.5) % period) - period / 2;
  return { beats, bottoms, expected: 20000 / period, late: beats.map(offset), bottomError: bottoms.map(offset) };
}

describe('beat detector', () => {
  for (const bpm of [50, 80, 120, 160]) {
    it(`finds one beat per stroke at ${bpm} bpm`, () => {
      const r = conduct(bpm);
      expect(Math.abs(r.beats.length - r.expected)).toBeLessThanOrEqual(1);
    });
  }

  it('finds the real bottom afterwards, more finely than the camera pictures', () => {
    const r = conduct(100, { noise: 0 });
    for (const e of r.bottomError) expect(Math.abs(e)).toBeLessThan(8);
  });

  it('fires sooner when set to be earlier', () => {
    const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
    const waits = mean(conduct(90, { earliness: 0 }).late);
    const early = mean(conduct(90, { earliness: 0.7 }).late);
    expect(waits).toBeGreaterThan(0);
    expect(early).toBeLessThan(waits - 40);
  });

  it('ignores a still hand, small movements and a slowly sinking hand', () => {
    expect(conduct(100, { size: 0 }).beats).toHaveLength(0);
    expect(conduct(100, { size: 0.3 }).beats).toHaveLength(0);
    const detector = new BeatDetector({ minStroke: 0.5, earliness: 0.4 });
    let beats = 0;
    for (let i = 0; i < 150; i++) beats += detector.update(i * 0.02, i * 33).filter((e) => e.type === 'beat').length;
    expect(beats).toBe(0);
  });

  it('does not beat when the hand leaves and comes back lower', () => {
    const detector = new BeatDetector({ minStroke: 0.5, earliness: 0.4 });
    for (let i = 0; i < 10; i++) detector.update(1, i * 33);
    const events = [0, 1, 2, 3].flatMap((i) => detector.update(4, 1000 + i * 33));
    expect(events).toHaveLength(0);
  });
});
