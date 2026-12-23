// =============================================================================
//  report/history.ts  -  ONE PERSON'S TESTS OVER TIME
// =============================================================================
//  WHAT THIS FILE DOES
//    Takes the measured tests of one person and shows how the main numbers
//    changed from day to day. The twin of analysis/python/history.py.
//
//  HOW CHANGE IS JUDGED
//    - Several tests on one day are averaged into one value for that day.
//    - From the 4th day on, the newest day is compared with the USUAL RANGE:
//      where a new day would land 95 times out of 100 if nothing had changed
//      (a prediction interval from the earlier days). This catches a jump.
//    - Also from the 4th day on, a straight line is fitted through all days.
//      If it clearly slopes (t-test, 5% level) the number is "rising" or
//      "falling". This catches a slow change.
//    - Each of the two is wrong about 1 time in 20 even when nothing changes.
//    - Rhythm tests are only compared at the same metronome speed.
//
//  TO ADD A MEASURE   add a line to MEASURES below.
// =============================================================================

import type { Side } from '../types';
import { SIDES } from '../types';
import { LONG_FINGERS } from '../measure/hand-angles';
import { deviation, mean, show, sum } from './numbers';
import { REPORTS, csvCell, testName } from './index';
import type { Block, Chart, LineSeries, Report, ResultRow } from './report';
import { capital } from './report';
import { longDate, shortDate } from './session';
import { NOISE_FLOOR_MM } from './tests/tremor';

/** Days needed BEFORE the newest one to say what is usual. */
const MIN_EARLIER_DAYS = 3;

/** 97.5% point of Student's t for 1, 2, 3 ... degrees of freedom (a standard table). */
const T_TABLE = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074,
  2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
];
const studentT = (degreesOfFreedom: number): number => T_TABLE[degreesOfFreedom - 1] ?? 1.96;

// ----- What goes in --------------------------------------------------------------

/** One measured test. */
export type HistoryEntry = {
  test: string;
  condition: string;
  /** Local date "2026-12-20" and time "14:05:03". */
  date: string;
  time: string;
  person: string;
  /** Frames per second of the recording. */
  rate: number;
  rows: ResultRow[];
  problem?: string;
};

/** A recording that is mentioned but not compared, and why. */
export type LeftOut = { test: string; date: string; time: string; reason: string };

// ----- The main numbers of each test -----------------------------------------------

export type Lookup = (task: string | null, measure: string) => number;
export type Measure = {
  key: string;
  label: string;
  unit: string;
  decimals: number;
  find: (get: Lookup) => number;
  /** What a higher and a lower number mean. */
  up: string;
  down: string;
  /** Left out of the charts (still in the table). */
  tableOnly?: boolean;
  leastSpan?: number;
  /** Can be below zero. */
  signed?: boolean;
};

const further = { up: 'bends and straightens further', down: 'bends and straightens less' };
const alone = { up: 'other fingers follow less', down: 'other fingers follow more' };
const shaking = { up: 'more shaking', down: 'less shaking' };

