// =============================================================================
//  tests/csv-format.test.ts  -  CHECKS FOR THE DATA FILE FORMAT
// =============================================================================
//  Two kinds of checks:
//    1. the code writes rows that match its own column list
//    2. the written description (docs/DATA_FORMAT.md) says the same as the code
//  The second kind is what keeps the document trustworthy for analysis tools.
// =============================================================================

import { describe, expect, it } from 'vitest';
// "?raw" asks the build tool for the file's text, exactly as it is on disk.
import doc from '../docs/DATA_FORMAT.md?raw';
import { CSV_COLUMNS, FORMAT_NAME, FORMAT_VERSION, csvHeader, csvRow } from '../src/recorder/csv-format';
import { LANDMARK_NAMES } from '../src/tracking/hand-model';
import type { HandFrame } from '../src/types';
import { CONTROL_DEFAULTS } from '../src/types';
import { fakeRawHand, openHand } from './helpers/fake-hand';

/** A finished frame with whichever raw hands are wanted. */
function makeFrame(parts: { left?: boolean; right?: boolean; timeMs?: number; arrivalMs?: number; cameraFrame?: number | null }): HandFrame {
  return {
    clock: {
      index: 7,
      timeMs: parts.timeMs ?? 1000,
      dt: 1 / 30,
      timeSource: 'capture',
      arrivalMs: parts.arrivalMs ?? 1012,
      cameraFrame: parts.cameraFrame === undefined ? 300 : parts.cameraFrame,
    },
    image: { width: 1280, height: 720, aspect: 1280 / 720 },
    raw: {
      ...(parts.left ? { left: fakeRawHand('left', openHand({ wristX: 0.7 })) } : {}),
      ...(parts.right ? { right: fakeRawHand('right', openHand({ wristX: 0.3 })) } : {}),
    },
    hands: {},
    features: {},
    controls: { ...CONTROL_DEFAULTS },
    voices: [],
  };
}

const origin = { timeMs: 400, arrivalMs: 410 };

describe('columns', () => {
  it('has 262 columns: 4 for timing and 129 per hand', () => {
    expect(CSV_COLUMNS.length).toBe(262);
    expect(CSV_COLUMNS.length).toBe(4 + 2 * (3 + 21 * 3 + 21 * 3));
  });

  it('has no duplicate names', () => {
    expect(new Set(CSV_COLUMNS).size).toBe(CSV_COLUMNS.length);
  });

  it('uses only lower-case letters, digits and underscores, so every tool can use the names as they are', () => {
    for (const name of CSV_COLUMNS) expect(name).toMatch(/^[a-z][a-z0-9_]*$/);
  });

  it('writes the header as the names joined by commas', () => {
    expect(csvHeader().split(',')).toEqual([...CSV_COLUMNS]);
  });
});

