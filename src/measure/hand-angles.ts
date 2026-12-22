// =============================================================================
//  measure/hand-angles.ts  -  JOINT ANGLES, FINGER SPREAD AND THUMB REACH
// =============================================================================
//  WHAT THIS FILE DOES
//    Turns one hand's 21 WORLD landmarks (metres, 3D) into the numbers a hand
//    therapist measures with a goniometer:
//
//      flexion   how far each finger joint is bent, in degrees
//                0 = straight, positive = bent towards the palm,
//                negative = bent backwards (hyperextension)
//      spread    the angle between neighbouring fingers, seen on the palm
//      thumb     how far the thumb swings away from the index finger, and how
//                close the thumb tip gets to each fingertip
//
//  WHY WORLD LANDMARKS
//    The image landmarks are flat: a finger bending towards the camera looks
//    shorter, not bent. The world landmarks are the tracker's 3D estimate of
//    the hand's shape, so angles can be measured whichever way the hand faces.
//    They are estimates from one camera, so expect errors of a few degrees
//    (more when a finger hides behind another).
//
//  THE SAME MATH IN PYTHON AND MATLAB
//    analysis/python/hand_angles.py and analysis/matlab/hand_angles.m do the
//    same calculation on recorded files. tests/hand-angles.test.ts checks that
//    this file and the Python file agree on the practice recording.
//
//  THE IDEA, IN PICTURES
//    1. The palm is a flat plate through the wrist, the index knuckle and the
//       pinky knuckle. Its "palm side" direction (the way fingers curl) comes
//       from the order of those points, which is mirrored between a left and
//       a right hand. That is why the functions need to know which hand it is.
//    2. Knuckle (MCP) bend = how far the first finger bone tips out of the
//       palm plate towards the palm side.
//    3. Middle (PIP) and last (DIP) joint bend = the angle between two
//       neighbouring finger bones.
//    4. Spread = the angle between two fingers' first bones, after flattening
//       them onto the palm plate.
// =============================================================================

import type { Point3, Side } from '../types';

// ----- Small 3D vector helpers ------------------------------------------------

type V = Point3;
const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: V, b: V): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V, b: V): V => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const length = (a: V): number => Math.hypot(a.x, a.y, a.z);
const scale = (a: V, k: number): V => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const unit = (a: V): V => scale(a, 1 / (length(a) || 1));
const DEG = 180 / Math.PI;

/** Angle between two directions, 0..180 degrees. */
function angleBetween(a: V, b: V): number {
  return Math.atan2(length(cross(a, b)), dot(a, b)) * DEG;
}

/** Remove the part of `a` that points along the unit direction `n` (flatten onto a plane). */
function flatten(a: V, n: V): V {
  return sub(a, scale(n, dot(a, n)));
}

// ----- Names ---------------------------------------------------------------------

/** The four long fingers, which have three joints each. */
export type LongFinger = 'index' | 'middle' | 'ring' | 'pinky';
export const LONG_FINGERS: readonly LongFinger[] = ['index', 'middle', 'ring', 'pinky'];

/** Landmark numbers of each long finger: knuckle (MCP), middle joint (PIP), last joint (DIP), tip. */
const FINGER_POINTS: Record<LongFinger, [number, number, number, number]> = {
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
};
const WRIST = 0;
const THUMB_CMC = 1;
const THUMB_MCP = 2;
const THUMB_IP = 3;
const THUMB_TIP = 4;

/** Pairs of neighbouring fingers whose spread is measured. */
export const SPREAD_PAIRS = ['indexMiddle', 'middleRing', 'ringPinky', 'indexPinky'] as const;
export type SpreadPair = (typeof SPREAD_PAIRS)[number];
const PAIR_FINGERS: Record<SpreadPair, [LongFinger, LongFinger]> = {
  indexMiddle: ['index', 'middle'],
  middleRing: ['middle', 'ring'],
  ringPinky: ['ring', 'pinky'],
  indexPinky: ['index', 'pinky'],
};

// ----- The result ------------------------------------------------------------------

/** Everything measured on one hand in one frame. Angles in degrees. */
export type HandAngles = {
  /** Bend of each long finger's three joints. 0 = straight, + = towards the palm. */
  flexion: Record<LongFinger, { mcp: number; pip: number; dip: number }>;
  /** Bend of the thumb's two outer joints. Always 0 or more (direction not judged). */
  thumbFlexion: { mcp: number; ip: number };
  /** Angle between neighbouring fingers, flattened onto the palm. */
  spread: Record<SpreadPair, number>;
  /** Angle between the thumb's long bone and the index finger's long bone. */
  thumbAbduction: number;
  /**
   * Distance from the thumb tip to each fingertip, in palm lengths
   * (wrist to middle knuckle). About 0.2 or less means "touching".
   */
  thumbReach: Record<LongFinger, number>;
  /** Wrist to middle knuckle, in millimetres (the tracker's estimate). */
  palmLengthMm: number;
};

