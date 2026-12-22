// =============================================================================
//  tests/helpers/fake-hand.ts  -  MADE-UP HANDS FOR THE TESTS
// =============================================================================
//  WHAT THIS FILE DOES
//    The tests cannot use a camera, so this file DRAWS a hand out of numbers:
//    21 points in the same order the tracker uses. You say what pose you want
//    ("index finger up, the rest curled, at this position") and get the points.
//
//    It is a stick-figure hand, not an anatomical one. It is exact where the
//    tests need it to be exact: a straight finger is perfectly straight, a
//    curled finger folds back toward the palm, and a pinch puts the thumb tip
//    on a fingertip.
//
//  HOW THE HAND IS DRAWN
//    Everything is first laid out in "hand units", where 1 unit is the
//    distance from the wrist to the middle knuckle, the wrist is at (0, 0) and
//    the fingers point UP (toward negative y, because screen y grows downward).
//    Then the whole drawing is rotated, scaled and moved to its place on screen.
// =============================================================================

import { FeatureExtractor } from '../../src/features/features';
import { SETTINGS } from '../../src/settings/settings';
import { FINGER_JOINTS, INDEX_MCP, THUMB_CMC, THUMB_IP, THUMB_MCP, THUMB_TIP } from '../../src/tracking/hand-model';
import type { BySide, FingerName, HandFeatures, PinchFinger, PlayHand, Point3, RawHand, Side } from '../../src/types';

/** The aspect ratio (width / height) the tests pretend the camera has. */
export const TEST_ASPECT = 16 / 9;

type FlatPoint = { x: number; y: number };

/** What you can ask for when drawing a hand. Everything is optional. */
export type FakeHandOptions = {
  /** Where the wrist is on screen, as fractions 0..1. */
  wristX?: number;
  wristY?: number;
  /** Hand size (wrist to middle knuckle) in screen heights. About 0.2 is typical. */
  size?: number;
  /** How curled each finger is: 0 = straight, 1 = fully curled. Missing fingers are straight. */
  curl?: Partial<Record<PinchFinger, number>>;
  /** Is the thumb sticking out (true, the default) or tucked against the palm (false)? */
  thumbOut?: boolean;
  /** Put the thumb tip on this finger's tip. */
  pinch?: PinchFinger;
  /** How far apart the pinching tips are, in hand units. 0 = touching. */
  pinchGap?: number;
  /** How wide the fingers fan out: 0 = together, 1 = relaxed (the default), 2 = fanned wide. */
  fan?: number;
  /** Lean of the whole hand in degrees: positive leans right, negative leans left. */
  tiltDegrees?: number;
  /**
   * Point the (stuck out) thumb this many degrees away from "up along the
   * fingers": 0 = up, 90 = straight out sideways, 180 = down to the wrist.
   * Leave out for the usual stuck-out thumb (about 56 degrees).
   */
  thumbAngleDegrees?: number;
};

// ----- The hand's proportions, in hand units ----------------------------------

/** Where each finger's knuckle sits. */
const KNUCKLES: Record<PinchFinger, FlatPoint> = {
  index: { x: -0.22, y: -0.97 },
  middle: { x: 0, y: -1.0 },
  ring: { x: 0.21, y: -0.95 },
  pinky: { x: 0.4, y: -0.84 },
};

/** The lengths of each finger's three bones. */
const BONES: Record<PinchFinger, [number, number, number]> = {
  index: [0.42, 0.25, 0.2],
  middle: [0.47, 0.28, 0.21],
  ring: [0.43, 0.26, 0.21],
  pinky: [0.33, 0.19, 0.18],
};

/** How far each finger leans away from straight up in a relaxed hand, in degrees. */
const FAN_DEGREES: Record<PinchFinger, number> = { index: -8, middle: 0, ring: 7, pinky: 15 };

/** The thumb's base, and where its tip is when sticking out or tucked in. */
const THUMB_BASE: FlatPoint = { x: -0.25, y: -0.2 };
const THUMB_TIP_OUT: FlatPoint = { x: -1.0, y: -0.7 };
const THUMB_TIP_IN: FlatPoint = { x: -0.05, y: -0.75 };

/** A point one `length` away from `from`, in the direction `degrees` (0 = up, 90 = right). */
function step(from: FlatPoint, degrees: number, length: number): FlatPoint {
  const radians = (degrees * Math.PI) / 180;
  return { x: from.x + Math.sin(radians) * length, y: from.y - Math.cos(radians) * length };
}

/**
 * Draw a hand and return its 21 points in SCREEN coordinates (fractions 0..1),
 * the same kind of points the signal module hands to the features module.
 */
