// =============================================================================
//  recorder/csv-format.ts  -  THE DATA FILE FORMAT, IN CODE
// =============================================================================
//  WHAT THIS FILE IS
//    The single place that decides which columns the recorded data file has,
//    in which order, and how one frame becomes one line of text.
//
//    The human-readable version of this format is docs/DATA_FORMAT.md.
//    That document is the contract between this app and every analysis tool
//    (Python, MATLAB, R, Excel). If you change anything here:
//      1. update docs/DATA_FORMAT.md,
//      2. raise FORMAT_VERSION below,
//      3. run "npm test" (a test compares the two).
//
//  THE FORMAT IN ONE BREATH
//    CSV text, one header line, then one line per camera frame.
//    4 timing columns, then for each hand (left, then right):
//    3 status columns, 63 image coordinates, 63 world coordinates.
//    4 + 2 x (3 + 63 + 63) = 262 columns. A hand that is not in view leaves
//    its cells empty (not zero), so tools read them as "missing".
// =============================================================================

import type { HandFrame, Point3, Side } from '../types';
import { SIDES } from '../types';
import { LANDMARK_NAMES } from '../tracking/hand-model';

/** The name that identifies files of this kind (written into the info file). */
export const FORMAT_NAME = 'fingertip-synth-session';

/** Raise this whenever columns are added, removed, renamed or change meaning. */
export const FORMAT_VERSION = '1.6';

/** The timing columns at the start of every line. */
export const TIMING_COLUMNS = ['frame', 't_ms', 't_arrival_ms', 'camera_frame'] as const;

/** The status columns of each hand (each gets the hand's name in front). */
export const HAND_STATUS_COLUMNS = ['present', 'score', 'relabeled'] as const;

/** Endings for image coordinates and for world coordinates. */
export const IMAGE_AXES = ['x', 'y', 'z'] as const;
export const WORLD_AXES = ['wx', 'wy', 'wz'] as const;

/** Build the full list of column names, in file order. */
function buildColumns(): string[] {
  const columns: string[] = [...TIMING_COLUMNS];
  for (const side of SIDES) {
    // e.g. left_present, left_score, left_relabeled
    for (const status of HAND_STATUS_COLUMNS) columns.push(`${side}_${status}`);
    // e.g. left_wrist_x, left_wrist_y, left_wrist_z, left_thumb_cmc_x ...
    for (const landmark of LANDMARK_NAMES) {
      for (const axis of IMAGE_AXES) columns.push(`${side}_${landmark}_${axis}`);
    }
    // e.g. left_wrist_wx, left_wrist_wy, left_wrist_wz ...
    for (const landmark of LANDMARK_NAMES) {
      for (const axis of WORLD_AXES) columns.push(`${side}_${landmark}_${axis}`);
    }
  }
  return columns;
}

/** Every column name, in order. */
export const CSV_COLUMNS: readonly string[] = buildColumns();

/** The first line of the file. */
export function csvHeader(): string {
  return CSV_COLUMNS.join(',');
}

/** The time of the first recorded frame; all times in the file count from here. */
export type TimeOrigin = { timeMs: number; arrivalMs: number };

/**
 * Turn one frame into one line of the file (without the line break).
 *
 * @param frame     the frame; only its clock and RAW hands are used
 * @param rowIndex  0 for the first recorded frame, then 1, 2, 3 ...
 * @param origin    the first recorded frame's times
 * @param decimals  digits after the decimal point for coordinates
 */
export function csvRow(frame: HandFrame, rowIndex: number, origin: TimeOrigin, decimals: number): string {
  const cells: string[] = [];

  // ----- timing ---------------------------------------------------------------
  cells.push(String(rowIndex));
  cells.push((frame.clock.timeMs - origin.timeMs).toFixed(3)); //       t_ms
  cells.push((frame.clock.arrivalMs - origin.arrivalMs).toFixed(3)); // t_arrival_ms
  cells.push(frame.clock.cameraFrame === null ? '' : String(frame.clock.cameraFrame));

  // ----- one block per hand ---------------------------------------------------
  for (const side of SIDES) {
    appendHand(cells, frame, side, decimals);
  }

  return cells.join(',');
}

/** How many cells one hand occupies: 3 status + 21 x 3 image + 21 x 3 world. */
const CELLS_PER_HAND = HAND_STATUS_COLUMNS.length + LANDMARK_NAMES.length * (IMAGE_AXES.length + WORLD_AXES.length);

function appendHand(cells: string[], frame: HandFrame, side: Side, decimals: number): void {
  const hand = frame.raw[side]; // the RAW stream: untouched tracker output

  if (!hand) {
    // Hand not in view: present = 0, everything else left empty.
    cells.push('0');
    for (let i = 1; i < CELLS_PER_HAND; i++) cells.push('');
    return;
  }

  cells.push('1'); //                          present
  cells.push(hand.score.toFixed(4)); //        score
  cells.push(hand.relabeled ? '1' : '0'); //   relabeled
  appendPoints(cells, hand.landmarks, decimals); //       image coordinates
  appendPoints(cells, hand.worldLandmarks, decimals); //  world coordinates
}

/** Write x, y, z of 21 points. Missing points become empty cells. */
function appendPoints(cells: string[], points: Point3[], decimals: number): void {
  for (let i = 0; i < LANDMARK_NAMES.length; i++) {
    const p = points[i];
    if (!p) {
      cells.push('', '', '');
    } else {
      cells.push(p.x.toFixed(decimals), p.y.toFixed(decimals), p.z.toFixed(decimals));
    }
  }
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//  The format can grow, as long as old files stay readable:
//    [ ] Adding columns AFTER all the existing ones, or new keys to the info
//        file, is a minor change: raise 1.0 to 1.1. Old tools keep working,
//        because nothing they know has moved.
//    [ ] Renaming, removing or reordering columns is a major change: 2.0.
//        The loaders in analysis/ refuse a major version they do not know.
//    [ ] A third file with note and gesture events, one line per event.
//    [ ] A compact binary format for very long sessions.
//  Whatever changes: update docs/DATA_FORMAT.md in the same step.
// =============================================================================
