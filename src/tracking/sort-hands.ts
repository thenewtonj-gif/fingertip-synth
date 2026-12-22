// =============================================================================
//  tracking/sort-hands.ts  -  FILE EACH HAND UNDER "LEFT" OR "RIGHT"
// =============================================================================
//  WHAT THIS FILE DOES
//    The tracker returns a list of hands in no particular order, each with a
//    label "Left" or "Right" and a confidence score. This file turns that list
//    into our own format: { left?: RawHand, right?: RawHand }.
//
//  WHY IT IS A SEPARATE FILE
//    It is plain logic with no camera and no MediaPipe in it, so the automatic
//    tests can check it on their own.
// =============================================================================

import type { BySide, Point3, RawHand, Side } from '../types';
import { otherSide } from '../types';

/**
 * The part of the tracker's answer that we use. MediaPipe's own result object
 * has exactly these fields (plus a few more that we ignore).
 */
export type TrackerAnswer = {
  /** For each hand: 21 points in camera image coordinates. */
  landmarks: Point3[][];
  /** For each hand: the same 21 points in metres. */
  worldLandmarks: Point3[][];
  /** For each hand: a list of guesses, best first, e.g. [{ categoryName: 'Left', score: 0.97 }]. */
  handedness: { categoryName: string; score: number }[][];
};

export function sortIntoSides(answer: TrackerAnswer, swap: boolean): BySide<RawHand> {
  const found: RawHand[] = [];

  for (let i = 0; i < answer.landmarks.length; i++) {
    // The tracker's best guess for this hand: a name and a confidence score.
    const guess = answer.handedness[i]?.[0];
    let side: Side = guess?.categoryName === 'Left' ? 'left' : 'right';
    if (swap) side = otherSide(side);

    found.push({
      side,
      score: guess?.score ?? 0,
      relabeled: false,
      landmarks: answer.landmarks[i].map(copyPoint),
      worldLandmarks: (answer.worldLandmarks[i] ?? []).map(copyPoint),
    });
  }

  // A person has one left and one right hand. If the tracker calls both hands
  // the same, believe the more confident label and move the other hand over.
  if (found.length >= 2 && found[0].side === found[1].side) {
    const lessSure = found[0].score < found[1].score ? found[0] : found[1];
    lessSure.side = otherSide(lessSure.side);
    lessSure.relabeled = true;
  }

  // File the first two hands under their side.
  const hands: BySide<RawHand> = {};
  for (const hand of found.slice(0, 2)) {
    hands[hand.side] = hand;
  }
  return hands;
}

/** Keep only x, y, z (the tracker adds extra fields we do not use). */
function copyPoint(p: Point3): Point3 {
  return { x: p.x, y: p.y, z: p.z };
}
