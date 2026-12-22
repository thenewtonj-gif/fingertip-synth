// =============================================================================
//  features/signals.ts  -  NAMES FOR EVERY GESTURE NUMBER
// =============================================================================
//  WHAT THIS FILE DOES
//    Gives every number in the gesture vocabulary a short text name, such as
//
//        'control.y'              height of the control hand's palm
//        'play.index.speed'       speed of the playing hand's index fingertip
//        'left.pinch.ring'        how close the left ring finger is to the thumb
//
//    Mapping presets are written with these names. That is what makes a
//    mapping a SETTINGS file instead of code: "connect 'control.y' to
//    'dynamics'" is just two names.
//
//  HOW A NAME IS BUILT
//      <hand> . <measurement>                e.g.  control.openness
//      <hand> . <finger> . <measurement>     e.g.  play.index.x
//      <hand> . pinch . <finger>             e.g.  control.pinch.index
//
//    <hand> is one of:
//      left, right     the player's actual left or right hand
//      play, control   roles: the playing hand, and the other hand.
//                      Which hand plays is a setting, so a preset written with
//                      roles works for left-handed players too.
//
//  THE FULL LIST
//    Hand measurements:    present, x, y, speed, size, openness, spread, tilt,
//                          thumbAngle (degrees, new in v0.3)
//    Finger measurements:  x, y, z, speed, accel, extension
//    Fingers:              thumb, index, middle, ring, pinky
//    Pinches:              pinch.index, pinch.middle, pinch.ring, pinch.pinky
//    What each one means is described in types.ts (HandFeatures, FingerFeatures).
// =============================================================================

import type { BySide, FingerName, HandFeatures, PinchFinger, Side } from '../types';
import { FINGER_NAMES, PINCH_FINGERS, otherSide } from '../types';

/** A hand named either by side or by role. */
export type HandRef = Side | 'play' | 'control';

/** Measurements of a whole hand. */
export type HandSignal = 'present' | 'x' | 'y' | 'speed' | 'size' | 'openness' | 'spread' | 'tilt' | 'thumbAngle';
export const HAND_SIGNALS: readonly HandSignal[] = ['present', 'x', 'y', 'speed', 'size', 'openness', 'spread', 'tilt', 'thumbAngle'];

/** Measurements of one finger. */
export type FingerSignal = 'x' | 'y' | 'z' | 'speed' | 'accel' | 'extension';
export const FINGER_SIGNALS: readonly FingerSignal[] = ['x', 'y', 'z', 'speed', 'accel', 'extension'];

/**
 * Every valid signal name. TypeScript builds the full list from the pieces, so
 * a typo such as 'control.opennes' is underlined in red in your editor.
 */
export type SignalName =
  | `${HandRef}.${HandSignal}`
  | `${HandRef}.${FingerName}.${FingerSignal}`
  | `${HandRef}.pinch.${PinchFinger}`;

/** Turn 'play' / 'control' into an actual side. 'left' and 'right' pass through. */
export function resolveHand(ref: HandRef, playingHand: Side): Side {
  if (ref === 'play') return playingHand;
  if (ref === 'control') return otherSide(playingHand);
  return ref;
}

/**
 * Look up one gesture number by name.
 *
 * Returns `undefined` when the hand it refers to is not in view, so the caller
 * can decide what to do then. ('<hand>.present' always answers: 1 or 0.)
 */
export function readSignal(name: SignalName, features: BySide<HandFeatures>, playingHand: Side): number | undefined {
  // 'control.pinch.index' -> ['control', 'pinch', 'index']
  const parts = name.split('.');
  const hand = features[resolveHand(parts[0] as HandRef, playingHand)];

  if (parts[1] === 'present') return hand ? 1 : 0;
  if (!hand) return undefined;

  // Two parts: a whole-hand measurement, e.g. 'control.openness'.
  if (parts.length === 2) {
    return hand[parts[1] as Exclude<HandSignal, 'present'>];
  }

  // Three parts starting with 'pinch': e.g. 'control.pinch.index'.
  if (parts[1] === 'pinch') {
    return hand.pinch[parts[2] as PinchFinger];
  }

  // Three parts: a finger measurement, e.g. 'play.index.speed'.
  return hand.fingers[parts[1] as FingerName]?.[parts[2] as FingerSignal];
}

/**
 * Every signal name that exists for one hand reference. Used by the "Show
 * numbers" panel, and handy later for a mapping editor or for streaming all
 * features to another program.
 */
export function listSignals(hand: HandRef): SignalName[] {
  const names: SignalName[] = [];
  for (const signal of HAND_SIGNALS) names.push(`${hand}.${signal}`);
  for (const finger of FINGER_NAMES) {
    for (const signal of FINGER_SIGNALS) names.push(`${hand}.${finger}.${signal}`);
  }
  for (const finger of PINCH_FINGERS) names.push(`${hand}.pinch.${finger}`);
  return names;
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//  A new gesture number gets a name here in three small steps:
//    1. measure it in features/features.ts and add it to HandFeatures or
//       FingerFeatures in types.ts,
//    2. add its name to HandSignal / HAND_SIGNALS or FingerSignal /
//       FINGER_SIGNALS above,
//    3. use the name in a mapping preset.
//  Kinds of name that do not exist yet:
//    [ ] Fingertip gaps:   'play.gap.index.middle'  (the tipGaps numbers)
//    [ ] Two-hand numbers: 'hands.distance', 'hands.angle'
//    [ ] Joint angles:     'control.index.bend'
// =============================================================================
