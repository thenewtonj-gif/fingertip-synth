// =============================================================================
//  features/features.ts  -  MODULE 4: FEATURES
// =============================================================================
//  WHAT THIS MODULE DOES
//    Turns 21 dots per hand into numbers that MEAN something: how fast each
//    fingertip moves, how straight each finger is, how close each finger is to
//    the thumb, how open the hand is, how it is tilted, how near it is.
//    Together these numbers are the project's "gesture vocabulary". Everything
//    after this module (mappings, note modes, add-ons) speaks only this
//    vocabulary and never looks at raw dots.
//
//  TAKES   BySide<PlayHand> (the smoothed stream), seconds since the last frame,
//          and the picture's aspect ratio
//  GIVES   BySide<HandFeatures>
//
//  THIS MODULE MEASURES, IT DOES NOT DECIDE
//    It reports "the index finger is 0.83 straight". Whether 0.83 counts as
//    "raised" is decided later, by the note mode and the mapping, using
//    thresholds you can tune. Keeping measuring and deciding apart is what
//    lets you re-map gestures without touching this file.
//
//  WHY DISTANCES ARE MEASURED IN THE FLAT PICTURE
//    The tracker's x and y are solid. Its z (depth) is an estimate and shakes.
//    So finger shapes are measured in the flat picture, and depth is offered
//    separately (each finger's z, and the hand's apparent size).
//
//  GOOD THINGS TO TWEAK  (in settings/settings.ts under "features")
//    Turn on "Show numbers" in the app, hold a pose, and read the live values.
//    Then move the matching "...At" setting to where your own hand lands.
// =============================================================================

import type { BySide, FingerFeatures, FingerName, HandFeatures, PinchFinger, PlayHand, Side } from '../types';
import { FINGER_NAMES, PINCH_FINGERS, SIDES } from '../types';
import { FINGER_JOINTS, FINGERTIP, INDEX_MCP, MIDDLE_MCP, PALM_POINTS, PINKY_MCP, THUMB_MCP, THUMB_TIP, WRIST } from '../tracking/hand-model';
import type { Flat } from './geometry';
import { average, clamp, distance, mix, remap } from './geometry';

// -----------------------------------------------------------------------------
//  Settings this module understands
// -----------------------------------------------------------------------------
//  "Straightness" of a finger = (distance from knuckle to tip) divided by
//  (length of the finger measured along its joints). A straight finger gives
//  1.0; a finger curled into the palm gives roughly 0.3 to 0.6.
// -----------------------------------------------------------------------------

export type FeatureSettings = {
  /** Straightness at (or below) which a finger counts as fully curled: extension 0. */
  fingerCurledAt: number;
  /** Straightness at (or above) which a finger counts as fully straight: extension 1. */
  fingerStraightAt: number;

  /** Thumb tip to index knuckle, in hand sizes, when the thumb is tucked in: extension 0. */
  thumbInAt: number;
  /** The same distance when the thumb sticks out: extension 1. */
  thumbOutAt: number;

  /** Thumb tip to fingertip, in hand sizes, where a pinch begins to register: pinch 0. */
  pinchFarAt: number;
  /** The same distance when the two tips touch: pinch 1. */
  pinchTouchAt: number;
  /** How many of the OTHER fingers must be open for a pinch to count (keeps fists from pinching). */
  pinchNeedsOpenFingers: number;

  /** Average gap between neighbouring fingertips, in hand sizes, with fingers together: spread 0. */
  spreadClosedAt: number;
  /** The same gap with fingers fanned wide: spread 1. */
  spreadOpenAt: number;

  /** Smoothing of speeds: 0 = none, 0.9 = heavy. Speeds are jumpier than positions. */
  motionSmoothing: number;
  /** If two frames are further apart than this many seconds, speeds restart from zero. */
  maxGapSeconds: number;
};

