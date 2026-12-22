"""
===============================================================================
 make_example_history.py  -  A MADE-UP PATIENT, TO SEE AND CHECK history.py
===============================================================================
 WHY
   A history needs weeks of tests. This script makes six weekly visits of a
   pretend patient whose true numbers are known, runs history.py on them and
   compares. It also mixes in what goes wrong in real life: a second patient,
   a test that was stopped early, the same file twice, a test done twice on
   one day, and a first visit from before the patient had an ID.

 HOW TO RUN IT
     npm run history example
     python make_example_history.py
     python make_example_history.py --keep FOLDER    keep the made-up recordings in this (new) folder

   The made-up recordings go to a temporary folder and are deleted again. The
   resulting reports are kept in analysis/example_history/.

 THE PRETEND PATIENT "P001" (visits a week apart)
   left hand   recovers: finger motion 160 -> 235 degrees, tapping 2.4 -> 3.9 per second
   right hand  stays about the same, but on the last visit its tremor doubles
===============================================================================
"""

from __future__ import annotations

import shutil
import sys
import tempfile
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np

import history
from load_session import HANDS
from make_example_rom_session import FINGERS
from make_example_tests import SCALE, hand_image, hand_world, tap_gap_wave, task_events, write_session

OUT = Path(__file__).resolve().parent.parent / "example_history"
FIRST_VISIT = datetime(2026, 1, 5, 10, 0)

#: The truth, visit by visit.
MOTION = {"left": [160, 178, 195, 212, 224, 235], "right": [250, 254, 248, 252, 249, 253]} #  degrees, fist minus open
TAPS = {"left": [2.4, 2.7, 3.0, 3.4, 3.7, 3.9], "right": [4.5, 4.4, 4.6, 4.5, 4.4, 4.5]} #     per second
TREMOR_MM = {"left": [0.0] * 6, "right": [1.0, 1.1, 0.95, 1.05, 1.0, 2.1]} #                    RMS, mm
VISITS = len(MOTION["left"])


def tapping_visit(visit: int):
    steps = [("tap-right", 1.0, 13.0), ("tap-left", 14.0, 26.0)]
    times = {side: np.arange(start + 0.2, end + 0.5, 1 / TAPS[side][visit]) for side, (_, start, end) in zip(("right", "left"), steps)}

    def frame(t, rng):
        out = {}
        for side in HANDS:
            world = hand_world(side, gap=tap_gap_wave(t, times[side], np.full(len(times[side]), 0.7)), t=t)
            out[side] = (world, hand_image(world, side))
        return out

    return 26.1, frame, task_events(steps)


def motion_visit(visit: int):
    steps = [("fist", 1.0, 9.0), ("spread", 10.0, 14.0)]

    def frame(t, rng):
        out = {}
        closing = 0.5 - 0.5 * np.cos(2 * np.pi * (t - 1.0) / 2.0) if 1.0 <= t < 9.0 else 0.0
        # Stay a while in the fist and in the open hand, as people do.
        closing = float(np.clip(1.6 * closing - 0.3, 0, 1))
        for side in HANDS:
            total = MOTION[side][visit]
            joints = {f: (0.33 * total * closing, 0.40 * total * closing, 0.27 * total * closing) for f in FINGERS}
            world = hand_world(side, joints=joints, tilt=False, t=t)
            out[side] = (world, hand_image(world, side))
        return out

    return 14.1, frame, task_events(steps)


def tremor_visit(visit: int):
    def frame(t, rng):
        out = {}
        for side in HANDS:
            world = hand_world(side, tilt=False, t=t)
            shake = TREMOR_MM[side][visit] * np.sqrt(2) * SCALE / 1000 * np.sin(2 * np.pi * 5.0 * t)
            slow = 0.03 * np.sin(2 * np.pi * 0.3 * t)
            out[side] = (world, hand_image(world, side, np.array([0.8 * shake + slow, 0.6 * shake])))
        return out

    return 20.0, frame, []


KINDS = {"tapping": tapping_visit, "rom": motion_visit, "tremor": tremor_visit}


def make_recording(folder: Path, kind: str, visit: int, start: datetime, patient: str, name: str, completed: bool = True) -> Path:
    seconds, frame, events = KINDS[kind](visit)
    measurement = {"test": kind, "protocol": {"id": f"example-{kind}", "version": "1.0"}, "result": {"completed": completed}}
    session = {"patientId": patient, "name": name, "startedAt": f"{start.isoformat()}.000Z", "startedLocal": start.isoformat()}
    return write_session(f"{patient or name}_{kind}_{start:%Y%m%d_%H%M%S}", seconds, frame, events, measurement, {},
                         seed=100 + visit, folder=folder, session=session)