export const MEASURES: Record<string, Measure[]> = {
  rom: [
    { key: 'finger_motion', label: 'Finger motion, average', unit: 'degrees', decimals: 0, find: (get) => mean(LONG_FINGERS.map((f) => get('fist', `${f}_total.arc`))), ...further, leastSpan: 60 },
    ...LONG_FINGERS.map((f): Measure => ({ key: `${f}_motion`, label: `${capital(f)} finger`, unit: 'degrees', decimals: 0, find: (get) => get('fist', `${f}_total.arc`), ...further, tableOnly: true })),
    { key: 'spread', label: 'Spread, index to pinky', unit: 'degrees', decimals: 0, find: (get) => get('spread', 'spread_index_pinky.most'), up: 'spreads wider', down: 'spreads less', leastSpan: 20 },
    { key: 'thumb_away', label: 'Thumb away from index', unit: 'degrees', decimals: 0, find: (get) => get('spread', 'thumb_abduction.most'), up: 'swings out further', down: 'swings out less', leastSpan: 20 },
  ],
  tapping: [
    { key: 'tap_speed', label: 'Tapping speed', unit: 'taps/s', decimals: 2, find: (get) => get(null, 'rate'), up: 'faster', down: 'slower', leastSpan: 2 },
    { key: 'tap_size', label: 'Tap size', unit: 'palm lengths', decimals: 2, find: (get) => get(null, 'amplitude'), up: 'wider taps', down: 'smaller taps', leastSpan: 0.3 },
    { key: 'tap_unevenness', label: 'Rhythm variation', unit: '%', decimals: 1, find: (get) => get(null, 'interval_cv_pct'), up: 'less even', down: 'more even', leastSpan: 10 },
    { key: 'tap_size_change', label: 'Size, last third vs first', unit: '%', decimals: 0, find: (get) => get(null, 'amplitude_change_pct'), up: 'taps shrink less', down: 'taps shrink more', tableOnly: true, signed: true },
  ],
  rhythm: [
    { key: 'click_spread', label: 'Timing spread to the click', unit: 'ms', decimals: 0, find: (get) => get('rhythm', 'asynchrony_sd_ms'), up: 'less steady', down: 'steadier', leastSpan: 20 },
    { key: 'own_unevenness', label: 'Variation without the click', unit: '%', decimals: 1, find: (get) => get('rhythm', 'continue_interval_cv_pct'), up: 'less even', down: 'more even', leastSpan: 5 },
    { key: 'tempo_error', label: 'Tempo off by, without the click', unit: '%', decimals: 1, find: (get) => get('rhythm', 'tempo_error_pct'), up: 'rushing more', down: 'rushing less, or dragging', tableOnly: true, signed: true },
  ],
  independence: [
    { key: 'independence', label: 'Independence, average', unit: '0 to 1', decimals: 2, find: (get) => mean(LONG_FINGERS.map((f) => get(`move-${f}`, 'independence'))), ...alone, leastSpan: 0.3 },
    ...LONG_FINGERS.map((f): Measure => ({ key: `${f}_independence`, label: `${capital(f)} finger`, unit: '0 to 1', decimals: 2, find: (get) => get(`move-${f}`, 'independence'), ...alone, tableOnly: true })),
  ],
  tremor: [
    { key: 'tremor_size', label: 'Size of the shake, fingertip', unit: 'mm', decimals: 2, find: (get) => get('fingertip', 'rms_mm'), ...shaking, leastSpan: 1 },
    { key: 'tremor_still', label: 'Size while held still', unit: 'mm', decimals: 2, find: (get) => get('fingertip', 'still_rms_mm'), ...shaking, leastSpan: 1 },
    // Only where the shake is bigger than the camera's own noise.
    { key: 'tremor_hz', label: 'Main frequency, fingertip', unit: 'Hz', decimals: 1, find: (get) => (get('fingertip', 'rms_mm') > NOISE_FLOOR_MM ? get('fingertip', 'peak_hz') : NaN), up: 'quicker shaking', down: 'slower shaking', tableOnly: true },
  ],
};

/** Look up one number of one hand. The task null means "whichever task it was". */
export function lookup(entry: Pick<HistoryEntry, 'rows'>, hand: Side): Lookup {
  return (task, measure) => {
    const row = entry.rows.find((r) => r.hand === hand && (task === null || r.task === task) && (r.statistic ? `${r.measure}.${r.statistic}` : r.measure) === measure);
    return row?.value ?? NaN;
  };
}

// ----- Days, change and the usual range ------------------------------------------------

export type Day = { date: string; value: number; tests: number };

export function dayAverages(entries: HistoryEntry[], measure: Measure, hand: Side): Day[] {
  const days = new Map<string, number[]>();
  for (const entry of entries) {
    const value = measure.find(lookup(entry, hand));
    if (Number.isFinite(value)) days.set(entry.date, [...(days.get(entry.date) ?? []), value]);
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, values]) => ({ date, value: mean(values), tests: values.length }));
}

/** Where a new day is expected, from the earlier days; null if they are too few or all equal. */
export function usualRange(earlier: number[], signed = false): [low: number, high: number] | null {
  const n = earlier.length;
  if (n < MIN_EARLIER_DAYS) return null;
  const spread = deviation(earlier);
  if (spread <= 1e-9) return null;
  const half = studentT(n - 1) * spread * Math.sqrt(1 + 1 / n);
  const low = mean(earlier) - half;
  return [signed ? low : Math.max(low, 0), mean(earlier) + half];
}

const dayNumber = (date: string): number => Date.parse(`${date}T00:00:00Z`) / 86400000;

/** Does a straight line through the days clearly slope? */
export function trend(days: Day[]): 'rising' | 'falling' | '' {
  const n = days.length;
  if (n < MIN_EARLIER_DAYS + 1) return '';
  const x = days.map((d) => dayNumber(d.date));
  const y = days.map((d) => d.value);
  const dx = x.map((v) => v - mean(x));
  const dy = y.map((v) => v - mean(y));
  if (sum(dy.map((v) => v * v)) <= 1e-18) return '';
  const xx = sum(dx.map((v) => v * v));
  const slope = sum(dx.map((v, i) => v * dy[i])) / xx;
  const error = Math.sqrt(sum(dy.map((v, i) => (v - slope * dx[i]) ** 2)) / (n - 2) / xx);
  if (Math.abs(slope) <= studentT(n - 2) * error) return '';
  return slope > 0 ? 'rising' : 'falling';
}

