// =============================================================================
//  tests/reports.test.ts  -  THE APP'S REPORTS AGREE WITH THE PYTHON REPORTS
// =============================================================================
//  The made-up example recordings in analysis/ are measured by the app's own
//  report code (src/report/) and compared with what the Python reports gave,
//  number by number. The Python answers are in helpers/reports-fixture.json,
//  written by analysis/python/make_report_fixture.py.
// =============================================================================

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import fixture from './helpers/reports-fixture.json';
import type { HistoryEntry } from '../src/report/history';
import { MEASURES, compare, dayAverages, historyCsv, makeHistory } from '../src/report/history';
import { REPORTS, reportFor, resultsCsv, stoppedEarly, testOf } from '../src/report/index';
import type { ResultRow } from '../src/report/report';
import { Session, longDate, parseMeta, whoWhen } from '../src/report/session';

const load = (base: string): Session =>
  new Session(readFileSync(`${base}_frames.csv`, 'utf8'), parseMeta(readFileSync(`${base}_meta.json`, 'utf8')), base.split('/').pop()!);

const key = (row: ResultRow) => [row.hand, row.task, row.measure, ...(row.statistic ? [row.statistic] : [])].join('|');

/** Equal to about 7 digits, and missing in the same places. */
function expectSame(ours: number, python: number | null, what: string): void {
  if (python === null) expect(ours, what).toBeNaN();
  else expect(Math.abs(ours - python), `${what}: app ${ours}, Python ${python}`).toBeLessThan(1e-7 * Math.max(1, Math.abs(python)));
}

describe('single reports match Python', () => {
  for (const module of REPORTS) {
    it(module.name, () => {
      const answers = fixture[module.id as 'rom'];
      const session = load(`analysis/${answers.file}`);
      expect(reportFor(session.meta).id).toBe(module.id);
      const report = module.make(session);
      const python = answers.rows as [string, number | null][];
      expect(report.rows.map(key)).toEqual(python.map(([name]) => name));
      report.rows.forEach((row, i) => expectSame(row.value, python[i][1], python[i][0]));
      expect(report.summary.length).toBeGreaterThan(0);
      expect(JSON.stringify(report.blocks)).not.toMatch(/NaN|undefined|Infinity/);
    });
  }
});

describe('results file', () => {
  it('has the same columns as the Python file, plus the numbers', () => {
    const session = load(`analysis/${fixture.tapping.file}`);
    const lines = resultsCsv(session, reportFor(session.meta).make(session)).trim().split('\n');
    expect(lines[0]).toBe('session,name,date,time,started_at,hand,task,measure,value,unit,patient');
    expect(lines[1]).toBe('fingertip_tapping_example,Example player,2026-01-03,10:00:00,2026-01-03T10:00:00.000Z,right,tap-right,taps,66,count,');
    const rom = load(`analysis/${fixture.rom.file}`);
    expect(resultsCsv(rom, reportFor(rom.meta).make(rom)).split('\n')[0]).toBe('session,name,date,time,started_at,hand,task,measure,statistic,value,unit,frames,patient');
  });
});

describe('history matches Python', () => {
  const entries = (fixture.history.entries as unknown as { test: string; condition: string; date: string; time: string; rows: [string, string, string, number | null][] }[]).map(
    (e): HistoryEntry => ({ ...e, person: '', rate: 30, rows: e.rows.map(([hand, task, measure, value]) => ({ hand, task, measure, value: value ?? NaN, unit: '' })) }),
  );

  it('day averages, usual range and trend', () => {
    const days = fixture.history.days as unknown as [string, string, string, 'left' | 'right', number[]][];
    const comparisons = fixture.history.comparisons as unknown as [[number, number] | null, string, string][];
    expect(days.length).toBeGreaterThan(20);
    days.forEach(([test, condition, measure, hand, values], i) => {
      const m = MEASURES[test].find((candidate) => candidate.key === measure)!;
      const ours = dayAverages(entries.filter((e) => e.test === test && e.condition === condition), m, hand);
      expect(ours.length, measure).toBe(values.length);
      ours.forEach((day, d) => expectSame(day.value, values[d], `${measure} ${hand} ${day.date}`));
      const c = compare(ours, m.signed);
      const [range, outside, trend] = comparisons[i];
      expect(c.range === null, measure).toBe(range === null);
      c.range?.forEach((edge, k) => expectSame(edge, range![k], `${measure} usual range`));
      expect([c.outside, c.trend], measure).toEqual([outside, trend]);
    });
  });

  it('says in words what changed', () => {
    const text = JSON.stringify(makeHistory(entries, [{ test: 'tapping', date: '2026-02-09', time: '12:00:00', reason: 'stopped before the end' }]));
    expect(text).toContain('right hand: 2.10 mm, above the usual');
    expect(text).toContain('finger motion, average, left hand: from 182 to 239 degrees');
    expect(text).toContain('Mon 9 Feb 2026 12:00: stopped before the end');
    expect(historyCsv('P001', entries).split('\n').length).toBeGreaterThan(100);
  });

  it('copes with one test, and with none', () => {
    expect(makeHistory([]).summary[0]).toBe('No finished tests to compare yet.');
    expect(makeHistory(entries.slice(0, 1)).summary[1]).toContain('second day');
  });
});

