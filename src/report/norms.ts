// =============================================================================
//  report/norms.ts  -  PUBLISHED NORMAL RANGES
// =============================================================================
//  WHAT THIS FILE IS
//    What healthy adults scored in published studies, for those numbers of ours
//    that a study measured in (nearly) the same way. The big picture page draws
//    our results beside them.
//
//  THE RULE
//    No study, no range. A number without a fair comparison goes into NO_RANGE
//    with the reason, and is never given a guessed range.
//
//  WHAT "NORMAL RANGE" MEANS HERE
//    average - 1.96 SD to average + 1.96 SD of the healthy people in the study.
//    If results are spread in a bell shape, 95 of 100 healthy people fall
//    inside, so 5 of 100 fall outside with nothing wrong.
//
//  CAMERA MARGIN
//    The studies used goniometers, sensors and photographs; we use a webcam.
//    `margin` is how far our own error can push a normal hand out of the range.
//    Results in that zone are called "unclear", not "outside".
//
//  TO ADD A RANGE   add a line to NORMS, with its source in SOURCES.
// =============================================================================

import { LONG_FINGERS } from '../measure/hand-angles';
import type { Lookup } from './history';
import { mean } from './numbers';

export type Source = { text: string; url: string };

export const SOURCES = {
  bends: { text: 'Finger bends: Mohamed Ibrahim and others, 2024, Indian Journal of Plastic Surgery. 195 healthy adults aged 18 to 60, measured with a goniometer.', url: 'https://doi.org/10.1055/s-0044-1788593' },
  spread: { text: 'Finger spread: Chatzioglou and others, 2024, Anatomy & Cell Biology. 51 healthy adults aged 18 to 30, measured on photographs.', url: 'https://doi.org/10.5115/acb.23.310' },
  tapSpeed: { text: 'Tapping speed: Kwon and others, 2022, Technology and Health Care. 83 healthy adults aged 20 to 89, thumb and index finger, as fast and as wide as possible for 15 seconds, with a motion sensor. The averages were about 3.5 a second below age 50, 2.7 from 50 to 69 and 2.4 from 70 on.', url: 'https://doi.org/10.3233/THC-228011' },
  tapEvenness: { text: 'Tapping unevenness: Simonet and others, 2021, slow-motion video of 30 healthy adults, average age 64. The study gives a 95% confidence interval; we worked out the spread between people from it, so this range is rough.', url: 'https://doi.org/10.3233/JPD-212683' },
  rhythm: { text: 'Keeping the beat alone: Dalla Bella and others, 2024, Behavior Research Methods. 108 healthy adults aged 18 to 87 tapping on a tablet, at 80, 100 and 133 beats a minute.', url: 'https://doi.org/10.3758/s13428-024-02363-x' },
  camera: { text: 'Camera error: Sprague and others, 2025, Sensors. The same hand tracker with one webcam against a motion capture lab, 11 adults: typically under 20 degrees off for knuckles and last joints, up to 40 for middle joints, and 8 for spreading.', url: 'https://doi.org/10.3390/s25185716' },
  shake: { text: 'Shaking: Wade and others, 1982, Archives of Neurology. 97 healthy people aged 15 to 80 holding a hand out, with a motion sensor.', url: 'https://doi.org/10.1001/archneur.1982.00510180036009' },
} satisfies Record<string, Source>;

export type Norm = {
  key: string;
  test: string;
  label: string;
  /** What exactly is compared, for the small line under the label. */
  detail: string;
  unit: string;
  decimals: number;
  find: (get: Lookup) => number;
  /** Average and standard deviation of the healthy group; null if it does not apply to this condition. */
  healthy: (condition: string) => { mean: number; sd: number } | null;
  margin: number;
  /** What more and less of it mean. */
  up: string;
  down: string;
  source: Source;
};

/** The study gives each finger; we compare the average of four fingers with the spread of a single one, which is on the generous side. */
function fourFingers(perFinger: [mean: number, sd: number][]) {
  const healthy = { mean: mean(perFinger.map(([m]) => m)), sd: Math.sqrt(mean(perFinger.map(([, sd]) => sd * sd))) };
  return () => healthy;
}
const bend = (joint: string) => (get: Lookup) => mean(LONG_FINGERS.map((f) => get('fist', `${f}_${joint}.most`)));
const bending = { test: 'rom', detail: 'range of motion, 4 fingers averaged', unit: '°', decimals: 0, up: 'bends further', down: 'bends less', source: SOURCES.bends };
const spreading = { test: 'rom', detail: 'range of motion, widest', unit: '°', decimals: 0, margin: 8, up: 'spreads wider', down: 'spreads less', source: SOURCES.spread };

