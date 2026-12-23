// =============================================================================
//  report/tests/rhythm.ts  -  REPORT ON THE RHYTHM TEST
// =============================================================================
//  How close the taps came to the metronome's clicks, and how well the tempo
//  held afterwards without it. The twin of analysis/python/rhythm.py.
//
//  Camera and sound delays that the browser does not report can shift "early
//  or late" by a constant few tens of ms. Trust tempo, evenness and drift most.
// =============================================================================

import type { Side } from '../../types';
import { SIDES } from '../../types';
import { deviation, differences, linearSlope, mean, median, show, variation } from '../numbers';
import type { Block, Report, ReportModule, ResultRow } from '../report';
import type { Session } from '../session';
import { findTaps, tapGap } from '../taps';

/** Taps near the first few clicks are "finding the beat" and not counted. */
const SKIP_FIRST_BEATS = 3;
/** Gaps outside this share of the click period are a missed or doubled tap. */
const GAP_LOW = 0.5;
const GAP_HIGH = 1.8;

const ROWS = [
  ['tempo_bpm', 'Metronome', 0, ' BPM', 'beats per minute'],
  ['sync_seconds', 'Time with the click', 1, ' s', 's'],
  ['sync_taps', 'Taps counted with the click', 0, '', 'count'],
  ['mean_asynchrony_ms', 'Average timing to the click (- = early)', 0, ' ms', 'ms (negative = early)'],
  ['asynchrony_sd_ms', 'Timing spread', 0, ' ms', 'ms'],
  ['continue_taps', 'Taps on your own', 0, '', 'count'],
  ['continue_tempo_bpm', 'Your tempo', 1, ' BPM', 'beats per minute'],
  ['tempo_error_pct', 'Tempo off by (+ = rushing)', 1, ' %', '% (+ = rushing)'],
  ['continue_interval_cv_pct', 'Evenness (variation)', 1, ' %', '%'],
  ['drift_pct', 'Drift (+ = slowing down)', 1, ' %', '% (+ = slowing down)'],
  ['missed_or_extra_taps', 'Missed or extra taps', 0, '', 'count'],
] as const;

type Key = (typeof ROWS)[number][0];

