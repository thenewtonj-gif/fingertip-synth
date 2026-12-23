// =============================================================================
//  report/tests/tremor.ts  -  STEADINESS WHILE PLAYING
// =============================================================================
//  WHAT IT MEASURES
//    How much each hand shakes: the movement faster than 3.5 Hz (3.5 times a
//    second). Playing is slower than that, so it is left out. The twin of
//    analysis/python/tremor.py; the comments there explain each step.
//
//  LIMITS
//    At 30 frames a second nothing above 15 Hz can be seen, and 10 to 12 Hz is
//    unreliable. Tracker jitter looks like a tiny irregular tremor, so values
//    below about 0.3 mm mean "nothing measurable".
//
//  WORDING
//    Everybody's hands shake a little. The report names no illnesses, because
//    friends and family read it, and this is no medical device.
// =============================================================================

import type { Side } from '../../types';
import { SIDES } from '../../types';
import { count, finite, gradient, mean, median, show } from '../numbers';
import type { Block, Report, ReportModule, ResultRow } from '../report';
import { capital } from '../report';
import type { Session } from '../session';
import { bandSplit, welch } from '../spectrum';

const LOW_HZ = 3.5; //           the tremor band starts here
const SLOW_HZ = 3; //            playing movement is below this
const TOP_SHARE = 0.95; //       the band ends at this share of half the frame rate
const SEGMENT_MIN_S = 4; //      shorter pieces without a gap are skipped
const EDGE_S = 1; //             seconds left out at each end of a piece
const WELCH_S = 4; //            spectrum window
const WINDOW_S = 10; //          time course window
const STILL_MM_S = 30; //        slow movement under this speed = "held still"
export const NOISE_FLOOR_MM = 0.3;
const PEAK_HALF_WIDTH_HZ = 0.75;
/** Above this share of the shake at one frequency, call it a regular rhythm. */
const REGULAR = 0.4;
const POINTS = { hand: 'middle_mcp', fingertip: 'index_tip' } as const;
type PointName = keyof typeof POINTS;
const POINT_NAMES = Object.keys(POINTS) as PointName[];

const ROWS = [
  ['seconds', 'Seconds measured', 0, ' s', 's'],
  ['rms_mm', 'Size of the shake', 2, ' mm', 'mm'],
  ['peak_hz', 'Main frequency', 1, ' Hz', 'Hz'],
  ['regularity', 'Regularity (0 to 1)', 2, '', '0..1'],
  ['still_rms_mm', 'Size while held still', 2, ' mm', 'mm'],
  ['moving_rms_mm', 'Size while moving', 2, ' mm', 'mm'],
  ['still_share', 'Share of the time held still', 2, '', '0..1'],
] as const;
type Key = (typeof ROWS)[number][0];

type PointResult = { numbers: Record<Key, number>; windows: [start: number, rms: number][]; spectrum: { freqs: number[]; power: Float64Array } | null };

/** The hand as a ruler: palm length in mm divided by its length in the picture. */
function mmPerPictureHeight(session: Session, hand: Side): number {
  const world = session.palmLengthMm(hand);
  const picture = session.pictureDistance(hand, 'middle_mcp', 'wrist');
  return median(finite(world.map((mm, i) => (picture[i] > 0.02 ? mm / picture[i] : NaN))));
}

/** [start, stop) index pairs of stretches where the hand was seen all the time. */
function segments(x: Float64Array, y: Float64Array, rate: number): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  for (let i = 0; i <= x.length; i++) {
    const good = i < x.length && Number.isFinite(x[i] + y[i]);
    if (good && start < 0) start = i;
    if (!good && start >= 0) {
      if (i - start >= SEGMENT_MIN_S * rate) out.push([start, i]);
      start = -1;
    }
  }
  return out;
}

const rms = (squares: number[]): number => Math.sqrt(mean(squares));

