// =============================================================================
//  report/overview.ts  -  THE BIG PICTURE: ALL TESTS OF ONE PERSON ON ONE PAGE
// =============================================================================
//  WHAT THIS FILE DOES
//    Takes the measured tests of one person and builds two things:
//      1. the hand profile: one card per kind of test, with its newest results
//         and its main chart, and a card that sums them up
//      2. the normal ranges chart: our numbers beside those of healthy adults
//         from published studies (report/norms.ts)
//
//  WHICH TEST IS SHOWN
//    The newest finished one of each kind. If the other hand was tested on the
//    same day under the same condition (the rhythm test takes one hand at a
//    time), its numbers are filled in from there.
//
//  NO TOTAL SCORE, on purpose: one number would hide which part changed.
// =============================================================================

import type { Side } from '../types';
import { SIDES } from '../types';
import type { HistoryEntry, LeftOut, Measure } from './history';
import { BY_CHANCE, MEASURES, changesIn, lookup, plural } from './history';
import { REPORTS, csvCell, testName } from './index';
import type { Norm, Place } from './norms';
import { NORMS, NO_RANGE, SOURCES, edges, placeOf } from './norms';
import { show } from './numbers';
import type { Block, Card, Chart, RangeChart, Report } from './report';
import { longDate } from './session';
import { NOISE_FLOOR_MM } from './tests/tremor';

/** A measured test together with its main chart. */
export type OverviewEntry = HistoryEntry & { chart?: Chart };

/** The main chart of a report. */
export function headlineOf(report: Report): Chart | undefined {
  return report.blocks.flatMap((block) => (block.kind === 'charts' ? block.charts : [])).find((chart) => chart.headline);
}

// ----- The newest results ---------------------------------------------------------

type Newest = { test: string; entry: OverviewEntry; sameDay: OverviewEntry[] };