// -----------------------------------------------------------------------------
//  What the module remembers about a hand from the previous frame
//  (needed because speed = how far something moved SINCE LAST TIME)
// -----------------------------------------------------------------------------

type FingerMemory = { tip: Flat; vx: number; vy: number; accel: number; extension: number; extensionRate: number };
type HandMemory = {
  palm: Flat;
  vx: number;
  vy: number;
  fingers: Record<FingerName, FingerMemory>;
  /** Which fingertip was nearest to the thumb tip (see STEP 5). */
  nearestToThumb: PinchFinger;
};

/**
 * When two fingertips are almost equally near the thumb, the one that was
 * nearest on the previous frame stays "nearest" until the other is closer by
 * this much (in hand sizes). Stops the answer from flickering between them.
 */
const NEAREST_FINGER_STICKINESS = 0.05;

// -----------------------------------------------------------------------------
//  FeatureExtractor
// -----------------------------------------------------------------------------

export class FeatureExtractor {
  private settings: FeatureSettings;
  private memory: BySide<HandMemory> = {};

  constructor(settings: FeatureSettings) {
    this.settings = settings;
  }

  /**
   * Measure both hands for one frame.
   * @param hands   the smoothed hands
   * @param dt      seconds since the previous frame
   * @param aspect  picture width divided by height (e.g. 1.78)
   */
  update(hands: BySide<PlayHand>, dt: number, aspect: number): BySide<HandFeatures> {
    const features: BySide<HandFeatures> = {};

    for (const side of SIDES) {
      const hand = hands[side];
      if (!hand) {
        delete this.memory[side]; // hand left the picture: forget its past
        continue;
      }
      features[side] = this.measureHand(side, hand, dt, aspect);
    }

    return features;
  }

