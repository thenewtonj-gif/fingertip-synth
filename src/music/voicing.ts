// =============================================================================
//  music/voicing.ts  -  WHICH NOTES OF A CHORD, AND HOW FAR APART (i1.09)
// =============================================================================
//  The same chord can be played in many SHAPES ("voicings"): low or high, with
//  another of its notes at the bottom, with its notes close together or spread.
//  This file turns a chord, a height and "close or open" into four notes, one
//  per finger, from low (index) to high (pinky).
//
//  WHY CHORDS FOLLOW EACH OTHER SMOOTHLY
//    The lowest note is the chord note NEAREST to the wanted height, whichever
//    one that is. So when the hand stays where it is and the chord changes, the
//    notes move by small steps instead of jumping with the root. Musicians
//    call this voice leading.
// =============================================================================

import type { SequenceChord } from './chord-sequence';

type Chord = Pick<SequenceChord, 'root' | 'tones' | 'bass'>;

/**
 * Which notes of the ladder (the chord's notes from the lowest one up) the four
 * fingers take. Open skips notes, in a way that leaves no important one out.
 */
const CLOSE = [0, 1, 2, 3];
const OPEN: Record<number, number[]> = {
  2: [0, 1, 3, 4], // C G G C       (power chord)
  3: [0, 2, 4, 6], // C G E C       (every second note)
  4: [0, 2, 3, 5], // C G B E       (Cmaj7)
};

/** Is this pitch one the chord may have at the bottom? */
function mayBeLowest(midi: number, chord: Chord): boolean {
  const pitch = midi % 12;
  return chord.bass !== undefined ? pitch === chord.bass : isTone(midi, chord);
}

function isTone(midi: number, chord: Chord): boolean {
  return chord.tones.includes((midi - chord.root + 120) % 12);
}

/**
 * The chord's lowest note: the allowed note nearest to `wanted`.
 * @param current     the lowest note now, if this chord is already sounding
 * @param stickiness  how many half steps nearer another note must be before it takes over
 */
export function lowestNote(chord: Chord, wanted: number, current: number | null = null, stickiness = 0): number {
  let best = Math.round(wanted);
  let bestAway = Infinity;
  for (let midi = Math.ceil(wanted - 12); midi <= wanted + 12; midi++) {
    const away = Math.abs(midi - wanted);
    if (away < bestAway && mayBeLowest(midi, chord)) {
      best = midi;
      bestAway = away;
    }
  }
  if (current !== null && mayBeLowest(current, chord) && Math.abs(current - wanted) < bestAway + stickiness) return current;
  return best;
}

/** The four notes, low to high, above (and including) `lowest`. */
export function voiceChord(chord: Chord, lowest: number, open: boolean): number[] {
  const places = open ? OPEN[chord.tones.length] : CLOSE;
  const ladder = [lowest];
  for (let midi = lowest + 1; ladder.length <= places[3]; midi++) if (isTone(midi, chord)) ladder.push(midi);
  return places.map((place) => ladder[place]);
}

/** The bass note the thumb adds: the root (or the note after the slash) in the octave from `from` up. */
export function bassNote(chord: Chord, from: number): number {
  return from + (((chord.bass ?? chord.root) - from) % 12 + 12) % 12;
}