def make_recordings(folder: Path) -> None:
    for visit in range(VISITS):
        day = FIRST_VISIT + timedelta(weeks=visit)
        for k, kind in enumerate(KINDS):
            # The first visit was before there were IDs: only a name.
            make_recording(folder, kind, visit, day + timedelta(minutes=5 * k), "" if visit == 0 else "P001", "Example Patient")
    last = FIRST_VISIT + timedelta(weeks=VISITS - 1)
    make_recording(folder, "tapping", VISITS - 1, last + timedelta(hours=1), "p001 ", "Example Patient") #  twice on one day
    make_recording(folder, "tapping", 0, last + timedelta(hours=2), "P001", "Example Patient", completed=False) # stopped early
    make_recording(folder, "tapping", 0, last + timedelta(hours=3), "P002", "Somebody Else") #              another patient
    copy = folder / "copies" #                                                                              the same file twice
    copy.mkdir()
    for path in folder.glob("fingertip_P001_tremor_*"):
        shutil.copy(path, copy)


def check(folder: Path, out: Path) -> bool:
    """Run history.py and compare with the truth."""
    ok = True

    def expect(label: str, good) -> None:
        nonlocal ok
        ok &= bool(good)
        print(f"  {'ok ' if good else 'BAD'} {label}")

    recordings = history.find_recordings([folder], [folder / "copies"])
    label, chosen = history.choose(recordings, "p001", ["example patient"])
    nameless = history.Recording("", "", "", "rom", FIRST_VISIT, "", True)
    expect("recordings without ID and name are only used when asked for",
           nameless not in history.choose([*recordings, nameless], "P001")[1] and nameless in history.choose([*recordings, nameless], "P001", ["no-name"])[1])
    used, text = history.make_history(label, chosen, out, quiet=True)
    print(text + "\n\nCompared with the truth:")

    def days(test, key, hand):
        m = next(m for m in history.MEASURES[test] if m.key == key)
        return history.day_averages([r for r in used if r.test == test], m, hand)

    for test, key, truth, tolerance in (("tapping", "tap_speed", TAPS, 0.06), ("rom", "finger_motion", MOTION, 6.0), ("tremor", "tremor_size", TREMOR_MM, 0.2)):
        for hand in HANDS:
            dates, values, counts = days(test, key, hand)
            off = np.max(np.abs(values - truth[hand])) if len(values) == VISITS else np.inf
            expect(f"{key}, {hand} hand: {VISITS} visits, largest error {off:.3f} (allowed {tolerance})", off <= tolerance)
    expect("two tests on the last day count as one day", days("tapping", "tap_speed", "left")[2][-1] == 2)
    expect("the copied files count once", len([r for r in used if r.test == "tremor"]) == VISITS)
    expect("the test that was stopped early is left out, and said so", "stopped before the end" in text)
    expect("the other patient is not in it", len(used) == 3 * VISITS + 1)
    expect("the doubled tremor of the right hand is pointed out", "tremor size, fingertip, right hand" in text.split("OUTSIDE THE USUAL")[1])
    expect("the left hand's recovery is called a steady change",
           all(f"{x}, left hand: from" in text.split("STEADY CHANGE")[1] for x in ("finger motion, average", "tapping speed")))
    expect("the steady right-hand tapping speed is not", "tapping speed, right hand" not in text.split("OUTSIDE THE USUAL")[1])
    everything = "".join((out / f).read_text(encoding="utf-8") for f in ("history_report.txt", "history_days.csv", "history_all.csv"))
    expect("no name in the files", "example patient" not in everything.lower().replace("-", " ").replace("_", " "))
    # A prediction interval worked out by hand: 1, 2, 3 -> 2 +- 4.303 * 1 * sqrt(4/3)
    low, high = history.usual_range(np.array([1.0, 2.0, 3.0]), signed=True)
    expect("the usual range follows the textbook formula", abs(high - 6.9686) < 0.001 and abs(low + 2.9686) < 0.001)
    # 1, 2, 3, 5 on days 0..3: slope 1.3, its error 0.1732, so t = 7.5 (limit 4.303). 1, 3, 2, 3: t = 1.4.
    four = [(FIRST_VISIT + timedelta(days=d)).date() for d in range(4)]
    expect("a trend is only called when it is clear",
           history.trend(four, np.array([1.0, 2.0, 3.0, 5.0])) == "rising" and history.trend(four, np.array([1.0, 3.0, 2.0, 3.0])) == "")
    print("\nALL GOOD" if ok else "\nSOMETHING IS OFF")
    return ok


def main() -> int:
    if len(sys.argv) == 3 and sys.argv[1] == "--keep":
        Path(sys.argv[2]).mkdir(parents=True)
        make_recordings(Path(sys.argv[2]))
        return 0
    with tempfile.TemporaryDirectory(prefix="fingertip-history-") as temporary:
        folder = Path(temporary)
        print("Making six visits of a made-up patient ...", flush=True)
        make_recordings(folder)
        ok = check(folder, OUT)
    print(f"\nThe picture and tables are in: {OUT}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
