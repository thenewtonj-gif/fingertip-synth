// =============================================================================
//  music/layout.ts  -  MODULE 6 (MUSIC), PART B: THE ON-SCREEN KEYBOARD
// =============================================================================
//  WHAT THIS FILE DOES
//    Divides the screen into cells and gives every cell a note. Then it
//    answers the one question the instrument asks all the time:
//    "this fingertip is at (x, y), which note is that?"
//
//  THE DOUBLE RANK LAYOUT (the default)
//    Two rows ("ranks") of notes, like two strings of a cello. Columns walk up
//    the scale. The top rank is the same scale shifted up a fifth, so straight
//    up from any note is its fifth:
//
//        top rank:     G   A   B   C   D   E   F   G  ...
//        bottom rank:  C   D   E   F   G   A   B   C  ...
//
//    A C major chord is C and E on the bottom plus the G right above the C.
//    Slide the same hand shape one column right and it becomes D minor.
//
//  ONE BUILDER, MANY LAYOUTS
//    Everything is driven by a few numbers (LayoutSettings):
//      ranks = 1               -> a single row
//      ranks = 2, fifth apart  -> the double rank layout
//      forceScale 'chromatic'  -> every half step in every rank: a grid where
//                                 each chord has ONE shape in ALL keys
//      labels 'chords'         -> each cell is a CHORD instead of a note. The
//                                 finger = note mode uses this: the palm picks
//                                 a cell (a chord), each finger plays one of
//                                 its notes
//    The ready-made layouts live in settings/layouts.ts.
//
//  FINGERTIP OR PALM?
//    Which ROW a finger plays in can follow the fingertip (v0.1) or the palm
//    ('rankBy: palm', the default since v0.2). The palm is much steadier than
//    a fingertip, and all fingers of a hand then play in the same row, so a
//    resting finger no longer wobbles across the line between rows.
//
//  TAKES   layout settings, a key and a scale
//  GIVES   a Layout: the cells (for drawing) and cellAt() (for playing)
// =============================================================================

import type { KeyName, ScaleName } from './theory';
import {
  chordToneSteps,
  isInScale,
  isTonic,
  midiToNoteName,
  nameChord,
  nearestTonic,
  noteNameToMidi,
  romanNumeral,
  scaleNote,
  stepsForInterval,
} from './theory';
import { clamp } from '../features/geometry';
import type { Side } from '../types';

// -----------------------------------------------------------------------------
//  Settings this module understands
// -----------------------------------------------------------------------------

export type LayoutSettings = {
  /** Short name used in settings files, e.g. 'double-rank'. */
  id: string;
  /** Name shown in the app's menu. */
  name: string;
  /** How many rows of notes. 1 = single row, 2 = double rank. */
  ranks: number;
  /** How many notes side by side in each rank. More columns = more range but narrower targets. */
  columns: number;
  /** How far each rank sits above the one below it, in half steps. 7 = a fifth. */
  rankInterval: number;
  /** The bottom-left cell is the key note nearest to this note, e.g. 'C3'. */
  lowestNote: string;
  /**
   * The part of the screen the keyboard covers, as fractions of the screen
   * (0 = left/top edge, 1 = right/bottom edge). Staying away from the very
   * edges helps, because hands that are half out of the picture track poorly.
   */
  area: { left: number; right: number; top: number; bottom: number };
  /**
   * How "sticky" a cell is, as a fraction of a cell. A finger resting on the
   * line between two notes would otherwise flicker between them. With 0.2 the
   * finger must travel 20% of a cell past the line before the note changes.
   */
  stickiness: number;
  /** Optional: always use this scale for the cells, whatever scale is chosen. */
  forceScale?: ScaleName;
  /**
   * What picks the ROW a finger plays in (only matters with 2 or more ranks):
   *   'palm'       the height of the palm (steady; the whole hand shares one row)
   *   'fingertip'  the height of each fingertip (the v0.1 behaviour)
   * Leave out for 'fingertip'.
   */
  rankBy?: 'fingertip' | 'palm';
  /**
   * What the cells stand for:
   *   'notes'   every cell is one note (keyboard layouts). The default.
   *   'chords'  every cell is the chord built on that note ("Dm" on D in C major).
   *             Used by the finger = note mode.
   */
  labels?: 'notes' | 'chords';
};

