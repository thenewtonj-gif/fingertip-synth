// =============================================================================
//  report/tests/independence.ts  -  REPORT ON THE FINGER INDEPENDENCE TEST
// =============================================================================
//  When one finger was asked to bend, how much did the others move along?
//  The twin of analysis/python/independence.py.
//
//      independence = 1 - (average movement of the other three) / (movement of
//                     the finger that was asked)
//      1.0 = only that finger moved, 0 = everything moved together
// =============================================================================

import type { Side } from '../../types';
import { SIDES } from '../../types';
import type { LongFinger } from '../../measure/hand-angles';
import { LONG_FINGERS, fingerTotalFlexion } from '../../measure/hand-angles';
import { count, finite, mean, percentile, show } from '../numbers';
import type { Block, Report, ReportModule, ResultRow } from '../report';
import { capital } from '../report';
import type { Session } from '../session';

const MIN_FRAMES = 10;
/** The asked finger must move at least this much (degrees) for a score. */
const MIN_MOVEMENT_DEG = 10;

type FingerResult = { ranges: Record<LongFinger, number>; independence: number };

function measure(session: Session, hand: Side, finger: LongFinger): FingerResult | null {
  const spans = session.taskWindows.get(`move-${finger}`);
  if (!spans) return null;
  const keep = session.framesIn(spans);
  const angles = session.angles(hand).filter((_, i) => keep[i]);
  const ranges = {} as FingerResult['ranges'];
  for (const f of LONG_FINGERS) {
    const bends = finite(angles.map((a) => (a ? fingerTotalFlexion(a, f) : NaN)));
    ranges[f] = bends.length < MIN_FRAMES ? NaN : percentile(bends, 95) - percentile(bends, 5);
  }
  const others = mean(LONG_FINGERS.filter((f) => f !== finger).map((f) => ranges[f]));
  const independence = ranges[finger] > MIN_MOVEMENT_DEG ? Math.max(0, Math.min(1, 1 - others / ranges[finger])) : NaN;
  return { ranges, independence };
}

function make(session: Session): Report {
  const results: Partial<Record<Side, Partial<Record<LongFinger, FingerResult>>>> = {};
  const rows: ResultRow[] = [];
  for (const hand of SIDES) {
    if (count(session.present(hand)) < MIN_FRAMES) continue;
    for (const finger of LONG_FINGERS) {
      const result = measure(session, hand, finger);
      if (!result) continue;
      (results[hand] ??= {})[finger] = result;
      const task = `move-${finger}`;
      rows.push({ hand, task, measure: 'independence', value: result.independence, unit: '0..1' });
      for (const f of LONG_FINGERS) rows.push({ hand, task, measure: `range_${f}`, value: result.ranges[f], unit: 'degrees' });
    }
  }

  const score = (hand: Side, finger: LongFinger) => results[hand]?.[finger]?.independence ?? NaN;
  const summary = SIDES.filter((hand) => results[hand]).map((hand) => {
    const scored = LONG_FINGERS.filter((f) => Number.isFinite(score(hand, f))).sort((a, b) => score(hand, b) - score(hand, a));
    if (scored.length < 2) return `${capital(hand)} hand: not enough movement to score.`;
    const worst = scored[scored.length - 1];
    return `${capital(hand)} hand: the ${scored[0]} finger moved most on its own (${show(score(hand, scored[0]), 2)}), the ${worst} finger least (${show(score(hand, worst), 2)}).`;
  });
  const notes = LONG_FINGERS.filter((f) => Math.abs(score('left', f) - score('right', f)) >= 0.2).map(
    (f) => `The ${f} finger differs between the hands by ${show(Math.abs(score('left', f) - score('right', f)), 2)}.`,
  );

  const blocks: Block[] = [];
  if (notes.length) blocks.push({ kind: 'text', lines: notes });
  if (summary.length) {
    blocks.push({
      kind: 'table',
      title: 'Independence (1.0 = only that finger moved)',
      columns: ['', 'Left', 'Right'],
      rows: LONG_FINGERS.map((f) => [capital(f), show(score('left', f), 2), show(score('right', f), 2)]),
      note: 'For orientation: the index finger is usually the most independent (often above 0.85) and the ring finger the least (often 0.5 to 0.7), because it shares tendons with its neighbours.',
    });
    blocks.push({
      kind: 'charts',
      charts: [{ kind: 'bars', headline: true, title: 'Independence per finger', yLabel: '0 to 1', groups: [...LONG_FINGERS], max: 1, decimals: 2, series: SIDES.map((hand) => ({ name: `${hand} hand`, side: hand, values: LONG_FINGERS.map((f) => score(hand, f)) })) }],
    });
    for (const hand of SIDES) {
      if (!results[hand]) continue;
      blocks.push({
        kind: 'table',
        title: `${capital(hand)} hand: how far each finger moved, in degrees`,
        columns: ['You were asked to move', ...LONG_FINGERS.map(capital)],
        rows: LONG_FINGERS.filter((f) => results[hand]![f]).map((asked) => [capital(asked), ...LONG_FINGERS.map((f) => show(results[hand]![asked]!.ranges[f], 0))]),
        shaded: true,
      });
    }
  }
  return { title: 'Finger independence', summary: summary.length ? summary : ['There is too little of the finger independence test in this recording to measure.'], blocks, rows };
}

export const independenceReport: ReportModule = { id: 'independence', name: 'Finger independence', fileTag: 'independence', make };