export type Comparison = { first: number; latest: number; range: [number, number] | null; outside: 'above' | 'below' | ''; trend: 'rising' | 'falling' | '' };

export function compare(days: Day[], signed = false): Comparison {
  const values = days.map((d) => d.value);
  const latest = values[values.length - 1];
  const range = usualRange(values.slice(0, -1), signed);
  return { first: values[0], latest, range, outside: range && latest > range[1] ? 'above' : range && latest < range[0] ? 'below' : '', trend: trend(days) };
}

// ----- The report ------------------------------------------------------------------------

export type Group = { title: string; test: string; condition: string; entries: HistoryEntry[] };

/** Tests that may be compared with each other, in the order of the report list. */
export function groupsOf(entries: HistoryEntry[]): Group[] {
  const groups = new Map<string, Group>();
  for (const entry of entries) {
    const key = `${entry.test}|${entry.condition}`;
    if (!groups.has(key)) groups.set(key, { title: testName(entry.test) + (entry.condition ? ` at ${entry.condition}` : ''), test: entry.test, condition: entry.condition, entries: [] });
    groups.get(key)!.entries.push(entry);
  }
  const order = (g: Group) => REPORTS.findIndex((r) => r.id === g.test);
  return [...groups.values()].sort((a, b) => order(a) - order(b) || a.condition.localeCompare(b.condition, undefined, { numeric: true }));
}

export const datesOf = (entries: HistoryEntry[]): string[] => [...new Set(entries.map((e) => e.date))].sort();
export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** One number of one hand over the days, and how the newest day compares. */
type Followed = { measure: Measure; hand: Side; days: Day[]; compared: Comparison; usual: string; lastDate: string; stale: boolean };

function follow(group: Group): Followed[] {
  const newest = datesOf(group.entries).at(-1)!;
  return (MEASURES[group.test] ?? []).flatMap((measure) =>
    SIDES.flatMap((hand): Followed[] => {
      const days = dayAverages(group.entries, measure, hand);
      if (!days.length) return [];
      const compared = compare(days, measure.signed);
      const usual = compared.range ? `${show(compared.range[0], measure.decimals)} to ${show(compared.range[1], measure.decimals)}` : '-';
      const lastDate = days[days.length - 1].date;
      return [{ measure, hand, days, compared, usual, lastDate, stale: lastDate !== newest }];
    }),
  );
}

/** What changed, in sentences: jumps on the newest day, and steady slopes over all days. `mainOnly` leaves out the detail numbers. */
export function changesIn(entries: HistoryEntry[], mainOnly = false): { jumps: string[]; slopes: string[]; enoughDays: boolean } {
  const jumps: string[] = [];
  const slopes: string[] = [];
  const groups = groupsOf(entries);
  for (const group of groups) {
    for (const { measure: m, hand, compared: c, usual, stale } of follow(group)) {
      if (mainOnly && m.tableOnly) continue;
      const what = `${group.title}, ${m.label.toLowerCase()}, ${hand} hand`;
      if (c.outside && !stale) jumps.push(`${what}: ${show(c.latest, m.decimals)} ${m.unit}, ${c.outside} the usual ${usual} (${c.outside === 'above' ? m.up : m.down}).`);
      if (c.trend) slopes.push(`${what}: from ${show(c.first, m.decimals)} to ${show(c.latest, m.decimals)} ${m.unit} (${c.trend === 'rising' ? m.up : m.down}).`);
    }
  }
  return { jumps, slopes, enoughDays: groups.some((g) => datesOf(g.entries).length > MIN_EARLIER_DAYS) };
}

export const BY_CHANCE = 'Each of these can also happen by chance, about 1 time in 20 per number. Look for changes that repeat.';
const DAYS_NEEDED = `Not known yet: this needs the same test on at least ${MIN_EARLIER_DAYS + 1} days.`;

