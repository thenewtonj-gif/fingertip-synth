"""
===============================================================================
 make_example_session.py  -  WRITE A MADE-UP RECORDING WITH KNOWN ANSWERS
===============================================================================
 WHY THIS FILE EXISTS
   Before trusting an analysis on real hands, try it on data where you already
   know the right answer. This script writes a recording, in exactly the format
   of docs/DATA_FORMAT.md, in which:

     - the RIGHT index fingertip shakes 5.0 times a second, 0.004 of the
       picture height to either side (a pretend tremor)
     - the LEFT thumb and index finger tap together 2.0 times a second
     - the left hand is only in view from second 2 to second 10, and drops out
       for 0.4 seconds at second 6, as real tracking sometimes does
     - a few frames are missing and the timing is slightly uneven, as with a
       real camera

   If an analysis reports 5.0 Hz and 2.0 taps per second from this file, it is
   doing its sums right. The truth is also written into the info file, under
   addOns -> simulation.

 HOW TO RUN IT
     python make_example_session.py                 writes ../example_session/
     python make_example_session.py some/folder     writes there instead

   It then reads the files back with load_session.py and prints what it finds.

 The hand shapes are two real poses measured by the tracker (open hands, backs
 toward the camera). Only their movement is made up.
===============================================================================
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

from load_session import HANDS, LANDMARKS, load_session
from quick_look import movement_spectrum, strongest_rhythm

# ------------------------------------------------------------------------------
#  The made-up session, in numbers. Change these to make other test cases.
# ------------------------------------------------------------------------------

DURATION_S = 12.0
FRAME_RATE = 30.0
TREMOR_HZ = 5.0 #            right index fingertip shake
TREMOR_SIZE = 0.004 #        in picture heights, to either side
TAP_HZ = 2.0 #               left thumb-to-index taps per second
LEFT_VISIBLE = (2.0, 10.0) # seconds
LEFT_DROPOUT = (6.0, 6.4) #  seconds
TRACKER_NOISE = 0.0004 #     random jitter added to every coordinate
DROPPED_FRAME_CHANCE = 0.01
CAMERA = {"width": 1280, "height": 720}
SESSION_STAMP = "20260101_120000"

# Two real open-hand poses from the tracker: 21 points, each x, y, z (image coordinates).
BASE_IMAGE = {
    "left": [[0.7118, 0.7614, 0.0], [0.7613, 0.7343, -0.0132], [0.7958, 0.6787, -0.023], [0.8197, 0.6162, -0.0305], [0.8419, 0.571, -0.0382], [0.767, 0.5863, -0.0297], [0.7854, 0.4908, -0.0421], [0.7922, 0.4313, -0.0485], [0.796, 0.3833, -0.053], [0.7364, 0.5727, -0.0294], [0.744, 0.4651, -0.0435], [0.7467, 0.3959, -0.0517], [0.7468, 0.3428, -0.0574], [0.709, 0.5759, -0.0288], [0.705, 0.4804, -0.0417], [0.7031, 0.4177, -0.0503], [0.7015, 0.369, -0.0558], [0.6873, 0.5898, -0.0285], [0.6778, 0.5175, -0.0416], [0.6712, 0.4709, -0.0489], [0.6663, 0.4291, -0.0528]],
    "right": [[0.287, 0.758, 0.0], [0.2379, 0.7372, -0.0152], [0.2026, 0.6789, -0.0252], [0.1799, 0.6149, -0.0321], [0.1577, 0.5719, -0.0393], [0.2315, 0.5913, -0.0339], [0.2157, 0.4899, -0.0485], [0.2072, 0.4302, -0.0556], [0.2024, 0.3817, -0.0596], [0.2616, 0.5808, -0.0339], [0.2554, 0.4699, -0.0466], [0.2519, 0.3997, -0.0534], [0.2507, 0.3474, -0.0583], [0.2888, 0.5841, -0.0342], [0.2921, 0.4848, -0.0479], [0.294, 0.4195, -0.0566], [0.2963, 0.3702, -0.0619], [0.3125, 0.5952, -0.0348], [0.3223, 0.5176, -0.048], [0.3286, 0.4711, -0.0544], [0.3339, 0.4309, -0.0577]],
}
# The same two poses in metres from the centre of the hand (world coordinates).
BASE_WORLD = {
    "left": [[-0.0109, 0.064, 0.0416], [0.015, 0.0441, 0.029], [0.0316, 0.0275, 0.0245], [0.0459, 0.0094, 0.0096], [0.0562, -0.0061, -0.0004], [0.0139, -0.0002, -0.0014], [0.0223, -0.0171, -0.0054], [0.0285, -0.0359, 0.0026], [0.0309, -0.0568, 0.0136], [0.0004, -0.002, -0.002], [0.0037, -0.0276, -0.0024], [0.0017, -0.0505, 0.0021], [0.0036, -0.0765, 0.0162], [-0.0088, -0.0011, 0.0001], [-0.014, -0.0197, 0.0003], [-0.0191, -0.0434, 0.0045], [-0.0193, -0.0666, 0.0136], [-0.019, 0.0062, 0.0106], [-0.0271, -0.0095, 0.0103], [-0.0326, -0.0282, 0.0148], [-0.0345, -0.044, 0.0139]],
    "right": [[0.0094, 0.0495, 0.0328], [-0.0113, 0.0309, 0.0256], [-0.0215, 0.0165, 0.0245], [-0.033, 0.0049, 0.0212], [-0.0517, -0.0048, 0.0135], [-0.0096, -0.0006, -0.0003], [-0.0146, -0.0121, -0.0026], [-0.0246, -0.0305, 0.0025], [-0.0307, -0.0491, 0.0108], [-0.0023, -0.0006, -0.0001], [-0.0009, -0.0149, -0.0029], [-0.0059, -0.0412, -0.002], [-0.0109, -0.0664, 0.0106], [0.0072, 0.0002, 0.0007], [0.0104, -0.009, 0.0013], [0.0152, -0.0365, 0.0026], [0.0138, -0.0596, 0.0116], [0.0089, 0.0067, 0.0079], [0.0191, -0.0015, 0.0097], [0.0304, -0.0199, 0.0113], [0.0312, -0.0371, 0.0122]],
}

THUMB = [1, 2, 3, 4] #  positions of the thumb's points in the list of 21 (base to tip)
INDEX = [5, 6, 7, 8] #  the index finger's points (knuckle to tip)


# ------------------------------------------------------------------------------
#  The column names, built exactly as docs/DATA_FORMAT.md describes them
# ------------------------------------------------------------------------------

def column_names() -> list:
    columns = ["frame", "t_ms", "t_arrival_ms", "camera_frame"]
    for hand in HANDS:
        columns += [f"{hand}_present", f"{hand}_score", f"{hand}_relabeled"]
        columns += [f"{hand}_{landmark}_{axis}" for landmark in LANDMARKS for axis in ("x", "y", "z")]
        columns += [f"{hand}_{landmark}_{axis}" for landmark in LANDMARKS for axis in ("wx", "wy", "wz")]
    return columns


# ------------------------------------------------------------------------------
#  The pretend hands
# ------------------------------------------------------------------------------

def right_hand_at(t: float) -> np.ndarray:
    """The right hand at time t: drifting slowly, index finger shaking."""
    points = np.array(BASE_IMAGE["right"], dtype=float)
    aspect = CAMERA["width"] / CAMERA["height"]

    # The whole hand wanders in a slow circle (once every five seconds).
    points[:, 0] += 0.02 * np.sin(2 * np.pi * 0.2 * t)
    points[:, 1] += 0.02 * np.cos(2 * np.pi * 0.2 * t)

    # The index finger shakes sideways: most at the tip, less toward the knuckle.
    shake = TREMOR_SIZE * np.sin(2 * np.pi * TREMOR_HZ * t)
    for point, share in zip(INDEX, (0.0, 0.35, 0.7, 1.0)):
        points[point, 0] += share * shake / aspect # picture heights -> fraction of the width
    return points


def left_hand_at(t: float) -> np.ndarray:
    """The left hand at time t: thumb and index finger tapping together."""
    points = np.array(BASE_IMAGE["left"], dtype=float)

    # 0 = fingers apart, 1 = tips touching. A smooth open-close-open cycle.
    closed = 0.5 - 0.5 * np.cos(2 * np.pi * TAP_HZ * t)
    meeting_point = (points[THUMB[-1]] + points[INDEX[-1]]) / 2

    # Each finger bends toward the meeting point: the tip all the way, the
    # joints nearer the palm less.
    for finger in (THUMB, INDEX):
        for point, share in zip(finger, (0.0, 0.3, 0.65, 1.0)):
            points[point] += share * closed * (meeting_point - points[point])
    return points


# ------------------------------------------------------------------------------
#  Writing the two files
# ------------------------------------------------------------------------------

def make_session(folder: Path) -> Path:
    random = np.random.default_rng(seed=7) # a fixed seed: the same file every time
    folder.mkdir(parents=True, exist_ok=True)
    base = folder / f"fingertip_{SESSION_STAMP}"

    lines = [",".join(column_names())]
    camera_frame = 500
    first_time = None
    first_arrival = None
    row_number = 0

    for i in range(int(DURATION_S * FRAME_RATE) + 1):
        camera_frame += 1
        if 0 < i and random.random() < DROPPED_FRAME_CHANCE:
            continue # the app missed this camera picture

        # When the picture was taken (slightly uneven) and when it arrived.
        time_ms = i * 1000.0 / FRAME_RATE + random.uniform(-0.6, 0.6)
        arrival_ms = time_ms + random.uniform(9, 16)
        if first_time is None:
            first_time, first_arrival = time_ms, arrival_ms
        t = time_ms / 1000.0

        cells = [str(row_number), f"{time_ms - first_time:.3f}", f"{arrival_ms - first_arrival:.3f}", str(camera_frame)]

        for hand in HANDS:
            if hand == "left":
                visible = LEFT_VISIBLE[0] <= t <= LEFT_VISIBLE[1] and not (LEFT_DROPOUT[0] <= t < LEFT_DROPOUT[1])
                image = left_hand_at(t)
            else:
                visible = True
                image = right_hand_at(t)

            if not visible:
                cells += ["0"] + [""] * 128 # present = 0, everything else empty
                continue

            image = image + random.normal(0, TRACKER_NOISE, image.shape)
            image[0, 2] = 0.0 # the wrist's z is the reference: always exactly 0
            world = np.array(BASE_WORLD[hand]) + random.normal(0, TRACKER_NOISE / 4, (21, 3))

            cells += ["1", f"{random.uniform(0.93, 0.99):.4f}", "0"]
            cells += [f"{value:.5f}" for value in image.ravel()]
            cells += [f"{value:.5f}" for value in world.ravel()]

        lines.append(",".join(cells))
        row_number += 1
        last_time = time_ms

    frames_path = Path(str(base) + "_frames.csv")
    frames_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    duration = (last_time - first_time) / 1000.0
    meta = {
        "format": "fingertip-synth-session",
        "formatVersion": "1.2",
        "app": {"name": "make_example_session.py", "version": "1"},
        "session": {
            "id": SESSION_STAMP,
            "name": "Example player",
            "startedAt": "2026-01-01T12:00:00.000Z",
            "startedLocal": "2026-01-01T12:00:00",
            "utcOffsetMinutes": 0,
            "timeZone": "UTC",
            "durationSeconds": round(duration, 3),
            "frameCount": row_number,
            "meanFrameRate": round((row_number - 1) / duration, 3),
            "notes": "MADE-UP DATA for testing analysis code. See addOns.simulation for the true values.",
        },
        "files": {"frames": frames_path.name, "meta": base.name + "_meta.json"},
        "timing": {"unit": "milliseconds since the first recorded frame", "source": "capture", "firstFrameDelayMs": round(first_arrival - first_time, 3)},
        "camera": {"label": "simulated camera", "width": CAMERA["width"], "height": CAMERA["height"], "frameRate": FRAME_RATE,
                   "requested": {"width": CAMERA["width"], "height": CAMERA["height"], "frameRate": FRAME_RATE}},
        "tracking": {"library": "none (simulated)", "libraryVersion": "", "model": "", "engine": "", "maxHands": 2, "swapHandedness": False},
        "coordinates": {
            "image": "x and y are fractions of the camera picture (0..1), x from its left edge, y from its top edge, NOT mirrored. z is depth relative to the wrist on the same scale as x; negative is closer to the camera.",
            "world": "wx, wy, wz are metres measured from the centre of the hand, as estimated by the tracker.",
            "hands": "left and right are the player's own left and right hands.",
        },
        "columns": {
            "count": len(column_names()),
            "timing": ["frame", "t_ms", "t_arrival_ms", "camera_frame"],
            "perHandStatus": ["present", "score", "relabeled"],
            "landmarks": list(LANDMARKS),
            "imageAxes": ["x", "y", "z"],
            "worldAxes": ["wx", "wy", "wz"],
            "pattern": "{hand}_{landmark}_{axis}, for example left_index_tip_x",
        },
        "instrument": {},
        "events": [
            {"t_ms": 2000.0, "type": "marker", "label": "left hand enters"},
            {"t_ms": 10000.0, "type": "marker", "label": "left hand leaves"},
        ],
        "addOns": {
            "simulation": {
                "rightIndexTremorHz": TREMOR_HZ,
                "rightIndexTremorSizePictureHeights": TREMOR_SIZE,
                "leftTapsPerSecond": TAP_HZ,
                "leftVisibleSeconds": list(LEFT_VISIBLE),
                "leftDropoutSeconds": list(LEFT_DROPOUT),
                "trackerNoise": TRACKER_NOISE,
            }
        },
        "browser": "none (simulated)",
    }
    Path(str(base) + "_meta.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    return base


# ------------------------------------------------------------------------------
#  Read it back and compare with the truth
# ------------------------------------------------------------------------------

def count_taps(session, hand: str) -> tuple:
    """Count thumb-to-index taps of one hand. Returns (taps, taps per second)."""
    thumb = session.position(hand, "thumb_tip")
    index = session.position(hand, "index_tip")
    wrist = session.position(hand, "wrist")
    knuckle = session.position(hand, "middle_mcp")
    hand_size = np.hypot(*(knuckle - wrist).T) #          wrist to middle knuckle, our ruler
    gap = np.hypot(*(thumb - index).T) / hand_size #      distance between the tips, in hand sizes

    # A tap = the gap falls below 0.25 hand sizes after having been above 0.45.
    times = []
    touching = False
    for t, g in zip(session.t, gap):
        if np.isnan(g):
            continue # hand not in view
        if not touching and g < 0.25:
            touching = True
            times.append(t)
        elif touching and g > 0.45:
            touching = False
    if len(times) < 2:
        return len(times), float("nan")
    # The typical time from one tap to the next. Using the MEDIAN (the middle
    # value) means one missed tap during a dropout does not spoil the answer.
    return len(times), 1.0 / np.median(np.diff(times))


def check(base: Path) -> bool:
    session = load_session(base)
    print(session.describe())
    print()

    frequencies, amplitudes = movement_spectrum(session, "right", "index_tip", rate_hz=FRAME_RATE)
    found_hz, found_size = strongest_rhythm(frequencies, amplitudes)
    taps, tap_rate = count_taps(session, "left")

    print(f"Right index shake:   made {TREMOR_HZ:.2f} Hz, size {TREMOR_SIZE:.4f}   found {found_hz:.2f} Hz, size {found_size:.4f}")
    print(f"Left taps:           made {TAP_HZ:.2f} per second            found {tap_rate:.2f} per second ({taps} taps)")

    good = abs(found_hz - TREMOR_HZ) < 0.15 and abs(found_size - TREMOR_SIZE) < 0.3 * TREMOR_SIZE and abs(tap_rate - TAP_HZ) < 0.1
    print("RESULT: " + ("the analysis recovers the made-up values." if good else "MISMATCH. Something is wrong in the writer, the loader or the analysis."))
    return good


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "example_session"
    written = make_session(target)
    print(f"Wrote {written}_frames.csv and {written.name}_meta.json\n")
    sys.exit(0 if check(written) else 1)