// -----------------------------------------------------------------------------
//  What the builder gives back
// -----------------------------------------------------------------------------

/** One cell of the keyboard. */
export type Cell = {
  /** Position in the grid: column 0 is the left-most, rank 0 is the BOTTOM row. */
  column: number;
  rank: number;
  /** The note this cell plays (for chord cells: the chord's root), as a MIDI number. */
  midi: number;
  /** How many scale steps this cell is above the bottom-left cell. */
  step: number;
  /** Name for the screen: a note ("E4") or, for chord cells, a chord ("Em"). */
  label: string;
  /** Optional small second line, e.g. the Roman numeral "iii" of a chord cell. */
  caption?: string;
  /** true if this is the key note (C in C major); drawn stronger as a landmark. */
  isTonic: boolean;
  /** true if the note belongs to the chosen scale (matters in the chromatic layout). */
  inScale: boolean;
  /** The cell's rectangle on screen, as fractions 0..1 (x0 = left, x1 = right, y0 = top, y1 = bottom). */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
};

/** Just the grid position of a cell. */
export type CellPosition = { column: number; rank: number };

export type Layout = {
  settings: LayoutSettings;
  key: KeyName;
  scale: ScaleName;
  /** All cells: `cells[rank][column]`. */
  cells: Cell[][];
  /**
   * Which cell is under the point (x, y)? Coordinates are screen fractions 0..1.
   * Pass the cell this finger was in last time as `previous` to get stickiness.
   * Points outside the keyboard area snap to the nearest cell.
   */
  cellAt(x: number, y: number, previous?: CellPosition | null): Cell;
  /**
   * The note `step` scale steps above the bottom-left cell. Chord modes use
   * it to find chord tones: a cell's step plus 2 is its chord's third.
   */
  noteAtStep(step: number): number;
};

// -----------------------------------------------------------------------------
//  buildLayout
// -----------------------------------------------------------------------------

