// =============================================================================
//  tests/report-script.test.ts  -  CHECKS FOR "npm run report" (v0.9.2)
// =============================================================================
//  Finding the newest complete recording and the script that fits its test.
//  (Left out of the type check in tsconfig.json: it uses Node, not the browser.)
// =============================================================================

import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REPORTS, baseOf, findRecordings, testOf } from '../scripts/report.mjs';

describe('npm run report', () => {
  let folder = '';
  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'fingertip-'));
    const save = (name: string, startedAt: string, measurement: unknown, withFrames = true) => {
      writeFileSync(join(folder, `${name}_meta.json`), JSON.stringify({ session: { startedAt }, measurement }));
      if (withFrames) writeFileSync(join(folder, `${name}_frames.csv`), 'frame\n');
    };
    save('fingertip_Zoe_20261220_100000', '2026-12-20T10:00:00Z', { test: 'tapping' });
    save('fingertip_20261221_100000', '2026-12-21T10:00:00Z', { protocol: { id: 'hand-range-of-motion' } });
    save('fingertip_20261222_100000', '2026-12-22T10:00:00Z', { test: 'rhythm' }, false); // the CSV is missing
    writeFileSync(join(folder, 'other_meta.json'), '{}');
  });
  afterAll(() => rmSync(folder, { recursive: true }));

  it('finds complete recordings, newest first, whatever the name in front', () => {
    const found = findRecordings([folder, join(folder, 'missing')]);
    expect(found.map((r: { test: string }) => r.test)).toEqual(['rom', 'tapping']);
  });

  it('knows the test, also for recordings from before 0.9', () => {
    expect(testOf({ measurement: { test: 'tremor' } })).toBe('tremor');
    expect(testOf({ measurement: { protocol: { id: 'hand-range-of-motion' } } })).toBe('rom');
    expect(testOf({})).toBe('play');
  });

  it('names only scripts that exist', () => {
    for (const { script } of Object.values(REPORTS) as { script: string }[]) expect(existsSync(join('analysis/python', script))).toBe(true);
  });

  it('accepts either file, or the beginning they share', () => {
    expect(baseOf('/a/fingertip_1_frames.csv')).toBe('/a/fingertip_1');
    expect(baseOf('/a/fingertip_1_meta.json')).toBe('/a/fingertip_1');
    expect(baseOf('~/Downloads/fingertip_1')).toBe(join(homedir(), 'Downloads/fingertip_1'));
  });
});