function measurePoint(session: Session, hand: Side, landmark: string, rate: number, mm: number): PointResult {
  const position = session.position(hand, landmark);
  const times = session.evenTimes(rate);
  const x = session.resample(position.x, rate);
  const y = session.resample(position.y, rate);
  const top = (TOP_SHARE * rate) / 2;
  const square = new Float64Array(times.length).fill(NaN); // squared size of the shake, mm2
  const slowSpeed = new Float64Array(times.length).fill(NaN);
  let freqs: number[] = [];
  let power = new Float64Array(0);
  let windowCount = 0;

  for (const [a, b] of segments(x, y, rate)) {
    const px = x.slice(a, b);
    const py = y.slice(a, b);
    const [fast, slow] = bandSplit(px, py, rate, [[LOW_HZ, top], [0, SLOW_HZ]]);
    const steps = px.map((_, i) => i / rate);
    const vx = gradient(slow.x, steps);
    const vy = gradient(slow.y, steps);
    const edge = Math.floor(EDGE_S * rate); // the filter is least sure at the ends of a piece
    for (let i = edge; i < b - a - edge; i++) {
      square[a + i] = (fast.x[i] ** 2 + fast.y[i] ** 2) * mm * mm;
      slowSpeed[a + i] = Math.hypot(vx[i], vy[i]) * mm;
    }
    for (const signal of [px, py]) {
      const w = welch(signal.map((v) => v * mm), rate, WELCH_S);
      if (!w) continue;
      freqs = w.freqs;
      if (!power.length) power = new Float64Array(freqs.length);
      power.forEach((p, k) => (power[k] = p + w.power[k] * w.windows));
      windowCount += w.windows;
    }
  }

  const all = finite(square);
  const numbers: Record<Key, number> = { seconds: all.length / rate, rms_mm: NaN, peak_hz: NaN, regularity: NaN, still_rms_mm: NaN, moving_rms_mm: NaN, still_share: NaN };
  if (all.length < SEGMENT_MIN_S * rate || !windowCount) return { numbers, windows: [], spectrum: null };
  const still = finite(square.filter((_, i) => slowSpeed[i] < STILL_MM_S));
  const moving = finite(square.filter((_, i) => slowSpeed[i] >= STILL_MM_S));
  numbers.rms_mm = rms(all);
  numbers.still_share = still.length / all.length;
  numbers.still_rms_mm = still.length > rate ? rms(still) : NaN;
  numbers.moving_rms_mm = moving.length > rate ? rms(moving) : NaN;

  // The strongest frequency in the band, and how much of the shake sits around it.
  power = power.map((p) => p / windowCount);
  const band = freqs.map((_, k) => k).filter((k) => freqs[k] >= LOW_HZ && freqs[k] <= top);
  const peak = band.reduce((best, k) => (power[k] > power[best] ? k : best), band[0]);
  const total = (bins: number[]) => bins.reduce((all, k) => all + power[k], 0);
  numbers.peak_hz = freqs[peak];
  numbers.regularity = total(band.filter((k) => Math.abs(freqs[k] - freqs[peak]) <= PEAK_HALF_WIDTH_HZ)) / total(band);

  const windows: [number, number][] = [];
  const step = Math.floor(WINDOW_S * rate);
  for (let i = 0; i + step <= times.length; i += step) {
    const part = finite(square.subarray(i, i + step));
    if (part.length / step >= 0.5) windows.push([times[i], rms(part)]);
  }
  return { numbers, windows, spectrum: { freqs, power } };
}

function sentence(hand: Side, n: Record<Key, number>): string {
  const name = `${capital(hand)} hand`;
  if (!Number.isFinite(n.rms_mm)) return `${name}: not enough time in the picture without a gap.`;
  if (n.rms_mm < NOISE_FLOOR_MM) return `${name}: steady. Any shake is too small for the camera to measure.`;
  const size = `${name}: a shake of about ${show(n.rms_mm, 1)} mm`;
  return n.regularity >= REGULAR ? `${size}, at a regular ${show(n.peak_hz, 1)} times a second.` : `${size}, with no steady rhythm. Quick movements and tracking wobbles look like this.`;
}

