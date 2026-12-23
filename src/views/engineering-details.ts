// =============================================================================
//  views/engineering-details.ts  -  WHAT EACH ENGINEERING SECTION MEANS (i1.03)
// =============================================================================
//  WHAT IT DOES
//    A click on a section of the Engineering view opens it under the picture:
//    a bigger chart, a table of live numbers and an explanation. This file has
//    the explanations and works out the tables. views/engineering.ts draws.
//
//  TO ADD A SECTION
//    1. Give its title in index.html a button with data-detail="<id>".
//    2. Add <id> to DetailId and its text to DETAILS below.
//    3. Give it a table in EngineeringView.numbers() and, if it has one, a big
//       chart in EngineeringView.drawBig().
//
//  THE RULE
//    The same as for the whole view: every number is measured, and the text
//    says how, and what it can't tell you.
// =============================================================================

import { LONG_FINGERS, measureHandAngles } from '../measure/hand-angles';
import { midiToNoteName, type KeyName } from '../music/theory';
import { LANDMARK_NAMES } from '../tracking/hand-model';
import type { FingerName, HandFrame, RawHand, Side } from '../types';
import { FINGER_NAMES, SIDES } from '../types';
import type { Listening } from '../synth/engine';

export type DetailId = 'picture' | 'speed-left' | 'speed-right' | 'pairs' | 'hand' | 'wave' | 'spectrum' | 'feed' | 'status';

export type Detail = {
  title: string;
  /** What you are looking at. */
  shows: string;
  /** Where the numbers come from. */
  measured: string;
  /** What they can't tell you. */
  limits: string;
};

/** A table of live numbers. The first cell of each row is its name. */
export type NumberTable = {
  heads: string[];
  rows: { cells: string[]; finger?: FingerName }[];
};

/** The finger speeds of one camera picture. null = that hand was not seen. */
export type SpeedMoment = { at: number; speeds: Record<Side, number[] | null> };

const SPEED: Omit<Detail, 'title'> = {
  shows:
    'How fast each fingertip moves, over the last 5 seconds. The newest moment is on the right, and each finger has its own colour. A tap is a sharp peak, a held note is a flat line near zero, and a gap means the hand was not seen.',
  measured:
    'The distance a fingertip moved since the last camera picture, divided by the time between the two pictures, then smoothed a little. A speed of 1 is the full height of the picture in one second. The table turns that into cm per second with the size of your palm.',
  limits:
    'Only movement across the picture counts, not movement towards the camera. A camera takes about 30 pictures per second, so the top of a very quick tap can fall between two of them. The cm are an estimate for a typical hand.',
};