describe('damaged and unusual recordings', () => {
  const meta = readFileSync(`analysis/${fixture.tapping.file}_meta.json`, 'utf8');
  const csv = readFileSync(`analysis/${fixture.tapping.file}_frames.csv`, 'utf8').split('\n');

  it('refuses files that are not recordings', () => {
    expect(() => parseMeta('{"a": 1}')).toThrow('not a Fingertip Synth recording');
    expect(() => parseMeta('oops')).toThrow('could not be read');
    expect(() => parseMeta(JSON.stringify({ ...JSON.parse(meta), formatVersion: '2.0' }))).toThrow('format 2.0');
    expect(() => new Session('a,b\n1,2', parseMeta(meta), 'x')).toThrow('columns');
  });

  it('every report survives an empty, a one-frame and a short recording, without hands too', () => {
    const empty = csv.slice(1, 40).map((_, i) => `${i},${i * 33},${i * 33},${i},0,${','.repeat(128)}0,${','.repeat(127)}`);
    for (const rows of [[], csv.slice(1, 2), csv.slice(1, 40), empty]) {
      for (const module of REPORTS) {
        const report = module.make(new Session([csv[0], ...rows].join('\n'), parseMeta(meta), 'x'));
        expect(report.summary.length, `${module.id} with ${rows.length} rows`).toBeGreaterThan(0);
        expect(JSON.stringify(report.blocks)).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
  });

  it('works out the local time of files from every format version', () => {
    const at = (session: object) => whoWhen({ session });
    expect(at({ startedAt: '2026-12-20T20:05:03.000Z', startedLocal: '2026-12-20T14:05:03' })).toMatchObject({ date: '2026-12-20', time: '14:05:03' });
    expect(at({ startedAt: '2026-12-20T20:05:03.000Z', utcOffsetMinutes: -360 })).toMatchObject({ date: '2026-12-20', time: '14:05:03' });
    expect(at({ startedAt: '2026-12-20T20:05:03.000Z', timeZone: 'America/Chicago' })).toMatchObject({ date: '2026-12-20', time: '14:05:03' });
    expect(at({})).toMatchObject({ date: '', time: '' });
    expect(longDate('2026-12-20')).toBe('Sun 20 Dec 2026');
  });
});

// A longer check for whoever changes the maths: put the output of
// "make_example_history.py --keep /tmp/visits" there and it is measured from the raw files.
describe.skipIf(!existsSync('/tmp/visits'))('history from raw files', () => {
  it('gives the same main numbers as Python', () => {
    const names = readdirSync('/tmp/visits').filter((f) => f.endsWith('_meta.json')).map((f) => `/tmp/visits/${f.replace('_meta.json', '')}`);
    let compared = 0;
    for (const session of names.map(load)) {
      const { date, time } = whoWhen(session.meta);
      const python = fixture.history.entries.find((e) => e.date === date && e.time === time && e.test === testOf(session.meta));
      if (!python || stoppedEarly(session.meta)) continue;
      const ours = new Map(reportFor(session.meta).make(session).rows.map((r) => [`${r.hand}|${r.task}|${r.statistic ? `${r.measure}.${r.statistic}` : r.measure}`, r.value]));
      for (const [hand, task, measure, value] of python.rows as unknown as [string, string, string, number | null][]) {
        expectSame(ours.get(`${hand}|${task}|${measure}`)!, value, `${session.name} ${measure}`);
        compared += 1;
      }
    }
    expect(compared).toBeGreaterThan(300);
  });
});