/**
 * The palm's "palm side" direction: the way the fingers curl.
 * For a right hand it is (index knuckle - pinky knuckle) x (middle knuckle - wrist);
 * a left hand is the mirror image, so the sign flips.
 */
export function palmSide(world: Point3[], side: Side): Point3 {
  const across = sub(world[5], world[17]); //  pinky knuckle -> index knuckle
  const along = sub(world[9], world[WRIST]); // wrist -> middle knuckle
  const n = unit(cross(across, along));
  return side === 'right' ? n : scale(n, -1);
}

/** Measure one hand. `world` is the 21 world landmarks of that hand. */
export function measureHandAngles(world: Point3[], side: Side): HandAngles {
  const palmar = palmSide(world, side);
  const wrist = world[WRIST];

  const flexion = {} as HandAngles['flexion'];
  const firstBone = {} as Record<LongFinger, V>; // knuckle -> middle joint, flattened onto the palm
  const reach = {} as HandAngles['thumbReach'];
  const palmLength = length(sub(world[9], wrist));

  for (const finger of LONG_FINGERS) {
    const [mcp, pip, dip, tip] = FINGER_POINTS[finger].map((i) => world[i]);
    const metacarpal = sub(mcp, wrist); // the hand bone, wrist -> knuckle
    const proximal = sub(pip, mcp); //     first finger bone
    const middle = sub(dip, pip);
    const distal = sub(tip, dip);

    // The axis this finger bends around: across the finger, in the palm plate.
    const axis = unit(cross(flatten(metacarpal, palmar), palmar));
    const signedBend = (a: V, b: V): number => {
      const size = angleBetween(a, b);
      return dot(cross(a, b), axis) < 0 ? -size : size;
    };

    flexion[finger] = {
      // Knuckle: how far the first bone tips out of the palm plate (towards the palm = +).
      mcp: Math.asin(Math.max(-1, Math.min(1, dot(unit(proximal), palmar)))) * DEG,
      pip: signedBend(proximal, middle),
      dip: signedBend(middle, distal),
    };
    firstBone[finger] = flatten(proximal, palmar);
    reach[finger] = length(sub(world[THUMB_TIP], tip)) / (palmLength || 1);
  }

  const spread = {} as HandAngles['spread'];
  for (const pair of SPREAD_PAIRS) {
    const [a, b] = PAIR_FINGERS[pair];
    spread[pair] = angleBetween(firstBone[a], firstBone[b]);
  }

  const thumbMetacarpal = sub(world[THUMB_MCP], world[THUMB_CMC]);
  const thumbProximal = sub(world[THUMB_IP], world[THUMB_MCP]);
  const thumbDistal = sub(world[THUMB_TIP], world[THUMB_IP]);

  return {
    flexion,
    thumbFlexion: { mcp: angleBetween(thumbMetacarpal, thumbProximal), ip: angleBetween(thumbProximal, thumbDistal) },
    spread,
    thumbAbduction: angleBetween(thumbMetacarpal, sub(world[5], wrist)),
    thumbReach: reach,
    palmLengthMm: palmLength * 1000,
  };
}

/**
 * Total active motion of one finger's three joints added up, the way hand
 * clinics score a finger: 0 for a straight finger, about 260 for a tight fist.
 */
export function fingerTotalFlexion(angles: HandAngles, finger: LongFinger): number {
  const f = angles.flexion[finger];
  return f.mcp + f.pip + f.dip;
}

/**
 * How the thumb's last joint is bent, WITH its direction (v0.8):
 *   positive  curled in, the thumb is "concave" (tip bent toward the palm)
 *   0         straight
 *   negative  bent back, the thumb is "convex" (a hitchhiker's thumb)
 * Degrees. The size is the angle between the thumb's last two bones; the
 * direction is judged by whether the tip turns toward the palm and the
 * fingers (curled) or away from them (bent back). The thumb bends in its own
 * slanted plane, so this is an approximation: good for playing, check it
 * with "Show numbers" before measuring with it.
 *
 * @param world  the 21 world landmarks of one hand
 * @param side   which hand it is
 */
export function thumbCurve(world: Point3[], side: Side): number {
  const palmar = palmSide(world, side);
  const towardFingers = unit(sub(world[17], world[5])); // index knuckle -> pinky knuckle
  const inward = unit({ x: palmar.x + towardFingers.x, y: palmar.y + towardFingers.y, z: palmar.z + towardFingers.z });
  const proximal = sub(world[THUMB_IP], world[THUMB_MCP]);
  const distal = sub(world[THUMB_TIP], world[THUMB_IP]);
  const size = angleBetween(proximal, distal);
  // Does the last bone point more "inward" than the bone before it?
  const turn = dot(unit(distal), inward) - dot(unit(proximal), inward);
  return turn < 0 ? -size : size;
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Wrist bend and forearm roll (need the forearm, which the hand tracker
//        does not see; a pose tracker could add it).
//    [ ] Thumb opposition on the Kapandji 0-10 scale (thumb tip to named
//        spots on the fingers and palm).
//    [ ] A per-person correction measured once with a real goniometer.
// =============================================================================
