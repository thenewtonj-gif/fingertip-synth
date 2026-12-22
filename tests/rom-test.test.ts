// =============================================================================
//  tests/rom-test.test.ts  -  CHECKS FOR THE GUIDED RANGE OF MOTION TEST
// =============================================================================
//  Feeds the test runner a stream of frames, with hands taken from the made-up
//  recording, and checks the timing, the task events and the live results.
// =============================================================================

import { describe, expect, it } from 'vitest';
import fixture from './helpers/hand-angles-fixture.json';
import { ROM_PROTOCOL, RomTest } from '../src/measure/rom-test';
import type { HandFrame, Point3, RawHand, Side } from '../src/types';
import { CONTROL_DEFAULTS } from '../src/types';

type FixtureFrame = { row: number; hand: string; world: number[][] };

/** A raw hand from the fixture (only the world landmarks matter to the test). */
function rawHand(row: number, side: Side): RawHand {
  const f = (fixture.frames as FixtureFrame[]).find((x) => x.row === row && x.hand === side)!;
  const world: Point3[] = f.world.map(([x, y, z]) => ({ x, y, z }));
  return { side, score: 0.95, relabeled: false, landmarks: world, worldLandmarks: world };
}

function frameAt(timeMs: number, raw: HandFrame['raw']): HandFrame {
  return {
    clock: { index: 0, timeMs, dt: 1 / 30, timeSource: 'capture', arrivalMs: timeMs, cameraFrame: null },
    image: { width: 1280, height: 720, aspect: 16 / 9 },
    raw,
    hands: {},
    features: {},
    controls: { ...CONTROL_DEFAULTS },
    voices: [],
  };
}

const totalSeconds = ROM_PROTOCOL.tasks.reduce((sum, t) => sum + t.seconds + ROM_PROTOCOL.prepareSeconds, 0);

describe('range of motion test runner', () => {
  it('runs every task in order, writes start and end events, and finishes on time', () => {
    const events: string[] = [];
    const test = new RomTest(({ phase, task }) => events.push(`${phase} ${task}`));
    test.start(1000);
    let finishedAt: number | null = null;
    for (let t = 1000; t < 1000 + (totalSeconds + 2) * 1000; t += 33) {
      // Alternate an open hand (row 480) and a fist (row 450).
      const row = Math.floor(t / 1000) % 2 === 0 ? 480 : 450;
      if (test.update(frameAt(t, { left: rawHand(row, 'left'), right: rawHand(row, 'right') }))) finishedAt = t;
    }
    expect(events).toEqual(ROM_PROTOCOL.tasks.flatMap((task) => [`start ${task.id}`, `end ${task.id}`]));
    expect(finishedAt).not.toBeNull();
    expect((finishedAt! - 1000) / 1000).toBeCloseTo(totalSeconds, 0);
    expect(test.isRunning).toBe(false);

    const summary = test.summary() as { completed: boolean; live: Record<string, Record<string, Record<string, number>>> };
    expect(summary.completed).toBe(true);
    const fist = summary.live.fist.right;
    expect(fist.mostAverageBendDeg).toBeGreaterThan(fist.leastAverageBendDeg + 50);
  });

  it('shows the instruction and a countdown, and says when a hand is missing', () => {
    const test = new RomTest(() => {});
    test.start(0);
    test.update(frameAt(0, { right: rawHand(300, 'right') }));
    const view = test.view(500)!;
    expect(view.phase).toBe('prepare');
    expect(view.title).toContain(ROM_PROTOCOL.tasks[0].title);
    expect(view.secondsLeft).toBe(ROM_PROTOCOL.prepareSeconds);
    expect(view.missing).toEqual(['left']);
  });

  it('shows live numbers for both hands during the fist task', () => {
    const test = new RomTest(() => {}, {
      ...ROM_PROTOCOL,
      prepareSeconds: 0.1,
      tasks: [{ id: 'fist', title: 'Fist', instruction: '', seconds: 5, live: 'fist' }],
    });
    test.start(0);
    for (let t = 0; t < 1000; t += 33) {
      const row = t < 500 ? 480 : 450;
      test.update(frameAt(t, { left: rawHand(row, 'left'), right: rawHand(row, 'right') }));
    }
    const view = test.view(1000)!;
    expect(view.phase).toBe('task');
    expect(view.lines).toHaveLength(2);
    expect(view.lines[0]).toMatch(/^Left .*best fist \d+°/);
    expect(view.lines[1]).toMatch(/^Right .*best fist \d+°/);
  });

  it('can be stopped early, and then reports that it did not complete', () => {
    const events: string[] = [];
    const test = new RomTest(({ phase, task }) => events.push(`${phase} ${task}`));
    test.start(0);
    for (let t = 0; t < 6000; t += 33) test.update(frameAt(t, { right: rawHand(30, 'right') }));
    test.cancel(6000);
    expect(events).toEqual(['start rest', 'end rest']);
    expect((test.summary() as { completed: boolean }).completed).toBe(false);
    expect(test.view(7000)?.title).toBe('Test stopped');
    expect(test.view(30000)).toBeNull(); // the results leave the screen after a while
  });

  it('ticks off a fingertip the thumb reaches', () => {
    const test = new RomTest(() => {}, {
      ...ROM_PROTOCOL,
      prepareSeconds: 0.1,
      tasks: [{ id: 'thumb', title: 'Thumb', instruction: '', seconds: 2, live: 'thumb' }],
    });
    test.start(0);
    for (let t = 0; t < 1500; t += 33) test.update(frameAt(t, { right: rawHand(1400, 'right') }));
    const reach = (test.summary() as { live: { thumb: { right: { closestThumbReach: Record<string, number> } } } }).live.thumb.right.closestThumbReach;
    // Row 1400 (46.7 s) is in the thumb task; at least one fingertip is close.
    expect(Math.min(...Object.values(reach))).toBeLessThan(0.25);
  });
});
