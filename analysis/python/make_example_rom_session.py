"""
===============================================================================
 make_example_rom_session.py  -  A MADE-UP RANGE OF MOTION TEST, KNOWN ANSWERS
===============================================================================
 WHY THIS FILE EXISTS
   To check range_of_motion.py on data where the right answers are known
   before trusting it on real hands. It builds two pretend hands out of bones
   and joint angles (like a puppet), moves them through the same tasks as the
   app's guided test, and writes a recording in the normal file format,
   including the "task" events the app writes.

   The two hands differ on purpose, so the left/right comparison has
   something to find:

     RIGHT hand   a typical hand: tight fist, fully straight when open (the
                  knuckles even bend back 5 degrees), wide spread, thumb
                  reaches every fingertip
     LEFT hand    a stiff hand: the fist does not close fully, the fingers
                  do not straighten fully, less spread, and the thumb cannot
                  reach the pinky

   The true values are written into the info file under
   addOns -> simulation, and check() compares the analysis with them.

 HOW TO RUN IT
     python make_example_rom_session.py              writes ../example_rom_session/
     python make_example_rom_session.py some/folder  writes there instead

 The hands are tilted (as real hands are) and wobble slightly, and every
 coordinate gets a little random noise, so the analysis must cope with what
 a real tracker delivers.
===============================================================================
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

from load_session import HANDS
from make_example_session import CAMERA, DROPPED_FRAME_CHANCE, column_names

# ------------------------------------------------------------------------------
#  The test, as the app runs it (src/measure/rom-test.ts, ROM_PROTOCOL)
# ------------------------------------------------------------------------------

PREPARE_S = 4.0
TASKS = [("rest", 5.0), ("fist", 12.0), ("spread", 10.0), ("thumb", 12.0)]
FRAME_RATE = 30.0
WORLD_NOISE_M = 0.0006 #     random jitter on every world coordinate (0.6 mm)
SESSION_STAMP = "20260102_100000"

# ------------------------------------------------------------------------------
#  The two pretend hands. Angles in degrees.
# ------------------------------------------------------------------------------

FINGERS = ("index", "middle", "ring", "pinky")

TRUTH = {
    "right": {
        "relaxed": (15.0, 20.0, 10.0), #              knuckle, middle joint, last joint
        "fist": (85.0, 100.0, 70.0),
        "open": (-5.0, 0.0, 0.0),
        "splay_wide": {"index": 18.0, "middle": 2.0, "ring": -12.0, "pinky": -30.0},
        "thumb_abduction": (35.0, 20.0, 60.0), #      relaxed, closed, widest
        "thumb_joints": (20.0, 15.0), #               knuckle, last joint (relaxed)
        "reach": {"index": 0.08, "middle": 0.08, "ring": 0.08, "pinky": 0.08},
    },
    "left": {
        "relaxed": (20.0, 25.0, 12.0),
        "fist": (70.0, 85.0, 50.0),
        "open": (5.0, 10.0, 5.0),
        "splay_wide": {"index": 12.0, "middle": 1.0, "ring": -9.0, "pinky": -20.0},
        "thumb_abduction": (30.0, 18.0, 45.0),
        "thumb_joints": (25.0, 20.0),
        "reach": {"index": 0.10, "middle": 0.10, "ring": 0.12, "pinky": 0.45},
    },
}
SPLAY_TOGETHER = 0.15 #  fraction of the wide splay when the fingers are squeezed together
SPLAY_RELAXED = 0.5
FIST_CYCLE_S = 2.0
SPREAD_CYCLE_S = 2.0
TOUCH_EACH_S = 1.5 #     thumb task: time per fingertip

# Hand geometry of a right hand, palm facing the camera, fingers up, in metres.
# x = towards the right of the picture (the thumb side of a right hand),
# y = down, z = away from the camera. A left hand is the mirror image (x -> -x).
WRIST = np.array([0.0, 0.045, 0.0])
KNUCKLES = {"index": [0.022, -0.040, 0.0], "middle": [0.002, -0.043, 0.0], "ring": [-0.016, -0.038, 0.0], "pinky": [-0.032, -0.029, 0.0]}
BONES = {"index": (0.040, 0.024, 0.020), "middle": (0.044, 0.028, 0.021), "ring": (0.041, 0.027, 0.020), "pinky": (0.032, 0.020, 0.018)}
THUMB_CMC = np.array([0.020, 0.030, -0.008])
THUMB_BONES = (0.040, 0.032, 0.026) #   metacarpal, first bone, last bone

UP = np.array([0.0, -1.0, 0.0])
RADIAL = np.array([1.0, 0.0, 0.0]) #     towards the thumb
PALMAR = np.array([0.0, 0.0, -1.0]) #    towards the camera = the way fingers curl


def unit(v):
    return v / np.linalg.norm(v)


def rot(angle_deg, axis):
    """Rotation matrix about an axis (Rodrigues' formula)."""
    a = np.radians(angle_deg)
    k = unit(np.asarray(axis, dtype=float))
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


# ------------------------------------------------------------------------------
#  The puppet: joint angles -> 21 points
# ------------------------------------------------------------------------------

def build_hand(joints: dict, splay: dict, thumb_abduction: float, thumb_joints: tuple, thumb_target=None) -> np.ndarray:
    """
    21 world points of a RIGHT hand in the canonical pose.
    joints[f] = (knuckle, middle, last) bend; splay[f] = sideways angle
    (+ = towards the thumb); thumb_target = (fingertip name, reach, share) to
    move the thumb tip towards a fingertip.
    """
    P = np.zeros((21, 3))
    P[0] = WRIST
    for f, first in zip(FINGERS, (5, 9, 13, 17)):
        knuckle = np.array(KNUCKLES[f], dtype=float)
        s = np.radians(splay[f])
        d = np.cos(s) * UP + np.sin(s) * RADIAL # finger direction, flat on the palm
        P[first] = knuckle
        total = 0.0
        point = knuckle
        for k, (bone, bend) in enumerate(zip(BONES[f], joints[f])):
            total += np.radians(bend)
            point = point + bone * (np.cos(total) * d + np.sin(total) * PALMAR)
            P[first + 1 + k] = point

    # The thumb: its long bone swings away from the index finger's long bone
    # by `thumb_abduction`, partly sideways and partly towards the palm.
    m = unit(P[5] - P[0])
    sideways = unit(RADIAL - np.dot(RADIAL, m) * m)
    q = unit(np.cos(np.radians(40)) * sideways + np.sin(np.radians(40)) * PALMAR)
    q = unit(q - np.dot(q, m) * m)
    a = np.radians(thumb_abduction)
    t0 = np.cos(a) * m + np.sin(a) * q
    w = unit(PALMAR - 0.5 * RADIAL - np.dot(PALMAR - 0.5 * RADIAL, t0) * t0) # the thumb's bending direction
    P[1] = THUMB_CMC
    P[2] = P[1] + THUMB_BONES[0] * t0
    b1, b2 = np.radians(thumb_joints[0]), np.radians(sum(thumb_joints))
    P[3] = P[2] + THUMB_BONES[1] * (np.cos(b1) * t0 + np.sin(b1) * w)
    P[4] = P[3] + THUMB_BONES[2] * (np.cos(b2) * t0 + np.sin(b2) * w)

    if thumb_target is not None:
        finger, reach, share = thumb_target
        tip = P[{"index": 8, "middle": 12, "ring": 16, "pinky": 20}[finger]]
        palm = np.linalg.norm(P[9] - P[0])
        away = unit(P[4] - tip)
        goal = tip + reach * palm * away # stop `reach` palm lengths short of the fingertip
        P[3] += 0.5 * share * (goal - P[4])
        P[4] += share * (goal - P[4])
    return P


def smooth01(phase):
    """0 -> 1 -> 0 over one cycle, smoothly."""
    return 0.5 - 0.5 * np.cos(2 * np.pi * phase)


def pose_at(hand: str, task: str, t_in_task: float):
    """Joint angles of one hand at a moment of a task."""
    T = TRUTH[hand]
    joints = {f: T["relaxed"] for f in FINGERS}
    splay = {f: SPLAY_RELAXED * T["splay_wide"][f] for f in FINGERS}
    abduction = T["thumb_abduction"][0]
    thumb_joints = T["thumb_joints"]
    target = None

    if task == "fist":
        c = smooth01(t_in_task / FIST_CYCLE_S + 0.5) # starts open
        joints = {f: tuple(o + (k - o) * c for o, k in zip(T["open"], T["fist"])) for f in FINGERS}
        splay = {f: (0.5 * (1 - c) + 0.2 * c) * T["splay_wide"][f] for f in FINGERS}
        thumb_joints = (T["thumb_joints"][0] + 30 * c, T["thumb_joints"][1] + 40 * c)
        abduction = T["thumb_abduction"][0] - 10 * c
    elif task == "spread":
        c = smooth01(t_in_task / SPREAD_CYCLE_S)
        joints = {f: (0.0, 3.0, 2.0) for f in FINGERS}
        splay = {f: (SPLAY_TOGETHER + (1 - SPLAY_TOGETHER) * c) * T["splay_wide"][f] for f in FINGERS}
        lo, hi = T["thumb_abduction"][1], T["thumb_abduction"][2]
        abduction = lo + (hi - lo) * c
    elif task == "thumb":
        order = ["index", "middle", "ring", "pinky", "ring", "middle"]
        slot = int(t_in_task // TOUCH_EACH_S)
        finger = order[slot % len(order)]
        share = np.clip(np.sin(np.pi * (t_in_task % TOUCH_EACH_S) / TOUCH_EACH_S) * 1.6, 0, 1) # reach and hold briefly
        joints = dict(joints)
        joints[finger] = (35.0 * share + 15 * (1 - share), 35.0 * share + 20 * (1 - share), 15.0)
        abduction = 45.0
        target = (finger, T["reach"][finger], share)
    return joints, splay, abduction, thumb_joints, target


def world_points(hand: str, task: str, t_in_task: float, t: float, rng) -> np.ndarray:
    joints, splay, abduction, thumb_joints, target = pose_at(hand, task, t_in_task)
    P = build_hand(joints, splay, abduction, thumb_joints, target)
    P -= P.mean(axis=0) # world coordinates are measured from the centre of the hand
    # Real hands are tilted and wobble a little.
    R = rot(20 + 4 * np.sin(0.7 * t), [1, 0, 0]) @ rot(12 + 3 * np.sin(0.5 * t + 1), [0, 1, 0]) @ rot(8, [0, 0, 1])
    P = P @ R.T
    if hand == "left":
        P[:, 0] *= -1 # the mirror image
    return P + rng.normal(0, WORLD_NOISE_M, P.shape)


def image_points(world: np.ndarray, hand: str) -> np.ndarray:
    """A plausible picture position for the world points (the analysis does not use these)."""
    aspect = CAMERA["width"] / CAMERA["height"]
    centre = np.array([0.32 if hand == "right" else 0.68, 0.55])
    scale = 3.2 # picture heights per metre at about 50 cm
    xy = centre + scale * world[:, :2] * np.array([1 / aspect, 1.0])
    z = scale * (world[:, 2] - world[0, 2]) / aspect
    return np.column_stack([xy, z])


# ------------------------------------------------------------------------------
#  Writing the files
# ------------------------------------------------------------------------------

def timeline():
    """List of (start, end, task id, is_prepare) for the whole test."""
    t = 0.0
    steps = []
    for task, seconds in TASKS:
        steps.append((t, t + PREPARE_S, task, True))
        t += PREPARE_S
        steps.append((t, t + seconds, task, False))
        t += seconds
    return steps


def make_session(folder: Path) -> Path:
    rng = np.random.default_rng(seed=11)
    folder.mkdir(parents=True, exist_ok=True)
    base = folder / f"fingertip_{SESSION_STAMP}"
    steps = timeline()
    total = steps[-1][1]

    lines = [",".join(column_names())]
    events = []
    camera_frame = 1000
    row = 0
    first_time = None
    in_task = None
    for i in range(int(total * FRAME_RATE) + 1):
        camera_frame += 1
        if 0 < i and rng.random() < DROPPED_FRAME_CHANCE:
            continue
        time_ms = i * 1000.0 / FRAME_RATE + rng.uniform(-0.6, 0.6)
        if first_time is None:
            first_time = time_ms
        t_ms = time_ms - first_time
        t = t_ms / 1000.0
        step = next((s for s in steps if s[0] <= t < s[1]), steps[-1])
        task, prepare = step[2], step[3]

        # Task events, as the app writes them (on the first frame of the new step).
        now_task = None if prepare else task
        if now_task != in_task:
            if in_task is not None:
                events.append({"t_ms": round(t_ms, 3), "type": "task", "phase": "end", "task": in_task})
            if now_task is not None:
                events.append({"t_ms": round(t_ms, 3), "type": "task", "phase": "start", "task": now_task})
            in_task = now_task

        cells = [str(row), f"{t_ms:.3f}", f"{t_ms + rng.uniform(9, 16):.3f}", str(camera_frame)]
        for hand in HANDS:
            pose_task = "rest" if prepare else task
            world = world_points(hand, pose_task, t - step[0], t, rng)
            image = image_points(world, hand)
            image[0, 2] = 0.0
            cells += ["1", f"{rng.uniform(0.93, 0.99):.4f}", "0"]
            cells += [f"{v:.5f}" for v in image.ravel()]
            cells += [f"{v:.5f}" for v in world.ravel()]
        lines.append(",".join(cells))
        row += 1
        last_t_ms = t_ms
    if in_task is not None:
        events.append({"t_ms": round(last_t_ms, 3), "type": "task", "phase": "end", "task": in_task})

    frames_path = Path(str(base) + "_frames.csv")
    frames_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    duration = last_t_ms / 1000.0
    truth = {}
    for hand in HANDS:
        T = TRUTH[hand]
        wide = T["splay_wide"]
        truth[hand] = {
            "fistDeg": dict(zip(("mcp", "pip", "dip"), T["fist"])),
            "openDeg": dict(zip(("mcp", "pip", "dip"), T["open"])),
            "totalActiveMotionDeg": sum(T["fist"]) - sum(T["open"]),
            "widestIndexPinkySpreadDeg": wide["index"] - wide["pinky"],
            "closestIndexPinkySpreadDeg": SPLAY_TOGETHER * (wide["index"] - wide["pinky"]),
            "widestThumbAbductionDeg": T["thumb_abduction"][2],
            "thumbReach": T["reach"],
            "relaxedDeg": dict(zip(("mcp", "pip", "dip"), T["relaxed"])),
        }

    meta = {
        "format": "fingertip-synth-session",
        "formatVersion": "1.2",
        "app": {"name": "make_example_rom_session.py", "version": "1"},
        "session": {
            "id": SESSION_STAMP,
            "name": "Example player",
            "startedAt": "2026-01-02T10:00:00.000Z",
            "startedLocal": "2026-01-02T10:00:00",
            "utcOffsetMinutes": 0,
            "timeZone": "UTC",
            "durationSeconds": round(duration, 3),
            "frameCount": row,
            "meanFrameRate": round((row - 1) / duration, 3),
            "notes": "MADE-UP DATA for testing the range of motion analysis. See addOns.simulation for the true values.",
        },
        "files": {"frames": frames_path.name, "meta": base.name + "_meta.json"},
        "timing": {"unit": "milliseconds since the first recorded frame", "source": "capture", "firstFrameDelayMs": 12.0},
        "camera": {"label": "simulated camera", "width": CAMERA["width"], "height": CAMERA["height"], "frameRate": FRAME_RATE,
                   "requested": {"width": CAMERA["width"], "height": CAMERA["height"], "frameRate": FRAME_RATE}},
        "tracking": {"library": "none (simulated)", "libraryVersion": "", "model": "", "engine": "", "maxHands": 2, "swapHandedness": False},
        "coordinates": {
            "image": "x and y are fractions of the camera picture (0..1), x from its left edge, y from its top edge, NOT mirrored. z is depth relative to the wrist on the same scale as x; negative is closer to the camera.",
            "world": "wx, wy, wz are metres measured from the centre of the hand, as estimated by the tracker.",
            "hands": "left and right are the player's own left and right hands.",
        },
        "columns": {"count": len(column_names()), "pattern": "{hand}_{landmark}_{axis}, for example left_index_tip_x"},
        "instrument": {},
        "events": events,
        "addOns": {"simulation": {"truth": truth, "worldNoiseMetres": WORLD_NOISE_M}},
        "measurement": {
            "protocol": {
                "id": "hand-range-of-motion",
                "version": "1.0",
                "prepareSeconds": PREPARE_S,
                "tasks": [{"id": task, "seconds": seconds} for task, seconds in TASKS],
            },
            "angles": {"source": "world landmarks", "convention": "degrees; 0 = straight, positive = bent towards the palm, negative = bent backwards"},
            "result": {"completed": True, "live": {}},
        },
        "browser": "none (simulated)",
    }
    Path(str(base) + "_meta.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    return base


# ------------------------------------------------------------------------------
#  Read it back and compare with the truth
# ------------------------------------------------------------------------------

def check(base: Path) -> bool:
    from load_session import load_session
    from range_of_motion import analyse

    session = load_session(base)
    results = analyse(session)
    truth = session.meta["addOns"]["simulation"]["truth"]
    good = True

    def compare(label, made, found, tolerance):
        nonlocal good
        ok = abs(made - found) <= tolerance
        good &= ok
        print(f"  {label:<38} made {made:7.1f}   found {found:7.1f}   {'ok' if ok else 'MISMATCH'}")

    for hand in HANDS:
        r = results[hand]
        T = truth[hand]
        print(f"{hand.capitalize()} hand")
        for joint in ("mcp", "pip", "dip"):
            found_fist = np.mean([r["fist"][f"{f}_{joint}"]["most"] for f in FINGERS])
            found_open = np.mean([r["fist"][f"{f}_{joint}"]["least"] for f in FINGERS])
            compare(f"fist, {joint} bend (average of fingers)", T["fistDeg"][joint], found_fist, 4)
            compare(f"open, {joint} bend (average of fingers)", T["openDeg"][joint], found_open, 4)
        compare("total active motion (average)", T["totalActiveMotionDeg"], np.mean([r["fist"][f"{f}_total"]["arc"] for f in FINGERS]), 8)
        compare("widest index-pinky spread", T["widestIndexPinkySpreadDeg"], r["spread"]["spread_index_pinky"]["most"], 4)
        compare("closest index-pinky spread", T["closestIndexPinkySpreadDeg"], r["spread"]["spread_index_pinky"]["least"], 4)
        compare("widest thumb abduction", T["widestThumbAbductionDeg"], r["spread"]["thumb_abduction"]["most"], 4)
        for f in FINGERS:
            compare(f"thumb reach to {f} (palm lengths x100)", 100 * T["thumbReach"][f], 100 * r["thumb"][f"reach_{f}"]["closest"], 4)
        compare("relaxed middle-finger pip bend", T["relaxedDeg"]["pip"], r["rest"]["middle_pip"]["typical"], 4)
    print("RESULT: " + ("the analysis recovers the made-up values." if good else "MISMATCH. Something is wrong in the writer or the analysis."))
    return good


FIXTURE_ROWS = [30, 300, 450, 480, 1000, 1400] # rest, rest, fist closed, fist open, spread, thumb


def write_fixture(base: Path, path: Path) -> None:
    """
    Save 12 hands of the made-up test with the angles this toolkit computes
    for them, for the app's test (tests/hand-angles.test.ts) to compare
    against. Run after changing the angle math:
        python make_example_rom_session.py --fixture
    """
    from load_session import load_session
    from hand_angles import angles_from_world, world_array

    session = load_session(base)
    frames = []
    for row in FIXTURE_ROWS:
        for hand in HANDS:
            world = world_array(session, hand)[row]
            angles = angles_from_world(world, hand)
            frames.append({"row": row, "hand": hand, "world": world.tolist(),
                           "python": {name: float(values[0]) for name, values in angles.items()}})
    fixture = {"source": "analysis/example_rom_session (made by make_example_rom_session.py)", "frames": frames}
    path.write_text(json.dumps(fixture, indent=1) + "\n", encoding="utf-8")
    print(f"Wrote {path}")


if __name__ == "__main__":
    arguments = [a for a in sys.argv[1:] if a != "--fixture"]
    target = Path(arguments[0]) if arguments else Path(__file__).resolve().parent.parent / "example_rom_session"
    written = make_session(target)
    if "--fixture" in sys.argv:
        write_fixture(written, Path(__file__).resolve().parents[2] / "tests" / "helpers" / "hand-angles-fixture.json")
    print(f"Wrote {written}_frames.csv and {written.name}_meta.json\n")
    sys.exit(0 if check(written) else 1)
