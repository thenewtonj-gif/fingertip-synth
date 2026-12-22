// =============================================================================
//  tracking/hand-model.ts  -  THE MAP OF THE HAND
// =============================================================================
//  WHAT THIS FILE IS
//    The tracker describes each hand as 21 numbered points ("landmarks").
//    This file gives those numbers names, so the rest of the code can say
//    INDEX_TIP instead of the mysterious number 8.
//
//        8   12  16  20          <- fingertips
//        |   |   |   |
//        7   11  15  19
//        |   |   |   |
//        6   10  14  18
//        |   |   |   |
//        5---9---13--17          <- knuckles
//    4   |            |
//     \  |            |
//      3 |            |
//       \|            |
//        2            |
//         \           |
//          1----------0          <- 0 is the wrist
//
//    (Drawn for a right hand seen from the back. Thumb = 1..4, index = 5..8,
//     middle = 9..12, ring = 13..16, pinky = 17..20.)
//
//  WHO USES IT
//    features (to measure fingers), visuals (to draw the skeleton) and the
//    recorder (to name the columns of the data file).
// =============================================================================

import type { FingerName } from '../types';

/** How many points the tracker gives per hand. */
export const LANDMARK_COUNT = 21;

// ----- Named positions in the list of 21 points -------------------------------

export const WRIST = 0;

export const THUMB_CMC = 1; // base of the thumb, near the wrist
export const THUMB_MCP = 2; // thumb knuckle
export const THUMB_IP = 3; //  the one joint inside the thumb
export const THUMB_TIP = 4;

export const INDEX_MCP = 5; // knuckle (where the finger meets the palm)
export const INDEX_PIP = 6; // middle joint
export const INDEX_DIP = 7; // last joint before the tip
export const INDEX_TIP = 8;

export const MIDDLE_MCP = 9;
export const MIDDLE_PIP = 10;
export const MIDDLE_DIP = 11;
export const MIDDLE_TIP = 12;

export const RING_MCP = 13;
export const RING_PIP = 14;
export const RING_DIP = 15;
export const RING_TIP = 16;

export const PINKY_MCP = 17;
export const PINKY_PIP = 18;
export const PINKY_DIP = 19;
export const PINKY_TIP = 20;

/**
 * The name of every landmark, in order. These names become column names in the
 * recorded data file (for example "left_index_tip_x"), so changing them changes
 * the data format. See docs/DATA_FORMAT.md before touching them.
 */
export const LANDMARK_NAMES: readonly string[] = [
  'wrist',
  'thumb_cmc',
  'thumb_mcp',
  'thumb_ip',
  'thumb_tip',
  'index_mcp',
  'index_pip',
  'index_dip',
  'index_tip',
  'middle_mcp',
  'middle_pip',
  'middle_dip',
  'middle_tip',
  'ring_mcp',
  'ring_pip',
  'ring_dip',
  'ring_tip',
  'pinky_mcp',
  'pinky_pip',
  'pinky_dip',
  'pinky_tip',
];

/**
 * For each finger: its four points from the palm outwards.
 * Example: FINGER_JOINTS.index is [5, 6, 7, 8] = knuckle, middle joint, last joint, tip.
 */
export const FINGER_JOINTS: Record<FingerName, readonly [number, number, number, number]> = {
  thumb: [THUMB_CMC, THUMB_MCP, THUMB_IP, THUMB_TIP],
  index: [INDEX_MCP, INDEX_PIP, INDEX_DIP, INDEX_TIP],
  middle: [MIDDLE_MCP, MIDDLE_PIP, MIDDLE_DIP, MIDDLE_TIP],
  ring: [RING_MCP, RING_PIP, RING_DIP, RING_TIP],
  pinky: [PINKY_MCP, PINKY_PIP, PINKY_DIP, PINKY_TIP],
};

/** For each finger: the number of its fingertip point. */
export const FINGERTIP: Record<FingerName, number> = {
  thumb: THUMB_TIP,
  index: INDEX_TIP,
  middle: MIDDLE_TIP,
  ring: RING_TIP,
  pinky: PINKY_TIP,
};

/** The five points that outline the palm. Their average is the palm centre. */
export const PALM_POINTS: readonly number[] = [WRIST, INDEX_MCP, MIDDLE_MCP, RING_MCP, PINKY_MCP];

/**
 * Pairs of points to join with a line when drawing the hand skeleton.
 * Each pair is [from, to].
 */
export const HAND_BONES: readonly (readonly [number, number])[] = [
  // thumb
  [WRIST, THUMB_CMC],
  [THUMB_CMC, THUMB_MCP],
  [THUMB_MCP, THUMB_IP],
  [THUMB_IP, THUMB_TIP],
  // index finger
  [INDEX_MCP, INDEX_PIP],
  [INDEX_PIP, INDEX_DIP],
  [INDEX_DIP, INDEX_TIP],
  // middle finger
  [MIDDLE_MCP, MIDDLE_PIP],
  [MIDDLE_PIP, MIDDLE_DIP],
  [MIDDLE_DIP, MIDDLE_TIP],
  // ring finger
  [RING_MCP, RING_PIP],
  [RING_PIP, RING_DIP],
  [RING_DIP, RING_TIP],
  // pinky
  [PINKY_MCP, PINKY_PIP],
  [PINKY_PIP, PINKY_DIP],
  [PINKY_DIP, PINKY_TIP],
  // palm outline
  [WRIST, INDEX_MCP],
  [INDEX_MCP, MIDDLE_MCP],
  [MIDDLE_MCP, RING_MCP],
  [RING_MCP, PINKY_MCP],
  [PINKY_MCP, WRIST],
];

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//  More knowledge about the hand's anatomy belongs here, as named lists:
//    [ ] The three points of every joint angle, for range of motion:
//        [INDEX_MCP, INDEX_PIP, INDEX_DIP] is the index finger's middle joint.
//    [ ] Typical bone length ratios, to spot frames where the tracker has
//        put a point in an impossible place.
//    [ ] The points of the palm, for working out which way the palm faces.
// =============================================================================
