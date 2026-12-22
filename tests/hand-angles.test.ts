// =============================================================================
//  tests/hand-angles.test.ts  -  THE APP'S ANGLES AGREE WITH THE PYTHON ANALYSIS
// =============================================================================
//  The fixture holds 12 hands from the made-up range of motion recording
//  (analysis/example_rom_session), each with the angles that
//  analysis/python/hand_angles.py computed for it. The app's own calculation
//  (src/measure/hand-angles.ts) must give the same numbers, so the live
//  numbers on screen and the report after the test never disagree.
//
//  To rebuild the fixture after changing the math (in all three languages):
//      cd analysis/python && python make_example_rom_session.py --fixture
// =============================================================================

import { describe, expect, it } from 'vitest';
import fixture from './helpers/hand-angles-fixture.json';
import { LONG_FINGERS, SPREAD_PAIRS, fingerTotalFlexion, measureHandAngles } from '../src/measure/hand-angles';
import type { Point3, Side } from '../src/types';

const PAIR_NAMES: Record<string, string> = {
  indexMiddle: 'spread_index_middle',
  middleRing: 'spread_middle_ring',
  ringPinky: 'spread_ring_pinky',
  indexPinky: 'spread_index_pinky',
};

type FixtureFrame = { row: number; hand: string; world: number[][]; python: Record<string, number> };

describe('hand angles: the app and the Python analysis agree', () => {
  for (const f of fixture.frames as FixtureFrame[]) {
    it(`row ${f.row}, ${f.hand} hand`, () => {
      const world: Point3[] = f.world.map(([x, y, z]) => ({ x, y, z }));
      const a = measureHandAngles(world, f.hand as Side);
      const py = f.python;
      for (const finger of LONG_FINGERS) {
        expect(a.flexion[finger].mcp).toBeCloseTo(py[`${finger}_mcp`], 6);
        expect(a.flexion[finger].pip).toBeCloseTo(py[`${finger}_pip`], 6);
        expect(a.flexion[finger].dip).toBeCloseTo(py[`${finger}_dip`], 6);
        expect(fingerTotalFlexion(a, finger)).toBeCloseTo(py[`${finger}_total`], 6);
        expect(a.thumbReach[finger]).toBeCloseTo(py[`reach_${finger}`], 6);
      }
      for (const pair of SPREAD_PAIRS) expect(a.spread[pair]).toBeCloseTo(py[PAIR_NAMES[pair]], 6);
      expect(a.thumbFlexion.mcp).toBeCloseTo(py.thumb_mcp, 6);
      expect(a.thumbFlexion.ip).toBeCloseTo(py.thumb_ip, 6);
      expect(a.thumbAbduction).toBeCloseTo(py.thumb_abduction, 6);
      expect(a.palmLengthMm).toBeCloseTo(py.palm_length_mm, 4);
    });
  }

  it('a fist frame reads as bent towards the palm on both hands, and flips sign if the label is wrong', () => {
    // Row 450 is in the fist task (15 s, hands closed), where both hands are well bent.
    const frames = (fixture.frames as FixtureFrame[]).filter((f) => f.row === 450);
    for (const f of frames) {
      const world: Point3[] = f.world.map(([x, y, z]) => ({ x, y, z }));
      const right = measureHandAngles(world, f.hand as Side);
      const wrong = measureHandAngles(world, f.hand === 'left' ? 'right' : 'left');
      expect(right.flexion.middle.mcp).toBeGreaterThan(20);
      expect(wrong.flexion.middle.mcp).toBeLessThan(-20);
    }
  });
});
