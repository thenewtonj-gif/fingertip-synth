// =============================================================================
//  settings/beats.ts  -  THE DRUM BEATS (v0.10)
// =============================================================================
//  Each beat is one bar, drawn as text. One line per drum, one character per
//  step, read from left to right:
//
//      X loud     x normal     o soft     . nothing     | only for reading
//
//  With 4 steps per beat, a bar of 4 beats has 16 characters.
//
//  TO ADD A BEAT
//    Copy one block, give it a new id and name, and move the letters around.
//    It appears in the Beat menu by itself.
//
//  Drums: kick, snare, hat, openHat, clap, rim, shaker, click, clickHigh
// =============================================================================

import type { BeatPattern } from '../music/beat-clock';

export const BEATS: BeatPattern[] = [
  {
    id: 'rock',
    name: 'Rock',
    beatsPerBar: 4,
    stepsPerBeat: 4,
    rows: {
      kick: 'X...|....|X.x.|....',
      snare: '....|X...|....|X...',
      hat: 'x.o.|x.o.|x.o.|x.o.',
    },
  },
  {
    id: 'house',
    name: 'House (four on the floor)',
    beatsPerBar: 4,
    stepsPerBeat: 4,
    rows: {
      kick: 'X...|X...|X...|X...',
      clap: '....|x...|....|x...',
      openHat: '..x.|..x.|..x.|..x.',
      shaker: 'o.oo|o.oo|o.oo|o.oo',
    },
  },
  {
    id: 'hip-hop',
    name: 'Hip hop (swung, nice at 80 to 95)',
    beatsPerBar: 4,
    stepsPerBeat: 4,
    swing: 0.6,
    rows: {
      kick: 'X..x|....|..X.|...o',
      snare: '....|X...|....|X..o',
      hat: 'x.x.|x.xo|x.x.|x.xo',
    },
  },
  {
    id: 'bossa',
    name: 'Bossa nova (nice at 110 to 140)',
    beatsPerBar: 4,
    stepsPerBeat: 4,
    rows: {
      kick: 'x..x|x..x|x..x|x..x',
      rim: 'x..x|..x.|..x.|.x..',
      shaker: 'xoxo|xoxo|xoxo|xoxo',
    },
  },
  {
    id: 'shuffle',
    name: 'Blues shuffle',
    beatsPerBar: 4,
    stepsPerBeat: 3, // three steps per beat make the "long, short" gallop
    rows: {
      kick: 'X..|..x|X..|..x',
      snare: '...|X..|...|X..',
      hat: 'x.x|x.x|x.x|x.x',
    },
  },
  {
    id: 'waltz',
    name: 'Waltz (3 beats to the bar)',
    beatsPerBar: 3,
    stepsPerBeat: 4,
    rows: {
      kick: 'X...|....|....',
      snare: '....|o...|o...',
      hat: 'x...|x.o.|x.o.',
    },
  },
  {
    id: 'click',
    name: 'Click only (metronome)',
    beatsPerBar: 4,
    stepsPerBeat: 4,
    rows: {
      clickHigh: 'x...|....|....|....',
      click: '....|x...|x...|x...',
    },
  },
];

/** Find a beat by its id; complain clearly if there is none. */
export function findBeat(id: string): BeatPattern {
  const beat = BEATS.find((b) => b.id === id);
  if (!beat) throw new Error(`There is no beat called "${id}". Known: ${BEATS.map((b) => b.id).join(', ')}.`);
  return beat;
}