export function makeHistory(entries: HistoryEntry[], leftOut: LeftOut[] = []): Report {
  const title = 'History';
  const notUsed: Block[] = leftOut.length ? [{ kind: 'text', title: 'Not used', lines: leftOut.map((l) => `${testName(l.test)}, ${longDate(l.date)} ${l.time.slice(0, 5)}: ${l.reason}`) }] : [];
  const dates = datesOf(entries);
  if (!dates.length) return { title, summary: ['No finished tests to compare yet.'], blocks: notUsed, rows: [] };

  const summary = [`${plural(entries.length, 'test')} on ${plural(dates.length, 'day')}, ${longDate(dates[0])}${dates.length > 1 ? ` to ${longDate(dates[dates.length - 1])}` : ''}.`];
  if (dates.length === 1) summary.push('Change can be shown once there are tests on a second day.');

  const { jumps, slopes, enoughDays } = changesIn(entries);
  const groupBlocks: Block[] = [];
  for (const group of groupsOf(entries)) {
    const followed = follow(group);
    const tableRows: string[][] = [];
    const charts: Chart[] = [];
    for (const m of MEASURES[group.test] ?? []) {
      const series: LineSeries[] = [];
      for (const { hand, days, compared: c, usual, lastDate, stale } of followed.filter((f) => f.measure === m)) {
        const change = c.latest - c.first;
        const marks = [c.outside && `${c.outside} usual`, c.trend, stale && `latest is from ${longDate(lastDate)}`].filter(Boolean).join(', ');
        const changeText = show(change, m.decimals);
        tableRows.push([`${m.label} (${m.unit})`, capital(hand), show(c.first, m.decimals), show(c.latest, m.decimals), days.length > 1 ? (Number(changeText) > 0 ? `+${changeText}` : changeText) : '-', usual, marks]);
        series.push({ name: `${hand} hand`, side: hand, style: 'both', points: days.map((d): [number, number] => [dayNumber(d.date), d.value]), usual: c.range });
      }
      if (series.length && !m.tableOnly) {
        charts.push({
          kind: 'lines',
          title: m.label,
          xLabel: `higher = ${m.up}`,
          yLabel: m.unit,
          decimals: m.decimals,
          leastSpan: m.leastSpan,
          fromZero: false,
          xText: (x) => shortDate(new Date(x * 86400000).toISOString().slice(0, 10)),
          xTicks: datesOf(group.entries).map(dayNumber),
          series,
        });
      }
    }
    const days = datesOf(group.entries).length;
    groupBlocks.push({ kind: 'text', title: group.title, lines: [`${plural(group.entries.length, 'test')} on ${plural(days, 'day')}. Each point is the average of one day.${charts.some((c) => c.kind === 'lines' && c.series.some((s) => s.usual)) ? ' The pale bar beside the newest day is the usual range.' : ''}`] });
    if (charts.length) groupBlocks.push({ kind: 'charts', charts });
    if (tableRows.length) groupBlocks.push({ kind: 'table', columns: ['', 'Hand', 'First', 'Latest', 'Change', 'Usual range', ''], rows: tableRows });
  }

  const blocks: Block[] = [
    { kind: 'text', title: 'Outside the usual range on the newest day', lines: jumps.length ? jumps : [enoughDays ? 'Nothing.' : DAYS_NEEDED] },
  ];
  if (slopes.length) blocks.push({ kind: 'text', title: 'Steady change over all days', lines: slopes });
  if (jumps.length || slopes.length) blocks.push({ kind: 'text', lines: [BY_CHANCE] });
  const checks = thingsToCheck(entries);
  if (checks.length) blocks.push({ kind: 'text', title: 'Check these', lines: checks, tone: 'warning' });
  blocks.push(...groupBlocks, ...notUsed);
  return { title, summary, blocks, rows: [] };
}

/** Things that make days hard to compare, or mean that two people's recordings got mixed. */
function thingsToCheck(entries: HistoryEntry[]): string[] {
  const notes: string[] = [];
  const names = new Set(entries.map((e) => e.person.toLowerCase()).filter(Boolean));
  if (names.size > 1) notes.push(`These recordings carry ${names.size} different names. Is the ID right on all of them?`);
  const rates = entries.map((e) => e.rate).filter(Number.isFinite);
  const [slow, fast] = [Math.min(...rates), Math.max(...rates)];
  if (rates.length && fast > 1.25 * slow) notes.push(`The frame rate differed: ${show(slow, 0)} to ${show(fast, 0)} pictures per second. Timing and steadiness numbers may differ because of that.`);
  for (const e of entries) if (e.problem) notes.push(`${testName(e.test)}, ${longDate(e.date)} ${e.time.slice(0, 5)}: ${e.problem}`);
  return notes;
}

/** The main numbers, one row per day, hand and measure (the same columns as history_days.csv from Python). */
export function historyCsv(label: string, entries: HistoryEntry[]): string {
  const lines: (string | number)[][] = [['patient', 'test', 'condition', 'date', 'hand', 'measure', 'value', 'unit', 'tests_that_day']];
  for (const group of groupsOf(entries)) {
    for (const m of MEASURES[group.test] ?? []) {
      for (const hand of SIDES) {
        for (const day of dayAverages(group.entries, m, hand)) lines.push([label, group.test, group.condition, day.date, hand, m.key, day.value.toFixed(4), m.unit, day.tests]);
      }
    }
  }
  return lines.map((cells) => cells.map(csvCell).join(',')).join('\n') + '\n';
}