describe('rows', () => {
  it('has exactly one cell per column, whichever hands are in view', () => {
    for (const hands of [{}, { left: true }, { right: true }, { left: true, right: true }]) {
      expect(csvRow(makeFrame(hands), 0, origin, 5).split(',').length).toBe(262);
    }
  });

  it('counts time from the first recorded frame', () => {
    const cells = csvRow(makeFrame({ timeMs: 1000, arrivalMs: 1012 }), 18, origin, 5).split(',');
    expect(cells[0]).toBe('18'); //       frame
    expect(cells[1]).toBe('600.000'); //  t_ms = 1000 - 400
    expect(cells[2]).toBe('602.000'); //  t_arrival_ms = 1012 - 410
    expect(cells[3]).toBe('300'); //      camera_frame
  });

  it('leaves the camera frame empty when the browser does not provide it', () => {
    expect(csvRow(makeFrame({ cameraFrame: null }), 0, origin, 5).split(',')[3]).toBe('');
  });

  it('writes a hand that is in view into its own columns', () => {
    const frame = makeFrame({ right: true });
    const cells = csvRow(frame, 0, origin, 5).split(',');
    const cell = (name: string) => cells[CSV_COLUMNS.indexOf(name)];
    const hand = frame.raw.right!;

    expect(cell('right_present')).toBe('1');
    expect(cell('right_score')).toBe('0.9500');
    expect(cell('right_relabeled')).toBe('0');
    expect(Number(cell('right_wrist_x'))).toBeCloseTo(hand.landmarks[0].x, 5);
    expect(Number(cell('right_index_tip_y'))).toBeCloseTo(hand.landmarks[8].y, 5);
    expect(Number(cell('right_pinky_tip_z'))).toBeCloseTo(hand.landmarks[20].z, 5);
    expect(Number(cell('right_thumb_tip_wx'))).toBeCloseTo(hand.worldLandmarks[4].x, 5);
    expect(Number(cell('right_pinky_tip_wy'))).toBeCloseTo(hand.worldLandmarks[20].y, 5);
  });

  it('marks a missing hand with present = 0 and leaves its other cells EMPTY, not zero', () => {
    const cells = csvRow(makeFrame({ right: true }), 0, origin, 5).split(',');
    const leftStart = CSV_COLUMNS.indexOf('left_present');
    const rightStart = CSV_COLUMNS.indexOf('right_present');
    expect(cells[leftStart]).toBe('0');
    for (let i = leftStart + 1; i < rightStart; i++) expect(cells[i]).toBe('');
  });

  it('writes the RAW positions, not mirrored and not smoothed', () => {
    const frame = makeFrame({ left: true });
    // Pretend the signal module had produced something completely different.
    frame.hands = { left: { side: 'left', landmarks: frame.raw.left!.landmarks.map(() => ({ x: 0.123, y: 0.456, z: 0 })) } };
    const cells = csvRow(frame, 0, origin, 5).split(',');
    expect(Number(cells[CSV_COLUMNS.indexOf('left_wrist_x')])).toBeCloseTo(frame.raw.left!.landmarks[0].x, 5);
  });

  it('writes as many decimals as asked for', () => {
    const three = csvRow(makeFrame({ left: true }), 0, origin, 3).split(',');
    expect(three[CSV_COLUMNS.indexOf('left_wrist_x')]).toMatch(/^-?\d+\.\d{3}$/);
  });

  it('contains nothing but numbers, minus signs, dots and commas', () => {
    expect(csvRow(makeFrame({ left: true, right: true }), 0, origin, 5)).toMatch(/^[0-9.,-]+$/);
  });
});

// -----------------------------------------------------------------------------
//  The written description must agree with the code
// -----------------------------------------------------------------------------

describe('docs/DATA_FORMAT.md agrees with the code', () => {
  it('states the format name and version the code uses', () => {
    expect(doc).toContain(`**Format name:** \`${FORMAT_NAME}\``);
    expect(doc).toContain(`**Format version:** \`${FORMAT_VERSION}\``);
  });

  it('lists the version in its version history', () => {
    expect(doc).toMatch(new RegExp(`^\\| ${FORMAT_VERSION.replace('.', '\\.')} \\|`, 'm'));
  });

  it('describes every column, in the right place', () => {
    // Table rows look like:  | 5 | `left_present` | ...          (one column)
    //                   or:  | 8 to 70 | `left_wrist_x` ... `left_pinky_tip_z` | ...   (a run of columns)
    const rowPattern = /^\| (\d+)(?: to (\d+))? \| `([a-z0-9_]+)`(?: \.\.\. `([a-z0-9_]+)`)? \|/gm;
    const covered: number[] = [];
    let rows = 0;
    for (const match of doc.matchAll(rowPattern)) {
      const first = Number(match[1]);
      const last = match[2] ? Number(match[2]) : first;
      // The landmark table further down also matches the pattern (| 0 | `wrist` | ...).
      // It is told apart by its name not being a column name.
      if (!CSV_COLUMNS.includes(match[3])) continue;
      rows += 1;
      expect(CSV_COLUMNS[first - 1], `column ${first}`).toBe(match[3]);
      if (match[4]) expect(CSV_COLUMNS[last - 1], `column ${last}`).toBe(match[4]);
      for (let n = first; n <= last; n++) covered.push(n);
    }
    expect(rows).toBeGreaterThan(10);
    // Every column from 1 to 262 is described exactly once.
    expect(covered).toEqual(CSV_COLUMNS.map((_, i) => i + 1));
  });

  it('lists the 21 landmarks with the right numbers and names', () => {
    LANDMARK_NAMES.forEach((name, number) => {
      expect(doc, `landmark ${number}`).toMatch(new RegExp(`^\\| ${number} \\| \`${name}\` \\|`, 'm'));
    });
  });

  it('states the column count', () => {
    expect(doc).toContain(`${CSV_COLUMNS.length} columns`);
  });
});