export function fakeLandmarks(options: FakeHandOptions = {}): Point3[] {
  const {
    wristX = 0.5,
    wristY = 0.8,
    size = 0.2,
    curl = {},
    thumbOut = true,
    pinch,
    pinchGap = 0,
    fan = 1,
    tiltDegrees = 0,
    thumbAngleDegrees,
  } = options;

  // ----- 1. lay the hand out in hand units ------------------------------------
  const points: FlatPoint[] = new Array(21).fill(null).map(() => ({ x: 0, y: 0 })); // point 0 = the wrist

  for (const finger of ['index', 'middle', 'ring', 'pinky'] as PinchFinger[]) {
    const [knuckle, middleJoint, lastJoint, tip] = FINGER_JOINTS[finger];
    const amount = curl[finger] ?? 0;
    const lean = FAN_DEGREES[finger] * fan;
    // Each bone turns a further 85 degrees per unit of curl, so a fully curled
    // finger folds back on itself like a hook.
    points[knuckle] = KNUCKLES[finger];
    points[middleJoint] = step(points[knuckle], lean + amount * 85, BONES[finger][0]);
    points[lastJoint] = step(points[middleJoint], lean + amount * 170, BONES[finger][1]);
    points[tip] = step(points[lastJoint], lean + amount * 255, BONES[finger][2]);
  }

  // The thumb: base, then evenly spaced joints toward wherever the tip is.
  let thumbTip = thumbOut ? THUMB_TIP_OUT : THUMB_TIP_IN;
  if (thumbOut && thumbAngleDegrees !== undefined) {
    // The thumb's side of this drawing is toward negative x (where the index is).
    const radians = (thumbAngleDegrees * Math.PI) / 180;
    thumbTip = { x: THUMB_BASE.x - Math.sin(radians) * 0.9, y: THUMB_BASE.y - Math.cos(radians) * 0.9 };
  }
  if (pinch) {
    const target = points[FINGER_JOINTS[pinch][3]];
    thumbTip = { x: target.x - pinchGap, y: target.y };
  }
  points[THUMB_CMC] = THUMB_BASE;
  points[THUMB_MCP] = between(THUMB_BASE, thumbTip, 1 / 3);
  points[THUMB_IP] = between(THUMB_BASE, thumbTip, 2 / 3);
  points[THUMB_TIP] = thumbTip;

  // ----- 2. rotate, scale and move onto the screen ------------------------------
  const tilt = (tiltDegrees * Math.PI) / 180;
  return points.map((p) => {
    // Rotate around the wrist (which is at 0, 0).
    const rotatedX = p.x * Math.cos(tilt) - p.y * Math.sin(tilt);
    const rotatedY = p.x * Math.sin(tilt) + p.y * Math.cos(tilt);
    return {
      // Screen x runs 0..1 over the WIDTH, so a distance in screen heights is
      // divided by the aspect ratio.
      x: wristX + (rotatedX * size) / TEST_ASPECT,
      y: wristY + rotatedY * size,
      z: 0,
    };
  });
}

function between(a: FlatPoint, b: FlatPoint, fraction: number): FlatPoint {
  return { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction };
}

/** A hand in the smoothed stream's format. */
export function fakePlayHand(side: Side, options: FakeHandOptions = {}): PlayHand {
  return { side, landmarks: fakeLandmarks(options) };
}

/** A hand in the raw stream's format (as if the tracker had reported it). */
export function fakeRawHand(side: Side, options: FakeHandOptions = {}): RawHand {
  const landmarks = fakeLandmarks(options);
  return {
    side,
    score: 0.95,
    relabeled: false,
    landmarks,
    // Pretend world points: the same shape in metres around the index knuckle.
    worldLandmarks: landmarks.map((p) => ({
      x: (p.x - landmarks[INDEX_MCP].x) * 0.4,
      y: (p.y - landmarks[INDEX_MCP].y) * 0.4,
      z: 0,
    })),
  };
}

// ----- Ready-made poses --------------------------------------------------------

const ALL_CURLED = { index: 1, middle: 1, ring: 1, pinky: 1 };

/** All five fingers out. */
export function openHand(options: FakeHandOptions = {}): FakeHandOptions {
  return { ...options };
}

/** Everything curled, thumb tucked in. */
export function fist(options: FakeHandOptions = {}): FakeHandOptions {
  return { ...options, curl: ALL_CURLED, thumbOut: false };
}

/** Only the named fingers are up; the others are curled and the thumb is tucked in. */
export function fingersUp(up: FingerName[], options: FakeHandOptions = {}): FakeHandOptions {
  const curl: Record<PinchFinger, number> = { ...ALL_CURLED };
  for (const finger of up) {
    if (finger !== 'thumb') curl[finger] = 0;
  }
  return { ...options, curl, thumbOut: up.includes('thumb') };
}

/** The thumb touches the named finger; the other fingers stay open. */
export function pinching(finger: PinchFinger, options: FakeHandOptions = {}): FakeHandOptions {
  return { ...options, pinch: finger, curl: { [finger]: 0.3 } };
}

// ----- Measuring made-up hands -------------------------------------------------

/**
 * Run made-up hands through the real features module and return the result.
 * (A fresh extractor each time, so there is no memory of earlier frames.)
 */
export function measure(hands: BySide<FakeHandOptions>): BySide<HandFeatures> {
  const extractor = new FeatureExtractor(SETTINGS.features);
  const playHands: BySide<PlayHand> = {};
  if (hands.left) playHands.left = fakePlayHand('left', hands.left);
  if (hands.right) playHands.right = fakePlayHand('right', hands.right);
  return extractor.update(playHands, 0, TEST_ASPECT);
}

/** Measure one made-up hand. */
export function measureOne(options: FakeHandOptions, side: Side = 'right'): HandFeatures {
  const result = measure({ [side]: options })[side];
  if (!result) throw new Error('The features module returned nothing for the fake hand.');
  return result;
}

/**
 * A made-up hand moved so that the centre of its PALM (as the features module
 * measures it) sits at (x, y). Used for the checks where the palm picks the
 * row or the chord.
 */
export function handWithPalmAt(side: Side, x: number, y: number, options: FakeHandOptions = {}): PlayHand {
  const draft = fakePlayHand(side, { ...options, wristX: 0.5, wristY: 0.6 });
  const palm = new FeatureExtractor(SETTINGS.features).update({ [side]: draft }, 0, TEST_ASPECT)[side];
  if (!palm) throw new Error('The features module returned nothing for the fake hand.');
  const dx = x - palm.x;
  const dy = y - palm.y;
  return { side, landmarks: draft.landmarks.map((p) => ({ x: p.x + dx, y: p.y + dy, z: p.z })) };
}