const newestFirst = (a: HistoryEntry, b: HistoryEntry) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`);

function newestOf(entries: OverviewEntry[], test: string): Newest | null {
  const own = entries.filter((e) => e.test === test).sort(newestFirst);
  if (!own.length) return null;
  return { test, entry: own[0], sameDay: own.filter((e) => e.date === own[0].date && e.condition === own[0].condition) };
}

/** One number of one hand: from the newest test, else from another one that day. */
function valueOf(newest: Newest, find: Measure['find'], hand: Side): number {
  for (const entry of newest.sameDay) {
    const value = find(lookup(entry, hand));
    if (Number.isFinite(value)) return value;
  }
  return NaN;
}

// ----- Beside the normal ranges -------------------------------------------------------

export type Placed = { norm: Norm; range: [low: number, high: number]; values: { side: Side; value: number; place: Place }[] };

function placeAll(newest: Newest[]): Placed[] {
  return NORMS.flatMap((norm) => {
    const from = newest.find((n) => n.test === norm.test);
    const healthy = from && norm.healthy(from.entry.condition);
    if (!healthy) return [];
    const range = edges(healthy);
    const values = SIDES.map((side) => ({ side, value: valueOf(from, norm.find, side) }))
      .filter(({ value }) => Number.isFinite(value))
      .map(({ side, value }) => ({ side, value, place: placeOf(value, range, norm.margin) }));
    return values.length ? [{ norm, range, values }] : [];
  });
}

function placeText(place: Place, norm: Norm): string {
  if (place === 'inside') return 'inside';
  if (place === 'unclear') return 'unclear (camera error)';
  return `${place} (${place === 'above' ? norm.up : norm.down})`;
}

const rangeText = ([low, high]: [number, number], norm: Norm) => `${show(low, norm.decimals)} to ${show(high, norm.decimals)}${norm.unit}`;

// ----- Left against right ----------------------------------------------------------------

/** Differences between the hands worth a look: the same limits as in the single reports. */
const SIDE_LIMITS: Record<string, (left: number, right: number) => boolean> = {
  finger_motion: (l, r) => Math.abs(l - r) >= 15,
  tap_speed: (l, r) => Math.abs(l - r) / Math.max(l, r) > 0.2,
  independence: (l, r) => Math.abs(l - r) >= 0.2,
  tremor_size: (l, r) => Math.max(l, r) > NOISE_FLOOR_MM && Math.max(l, r) > 2 * Math.min(l, r),
};

function sideDifferences(newest: Newest[]): string[] {
  return newest.flatMap((n) =>
    (MEASURES[n.test] ?? []).flatMap((m) => {
      const [left, right] = SIDES.map((side) => valueOf(n, m.find, side));
      if (!SIDE_LIMITS[m.key]?.(left, right)) return [];
      return [`${m.label}: left ${show(left, m.decimals)}, right ${show(right, m.decimals)} ${m.unit}.`];
    }),
  );
}

// ----- The cards ---------------------------------------------------------------------------

function testCard(newest: Newest): Card {
  const { entry, test } = newest;
  const rows = (MEASURES[test] ?? [])
    .filter((m) => !m.tableOnly)
    .map((m) => [`${m.label} (${m.unit})`, ...SIDES.map((side) => show(valueOf(newest, m.find, side), m.decimals))]);
  return {
    title: testName(test) + (entry.condition ? ` at ${entry.condition}` : ''),
    note: longDate(entry.date),
    columns: ['', 'Left', 'Right'],
    rows,
    chart: entry.chart,
  };
}

/** More changes than this would push the page over its length. */
const MOST_CHANGES = 4;

function summaryCard(newest: Newest[], placed: Placed[], entries: OverviewEntry[]): Card {
  const all = placed.flatMap(({ values, norm }) => values.map((v) => ({ ...v, norm })));
  const how = (place: Place) => all.filter((v) => v.place === place);
  const lines: string[] = [];
  if (all.length) {
    lines.push(`Normal ranges: ${how('inside').length} of ${plural(all.length, 'number')} inside${how('unclear').length ? `, ${how('unclear').length} unclear` : ''}.`);
    for (const { norm, side, value, place } of [...how('below'), ...how('above')]) {
      lines.push(`${norm.label}, ${side} hand: ${show(value, norm.decimals)}${norm.unit}, ${place} the range (${place === 'above' ? norm.up : norm.down}).`);
    }
  }
  const sides = sideDifferences(newest);
  lines.push(sides.length ? `Left and right differ. ${sides.join(' ')}` : 'Left and right: no large difference found.');
  const { jumps, slopes, enoughDays } = changesIn(entries, true);
  const changes = [...jumps, ...slopes];
  lines.push(`Against your own earlier days: ${changes.length ? `${plural(changes.length, 'change')}.` : enoughDays ? 'nothing unusual.' : 'not known yet. This needs the same test on at least 4 days.'}`);
  lines.push(...changes.slice(0, MOST_CHANGES));
  if (changes.length > MOST_CHANGES) lines.push(`${changes.length - MOST_CHANGES} more under Tests over time.`);
  if (changes.length) lines.push(BY_CHANCE);
  const missing = REPORTS.filter((r) => !newest.some((n) => n.test === r.id));
  if (missing.length) lines.push(`Not done yet: ${missing.map((r) => r.name.toLowerCase()).join(', ')}.`);
  return { title: 'In short', lines };
}

// ----- The page -----------------------------------------------------------------------------

export function makeOverview(entries: OverviewEntry[], leftOut: LeftOut[] = []): Report {
  const title = 'Big picture';
  const newest = REPORTS.map((r) => newestOf(entries, r.id)).filter((n) => n !== null);
  const notUsed: Block[] = leftOut.length ? [{ kind: 'text', title: 'Not used', lines: leftOut.map((l) => `${testName(l.test)}, ${longDate(l.date)} ${l.time.slice(0, 5)}: ${l.reason}`) }] : [];
  if (!newest.length) return { title, summary: ['No finished tests yet. Do a test under Measure first.'], blocks: notUsed, rows: [] };

  const placed = placeAll(newest);
  const blocks: Block[] = [{ kind: 'cards', cards: [summaryCard(newest, placed, entries), ...newest.map(testCard)] }];

  if (placed.length) {
    const chart: RangeChart = {
      kind: 'ranges',
      title: 'Your numbers beside those of healthy adults',
      rows: placed.map(({ norm, range: [low, high], values }) => ({ label: norm.label, detail: norm.detail, unit: norm.unit, decimals: norm.decimals, low, high, margin: norm.margin, values })),
    };
    blocks.push(
      {
        kind: 'text',
        title: 'Normal ranges',
        lines: [
          'The dark band is where about 95 of 100 healthy adults fell in a published study. So about 5 of 100 healthy people are outside it, on every line.',
          'The pale band beside it is the camera\'s own error: a result there could be normal or not, the camera cannot tell. Every line has its own scale.',
        ],
      },
      { kind: 'charts', charts: [chart] },
      {
        kind: 'table',
        title: 'The same as numbers',
        columns: ['', 'Normal range', 'Left', '', 'Right', ''],
        rows: placed.map(({ norm, range, values }) => [
          norm.label,
          rangeText(range, norm),
          ...SIDES.flatMap((side) => {
            const v = values.find((candidate) => candidate.side === side);
            return v ? [`${show(v.value, norm.decimals)}${norm.unit}`, placeText(v.place, norm)] : ['-', ''];
          }),
        ]),
        folded: true,
      },
    );
  }

  const noRange = NO_RANGE.filter((n) => newest.some((m) => m.test === n.test)).map((n) => n.text);
  const rhythm = newest.find((n) => n.test === 'rhythm');
  if (rhythm && !placed.some((p) => p.norm.test === 'rhythm')) noRange.push(`Keeping the beat alone: the study did not test ${rhythm.entry.condition}. Use 80, 100 or 120 BPM to compare.`);
  if (noRange.length) blocks.push({ kind: 'text', title: 'No fair normal range', lines: noRange });

  const problems = newest.filter((n) => n.entry.problem).map((n) => `${testName(n.test)}: ${n.entry.problem}`);
  if (problems.length) blocks.push({ kind: 'text', title: 'Check these', lines: problems, tone: 'warning' });
  blocks.push(...notUsed);

  const sources = new Set(placed.map((p) => p.norm.source));
  if (placed.some((p) => p.norm.test === 'rom')) sources.add(SOURCES.camera);
  if (newest.some((n) => n.test === 'tremor')) sources.add(SOURCES.shake);
  if (sources.size) blocks.push({ kind: 'links', title: 'Where the normal ranges come from', items: [...sources].map(({ text, url }) => ({ text, url, linkText: url.replace('https://', '') })) });

  return { title, summary: [], blocks, rows: [] };
}

/** Everything on the page as a table: one row per hand and number. */
export function overviewCsv(label: string, entries: OverviewEntry[]): string {
  const lines: (string | number)[][] = [['patient', 'test', 'condition', 'date', 'hand', 'measure', 'value', 'unit', 'normal_low', 'normal_high', 'camera_margin', 'place', 'source']];
  const newest = REPORTS.map((r) => newestOf(entries, r.id)).filter((n) => n !== null);
  const placed = placeAll(newest);
  for (const n of newest) {
    const start = [label, n.test, n.entry.condition, n.entry.date];
    const compared = placed.filter((p) => p.norm.test === n.test);
    for (const m of MEASURES[n.test] ?? []) {
      if (compared.some((p) => p.norm.key === m.key)) continue; // it comes with its range below
      for (const side of SIDES) {
        const value = valueOf(n, m.find, side);
        if (Number.isFinite(value)) lines.push([...start, side, m.key, value.toFixed(4), m.unit, '', '', '', '', '']);
      }
    }
    for (const { norm, range, values } of compared) {
      for (const v of values) lines.push([...start, v.side, norm.key, v.value.toFixed(4), UNIT_NAMES[norm.unit] ?? norm.unit, range[0].toFixed(2), range[1].toFixed(2), norm.margin, v.place, norm.source.url]);
    }
  }
  return lines.map((cells) => cells.map(csvCell).join(',')).join('\n') + '\n';
}

const UNIT_NAMES: Record<string, string> = { '°': 'degrees', ' /s': 'taps/s' };