  // ---------------------------------------------------------------------------
  //  measureHand: all the measurements for ONE hand
  // ---------------------------------------------------------------------------
  private measureHand(side: Side, hand: PlayHand, dt: number, aspect: number): HandFeatures {
    const s = this.settings;
    const before = this.memory[side]; // undefined the first time we see this hand

    // Can we compute speeds this frame? Only if we saw the hand last frame and
    // a sensible amount of time has passed.
    const canMeasureMotion = before !== undefined && dt > 0 && dt <= s.maxGapSeconds;

    // ----- STEP 1: honest distances ------------------------------------------
    // Screen x and y both run 0..1, but the picture is wider than it is tall,
    // so 0.1 sideways is a longer distance than 0.1 up. Multiplying x by the
    // aspect ratio puts both directions in the same unit: "screen heights".
    const flat: Flat[] = hand.landmarks.map((p) => ({ x: p.x * aspect, y: p.y }));

    // ----- STEP 2: hand size (our ruler) -------------------------------------
    // Wrist to middle knuckle. Dividing other distances by this makes them
    // independent of how close the hand is to the camera.
    const size = Math.max(distance(flat[WRIST], flat[MIDDLE_MCP]), 0.000001);

    // ----- STEP 3: how straight is each finger? ------------------------------
    const extension = {} as Record<FingerName, number>;

    for (const name of PINCH_FINGERS) {
      // (PINCH_FINGERS is simply "the four fingers that are not the thumb")
      const [knuckle, middleJoint, lastJoint, tip] = FINGER_JOINTS[name];
      const alongTheFinger =
        distance(flat[knuckle], flat[middleJoint]) + distance(flat[middleJoint], flat[lastJoint]) + distance(flat[lastJoint], flat[tip]);
      const straightness = distance(flat[knuckle], flat[tip]) / Math.max(alongTheFinger, 0.000001);
      extension[name] = remap(straightness, s.fingerCurledAt, s.fingerStraightAt);
    }

    // The thumb barely curls, so straightness tells little. What changes is how
    // far its tip sits from the index knuckle: close when tucked in, far when out.
    extension.thumb = remap(distance(flat[THUMB_TIP], flat[INDEX_MCP]) / size, s.thumbInAt, s.thumbOutAt);

    // ----- STEP 4: position and motion of each fingertip ---------------------
    const fingers = {} as Record<FingerName, FingerFeatures>;
    const fingerMemory = {} as Record<FingerName, FingerMemory>;

    for (const name of FINGER_NAMES) {
      const tipIndex = FINGERTIP[name];
      const tip = flat[tipIndex];

      let vx = 0;
      let vy = 0;
      let accel = 0;
      let extensionRate = 0;

      if (canMeasureMotion) {
        const old = before.fingers[name];
        // Velocity = distance moved / time taken. Then smoothed a little.
        vx = mix(old.vx, (tip.x - old.tip.x) / dt, s.motionSmoothing);
        vy = mix(old.vy, (tip.y - old.tip.y) / dt, s.motionSmoothing);
        // Acceleration = change of velocity / time taken.
        accel = mix(old.accel, Math.hypot(vx - old.vx, vy - old.vy) / dt, s.motionSmoothing);
        // How fast the finger is opening or curling.
        extensionRate = mix(old.extensionRate, (extension[name] - old.extension) / dt, s.motionSmoothing);
      }

      fingers[name] = {
        x: hand.landmarks[tipIndex].x,
        y: hand.landmarks[tipIndex].y,
        z: hand.landmarks[tipIndex].z,
        vx,
        vy,
        speed: Math.hypot(vx, vy),
        accel,
        extension: extension[name],
        extensionRate,
      };
      fingerMemory[name] = { tip, vx, vy, accel, extension: extension[name], extensionRate };
    }

    // ----- STEP 5: pinch (thumb tip against a fingertip) ----------------------
    // A thumb pinches ONE finger at a time, so first find the fingertip that is
    // nearest to the thumb tip. Only that finger can get a pinch value; the
    // other three stay at 0. (Neighbouring fingertips are often close enough
    // to the thumb to look like a second pinch otherwise.)
    const pinch: Record<PinchFinger, number> = { index: 0, middle: 0, ring: 0, pinky: 0 };

    let nearest: PinchFinger = 'index';
    let nearestGap = Infinity; //    its true distance from the thumb tip, in hand sizes
    let nearestScore = Infinity; //  the same, minus a small head start for last frame's winner
    for (const name of PINCH_FINGERS) {
      const gap = distance(flat[THUMB_TIP], flat[FINGERTIP[name]]) / size;
      const score = name === before?.nearestToThumb ? gap - NEAREST_FINGER_STICKINESS : gap;
      if (score < nearestScore) {
        nearest = name;
        nearestGap = gap;
        nearestScore = score;
      }
    }

    // In a fist the thumb also rests near the fingertips. To tell a pinch from
    // a fist, a pinch only counts while enough OTHER fingers are open.
    const otherFingersOpen = PINCH_FINGERS.filter((other) => other !== nearest && extension[other] > 0.5).length;
    if (otherFingersOpen >= s.pinchNeedsOpenFingers) {
      // How close are the two tips? 0 = far apart, 1 = touching.
      pinch[nearest] = remap(nearestGap, s.pinchFarAt, s.pinchTouchAt);
    }

    // ----- STEP 6: whole-hand shape ------------------------------------------
    // Openness: average straightness of the four fingers. Fist = 0, flat hand = 1.
    const openness = (extension.index + extension.middle + extension.ring + extension.pinky) / 4;

    // Spread: average gap between neighbouring fingertips.
    const neighbourGap =
      (distance(flat[FINGERTIP.index], flat[FINGERTIP.middle]) +
        distance(flat[FINGERTIP.middle], flat[FINGERTIP.ring]) +
        distance(flat[FINGERTIP.ring], flat[FINGERTIP.pinky])) /
      3 /
      size;
    const spread = remap(neighbourGap, s.spreadClosedAt, s.spreadOpenAt);

    // Tilt: the direction from the wrist to the middle knuckle, as an angle.
    // 0 = pointing straight up, +1 = pointing right, -1 = pointing left.
    const palmDirectionX = flat[MIDDLE_MCP].x - flat[WRIST].x;
    const palmDirectionY = flat[MIDDLE_MCP].y - flat[WRIST].y;
    const angle = Math.atan2(palmDirectionX, -palmDirectionY); // radians; minus because y grows downward
    const tilt = clamp(angle / (Math.PI / 2), -1, 1);

    // Thumb angle: which way the thumb points, measured against the hand's
    // own directions so it stays the same wherever the hand is:
    //   "up"      wrist -> middle knuckle (the way the fingers point)
    //   "outward" pinky knuckle -> index knuckle (toward the thumb's side),
    //             with any "up" part removed so the two are at right angles
    // 0 degrees = thumb points up with the fingers, 90 = straight out sideways.
    // Because "outward" is found from the hand itself, this works the same
    // for left and right hands and for a mirrored picture.
    const upLength = Math.max(Math.hypot(palmDirectionX, palmDirectionY), 0.000001);
    const upX = palmDirectionX / upLength;
    const upY = palmDirectionY / upLength;
    const acrossX = flat[INDEX_MCP].x - flat[PINKY_MCP].x;
    const acrossY = flat[INDEX_MCP].y - flat[PINKY_MCP].y;
    const acrossUp = acrossX * upX + acrossY * upY; // the part of "across" that points up
    const outX = acrossX - acrossUp * upX;
    const outY = acrossY - acrossUp * upY;
    const outLength = Math.max(Math.hypot(outX, outY), 0.000001);
    const thumbX = flat[THUMB_TIP].x - flat[THUMB_MCP].x;
    const thumbY = flat[THUMB_TIP].y - flat[THUMB_MCP].y;
    const thumbOutward = (thumbX * outX + thumbY * outY) / outLength;
    const thumbUpward = thumbX * upX + thumbY * upY;
    const thumbAngle = (Math.atan2(thumbOutward, thumbUpward) * 180) / Math.PI;

    // ----- STEP 7: palm position and motion ----------------------------------
    const palm = average(PALM_POINTS.map((i) => flat[i]));
    let palmVx = 0;
    let palmVy = 0;
    if (canMeasureMotion) {
      palmVx = mix(before.vx, (palm.x - before.palm.x) / dt, s.motionSmoothing);
      palmVy = mix(before.vy, (palm.y - before.palm.y) / dt, s.motionSmoothing);
    }

    // ----- STEP 8: distance between every pair of fingertips -----------------
    const tipGaps = FINGER_NAMES.map((a) => FINGER_NAMES.map((b) => distance(flat[FINGERTIP[a]], flat[FINGERTIP[b]]) / size));

    // Remember this frame for next time.
    this.memory[side] = { palm, vx: palmVx, vy: palmVy, fingers: fingerMemory, nearestToThumb: nearest };

    return {
      side,
      x: palm.x / aspect, // back to the 0..1 screen scale
      y: palm.y,
      vx: palmVx,
      vy: palmVy,
      speed: Math.hypot(palmVx, palmVy),
      size,
      openness,
      spread,
      tilt,
      thumbAngle,
      fingers,
      pinch,
      tipGaps,
    };
  }
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//  New measurements belong here, as new fields of HandFeatures (types.ts).
//    [ ] Jerk (change of acceleration), a standard smoothness measure.
//    [ ] Joint angles in degrees for every finger joint (range of motion).
//    [ ] Shape measures from the tracker's metric "world" points, which do not
//        depend on how the hand is turned toward the camera.
//    [ ] Two-hand features: distance between the hands, all 45 fingertip pairs.
//    [ ] Tap detection: a fingertip that reverses direction quickly.
//    [ ] Named gestures (thumbs up, victory, point) for mode switches.
//    [ ] Per-player calibration: measure your own open hand and fist once and
//        set the "...At" settings automatically.
// =============================================================================