export const DETAILS: Record<DetailId, Detail> = {
  picture: {
    title: 'Camera picture',
    shows:
      'Your hands as the tracker sees them. The numbers in degrees are the bends of the finger joints: 0 is straight, and a tight fist is around 90 or more. The dashed lines are the distances between neighbouring fingertips, and between the two index fingers, in cm.',
    measured:
      'The tracker finds 21 points on each hand and estimates where they are in 3D. A bend is the angle between the two finger bones on either side of a joint. The table has all of them, and the picture has only the middle joint of each finger.',
    limits:
      'The camera has one eye, so depth is a guess. Bends are most reliable when you see the finger from the side, and least when it points at the camera. This is an estimate and not a medical measurement.',
  },
  'speed-left': { title: 'Finger speed, left', ...SPEED },
  'speed-right': { title: 'Finger speed, right', ...SPEED },
  pairs: {
    title: 'Fingertip pairs',
    shows:
      'The distance between every two of your ten fingertips, 45 pairs in all, in cm. Find one finger at the side and the other at the top. The brighter the square, the closer the two are. A pinch lights up its square.',
    measured:
      'Within one hand it is the straight line between the two tips in 3D. Between the hands it is measured in the picture and turned into cm with the size of your palms.',
    limits:
      'The tracker assumes a typical hand size, so large hands read too small and small hands too large. Between the hands it is only right when both are about equally far from the camera.',
  },
  hand: {
    title: '3D hand',
    shows:
      'The 21 points of each hand joined up as a skeleton, turning slowly so that you can see its depth. The ring below turns with it, and thicker lines are nearer to you.',
    measured:
      'The tracker gives every point a place in space, in metres from the middle of the hand. Those points are turned and drawn here. The table is worked out from the same points: the length of the palm, the angles between the fingers, and how far the thumb is from each fingertip, in palm lengths.',
    limits:
      'Depth comes from a trained network and not from a depth camera, so fingers hidden behind others are guesses. Each hand is drawn around its own middle: the distance between the two hands is not real here.',
  },
  wave: {
    title: 'Sound wave',
    shows:
      'The sound itself: how the signal to the speakers moves up and down over a few hundredths of a second. A pure tone is a smooth curve, a bright sound has corners, and a chord looks tangled. High notes have more waves side by side.',
    measured:
      'Read from the sound the app is making, just before it goes to your speakers. The picture starts where the wave crosses the middle line going up, so that a steady note stands still. Loudness is in decibels below the loudest a computer can play: 0 is the most, and 6 less is half the size.',
    limits:
      'This is what the app sends out and not what the room hears. No microphone is used. The volume of your computer changes nothing here.',
  },
  spectrum: {
    title: 'Spectrum',
    shows:
      'Which pitches are inside the sound, from low on the left to high on the right. Each note you play is a peak, and the smaller peaks to its right are its overtones. They make a piano sound different from a flute.',
    measured:
      'A Fourier transform of the latest 4096 samples of the sound, taken for every camera picture. The table has the strongest peaks, the nearest note, and how far the peak is from it. 100 cents is one piano key.',
    limits:
      'It sorts the sound into steps of the size given in the table. On low notes one step is wider than a piano key, so the note there can be wrong. Drums and vibrato move the peaks around.',
  },
  feed: {
    title: 'Raw tracker data',
    shows:
      'What the tracker reports, before any smoothing. The small section shows two points per picture as they stream by. This table has all 21 points of each hand at once: scroll down for the right hand.',
    measured:
      'Picture x and y go from 0 to 1, from left to right and from top to bottom, as the camera sees you (not mirrored). Picture z is depth compared with the wrist: negative is closer to the camera. The mm are the place in space, from the middle of the hand.',
    limits:
      'Even a hand that is held still jumps around a little here. That is camera noise. These are the numbers a recording saves, so an analysis in Python or MATLAB starts from the same ones.',
  },
  status: {
    title: 'Status',
    shows:
      'How well the whole machine is running. The tracker and the drawing have to finish before the next camera picture comes, so together they should use much less than 100% of the time.',
    measured:
      'Camera is pictures per second. Tracker and Drawing are the time each takes per picture. Sure of is how certain the tracker is that a left hand is a left hand. Points counts the tracked points. Sounding lists the notes playing now.',
    limits:
      'The drawing time covers this view and not the browser\'s own work. The delay from your finger to the sound is longer than these numbers: the camera, the browser and the speakers add theirs.',
  },
};

export const DETAIL_IDS = Object.keys(DETAILS) as DetailId[];

// ----- The tables ---------------------------------------------------------------------

const NONE = '--';
const show = (value: number | null | undefined, decimals: number) => (value == null || !Number.isFinite(value) ? NONE : value.toFixed(decimals));
const fingerRows = (cells: (finger: FingerName, i: number) => string[]) =>
  FINGER_NAMES.map((finger, i) => ({ cells: [finger, ...cells(finger, i)], finger }));

/** One hand's finger speeds: now, average and top. `cm` = centimetres per picture height, or null. */
export function speedNumbers(history: readonly SpeedMoment[], side: Side, cm: number | null): NumberTable {
  const now = history.at(-1)?.speeds[side];
  const seen = history.flatMap(({ speeds }) => (speeds[side] ? [speeds[side]] : []));
  return {
    heads: ['heights/s', 'now', 'average', 'top', 'top, cm/s'],
    rows: fingerRows((_, f) => {
      const all = seen.map((speeds) => speeds[f]);
      const top = all.length ? Math.max(...all) : null;
      const average = all.length ? all.reduce((sum, speed) => sum + speed, 0) / all.length : null;
      return [show(now?.[f], 2), show(average, 2), show(top, 2), show(top !== null && cm !== null ? top * cm : null, 0)];
    }),
  };
}

const tipName = (i: number) => `${i < 5 ? 'left' : 'right'} ${FINGER_NAMES[i % 5]}`;

