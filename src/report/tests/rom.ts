// =============================================================================
//  report/tests/rom.ts  -  REPORT ON THE RANGE OF MOTION TEST
// =============================================================================
//  How far every finger joint bends and straightens, how wide the fingers
//  spread, and how close the thumb gets to each fingertip. The twin of
//  analysis/python/range_of_motion.py.
//
//  The tracker sometimes misreads a frame, so "the biggest value ever seen"
//  would often be a glitch. Instead:
//      most     the value exceeded by only 5% of the frames of the task
//      least    the value undercut by only 5% of the frames
//      closest  (thumb) the smallest value after a 3-frame median
// =============================================================================

import type { Side } from '../../types';
import { SIDES } from '../../types';
import type { HandAngles, LongFinger } from '../../measure/hand-angles';
import { LONG_FINGERS, SPREAD_PAIRS, fingerTotalFlexion } from '../../measure/hand-angles';
import { finite, mean, median, percentile, show } from '../numbers';
import type { Block, Report, ReportModule, ResultRow } from '../report';
import { capital, thinned } from '../report';
import type { Session } from '../session';

const MIN_FRAMES = 10;
/** Thumb tip within this many palm lengths of a fingertip = touching (the same as the live test). */
const TOUCH_REACH = 0.25;
/** Degrees between left and right worth a second look. */
const DIFFERENCE_TO_FLAG = 15;
/** Commonly quoted range of a healthy adult, for orientation only. */
const TYPICAL = { mcp: 90, pip: 100, dip: 90, total: 260 };
const TASKS = ['rest', 'fist', 'spread', 'thumb'] as const;
const JOINTS = ['mcp', 'pip', 'dip'] as const;
const JOINT_NAMES = { mcp: 'knuckle', pip: 'middle joint', dip: 'last joint' };
const PAIR_NAMES = { indexMiddle: 'index_middle', middleRing: 'middle_ring', ringPinky: 'ring_pinky', indexPinky: 'index_pinky' } as const;

/** Every angle that is followed, with its name in the results file. */
const MEASURES: [name: string, read: (a: HandAngles) => number][] = [
  ...LONG_FINGERS.flatMap((f): [string, (a: HandAngles) => number][] => [
    ...JOINTS.map((j): [string, (a: HandAngles) => number] => [`${f}_${j}`, (a) => a.flexion[f][j]]),
    [`${f}_total`, (a) => fingerTotalFlexion(a, f)],
  ]),
  ['thumb_mcp', (a) => a.thumbFlexion.mcp],
  ['thumb_ip', (a) => a.thumbFlexion.ip],
  ...SPREAD_PAIRS.map((pair): [string, (a: HandAngles) => number] => [`spread_${PAIR_NAMES[pair]}`, (a) => a.spread[pair]]),
  ['thumb_abduction', (a) => a.thumbAbduction],
];

/** Results by "hand task measure statistic". */
type Results = Map<string, number>;

function extremes(values: number[]): Record<string, number> {
  if (values.length < MIN_FRAMES) return { most: NaN, least: NaN, arc: NaN, typical: NaN };
  const most = percentile(values, 95);
  const least = percentile(values, 5);
  return { most, least, arc: most - least, typical: median(values) };
}

function closest(values: number[]): Record<string, number> {
  if (values.length < MIN_FRAMES) return { closest: NaN, touched: 0 };
  const smallest = Math.min(...values.map((v, i) => median([values[i - 1] ?? v, v, values[i + 1] ?? v])));
  return { closest: smallest, touched: smallest < TOUCH_REACH ? 1 : 0 };
}