/** Unevenness when tapping on alone, by the metronome speed before it (BPM). */
const KEEPING_THE_BEAT: Record<string, { mean: number; sd: number }> = {
  '80 BPM': { mean: 4.7, sd: 1.3 },
  '100 BPM': { mean: 4.4, sd: 1.3 },
  '120 BPM': { mean: 4.8, sd: 1.5 }, // measured at 133, the nearest speed studied
};

export const NORMS: Norm[] = [
  { ...bending, key: 'knuckle_bend', label: 'Knuckle bend in a fist', find: bend('mcp'), healthy: fourFingers([[86.0, 9.2], [86.6, 10.4], [84.2, 8.6], [85.0, 8.4]]), margin: 20 },
  { ...bending, key: 'middle_joint_bend', label: 'Middle joint bend in a fist', detail: 'the camera is often far off here', find: bend('pip'), healthy: fourFingers([[97.2, 16.9], [96.2, 15.8], [96.0, 15.9], [91.8, 12.7]]), margin: 40 },
  { ...bending, key: 'last_joint_bend', label: 'Last joint bend in a fist', find: bend('dip'), healthy: fourFingers([[81.6, 13.9], [84.5, 13.1], [82.1, 14.6], [84.6, 12.9]]), margin: 20 },
  // The study's ring-to-little number is labelled differently in its text and its table, so it is not used.
  { ...spreading, key: 'spread_index_middle', label: 'Spread, index to middle', find: (get) => get('spread', 'spread_index_middle.most'), healthy: () => ({ mean: 17.2, sd: 2.6 }) },
  { ...spreading, key: 'spread_middle_ring', label: 'Spread, middle to ring', find: (get) => get('spread', 'spread_middle_ring.most'), healthy: () => ({ mean: 14.3, sd: 2.3 }) },
  {
    key: 'tap_speed', test: 'tapping', label: 'Tapping speed', detail: 'finger tapping', unit: ' /s', decimals: 1, up: 'faster', down: 'slower', margin: 0, source: SOURCES.tapSpeed,
    find: (get) => get(null, 'rate'),
    healthy: () => ({ mean: 3.0, sd: 1.05 }), // right 3.1 (SD 1.1), left 2.9 (SD 1.0)
  },
  {
    key: 'tap_unevenness', test: 'tapping', label: 'Tapping unevenness', detail: 'finger tapping, lower = steadier', unit: '%', decimals: 0, up: 'less even', down: 'more even', source: SOURCES.tapEvenness,
    find: (get) => get(null, 'interval_cv_pct'),
    healthy: () => ({ mean: 11, sd: 8.4 }), // 95% interval of the average 8 to 14, 30 people: SD = 6 / 3.92 * sqrt(30)
    margin: 4, // our own estimate: taps are timed to 1 picture in 30 a second, at about 3 taps a second
  },
  {
    key: 'own_unevenness', test: 'rhythm', label: 'Keeping the beat alone', detail: 'rhythm, lower = steadier', unit: '%', decimals: 1, up: 'less even', down: 'more even', source: SOURCES.rhythm,
    find: (get) => get('rhythm', 'continue_interval_cv_pct'),
    healthy: (condition) => KEEPING_THE_BEAT[condition] ?? null,
    margin: 2, // our own estimate: about 10 ms of timing error per tap
  },
];

/** Numbers without a fair range, and why. Shown on the page, so that nobody wonders. */
export const NO_RANGE: { test: string; text: string }[] = [
  { test: 'independence', text: 'Finger independence: the best-known study used a sensor glove and a different formula. Its order is worth knowing, though: the index finger moves most on its own, the ring finger least.' },
  { test: 'tremor', text: 'Steadiness: healthy shaking is too small for a webcam. From the study below we worked out less than about 0.2 mm for a hand held out, and this camera cannot see less than about 0.3 mm.' },
  { test: 'tapping', text: 'Tap size: studies give it as an angle, this app as a distance.' },
  { test: 'rhythm', text: 'Timing to the click: sound and camera delays differ from computer to computer.' },
  { test: 'rom', text: 'Total motion, thumb and widest spread: studies measure these differently, for example by counting how far fingers bend backwards.' },
];

export type Place = 'inside' | 'unclear' | 'above' | 'below';

/** The edges of the normal range. None of these numbers can be below zero. */
export function edges({ mean: middle, sd }: { mean: number; sd: number }): [low: number, high: number] {
  return [Math.max(0, middle - 1.96 * sd), middle + 1.96 * sd];
}

export function placeOf(value: number, [low, high]: [number, number], margin: number): Place {
  if (value >= low && value <= high) return 'inside';
  if (value >= low - margin && value <= high + margin) return 'unclear';
  return value > high ? 'above' : 'below';
}