/** The pairs worth reading, from the table of fingertipDistances(). */
export function pairNumbers(distances: (number | null)[][]): NumberTable {
  const known: { pair: string; cm: number }[] = [];
  distances.forEach((row, a) =>
    row.slice(0, a).forEach((cm, b) => {
      if (cm !== null) known.push({ pair: `${tipName(b)}, ${tipName(a)}`, cm });
    }),
  );
  known.sort((a, b) => a.cm - b.cm);
  const row = (name: string, found: { pair: string; cm: number } | undefined) => ({ cells: [name, found?.pair ?? NONE, show(found?.cm, 1)] });
  const between = (a: number, b: number) => ({ pair: `${tipName(a)}, ${tipName(b)}`, cm: distances[b][a] ?? NaN });
  return {
    heads: ['', 'fingers', 'cm'],
    rows: [
      row('closest', known[0]),
      row('second closest', known[1]),
      row('farthest', known.at(-1)),
      row('left hand span', between(0, 4)),
      row('right hand span', between(5, 9)),
      row('index to index', between(1, 6)),
    ],
  };
}

const anglesOf = (raw: HandFrame['raw']) =>
  SIDES.map((side) => {
    const hand: RawHand | undefined = raw[side];
    return hand ? measureHandAngles(hand.worldLandmarks, side) : null;
  });

/** The bend of every joint, both hands, in degrees. */
export function bendNumbers(raw: HandFrame['raw']): NumberTable {
  return {
    heads: ['degrees', 'knuckle', 'middle joint', 'last joint'],
    rows: anglesOf(raw).flatMap((hand, h) =>
      FINGER_NAMES.map((finger) => {
        // The thumb has one joint less.
        const bends = finger === 'thumb' ? [hand?.thumbFlexion.mcp, null, hand?.thumbFlexion.ip] : [hand?.flexion[finger].mcp, hand?.flexion[finger].pip, hand?.flexion[finger].dip];
        return { cells: [`${SIDES[h]} ${finger}`, ...bends.map((bend) => show(bend, 0))], finger };
      }),
    ),
  };
}

/** The shape of both hands. */
export function shapeNumbers(raw: HandFrame['raw']): NumberTable {
  const hands = anglesOf(raw);
  type Angles = NonNullable<(typeof hands)[number]>;
  const row = (name: string, decimals: number, of: (hand: Angles) => number) => ({ cells: [name, ...hands.map((hand) => show(hand && of(hand), decimals))] });
  return {
    heads: ['', 'left', 'right'],
    rows: [
      row('palm length, mm', 0, (hand) => hand.palmLengthMm),
      row('thumb to index, degrees', 0, (hand) => hand.thumbAbduction),
      row('index to middle, degrees', 0, (hand) => hand.spread.indexMiddle),
      row('middle to ring, degrees', 0, (hand) => hand.spread.middleRing),
      row('ring to pinky, degrees', 0, (hand) => hand.spread.ringPinky),
      ...LONG_FINGERS.map((finger) => row(`thumb tip to ${finger}, palms`, 2, (hand) => hand.thumbReach[finger])),
    ],
  };
}

const decibels = (size: number) => (size > 0.00001 ? 20 * Math.log10(size) : null);

/** Loudness and size of the wave. */
export function waveNumbers(sound: Listening | null): NumberTable {
  let sum = 0;
  let peak = 0;
  for (const sample of sound?.wave ?? []) {
    sum += sample * sample;
    peak = Math.max(peak, Math.abs(sample));
  }
  const loudness = sound ? decibels(Math.sqrt(sum / sound.wave.length)) : null;
  const row = (name: string, value: string, unit: string) => ({ cells: [name, value, unit] });
  return {
    heads: ['', 'now', ''],
    rows: [
      row('loudness', sound && loudness === null ? 'silent' : show(loudness, 1), 'dB'),
      row('highest point', sound && peak <= 0.00001 ? 'silent' : show(decibels(peak), 1), 'dB'),
      row('samples', show(sound?.sampleRate, 0), 'per second'),
      row('measured over', show(sound && (sound.wave.length / sound.sampleRate) * 1000, 0), 'ms'),
    ],
  };
}

export type Peak = { hz: number; db: number };

/**
 * The strongest separate peaks of a spectrum (values in dB), strongest first.
 * A peak has to be the highest point within about half a piano key (and at least
 * two steps) on both sides, and not more than 50 dB below the strongest one.
 */
