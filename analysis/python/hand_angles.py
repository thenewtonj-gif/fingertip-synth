"""
===============================================================================
 hand_angles.py  -  JOINT ANGLES, FINGER SPREAD AND THUMB REACH
===============================================================================
 WHAT THIS FILE DOES
   Turns the 21 WORLD landmarks of a hand (metres, 3D) into the numbers a hand
   therapist measures with a goniometer, for every frame at once:

       angles = hand_angles(session, "right")

       angles["index_mcp"]        index knuckle bend, degrees, one value per frame
       angles["index_pip"]        index middle joint
       angles["index_dip"]        index last joint
       angles["thumb_mcp"]        thumb knuckle   (never negative, see below)
       angles["thumb_ip"]         thumb's last joint
       angles["spread_index_middle"], ... ["spread_index_pinky"]
       angles["thumb_abduction"]  thumb swung away from the index finger
       angles["reach_index"] ...  thumb tip to fingertip, in palm lengths
       angles["palm_length_mm"]   wrist to middle knuckle

   0 degrees = straight. Positive = bent towards the palm. Negative = bent
   backwards (hyperextension). Frames where the hand was not seen are NaN.

 THE SAME MATH AS THE APP
   This is a line-by-line twin of src/measure/hand-angles.ts (the live numbers
   in the app) and analysis/matlab/hand_angles.m. If you change the math in
   one, change it in all three. tests/hand-angles.test.ts checks that the app
   and this file agree on the practice recording.

 HOW IT WORKS (in words)
   1. The palm is a flat plate through the wrist, the index knuckle and the
      pinky knuckle. The "palm side" direction (where fingers curl to) is the
      cross product of two lines on that plate. A left hand is the mirror
      image of a right hand, so for the left hand the direction is flipped.
   2. Knuckle (MCP) bend = how far the first finger bone tips out of the
      palm plate towards the palm side.
   3. Middle (PIP) and last (DIP) joint bend = the angle between two
      neighbouring finger bones, with a sign: + when it curls palm-wards.
   4. Spread = the angle between two fingers' first bones, after flattening
      both onto the palm plate.
   5. The thumb moves in its own odd directions, so for its joints only the
      size of the bend is given, not its direction.

 HOW GOOD ARE THE NUMBERS
   They come from one ordinary camera and a tracker that fits a typical hand
   to the picture. Expect errors of several degrees, more when fingers hide
   each other. They are best for COMPARING: left with right, today with last
   week. A real goniometer is the reference.
===============================================================================
"""

from __future__ import annotations

import numpy as np

from load_session import Session

#: The four long fingers and their landmark names (knuckle, middle joint, last joint, tip).
LONG_FINGERS = ("index", "middle", "ring", "pinky")

#: Pairs of fingers whose spread is measured.
SPREAD_PAIRS = (("index", "middle"), ("middle", "ring"), ("ring", "pinky"), ("index", "pinky"))

#: All the measures this file produces, in a fixed order (handy for tables).
ANGLE_NAMES = (
    [f"{f}_{j}" for f in LONG_FINGERS for j in ("mcp", "pip", "dip")]
    + ["thumb_mcp", "thumb_ip"]
    + [f"spread_{a}_{b}" for a, b in SPREAD_PAIRS]
    + ["thumb_abduction"]
)
REACH_NAMES = [f"reach_{f}" for f in LONG_FINGERS]


# ------------------------------------------------------------------------------
#  Vector helpers that work on many frames at once (arrays of shape frames x 3)
# ------------------------------------------------------------------------------

def _dot(a, b):
    return np.sum(a * b, axis=-1)


def _length(a):
    return np.sqrt(_dot(a, a))


def _unit(a):
    size = _length(a)[..., None]
    with np.errstate(invalid="ignore", divide="ignore"):
        return a / np.where(size == 0, 1.0, size)


def _angle_between(a, b):
    """Angle between two directions, 0..180 degrees."""
    return np.degrees(np.arctan2(_length(np.cross(a, b)), _dot(a, b)))


def _flatten(a, n):
    """Remove the part of `a` that points along the unit direction `n`."""
    return a - _dot(a, n)[..., None] * n


# ------------------------------------------------------------------------------
#  The calculation on raw arrays (no session needed)
# ------------------------------------------------------------------------------

def angles_from_world(world: np.ndarray, hand: str) -> dict:
    """
    `world` is an array of shape (frames, 21, 3): the world landmarks in file
    order. `hand` is "left" or "right". Returns a dictionary of arrays, one
    value per frame (see the top of this file for the names).
    """
    world = np.asarray(world, dtype=float)
    if world.ndim == 2:
        world = world[None]
    P = {i: world[:, i, :] for i in range(21)}
    wrist = P[0]

    # The palm side direction (step 1).
    palmar = _unit(np.cross(P[5] - P[17], P[9] - wrist))
    if hand == "left":
        palmar = -palmar

    points = {"index": (5, 6, 7, 8), "middle": (9, 10, 11, 12), "ring": (13, 14, 15, 16), "pinky": (17, 18, 19, 20)}
    palm_length = _length(P[9] - wrist)
    out = {}
    first_bone = {}

    for finger in LONG_FINGERS:
        mcp, pip, dip, tip = (P[i] for i in points[finger])
        metacarpal = mcp - wrist
        proximal = pip - mcp
        middle = dip - pip
        distal = tip - dip

        # The axis this finger bends around: across the finger, in the palm plate.
        axis = _unit(np.cross(_flatten(metacarpal, palmar), palmar))

        def signed_bend(a, b):
            size = _angle_between(a, b)
            return np.where(_dot(np.cross(a, b), axis) < 0, -size, size)

        out[f"{finger}_mcp"] = np.degrees(np.arcsin(np.clip(_dot(_unit(proximal), palmar), -1, 1)))
        out[f"{finger}_pip"] = signed_bend(proximal, middle)
        out[f"{finger}_dip"] = signed_bend(middle, distal)
        first_bone[finger] = _flatten(proximal, palmar)
        with np.errstate(invalid="ignore", divide="ignore"):
            out[f"reach_{finger}"] = _length(P[4] - tip) / palm_length

    out["thumb_mcp"] = _angle_between(P[2] - P[1], P[3] - P[2])
    out["thumb_ip"] = _angle_between(P[3] - P[2], P[4] - P[3])
    for a, b in SPREAD_PAIRS:
        out[f"spread_{a}_{b}"] = _angle_between(first_bone[a], first_bone[b])
    out["thumb_abduction"] = _angle_between(P[2] - P[1], P[5] - wrist)
    out["palm_length_mm"] = palm_length * 1000.0

    # Total bend of each finger (knuckle + middle + last joint), as hand clinics add it up.
    for finger in LONG_FINGERS:
        out[f"{finger}_total"] = out[f"{finger}_mcp"] + out[f"{finger}_pip"] + out[f"{finger}_dip"]
    return out


# ------------------------------------------------------------------------------
#  The calculation on a recording
# ------------------------------------------------------------------------------

def world_array(session: Session, hand: str) -> np.ndarray:
    """The world landmarks of one hand as an array of shape (frames, 21, 3)."""
    from load_session import LANDMARKS

    return np.stack([session.landmark_world(hand, name) for name in LANDMARKS], axis=1)


def hand_angles(session: Session, hand: str) -> dict:
    """All angles of one hand, for every frame of a recording (NaN where the hand was not seen)."""
    return angles_from_world(world_array(session, hand), hand)