export function buildLayout(settings: LayoutSettings, key: KeyName, scale: ScaleName): Layout {
  // The scale used to fill the cells (the chromatic layout overrides the choice).
  const cellScale = settings.forceScale ?? scale;

  // The note in the bottom-left corner: the key note closest to `lowestNote`.
  const bottomLeft = nearestTonic(key, noteNameToMidi(settings.lowestNote));

  // How many SCALE STEPS one rank sits above the next. For "a fifth" that is
  // 4 steps in a major scale, 3 in a pentatonic scale, 7 in the chromatic one.
  const stepsPerRank = stepsForInterval(cellScale, settings.rankInterval);

  // Size of one cell on screen.
  const { left, right, top, bottom } = settings.area;
  const cellWidth = (right - left) / settings.columns;
  const cellHeight = (bottom - top) / settings.ranks;

  // ----- Fill in every cell --------------------------------------------------
  const cells: Cell[][] = [];
  for (let rank = 0; rank < settings.ranks; rank++) {
    const row: Cell[] = [];
    for (let column = 0; column < settings.columns; column++) {
      // Walk `column` steps up the scale, plus the head start of this rank.
      const step = column + rank * stepsPerRank;
      const midi = scaleNote(bottomLeft, cellScale, step);
      const { label, caption } = settings.labels === 'chords' ? chordLabel(step, rank) : { label: midiToNoteName(midi, key), caption: undefined };
      row.push({
        column,
        rank,
        midi,
        step,
        label,
        caption,
        isTonic: isTonic(midi, key),
        inScale: isInScale(midi, key, scale),
        x0: left + column * cellWidth,
        x1: left + (column + 1) * cellWidth,
        // Rank 0 is at the bottom of the screen, and y grows downward.
        y0: bottom - (rank + 1) * cellHeight,
        y1: bottom - rank * cellHeight,
      });
    }
    cells.push(row);
  }

  // ----- Find the cell under a point ------------------------------------------
  function cellAt(x: number, y: number, previous?: CellPosition | null): Cell {
    // Position measured in cells: 3.4 means "40% of the way across column 3".
    const columnPosition = (x - left) / cellWidth;
    const rankPosition = (bottom - y) / cellHeight;

    // Which cell that is, kept inside the grid.
    let column = clamp(Math.floor(columnPosition), 0, settings.columns - 1);
    let rank = clamp(Math.floor(rankPosition), 0, settings.ranks - 1);

    // Stickiness: stay in the previous cell until the point is clearly outside it.
    // (The centre of column 3 is at 3.5. Its edges are 0.5 away from the centre.)
    if (previous) {
      const reach = 0.5 + settings.stickiness;
      if (Math.abs(columnPosition - (previous.column + 0.5)) < reach) column = clamp(previous.column, 0, settings.columns - 1);
      if (Math.abs(rankPosition - (previous.rank + 0.5)) < reach) rank = clamp(previous.rank, 0, settings.ranks - 1);
    }

    return cells[rank][column];
  }

  /** The note `step` scale steps above the bottom-left cell. */
  function noteAtStep(step: number): number {
    return scaleNote(bottomLeft, cellScale, step);
  }

  /** Name and caption of a chord cell, e.g. { label: 'Dm', caption: 'ii' }. */
  function chordLabel(step: number, rank: number): { label: string; caption: string } {
    // The three notes of the chord on this step: root, third, fifth.
    const triad = (['root', 'third', 'fifth'] as const).map((tone) => noteAtStep(step + chordToneSteps(tone, cellScale)));
    const chord = nameChord(triad, key);
    const perOctave = stepsForInterval(cellScale, 12);
    // Rows above the first are the same chords, higher up: mark them with arrows.
    const higher = rank > 0 ? ' ' + '\u2191'.repeat(rank) : '';
    if (!chord) return { label: midiToNoteName(triad[0], key).replace(/-?\d+$/, ''), caption: `step ${(step % perOctave) + 1}${higher}` };
    return { label: chord.name, caption: romanNumeral(step % perOctave, chord.suffix) + higher };
  }

  return { settings, key, scale, cells, cellAt, noteAtStep };
}

// -----------------------------------------------------------------------------
//  Giving the playing hand its own half of the screen
// -----------------------------------------------------------------------------

/**
 * Shrink a keyboard area to the playing hand's half of the screen.
 *
 * In performance mode the control hand sits on one side of the picture, so
 * the part of the keyboard under it can never be played. The first
 * recording showed exactly that: the right hand only reached the right 40%.
 * With this, the whole keyboard sits where the playing hand actually is.
 *
 *   areaForHand(area, 'right', 0.5) -> the same area, but starting at x = 0.5
 *   areaForHand(area, 'left', 0.5)  -> the same area, but ending at x = 0.5
 *
 * @param area     the layout's usual area (fractions of the screen)
 * @param side     the playing hand (as seen in the mirrored picture)
 * @param splitAt  where the screen is divided, 0..1 (0.5 = the middle)
 */
export function areaForHand(area: LayoutSettings['area'], side: Side, splitAt: number): LayoutSettings['area'] {
  if (side === 'right') return { ...area, left: Math.max(area.left, splitAt) };
  return { ...area, right: Math.min(area.right, splitAt) };
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Pitch bend inside a cell: how far the finger is from the cell's centre
//        could bend the note toward its neighbour (vibrato by wiggling).
//    [ ] Curved or fanned keyboards that follow the natural arc of the hand.
//    [ ] Layouts with unequal cells (wider cells for the notes you use most).
//    [ ] A layout that follows the hand, so the keyboard is always under it.
//    [ ] Chord cells of other kinds: a row of sevenths, a row of borrowed chords.
//    [ ] Three or more ranks, or ranks a third or a fourth apart.
// =============================================================================