function make(session: Session): Report {
  const windows = session.taskWindows;
  const whole = windows.size === 0; // not made with the guided test: use everything
  const rows: ResultRow[] = [];
  const results: Results = new Map();
  const warnings: string[] = [];

  for (const hand of SIDES) {
    const angles = session.angles(hand);
    if (!angles.some(Boolean)) warnings.push(`The ${hand} hand was never seen in this recording.`);
    for (const task of TASKS) {
      const keep = whole ? angles.map(() => true) : session.framesIn(windows.get(task) ?? []);
      if (!keep.some(Boolean)) continue;
      const kept = angles.filter((_, i) => keep[i]);
      const values = (read: (a: HandAngles) => number) => finite(kept.map((a) => (a ? read(a) : NaN)));
      const add = (measure: string, stats: Record<string, number>, frames: number, unit: string) => {
        for (const [statistic, value] of Object.entries(stats)) {
          rows.push({ hand, task, measure, statistic, value, unit: statistic === 'touched' ? 'yes=1' : unit, frames });
          results.set(`${hand} ${task} ${measure} ${statistic}`, value);
        }
      };
      if (task === 'thumb') {
        for (const f of LONG_FINGERS) {
          const reach = values((a) => a.thumbReach[f]);
          add(`reach_${f}`, closest(reach), reach.length, 'palm lengths');
        }
      } else {
        for (const [name, read] of MEASURES) {
          const v = values(read);
          add(name, extremes(v), v.length, 'degrees');
        }
      }
    }
    const fist = finite(LONG_FINGERS.map((f) => results.get(`${hand} fist ${f}_mcp most`) ?? NaN));
    if (fist.length && mean(fist) < -20) {
      warnings.push(`The ${hand} hand's fingers seem to bend backwards in the fist. The camera may have mixed up your hands: tick "Swap left and right labels" (under View) and do the test again.`);
    }
  }

  const get = (hand: Side, task: string, measure: string, stat: string) => results.get(`${hand} ${task} ${measure} ${stat}`) ?? NaN;
  const has = (task: string) => [...results.keys()].some((key) => key.split(' ')[1] === task);
  const differs = (l: number, r: number) => (Math.abs(l - r) >= DIFFERENCE_TO_FLAG ? `differs by ${show(Math.abs(l - r), 0)}` : '');
  const both = (task: string, measure: string, stat: string) => SIDES.map((hand) => get(hand, task, measure, stat));
  const line = (label: string, task: string, measure: string, stat: string, typical = ''): string[] => {
    const [l, r] = both(task, measure, stat);
    return [label, show(l, 0), show(r, 0), typical, differs(l, r)];
  };

  // ----- In plain words -----
  const summary: string[] = [];
  for (const hand of SIDES) {
    const motion = mean(LONG_FINGERS.map((f) => get(hand, 'fist', `${f}_total`, 'arc')));
    if (Number.isFinite(motion)) {
      summary.push(`${capital(hand)} hand: your fingers bend and straighten through ${show(motion, 0)} degrees on average, all three joints added up. About ${TYPICAL.total} is typical.`);
    }
  }
  if (!summary.length) summary.push('There is too little of the range of motion test in this recording to measure.');

  // ----- Tables and charts -----
  const blocks: Block[] = [];
  if (warnings.length) blocks.push({ kind: 'text', lines: warnings, tone: 'warning' });
  if (whole) blocks.push({ kind: 'text', lines: ['This recording was not made with the guided test, so every number below is over the whole recording.'] });

  const bend = (hand: Side): [number, number][] =>
    thinned(session.angles(hand).map((a, i): [number, number] => [session.t[i], a ? mean(LONG_FINGERS.map((f) => fingerTotalFlexion(a, f))) : NaN]));
  const handSeries = (value: (hand: Side) => number[]) => SIDES.map((hand) => ({ name: `${hand} hand`, side: hand, values: value(hand) }));
  const taskNames: Record<string, string> = { rest: 'relax', fist: 'fist', spread: 'spread', thumb: 'thumb' };
  if (rows.length) {
    blocks.push({
      kind: 'charts',
      charts: [
        { kind: 'bars', headline: true, title: 'Total motion of each finger (fist minus open)', yLabel: 'degrees', groups: [...LONG_FINGERS], decimals: 0, limits: [{ y: TYPICAL.total, label: `typical, ${TYPICAL.total}` }], series: handSeries((hand) => LONG_FINGERS.map((f) => get(hand, 'fist', `${f}_total`, 'arc'))) },
        { kind: 'bars', title: 'Widest spread', yLabel: 'degrees', groups: ['index-middle', 'middle-ring', 'ring-pinky', 'index-pinky', 'thumb'], decimals: 0, series: handSeries((hand) => [...SPREAD_PAIRS.map((p) => `spread_${PAIR_NAMES[p]}`), 'thumb_abduction'].map((m) => get(hand, 'spread', m, 'most'))) },
        { kind: 'bars', title: 'Thumb to each fingertip, closest (lower is better)', yLabel: 'palm lengths', groups: [...LONG_FINGERS], decimals: 2, limits: [{ y: TOUCH_REACH, label: `touching below ${TOUCH_REACH}` }], series: handSeries((hand) => LONG_FINGERS.map((f) => get(hand, 'thumb', `reach_${f}`, 'closest'))) },
        { kind: 'lines', title: 'Average finger bend during the test', xLabel: 'time (s)', yLabel: 'degrees', decimals: 0, bands: [...windows].flatMap(([task, spans]) => spans.map(([from, to]) => ({ from, to, label: taskNames[task] ?? task }))), series: SIDES.map((hand) => ({ name: `${hand} hand`, side: hand, points: bend(hand) })) },
      ],
    });
  }
  const columns = ['', 'Left', 'Right', 'Typical', ''];
  if (has('fist')) {
    blocks.push({
      kind: 'table',
      title: 'Total motion, in degrees (fist minus open)',
      columns,
      rows: [
        ...LONG_FINGERS.map((f) => line(capital(f), 'fist', `${f}_total`, 'arc', String(TYPICAL.total))),
        line('Thumb knuckle, largest bend', 'fist', 'thumb_mcp', 'most', '50'),
        line('Thumb last joint, largest bend', 'fist', 'thumb_ip', 'most', '80'),
      ],
    });
    blocks.push({
      kind: 'table',
      title: 'Each joint: bend in the fist / bend when open, in degrees',
      columns,
      rows: LONG_FINGERS.flatMap((f: LongFinger) =>
        JOINTS.map((j) => {
          const cell = (hand: Side) => `${show(get(hand, 'fist', `${f}_${j}`, 'most'), 0)} / ${show(get(hand, 'fist', `${f}_${j}`, 'least'), 0)}`;
          return [`${capital(f)}, ${JOINT_NAMES[j]}`, cell('left'), cell('right'), `${TYPICAL[j]} / 0`, differs(...(both('fist', `${f}_${j}`, 'most') as [number, number]))];
        }),
      ),
      note: '0 = straight, + = bent towards the palm, - = bent backwards.',
      folded: true,
    });
  }
  if (has('spread')) {
    blocks.push({
      kind: 'table',
      title: 'Spread, in degrees',
      columns: ['', 'Left', 'Right', '', ''],
      rows: [
        ...SPREAD_PAIRS.map((p) => line(`${capital(PAIR_NAMES[p].replace('_', ' to '))}, widest`, 'spread', `spread_${PAIR_NAMES[p]}`, 'most')),
        line('Index to pinky, closest', 'spread', 'spread_index_pinky', 'least'),
        line('Thumb away from index, widest', 'spread', 'thumb_abduction', 'most'),
      ],
    });
  }
  if (has('thumb')) {
    blocks.push({
      kind: 'table',
      title: 'Thumb to each fingertip',
      columns: ['', 'Left', 'Right'],
      rows: LONG_FINGERS.map((f) => [`To the ${f} finger`, ...SIDES.map((hand) => `${show(get(hand, 'thumb', `reach_${f}`, 'closest'), 2)}${get(hand, 'thumb', `reach_${f}`, 'touched') ? ', touched' : ''}`)]),
      note: `Closest distance, in palm lengths. Under ${TOUCH_REACH} counts as touching. This needs the camera to guess depth, which it often gets wrong, so a finger you did touch can be missing here.`,
    });
  }
  if (has('rest')) {
    const average = (hand: Side, joint: string) => mean(finite(LONG_FINGERS.map((f) => get(hand, 'rest', `${f}_${joint}`, 'typical'))));
    blocks.push({
      kind: 'table',
      title: 'Relaxed hand: average bend of the fingers, in degrees',
      columns: ['', 'Left', 'Right'],
      rows: JOINTS.map((j) => [capital(JOINT_NAMES[j]), show(average('left', j), 0), show(average('right', j), 0)]),
    });
  }
  return { title: 'Range of motion', summary, blocks, rows, problem: warnings.join(' ') || undefined };
}

export const romReport: ReportModule = { id: 'rom', name: 'Range of motion', fileTag: 'rom', make };