function make(session: Session): Report {
  const title = 'Rhythm';
  const windows = session.taskWindows;
  const beats = session.events.filter((e) => e.type === 'beat').map((e) => e.t_ms / 1000).sort((a, b) => a - b);
  const syncSpans = windows.get('sync');
  if (beats.length < 4 || !syncSpans) return { title, summary: ['There is too little of the rhythm test in this recording to measure.'], blocks: [], rows: [] };

  const bpm = Number(session.meta.measurement?.result?.tempoBpm) || 60 / median(differences(beats));
  const period = 60 / bpm;
  const ownSpans = windows.get('continue') ?? [];
  const keep = session.framesIn([...syncSpans, ...ownSpans]);

  // The tapping hand is the one with more taps (without any taps: the one seen more).
  const candidates = SIDES.map((hand) => {
    const gap = tapGap(session, hand).map((g, i) => (keep[i] ? g : NaN));
    return { hand: hand as Side, taps: findTaps(session.t, gap).map((tap) => tap.contact), seen: session.present(hand).filter((p, i) => p && keep[i]).length };
  });
  const [left, right] = candidates;
  const best = right.taps.length > left.taps.length || (right.taps.length === left.taps.length && right.seen > left.seen) ? right : left;
  const { hand, taps } = best;

  // ----- With the click: each tap against its nearest click -----
  const lastBeat = beats[beats.length - 1];
  const countedFrom = beats[Math.min(SKIP_FIRST_BEATS, beats.length - 1)] - period / 2;
  const syncTaps = taps.filter((t) => t >= countedFrom && t <= lastBeat + period / 2);
  const timing = syncTaps
    .map((t): [number, number] => [t, (t - beats.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a))) * 1000])
    .filter(([, ms]) => Math.abs(ms) <= period * 500);
  const asynchrony = timing.map(([, ms]) => ms);

  // ----- On your own: the taps after the last click -----
  const ownEnd = ownSpans.length ? Math.max(...ownSpans.map(([, end]) => end)) : session.t[session.t.length - 1];
  const ownTaps = taps.filter((t) => t > lastBeat + period / 2 && t <= ownEnd);
  const allGaps = differences(ownTaps).map((gap, i): [number, number] => [ownTaps[i + 1], gap]);
  const gaps = allGaps.filter(([, gap]) => gap > GAP_LOW * period && gap < GAP_HIGH * period);
  const gapSizes = gaps.map(([, gap]) => gap);
  const meanGap = mean(gapSizes);
  const phase = ownTaps.length > 1 ? ownTaps[ownTaps.length - 1] - ownTaps[0] : NaN;

  const numbers: Record<Key, number> = {
    tempo_bpm: bpm,
    sync_seconds: syncSpans.reduce((total, [start, end]) => total + end - start, 0),
    sync_taps: syncTaps.length,
    mean_asynchrony_ms: mean(asynchrony),
    asynchrony_sd_ms: asynchrony.length > 2 ? deviation(asynchrony) : NaN,
    continue_taps: ownTaps.length,
    continue_tempo_bpm: 60 / meanGap,
    tempo_error_pct: (period / meanGap - 1) * 100,
    continue_interval_cv_pct: variation(gapSizes) * 100,
    drift_pct: ((linearSlope(gaps.map(([t]) => t), gapSizes) * phase) / meanGap) * 100,
    missed_or_extra_taps: allGaps.length - gaps.length,
  };
  const rows: ResultRow[] = ROWS.map(([key, , , , unit]) => ({ hand, task: 'rhythm', measure: key, value: numbers[key], unit }));

  const summary: string[] = [];
  if (!taps.length) {
    summary.push('No taps were found. Keep your palm facing the camera, with thumb and index finger in the picture, and open the fingers clearly between taps.');
  } else {
    const early = numbers.mean_asynchrony_ms;
    if (asynchrony.length) summary.push(`With the click, your taps came ${show(Math.abs(early), 0)} ms ${early < 0 ? 'before' : 'after'} it on average.`);
    const off = numbers.tempo_error_pct;
    if (Number.isFinite(off)) {
      summary.push(
        `On your own you kept ${show(numbers.continue_tempo_bpm, 0)} BPM; the metronome was at ${show(bpm, 0)}. ` +
          (Math.abs(off) < 1 ? 'That is spot on.' : `That is ${show(Math.abs(off), 1)}% too ${off > 0 ? 'fast' : 'slow'}.`),
      );
    }
  }

  const blocks: Block[] = [
    {
      kind: 'table',
      columns: ['', `${hand === 'left' ? 'Left' : 'Right'} hand`],
      rows: ROWS.map(([key, label, decimals, unit]) => [label, show(numbers[key], decimals, unit)]),
      note: 'For orientation: most people tap slightly before the click, often 20 to 80 ms early. A variation under about 5% is very steady. Sound and camera delays differ between computers, so compare early and late only on the same one.',
    },
  ];
  if (taps.length) {
    blocks.push({
      kind: 'charts',
      charts: [
        { kind: 'lines', title: 'With the click: timing of each tap (below 0 = early)', xLabel: 'time (s)', yLabel: 'ms', decimals: 0, leastSpan: 100, ticks: beats, limits: [{ y: 0, label: 'on the click, 0' }], series: [{ name: `${hand} hand`, side: hand, style: 'both', points: timing }] },
        { kind: 'lines', headline: true, title: 'On your own: time between taps', xLabel: 'time (s)', yLabel: 'ms', decimals: 0, leastSpan: 100, limits: [{ y: period * 1000, label: `metronome, ${show(period * 1000, 0)} ms` }], series: [{ name: `${hand} hand`, side: hand, style: 'both', points: gaps.map(([t, gap]): [number, number] => [t, gap * 1000]) }] },
      ],
    });
  }
  return { title, summary, blocks, rows, condition: `${bpm.toFixed(0)} BPM` };
}

export const rhythmReport: ReportModule = { id: 'rhythm', name: 'Rhythm', fileTag: 'rhythm', make };