export function strongestPeaks(spectrum: ArrayLike<number>, sampleRate: number, count: number, quietDb = -75): Peak[] {
  const step = sampleRate / 2 / spectrum.length;
  const peaks: Peak[] = [];
  for (let i = Math.max(2, Math.ceil(50 / step)); i < spectrum.length - 2 && i * step < 8000; i++) {
    const [a, b, c] = [spectrum[i - 1], spectrum[i], spectrum[i + 1]];
    if (!(b > quietDb && b > a && b >= c)) continue;
    const reach = Math.max(2, Math.round(i * 0.03));
    let highest = true;
    for (let j = Math.max(0, i - reach); j <= Math.min(spectrum.length - 1, i + reach); j++) if (spectrum[j] > b) highest = false;
    if (highest) peaks.push({ hz: (i + topBetween(a, b, c)) * step, db: b });
  }
  peaks.sort((a, b) => b.db - a.db);
  return peaks.filter((peak) => peak.db > peaks[0].db - 50).slice(0, count);
}

/** Where the true top lies between three measured points: a parabola through them. -0.5..0.5 steps. */
export function topBetween(before: number, top: number, after: number): number {
  const bend = before - 2 * top + after;
  return bend < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (before - after)) / bend)) : 0;
}

/** The strongest peaks with their notes. */
export function spectrumNumbers(sound: Listening | null, key: KeyName): NumberTable {
  const peaks = sound ? strongestPeaks(sound.spectrum, sound.sampleRate, 6) : [];
  const rows = Array.from({ length: 6 }, (_, i) => {
    const peak = peaks[i];
    if (!peak) return { cells: [`peak ${i + 1}`, NONE, NONE, NONE, NONE] };
    const midi = 69 + 12 * Math.log2(peak.hz / 440);
    const cents = Math.round((midi - Math.round(midi)) * 100);
    return { cells: [`peak ${i + 1}`, show(peak.hz, 1), show(peak.db, 0), midiToNoteName(Math.round(midi), key), `${cents > 0 ? '+' : ''}${cents}`] };
  });
  rows.push({ cells: ['one step', show(sound && sound.sampleRate / 2 / sound.spectrum.length, 1), '', '', ''] });
  return { heads: ['', 'Hz', 'dB', 'nearest note', 'cents off'], rows };
}

/** All 21 points of both hands: the place in the picture, and in space in mm. */
export function pointNumbers(raw: HandFrame['raw']): NumberTable {
  return {
    heads: ['', 'x', 'y', 'z', 'mm x', 'mm y', 'mm z'],
    rows: SIDES.flatMap((side) =>
      LANDMARK_NAMES.map((name, i) => {
        const [p, w] = [raw[side]?.landmarks[i], raw[side]?.worldLandmarks[i]];
        const mm = [w?.x, w?.y, w?.z].map((metres) => show(metres === undefined ? null : Math.round(metres * 1000) + 0, 0));
        return { cells: [`${side === 'left' ? 'L' : 'R'} ${name.replace('_', ' ')}`, show(p?.x, 3), show(p?.y, 3), show(p?.z, 3), ...mm] };
      }),
    ),
  };
}

const CLOCKS = { capture: 'the camera', media: 'the video', arrival: 'arrival in the app' } as const;

/** How the time between two camera pictures is spent. */
export function statusNumbers(frame: HandFrame, framesPerSecond: number, trackingMs: number, drawingMs: number): NumberTable {
  const between = framesPerSecond > 0 ? 1000 / framesPerSecond : null;
  const share = (ms: number) => `${show(between && (ms / between) * 100, 0)}%`;
  const row = (name: string, ms: string, part: string) => ({ cells: [name, ms, part] });
  return {
    heads: ['per camera picture', 'ms', 'of the time'],
    rows: [
      row('between pictures', show(between, 1), '100%'),
      row('finding the hands', show(trackingMs, 1), share(trackingMs)),
      row('drawing this view', show(drawingMs, 1), share(drawingMs)),
      row('last gap measured', show(frame.clock.dt * 1000, 1), ''),
      row('picture number', String(frame.clock.index), ''),
      row('time is taken from', CLOCKS[frame.clock.timeSource], ''),
    ],
  };
}