function make(session: Session): Report {
  const title = session.meta.measurement?.test === 'tremor' ? 'Steadiness while playing' : 'Free playing: steadiness';
  const rate = Math.round(session.frameRate);
  const top = (TOP_SHARE * rate) / 2;
  if (!(session.duration >= SEGMENT_MIN_S) || top <= LOW_HZ) return { title, summary: ['The recording is too short to measure steadiness.'], blocks: [], rows: [] };

  const results: Partial<Record<Side, Record<PointName, PointResult>>> = {};
  const rows: ResultRow[] = [];
  for (const hand of SIDES) {
    if (count(session.present(hand)) < SEGMENT_MIN_S * rate) continue;
    const mm = mmPerPictureHeight(session, hand);
    const result = Object.fromEntries(POINT_NAMES.map((point) => [point, measurePoint(session, hand, POINTS[point], rate, mm)])) as Record<PointName, PointResult>;
    results[hand] = result;
    for (const point of POINT_NAMES) {
      for (const [key, , , , unit] of ROWS) rows.push({ hand, task: point, measure: key, value: result[point].numbers[key], unit });
    }
    for (const [start, value] of result.hand.windows) rows.push({ hand, task: `hand window ${start.toFixed(0)} s`, measure: 'rms_mm', value, unit: 'mm' });
  }

  const found = SIDES.filter((hand) => results[hand]);
  const blocks: Block[] = [
    {
      kind: 'text',
      lines: [
        "Everybody's hands shake a little. Coffee, cold, tired arms and nerves all make it more.",
        `This recording has ${rate} pictures a second. ${rate < 50 ? 'Shaking faster than about 10 times a second cannot be measured reliably at that rate.' : ''}`.trim(),
      ],
    },
  ];
  if (found.length) {
    blocks.push({
      kind: 'table',
      columns: ['', ...found.flatMap((hand) => [`${capital(hand)}: knuckles`, `${capital(hand)}: index fingertip`])],
      rows: ROWS.map(([key, label, decimals, unit]) => [label, ...found.flatMap((hand) => POINT_NAMES.map((point) => show(results[hand]![point].numbers[key], decimals, unit)))]),
      note: `Sizes below about ${NOISE_FLOOR_MM} mm are the camera's own noise. Regularity above about ${REGULAR} means a steady rhythm.`,
    });
    blocks.push({
      kind: 'charts',
      charts: [
        {
          kind: 'lines',
          headline: true,
          title: 'Size of the shake over time',
          xLabel: 'time (s)',
          yLabel: 'mm',
          decimals: 2,
          fromZero: true,
          leastSpan: 1,
          limits: [{ y: NOISE_FLOOR_MM, label: `camera noise, about ${NOISE_FLOOR_MM}` }],
          series: found.map((hand) => ({ name: `${hand} hand`, side: hand, style: 'both' as const, points: results[hand]!.hand.windows.map(([t, v]): [number, number] => [t + WINDOW_S / 2, v]) })),
        },
        {
          kind: 'lines',
          title: 'Strength at each speed of shaking',
          xLabel: 'times a second (Hz)',
          yLabel: 'strength (each line = 10 times more)',
          decimals: 2,
          logY: true,
          bands: [{ from: LOW_HZ, to: top, label: 'counted as shaking' }],
          series: found.map((hand) => {
            const spectrum = results[hand]!.hand.spectrum;
            return { name: `${hand} hand`, side: hand, points: (spectrum?.freqs ?? []).map((f, k): [number, number] => [f, spectrum!.power[k]]).filter(([f]) => f >= 1) };
          }),
        },
      ],
    });
  }
  return { title, summary: SIDES.map((hand) => (results[hand] ? sentence(hand, results[hand]!.hand.numbers) : `${capital(hand)} hand: not enough time in the picture.`)), blocks, rows };
}

export const tremorReport: ReportModule = { id: 'tremor', name: 'Steadiness while playing', fileTag: 'tremor', make };
