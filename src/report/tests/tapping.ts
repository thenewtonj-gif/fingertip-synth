// =============================================================================
//  report/tests/tapping.ts  -  REPORT ON THE FINGER TAPPING TEST
// =============================================================================
//  Speed, size and evenness of the taps of each hand, whether they shrink
//  towards the end, and pauses. The twin of analysis/python/tapping.py.
// =============================================================================

import type { Side } from '../../types';
import { SIDES } from '../../types';
import { CLOSE_BELOW, OPEN_ABOVE } from '../../measure/taps';
import { differences, finite, gradient, linearSlope, mean, median, show, variation } from '../numbers';
import type { Block, Report, ReportModule, ResultRow } from '../report';
import { capital, thinned } from '../report';
import type { Session } from '../session';
import { findTaps, tapGap } from '../taps';

/** A gap longer than this many times the usual gap counts as a hesitation. */
const HESITATION_FACTOR = 2;
const TASKS: [task: string, hand: Side][] = [['tap-right', 'right'], ['tap-left', 'left']];

/** The table: key in the results file, label, decimals, unit on screen, unit in the file. */
const ROWS = [
  ['taps', 'Taps', 0, '', 'count'],
  ['rate', 'Speed', 2, ' per s', 'taps per second'],
  ['mean_interval_ms', 'Time between taps', 0, ' ms', 'ms'],
  ['interval_cv_pct', 'Rhythm variation', 1, ' %', '%'],
  ['amplitude_mm', 'Size', 1, ' mm', 'mm'],
  ['amplitude', 'Size, in palm lengths', 2, '', 'palm lengths'],
  ['amplitude_cv_pct', 'Size variation', 1, ' %', '%'],
  ['opening_speed_mm_s', 'Opening speed', 0, ' mm/s', 'mm per second'],
  ['amplitude_change_pct', 'Size, last third vs first', 1, ' %', '%'],
  ['amplitude_trend_pct_per_10_taps', 'Size trend, per 10 taps', 1, ' %', '% per 10 taps'],
  ['hesitations', 'Hesitations', 0, '', 'count'],
] as const;

type Key = (typeof ROWS)[number][0];
type HandResult = { task: string; numbers: Record<Key, number>; gap: Float64Array; times: number[]; sizes: number[] };

function analyseHand(session: Session, hand: Side, keep: boolean[], task: string): HandResult {
  const { t } = session;
  const gap = tapGap(session, hand).map((g, i) => (keep[i] ? g : NaN));
  const palms = finite(session.palmLengthMm(hand).filter((_, i) => session.present(hand)[i]));
  const palmMm = median(palms);
  const taps = findTaps(t, gap);
  const times = taps.map((tap) => tap.time);
  const sizes = taps.map((tap) => tap.size);
  const n = taps.length;
  const intervals = differences(times);
  const third = Math.max(1, Math.floor(n / 3));

  // Fastest opening in each tap cycle.
  const speed = gradient(gap, t);
  const peaks: number[] = [];
  for (let i = 1; i < n; i++) {
    const cycle = finite(speed.subarray(taps[i - 1].frame, taps[i].frame));
    if (cycle.length) peaks.push(Math.max(...cycle) * palmMm);
  }

  const kept = [...t].filter((_, i) => keep[i]);
  const usualGap = median(intervals);
  return {
    task,
    gap,
    times,
    sizes,
    numbers: {
      taps: n,
      rate: n >= 2 && times[n - 1] > times[0] ? (n - 1) / (times[n - 1] - times[0]) : NaN,
      mean_interval_ms: mean(intervals) * 1000,
      interval_cv_pct: variation(intervals) * 100,
      amplitude: mean(sizes),
      amplitude_mm: mean(sizes) * palmMm,
      amplitude_cv_pct: variation(sizes) * 100,
      hesitations: kept.length && intervals.length >= 3 ? intervals.filter((gapTime) => gapTime > HESITATION_FACTOR * usualGap).length : 0,
      amplitude_change_pct: n >= 6 ? (mean(sizes.slice(-third)) / mean(sizes.slice(0, third)) - 1) * 100 : NaN,
      amplitude_trend_pct_per_10_taps: n >= 6 ? ((linearSlope(sizes.map((_, i) => i), sizes) * 10) / mean(sizes)) * 100 : NaN,
      opening_speed_mm_s: mean(peaks),
    },
  };
}

