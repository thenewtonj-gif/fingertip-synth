// =============================================================================
//  tests/looper.test.ts  -  CHECKS FOR THE LOOPER'S TAPE MACHINE (v0.10)
// =============================================================================
//  The sample rate here is 1000 a second, so one sample is one millisecond.
// =============================================================================

import { describe, expect, it } from 'vitest';
import '../src/synth/loop-processor.js'; // puts LoopCore where the tests can reach it
import type { BandView } from '../src/synth/band';
import { loopHint, loopMessage } from '../src/ui/band-panel';

const LENGTH = 1000;
const BLOCK = 128;

/** Runs the machine; `play(frame)` is what the player plays. Returns the loops' sound. */
function machine() {
  const news: { type: string; id: number }[] = [];
  const core = new LoopCore(1000, (m) => news.push(m));
  let now = 0;
  return {
    core,
    news,
    record: (id: number, start: number) =>
      core.receive({ type: 'record', id, start, length: LENGTH, buffers: [new Float32Array(LENGTH), new Float32Array(LENGTH)] }),
    /** Returns sound indexed by frame, from the present frame on. */
    run(blocks: number, play: (frame: number) => number): Map<number, number> {
      const heard = new Map<number, number>();
      for (let b = 0; b < blocks; b++) {
        const input = Float32Array.from({ length: BLOCK }, (_, i) => play(now + i));
        const output = [new Float32Array(BLOCK), new Float32Array(BLOCK)];
        core.process([input], output, now);
        output[0].forEach((x, i) => heard.set(now + i, x));
        expect(output[1]).toEqual(output[0]); // one channel in = the same on both sides
        now += BLOCK;
      }
      return heard;
    },
  };
}
const blip = (...frames: number[]) => (frame: number) => (frames.includes(frame) ? 1 : 0);

describe('LoopCore', () => {
  it('repeats a note exactly one loop later, again and again', () => {
    const m = machine();
    m.record(1, 300);
    const heard = m.run(40, blip(700));
    expect([...heard].filter(([, x]) => x > 0.5).map(([frame]) => frame)).toEqual([1700, 2700, 3700, 4700]);
    expect(m.news).toEqual([{ type: 'layer', id: 1 }]);
  });

  it('keeps a layer recorded from the middle of the loop in its place', () => {
    const m = machine();
    m.record(1, 300);
    m.run(12, blip(400)); // up to frame 1536
    m.record(2, 1800); //    half way round
    const heard = m.run(30, blip(1900, 2500)); // the second one is after the loop's end came round
    const loud = [...heard].filter(([, x]) => x > 0.5).map(([frame]) => frame);
    expect(loud).toEqual([2400, 2900, 3400, 3500, 3900, 4400, 4500, 4900, 5400].filter((f) => heard.has(f)));
  });

  it('keeps a first note that was played a little early', () => {
    const m = machine();
    m.record(1, 300);
    const heard = m.run(30, blip(260)); // 40 ms before the bar
    expect(heard.get(1260 + LENGTH)).toBeCloseTo(1);
  });

  it('leaves no gap and no click in a held note', () => {
    for (const startsAt of [0, 300]) { // held from before the take, or struck on the beat
      const m = machine();
      m.record(1, 300);
      const heard = m.run(40, (frame) => (frame >= startsAt ? 1 : 0));
      const later = [...heard].filter(([frame]) => frame > 1400).map(([, x]) => x);
      const quiet = later.filter((x) => x < 0.9).length;
      if (startsAt === 0) expect(quiet).toBe(0);
      else expect(quiet).toBeLessThanOrEqual(20 * 4); // only the 20 ms blend at each of the joins
    }
  });

  it('fades out when stopped, and plays from the beginning again', () => {
    const m = machine();
    m.record(1, 0);
    m.run(8, blip(100));
    m.core.receive({ type: 'stop' });
    expect(Math.max(...m.run(20, () => 0).values())).toBe(0);
    m.core.receive({ type: 'play', at: 4000 });
    const loud = [...m.run(16, () => 0)].filter(([, x]) => x > 0.5).map(([frame]) => frame);
    expect(loud).toEqual([4100, 5100]);
  });

  it('removes one layer, cancels a take, and starts afresh after clearing', () => {
    const m = machine();
    m.record(1, 0);
    m.run(8, blip(100));
    m.record(2, 1100);
    m.run(10, blip(1200)); // up to 2304
    m.core.receive({ type: 'remove', id: 2 });
    m.run(1, () => 0);
    expect([...m.run(8, () => 0)].filter(([, x]) => x > 0.5).map(([f]) => f)).toEqual([3100]);

    m.record(3, 3600);
    m.core.receive({ type: 'cancel' });
    m.run(20, () => 1);
    expect(m.news.map((n) => n.id)).toEqual([1, 2]);

    m.core.receive({ type: 'clear' });
    m.record(4, 6250); // at once, before the old layers have faded
    const heard = m.run(20, blip(6300));
    expect([...heard].filter(([, x]) => x > 0.5).map(([f]) => f)).toEqual([7300, 8300].filter((f) => heard.has(f)));
  });
});

describe('what the looper says', () => {
  const view: BandView = { drumsOn: true, beat: 0, beatsPerBar: 4, phase: 'empty', layers: 0, maxLayers: 8, beatsToGo: 3, bar: 2, bars: 4, tempoLocked: false, canLoop: true };
  it('tells where it is', () => {
    expect(loopMessage(view)).toBe('');
    expect(loopMessage({ ...view, phase: 'waiting' })).toBe('Loop: layer 1 starts in 3');
    expect(loopMessage({ ...view, phase: 'recording', layers: 1 })).toBe('Recording layer 2: bar 2 of 4');
    expect(loopMessage({ ...view, phase: 'playing', layers: 1 })).toBe('Loop: 1 layer, bar 2 of 4');
    expect(loopHint({ ...view, canLoop: false })).toContain('drums still work');
    expect(loopHint({ ...view, phase: 'playing', layers: 8 })).toContain('most layers');
  });
});
