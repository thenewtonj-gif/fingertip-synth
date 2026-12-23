// =============================================================================
//  tests/overview.test.ts  -  THE BIG PICTURE PAGE AND THE NORMAL RANGES
// =============================================================================

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import fixture from './helpers/reports-fixture.json';
import { REPORTS, reportFor, testOf } from '../src/report/index';
import { NORMS, edges, placeOf } from '../src/report/norms';
import type { OverviewEntry } from '../src/report/overview';
import { headlineOf, makeOverview, overviewCsv } from '../src/report/overview';
import type { Card, RangeChart, Report } from '../src/report/report';
import { Session, parseMeta } from '../src/report/session';

function measured(test: string, date = '2026-01-03', time = '10:00:00'): OverviewEntry {
  const base = `analysis/${fixture[test as 'rom'].file}`;
  const session = new Session(readFileSync(`${base}_frames.csv`, 'utf8'), parseMeta(readFileSync(`${base}_meta.json`, 'utf8')), test);
  const report = reportFor(session.meta).make(session);
  return { test: testOf(session.meta), condition: report.condition ?? '', date, time, person: '', rate: 30, rows: report.rows, chart: headlineOf(report) };
}
const all = REPORTS.map((r) => measured(r.id));

const cards = (report: Report): Card[] => report.blocks.flatMap((b) => (b.kind === 'cards' ? b.cards : []));
const ranges = (report: Report) => report.blocks.flatMap((b) => (b.kind === 'charts' ? b.charts : [])).find((c) => c.kind === 'ranges') as RangeChart | undefined;

describe('big picture', () => {
  it('has one card with a chart for each of the five tests, and a summary', () => {
    const report = makeOverview(all);
    expect(cards(report).map((c) => c.title)).toEqual(['In short', 'Range of motion', 'Finger tapping', 'Rhythm at 100 BPM', 'Finger independence', 'Steadiness while playing']);
    for (const card of cards(report).slice(1)) expect(card.chart, card.title).toBeDefined();
    expect(ranges(report)!.rows).toHaveLength(NORMS.length);
    expect(JSON.stringify(report)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('shows the newest test, and fills in the other hand from the same day only', () => {
    const [rhythm] = [measured('rhythm')];
    const hand = rhythm.rows[0].hand;
    const other = hand === 'left' ? 'right' : 'left';
    const flipped = (date: string, time: string): OverviewEntry => ({ ...rhythm, date, time, rows: rhythm.rows.map((r) => ({ ...r, hand: other })) });
    const handsIn = (entries: OverviewEntry[]) => ranges(makeOverview(entries))!.rows.flatMap((r) => r.values.map((v) => v.side)).sort();
    expect(handsIn([flipped('2026-01-03', '09:00:00'), rhythm])).toEqual(['left', 'right']);
    expect(handsIn([flipped('2026-01-02', '09:00:00'), rhythm])).toEqual([hand]);
    expect(handsIn([rhythm, flipped('2026-01-04', '09:00:00')])).toEqual([other]);
  });

  it('says which tests are missing and copes with none', () => {
    const text = JSON.stringify(makeOverview([measured('tapping')]));
    expect(text).toContain('Not done yet: range of motion, rhythm, finger independence, steadiness while playing.');
    expect(makeOverview([]).summary[0]).toContain('No finished tests');
  });

  it('draws no range for a metronome speed that no study tested', () => {
    const slow = { ...measured('rhythm'), condition: '60 BPM' };
    const report = makeOverview([slow]);
    expect(ranges(report)).toBeUndefined();
    expect(JSON.stringify(report)).toContain('did not test 60 BPM');
  });

  it('saves every number once, with its range', () => {
    const lines = overviewCsv('P001', all).trim().split('\n').map((l) => l.split(','));
    expect(new Set(lines.map((l) => l.length))).toEqual(new Set([13]));
    const keys = lines.map((l) => [l[1], l[4], l[5]].join('|'));
    expect(new Set(keys).size).toBe(keys.length);
    expect(lines.find((l) => l[5] === 'tap_speed' && l[4] === 'right')!.slice(8, 10)).toEqual(['0.94', '5.06']);
  });
});

describe('normal ranges', () => {
  it('sorts results into inside, unclear (camera error) and outside', () => {
    const range: [number, number] = [10, 20];
    expect([10, 15, 20].map((v) => placeOf(v, range, 3))).toEqual(['inside', 'inside', 'inside']);
    expect([7, 23].map((v) => placeOf(v, range, 3))).toEqual(['unclear', 'unclear']);
    expect([6.9, 23.1].map((v) => placeOf(v, range, 3))).toEqual(['below', 'above']);
  });

  it('never starts below zero, and every range names a source', () => {
    for (const norm of NORMS) {
      const [low, high] = edges(norm.healthy('100 BPM')!);
      expect(low, norm.key).toBeGreaterThanOrEqual(0);
      expect(high, norm.key).toBeGreaterThan(low);
      expect(norm.source.url).toMatch(/^https:\/\/doi\.org\//);
    }
  });
});