function make(session: Session): Report {
  const windows = session.taskWindows;
  const guided = TASKS.some(([task]) => windows.has(task));
  const results: Partial<Record<Side, HandResult>> = {};
  const rows: ResultRow[] = [];
  for (const [task, hand] of TASKS) {
    if (guided && !windows.has(task)) continue;
    const inTask = guided ? session.framesIn(windows.get(task)!) : null;
    const keep = session.present(hand).map((seen, i) => seen && (inTask?.[i] ?? true));
    if (keep.filter(Boolean).length < 10) continue;
    const result = analyseHand(session, hand, keep, guided ? task : 'whole recording');
    results[hand] = result;
    for (const [key, , , , unit] of ROWS) rows.push({ hand, task: result.task, measure: key, value: result.numbers[key], unit });
  }

  const found = SIDES.filter((hand) => results[hand]);
  const summary = found.map((hand) => {
    const n = results[hand]!.numbers;
    return n.taps === 0
      ? `${capital(hand)} hand: no taps found.`
      : `${capital(hand)} hand: ${n.taps} taps, ${show(n.rate, 1)} per second, opening ${show(n.amplitude_mm / 10, 1)} cm on average.`;
  });

  const notes: string[] = [];
  for (const hand of SIDES) {
    const n = results[hand]?.numbers;
    if (!n) notes.push(`The ${hand} hand was not seen during its part of the test.`);
    else if (n.taps === 0) notes.push(`The ${hand} hand was in the picture, but its thumb and index finger never closed after opening. Keep the palm towards the camera.`);
    else if (n.amplitude_change_pct < -20) notes.push(`The ${hand} hand's taps got ${show(-n.amplitude_change_pct, 0)}% smaller from the first third to the last. Tired fingers do that.`);
  }
  const [l, r] = SIDES.map((hand) => results[hand]?.numbers.rate ?? NaN);
  if (Math.abs(l - r) / Math.max(l, r) > 0.2) notes.push('One hand tapped more than 20% slower than the other. The hand you write with is usually a little faster.');

  const blocks: Block[] = [];
  if (notes.length) blocks.push({ kind: 'text', lines: notes });
  if (found.length) {
    blocks.push({
      kind: 'table',
      columns: ['', 'Left', 'Right'],
      rows: ROWS.map(([key, label, decimals, unit]) => [label, ...SIDES.map((hand) => show(results[hand]?.numbers[key] ?? NaN, decimals, unit))]),
      note: 'For orientation: in a study of 83 healthy adults, tapping fast and wide like this gave about 3 taps a second, and most people were between 1 and 5 (Kwon 2022). Very fast tapping (above about 6 per second) can lose taps, because the camera takes only 30 pictures a second.',
    });
    blocks.push({
      kind: 'charts',
      charts: [
        {
          kind: 'lines',
          title: 'Gap between thumb and index finger',
          xLabel: 'time (s)',
          yLabel: 'palm lengths',
          decimals: 2,
          fromZero: true,
          series: found.map((hand) => ({ name: `${hand} hand`, side: hand, points: thinned([...session.t].map((t, i): [number, number] => [t, results[hand]!.gap[i]])) })),
          limits: [{ y: OPEN_ABOVE, label: `open, ${OPEN_ABOVE}` }, { y: CLOSE_BELOW, label: `closed = a tap, ${CLOSE_BELOW}` }],
        },
        {
          kind: 'lines',
          headline: true,
          title: 'Size of each tap',
          xLabel: 'time (s)',
          yLabel: 'palm lengths',
          decimals: 2,
          fromZero: true,
          series: found.map((hand) => ({ name: `${hand} hand`, side: hand, style: 'both' as const, points: results[hand]!.times.map((t, i): [number, number] => [t, results[hand]!.sizes[i]]) })),
        },
      ],
    });
  }
  return { title: 'Finger tapping', summary: summary.length ? summary : ['No taps found.'], blocks, rows };
}

export const tappingReport: ReportModule = { id: 'tapping', name: 'Finger tapping', fileTag: 'tapping', make };
