// =============================================================================
//  settings/layouts.ts  -  THE ON-SCREEN KEYBOARDS
// =============================================================================
//  Each entry describes one keyboard layout. They appear in the app's
//  "Keyboard" menu in this order. What every field means is described in
//  music/layout.ts (LayoutSettings).
//
//  TO ADD A LAYOUT
//    Copy one block, give it a new id and name, change the numbers.
//
//  THE NUMBERS YOU WILL TUNE MOST
//    columns   how many notes across. More = bigger range, narrower targets.
//              A comfortable target is about one finger wide, so that
//              neighbouring fingers land on neighbouring notes.
//    area      which part of the screen the keyboard covers. (Presets with a
//              control hand shrink it to the playing hand's half by
//              themselves: see "playArea" in the mapping presets.)
// =============================================================================

import type { LayoutSettings } from '../music/layout';

/** The part of the screen the keyboards cover: a small margin on every side. */
const PLAY_AREA = { left: 0.05, right: 0.95, top: 0.08, bottom: 0.92 };

export const LAYOUTS: LayoutSettings[] = [
  // ---------------------------------------------------------------------------
  //  CHORD ZONES (for the finger = note mode, new in v0.2)
  //  The palm picks a chord: one zone per chord of the key, left to right.
  //  Each finger then plays one note of that chord. The top row has the same
  //  chords an octave higher.
  //
  //      top row:     C↑  Dm↑  Em↑  F↑  G↑  Am↑
  //      bottom row:  C   Dm   Em   F   G   Am        (in C major)
  //
  //  Zones are big on purpose: the palm only has to land in one of a handful
  //  of wide boxes, not hit a note with every fingertip.
  // ---------------------------------------------------------------------------
  {
    id: 'chord-zones',
    name: 'Chord zones (palm picks the chord)',
    ranks: 2,
    columns: 6, //         I ii iii IV V vi. Set 7 to add vii (diminished)
    rankInterval: 12, //   the top row is one octave higher
    lowestNote: 'C3',
    area: PLAY_AREA,
    stickiness: 0.25, //   a palm on a border must move a quarter zone further before the chord changes
    rankBy: 'palm',
    labels: 'chords',
  },

  // ---------------------------------------------------------------------------
  //  DOUBLE RANK (the default)
  //  Two rows, the top one a fifth higher. Straight up from any note is its
  //  fifth, so chords become compact hand shapes that keep their shape when
  //  you slide them sideways.
  // ---------------------------------------------------------------------------
  {
    id: 'double-rank',
    name: 'Double rank (top row a fifth up)',
    ranks: 2,
    columns: 15, //        15 notes of a 7-note scale = two octaves per row
    rankInterval: 7, //    7 half steps = a fifth
    lowestNote: 'C3',
    area: PLAY_AREA,
    stickiness: 0.2,
    rankBy: 'palm', //     the PALM's height picks the row (steadier than each fingertip)
  },

  // ---------------------------------------------------------------------------
  //  SINGLE ROW
  //  One row of notes from left to right. The simplest layout; up and down is
  //  then free for something else (the "First steps" preset uses it for loudness).
  // ---------------------------------------------------------------------------
  {
    id: 'single-row',
    name: 'Single row',
    ranks: 1,
    columns: 15,
    rankInterval: 7, //    unused with one row, kept so every layout has the same fields
    lowestNote: 'C3',
    area: PLAY_AREA,
    stickiness: 0.2,
  },

  // ---------------------------------------------------------------------------
  //  CHROMATIC GRID (advanced)
  //  Every half step in both rows, the top row still a fifth higher. Every
  //  major chord then has the SAME shape everywhere, in every key. The price:
  //  targets are about half as wide, so it needs steady hands and good light.
  //  Notes of the chosen scale are drawn bright, the others dimmed.
  // ---------------------------------------------------------------------------
  {
    id: 'chromatic-grid',
    name: 'Chromatic grid (advanced)',
    ranks: 2,
    columns: 20,
    rankInterval: 7,
    lowestNote: 'C3',
    area: PLAY_AREA,
    stickiness: 0.2,
    forceScale: 'chromatic', // fill the cells with every half step, whatever scale is chosen
    rankBy: 'palm',
  },
];

/** Find a layout by its id. Complains loudly about ids that do not exist. */
export function findLayout(id: string): LayoutSettings {
  const layout = LAYOUTS.find((l) => l.id === id);
  if (!layout) throw new Error(`No keyboard layout is called "${id}". Known layouts: ${LAYOUTS.map((l) => l.id).join(', ')}.`);
  return layout;
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//  New keyboards are new blocks in the LAYOUTS list above. Ideas:
//    [ ] A piano-like layout: scale notes in the bottom row, the notes between
//        them (the black keys) in the top row.
//    [ ] An isomorphic grid in fourths or thirds, where every chord shape is
//        the same in every key.
//    [ ] One keyboard per hand, side by side, each with its own range.
//    [ ] A small layout of a few big cells, for drum pads or for players with
//        a limited range of motion.
//  Layouts that need a new kind of grid (rows that are shifted sideways,
//  cells of unequal size) also need a matching change in music/layout.ts.
// =============================================================================
