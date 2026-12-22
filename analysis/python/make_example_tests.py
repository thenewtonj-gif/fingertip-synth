"""
===============================================================================
 make_example_tests.py  -  MADE-UP RECORDINGS OF THE FOUR v0.9 TESTS
===============================================================================
 WHY
   To check the reports without needing a real person: these recordings are
   built from pretend hands whose true answers are known (tap speed, tap
   size, timing, finger coupling, tremor size and frequency). The truth is
   saved in each info file under addOns.simulation, and this script runs the
   reports and compares.

 HOW TO RUN IT
     python make_example_tests.py              writes ../example_tests/ and checks
     python make_example_tests.py --check      only checks the existing files

 THE FOUR PRETEND PLAYERS
   tapping       right hand 4.5 taps/s, size 0.75 palm lengths, steady;
                 left hand 3 taps/s, size shrinking from 0.75 to 0.45, with
                 one pause
   rhythm        100 BPM; taps 40 ms before each click (spread 15 ms), then
                 alone at first 600 ms gaps, speeding up to 570 ms
   independence  right hand typical coupling, left hand twice as coupled
   tremor        60 s of slow playing movements; the right hand has a 5 Hz
                 tremor of 1.5 mm (RMS 1.06 mm), the left hand none
===============================================================================
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

from load_session import HANDS
from make_example_rom_session import FINGERS, build_hand, rot, unit
from make_example_session import CAMERA, column_names

FRAME_RATE = 30.0
WORLD_NOISE_M = 0.0004
IMAGE_NOISE = 0.0003 #   picture heights (about 0.1 mm at 50 cm)
DEPTH_ERROR = 0.35 #     palm lengths between touching tips in 3D, as the real tracker does (see hand_world)
SCALE = 3.2 #            picture heights per metre at about 50 cm
FOLDER = Path(__file__).resolve().parent.parent / "example_tests"
ASPECT = CAMERA["width"] / CAMERA["height"]

RELAXED = {f: (8.0, 10.0, 5.0) for f in FINGERS}
SPLAY = {"index": 8.0, "middle": 1.0, "ring": -6.0, "pinky": -13.0}


# ------------------------------------------------------------------------------
#  Pretend hands
# ------------------------------------------------------------------------------

def hand_world(side: str, joints=None, gap=None, tilt=True, t=0.0) -> np.ndarray:
    """
    21 world points (metres, around the hand's centre). gap = thumb-index tip
    distance in palm lengths, as seen in the picture. In depth the thumb tip is
    always DEPTH_ERROR away, like the real tracker, whose 3D tips do not meet
    when the fingers touch. (A report that used 3D would find no taps.)
    """
    P = build_hand(joints or RELAXED, SPLAY, 50.0, (10.0, 10.0))
    if gap is not None:
        P[3] = 0.5 * (P[2] + P[8]) #  close enough; the thumb tip is placed below
    P -= P.mean(axis=0)
    R = rot(20 + 3 * np.sin(0.7 * t), [1, 0, 0]) @ rot(10, [0, 1, 0]) @ rot(6, [0, 0, 1]) if tilt else rot(6, [0, 0, 1])
    P = P @ R.T
    if gap is not None:
        palm = np.linalg.norm(P[9, :2] - P[0, :2]) # as seen in the picture
        across = unit(np.array([1.0, 0.3]))
        P[4] = P[8] + palm * np.array([gap * across[0], gap * across[1], -DEPTH_ERROR])
    if side == "left":
        P[:, 0] *= -1
    return P


def hand_image(world: np.ndarray, side: str, offset=(0.0, 0.0)) -> np.ndarray:
    centre = np.array([0.32 if side == "right" else 0.68, 0.55]) + np.asarray(offset) * np.array([1 / ASPECT, 1.0])
    xy = centre + SCALE * world[:, :2] * np.array([1 / ASPECT, 1.0])
    z = SCALE * (world[:, 2] - world[0, 2]) / ASPECT
    out = np.column_stack([xy, z])
    out[0, 2] = 0.0
    return out


# ------------------------------------------------------------------------------
#  Writing a recording
# ------------------------------------------------------------------------------

def write_session(name: str, seconds: float, frame_fn, events: list, measurement: dict, truth: dict, seed: int,
                  folder: Path | None = None, session: dict | None = None) -> Path:
    """frame_fn(t, rng) -> {hand: (world 21x3, image 21x3)} for the hands in view.
    folder and session (extra or changed "session" fields) are for make_example_history.py."""
    rng = np.random.default_rng(seed)
    folder = folder or FOLDER
    folder.mkdir(parents=True, exist_ok=True)
    base = folder / f"fingertip_{name}_example"
    lines = [",".join(column_names())]
    rows = 0
    for i in range(int(seconds * FRAME_RATE) + 1):
        t_ms = i * 1000.0 / FRAME_RATE + (rng.uniform(-0.5, 0.5) if i else 0.0)
        hands = frame_fn(t_ms / 1000.0, rng)
        cells = [str(rows), f"{t_ms:.3f}", f"{t_ms + rng.uniform(9, 14):.3f}", str(2000 + i)]
        for hand in HANDS:
            if hand in hands:
                world, image = hands[hand]
                world = world + rng.normal(0, WORLD_NOISE_M, world.shape)
                image = image + rng.normal(0, IMAGE_NOISE, image.shape)
                cells += ["1", f"{rng.uniform(0.93, 0.99):.4f}", "0"]
                cells += [f"{v:.6f}" for v in image.ravel()]
                cells += [f"{v:.6f}" for v in world.ravel()]
            else:
                cells += ["0", "", ""] + [""] * (21 * 6)
        lines.append(",".join(cells))
        rows += 1
        last = t_ms
    frames_path = Path(str(base) + "_frames.csv")
    frames_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    meta = {
        "format": "fingertip-synth-session",
        "formatVersion": "1.4",
        "app": {"name": "make_example_tests.py", "version": "1"},
        "session": {
            "id": f"{name}_example", "name": "Example player",
            "startedAt": "2026-01-03T10:00:00.000Z", "startedLocal": "2026-01-03T10:00:00", "utcOffsetMinutes": 0, "timeZone": "UTC",
            "durationSeconds": round(last / 1000, 3), "frameCount": rows, "meanFrameRate": round((rows - 1) / (last / 1000), 3),
            "notes": f"MADE-UP DATA for testing the {name} report. See addOns.simulation for the true values.",
            **(session or {}),
        },
        "files": {"frames": frames_path.name, "meta": base.name + "_meta.json"},
        "timing": {"unit": "milliseconds since the first recorded frame", "source": "capture", "firstFrameDelayMs": 11.0},
        "camera": {"label": "simulated camera", "width": CAMERA["width"], "height": CAMERA["height"], "frameRate": FRAME_RATE,
                   "requested": {"width": CAMERA["width"], "height": CAMERA["height"], "frameRate": FRAME_RATE}},
        "tracking": {"library": "none (simulated)", "libraryVersion": "", "model": "", "engine": "", "maxHands": 2, "swapHandedness": False},
        "coordinates": {
            "image": "x and y are fractions of the camera picture (0..1), x from its left edge, y from its top edge, NOT mirrored.",
            "world": "wx, wy, wz are metres measured from the centre of the hand, as estimated by the tracker.",
            "hands": "left and right are the player's own left and right hands.",
        },
        "columns": {"count": len(column_names()), "pattern": "{hand}_{landmark}_{axis}, for example left_index_tip_x"},
        "instrument": {},
        "events": sorted(events, key=lambda e: e["t_ms"]),
        "addOns": {"simulation": {"truth": truth}},
        "measurement": measurement,
        "browser": "none (simulated)",
    }
    Path(str(base) + "_meta.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    return base


def task_events(steps: list) -> list:
    """steps = [(task id, start s, end s)] -> task start/end events."""
    events = []
    for task, start, end in steps:
        events.append({"t_ms": round(start * 1000 + 1000 / FRAME_RATE - (start * 1000) % (1000 / FRAME_RATE), 3), "type": "task", "phase": "start", "task": task})
        events.append({"t_ms": round(end * 1000, 3), "type": "task", "phase": "end", "task": task})
    return events


def tap_gap_wave(t: float, tap_times: np.ndarray, sizes: np.ndarray) -> float:
    """Gap that touches (0.12) at each tap time and opens to sizes[k] in between (sin² shape)."""
    k = np.searchsorted(tap_times, t) - 1
    if k < 0 or k >= len(tap_times) - 1:
        return 0.12
    a, b = tap_times[k], tap_times[k + 1]
    return 0.12 + (sizes[k + 1] - 0.12) * np.sin(np.pi * (t - a) / (b - a)) ** 2


# ------------------------------------------------------------------------------
#  1. Finger tapping
# ------------------------------------------------------------------------------

def make_tapping() -> Path:
    prepare, each = 4.0, 15.0
    steps = [("tap-right", prepare, prepare + each), ("tap-left", 2 * prepare + each, 2 * (prepare + each))]
    right_times = np.arange(steps[0][1] + 0.2, steps[0][2] + 0.3, 1 / 4.5)
    right_sizes = np.full(len(right_times), 0.75)
    left_times = list(np.arange(steps[1][1] + 0.2, steps[1][1] + 7.0, 1 / 3.0))
    left_times += list(np.arange(left_times[-1] + 1.0, steps[1][2] + 0.4, 1 / 3.0)) # one 1-second pause
    left_times = np.array(left_times)
    left_sizes = np.linspace(0.75, 0.45, len(left_times))

    def frame(t, rng):
        out = {}
        for side, times, sizes in (("right", right_times, right_sizes), ("left", left_times, left_sizes)):
            gap = tap_gap_wave(t, times, sizes)
            world = hand_world(side, gap=gap, t=t)
            out[side] = (world, hand_image(world, side))
        return out

    def in_task(times, sizes, task):
        _, a, b = next(s for s in steps if s[0] == task)
        # a tap is counted when the gap crosses 0.25 on the way down, just before each touch
        keep = (times > a + 0.05) & (times <= b + 0.15)
        return times[keep], sizes[keep]

    truth = {}
    for side, times, sizes, task in (("right", right_times, right_sizes, "tap-right"), ("left", left_times, left_sizes, "tap-left")):
        tt, ss = in_task(times, sizes, task)
        intervals = np.diff(tt)
        third = len(ss) // 3
        truth[side] = {
            "ratePerSecond": round(float(1 / intervals.mean()), 3),
            "meanAmplitude": round(float(ss.mean()), 4),
            "amplitudeChangePct": round(float((ss[-third:].mean() / ss[:third].mean() - 1) * 100), 2),
            "hesitations": int(np.sum(intervals > 2 * np.median(intervals))),
        }
    measurement = {"test": "tapping", "protocol": {"id": "finger-tapping", "version": "1.0", "prepareSeconds": prepare,
                   "tasks": [{"id": s[0], "seconds": each} for s in steps]}, "result": {"completed": True, "live": {}}}
    return write_session("tapping", 2 * (prepare + each) + 0.1, frame, task_events(steps), measurement, truth, seed=21)


# ------------------------------------------------------------------------------
#  2. Rhythm
# ------------------------------------------------------------------------------

def make_rhythm() -> Path:
    bpm, period = 100, 0.6
    sync_start, ready, cont_seconds = 4.0, 16.0, 12.0
    rng = np.random.default_rng(5)
    beats = np.arange(sync_start + 0.6, ready + 0.25, period)
    asynchrony = rng.normal(-0.040, 0.015, len(beats))
    sync_taps = beats + asynchrony
    # On your own: start at the last tap's rhythm, gaps 600 -> 570 ms, with 15 ms of wobble.
    n = 22
    gaps = np.linspace(0.600, 0.570, n) + rng.normal(0, 0.015, n)
    cont_taps = beats[-1] + asynchrony[-1] + np.cumsum(gaps)
    cont_taps = cont_taps[cont_taps < ready + cont_seconds - 0.2]
    taps = np.concatenate([[sync_start + 0.1], sync_taps, cont_taps, [ready + cont_seconds + 2]])
    sizes = np.full(len(taps), 0.6)

    def frame(t, rng_):
        world = hand_world("right", gap=tap_gap_wave(t, taps, sizes), t=t)
        return {"right": (world, hand_image(world, "right"))}

    steps = [("sync", sync_start, ready), ("continue", ready, ready + cont_seconds)]
    events = task_events(steps)
    events[2]["t_ms"] = events[1]["t_ms"] # continue starts on the frame sync ends
    events += [{"t_ms": round(b * 1000, 3), "type": "beat", "t_arrival_ms": round(b * 1000 - 11, 3), "beat": k + 1, "accent": k % 4 == 0}
               for k, b in enumerate(beats)]
    counted = (sync_taps >= beats[3] - period / 2)
    own = cont_taps[cont_taps > beats[-1] + period / 2]
    own_gaps = np.diff(own)
    truth = {"right": {
        "tempoBpm": bpm,
        "meanAsynchronyMs": round(float(asynchrony[counted].mean() * 1000), 2),
        "asynchronySdMs": round(float(asynchrony[counted].std(ddof=1) * 1000), 2),
        "continueTempoBpm": round(float(60 / own_gaps.mean()), 3),
        "continueIntervalCvPct": round(float(own_gaps.std(ddof=1) / own_gaps.mean() * 100), 3),
        "gapsFromMsToMs": [600, 570],
    }}
    measurement = {"test": "rhythm", "protocol": {"id": "rhythm-sync-continue", "version": "1.0", "prepareSeconds": 4,
                   "tasks": [{"id": "sync", "untilReady": True}, {"id": "continue", "seconds": cont_seconds}]},
                   "result": {"completed": True, "tempoBpm": bpm, "periodMs": 600.0, "beats": len(beats), "live": {}}}
    return write_session("rhythm", ready + cont_seconds + 0.1, frame, events, measurement, truth, seed=22)


# ------------------------------------------------------------------------------
#  3. Finger independence
# ------------------------------------------------------------------------------

#: COUPLING[side][moved][other] = how much `other` bends along, as a share of `moved`.
RIGHT_COUPLING = {
    "index": {"middle": 0.15, "ring": 0.05, "pinky": 0.0},
    "middle": {"index": 0.2, "ring": 0.3, "pinky": 0.1},
    "ring": {"index": 0.05, "middle": 0.35, "pinky": 0.4},
    "pinky": {"index": 0.0, "middle": 0.1, "ring": 0.3},
}
COUPLING = {"right": RIGHT_COUPLING, "left": {m: {o: 2 * k for o, k in row.items()} for m, row in RIGHT_COUPLING.items()}}
FULL_BEND = (30.0, 40.0, 20.0) # the moved finger, at the top of each bend (90° in all)


def make_independence() -> Path:
    prepare, each = 3.0, 8.0
    steps, t = [], 0.0
    for finger in FINGERS:
        steps.append((f"move-{finger}", t + prepare, t + prepare + each))
        t += prepare + each

    def frame(t, rng):
        task = next((s for s in steps if s[1] <= t < s[2]), None)
        out = {}
        for side in HANDS:
            joints = dict(RELAXED)
            if task:
                moved = task[0].replace("move-", "")
                c = 0.5 - 0.5 * np.cos(2 * np.pi * 1.0 * (t - task[1]))
                for f in FINGERS:
                    share = 1.0 if f == moved else COUPLING[side][moved][f]
                    joints[f] = tuple(r + share * c * b for r, b in zip(RELAXED[f], FULL_BEND))
            world = hand_world(side, joints=joints, t=t)
            out[side] = (world, hand_image(world, side))
        return out

    truth = {side: {f: round(1 - float(np.mean(list(COUPLING[side][f].values()))), 4) for f in FINGERS} for side in HANDS}
    measurement = {"test": "independence", "protocol": {"id": "finger-independence", "version": "1.0", "prepareSeconds": prepare,
                   "tasks": [{"id": s[0], "seconds": each} for s in steps]}, "result": {"completed": True, "live": {}}}
    return write_session("independence", t + 0.1, frame, task_events(steps), measurement, {"independence": truth}, seed=23)


# ------------------------------------------------------------------------------
#  4. Tremor while playing
# ------------------------------------------------------------------------------

TREMOR_SECONDS = 60.0
TREMOR_HZ = 5.0
TREMOR_MM = 1.5 # sinusoid amplitude (RMS = 1.06 mm)
STILL_SPANS = [(15.0, 25.0), (40.0, 48.0)] # the hands hover still here


def make_tremor() -> Path:
    dt = 1 / 600
    grid = np.arange(0, TREMOR_SECONDS + 1, dt)
    gate = np.ones(len(grid))
    for a, b in STILL_SPANS:
        gate[(grid >= a) & (grid < b)] = 0.0
    gate = np.convolve(gate, np.ones(300) / 300, mode="same") # smooth starts and stops (0.5 s)
    paths = {}
    for k, side in enumerate(HANDS):
        # Playing: slow wandering (0.2 to 1.4 Hz), about +-60 mm, paused in the still spans.
        vx = 0.18 * 2 * np.pi * 0.3 * np.cos(2 * np.pi * 0.3 * grid + k) + 0.06 * 2 * np.pi * 1.1 * np.cos(2 * np.pi * 1.1 * grid + 2 * k)
        vy = 0.12 * 2 * np.pi * 0.21 * np.cos(2 * np.pi * 0.21 * grid + 1 + k) + 0.045 * 2 * np.pi * 1.4 * np.cos(2 * np.pi * 1.4 * grid + k)
        paths[side] = (np.cumsum(vx * gate) * dt, np.cumsum(vy * gate) * dt)
    mm_per_ph = 1000 / SCALE
    direction = unit(np.array([0.8, 0.6]))

    def frame(t, rng):
        out = {}
        j = int(t / dt)
        for side in HANDS:
            world = hand_world(side, t=t, tilt=False)
            offset = np.array([paths[side][0][j], paths[side][1][j]])
            if side == "right":
                offset = offset + direction * TREMOR_MM / mm_per_ph * np.sin(2 * np.pi * TREMOR_HZ * t)
            out[side] = (world, hand_image(world, side, offset))
        return out

    truth = {"right": {"tremorHz": TREMOR_HZ, "tremorRmsMm": round(TREMOR_MM / np.sqrt(2), 4)},
             "left": {"tremorHz": None, "tremorRmsMm": 0.0},
             "stillSpansSeconds": STILL_SPANS}
    measurement = {"test": "tremor", "protocol": {"id": "tremor-while-playing", "version": "1.0", "minutes": TREMOR_SECONDS / 60},
                   "result": {"completed": True, "seconds": TREMOR_SECONDS}}
    return write_session("tremor", TREMOR_SECONDS, frame, [], measurement, truth, seed=24)


# ------------------------------------------------------------------------------
#  Run the reports and compare with the truth
# ------------------------------------------------------------------------------

def check() -> bool:
    import independence
    import rhythm
    import tapping
    import tremor
    from load_session import load_session

    ok = True

    def compare(label, measured, true, tolerance):
        nonlocal ok
        good = measured is not None and np.isfinite(measured) and abs(measured - true) <= tolerance
        ok &= bool(good)
        print(f"  {'ok ' if good else 'BAD'} {label:42} measured {measured:9.3f}   true {true:9.3f}   (within {tolerance})")

    s = load_session(FOLDER / "fingertip_tapping_example")
    truth = s.meta["addOns"]["simulation"]["truth"]
    r = tapping.analyse(s)
    print("Tapping")
    for side in HANDS:
        compare(f"{side} taps per second", r[side]["rate"], truth[side]["ratePerSecond"], 0.05)
        compare(f"{side} size (palm lengths)", r[side]["amplitude"], truth[side]["meanAmplitude"], 0.03)
        compare(f"{side} size change last vs first third (%)", r[side]["amplitude_change_pct"], truth[side]["amplitudeChangePct"], 4.0)
        compare(f"{side} hesitations", r[side]["hesitations"], truth[side]["hesitations"], 0)

    s = load_session(FOLDER / "fingertip_rhythm_example")
    truth = s.meta["addOns"]["simulation"]["truth"]["right"]
    r = rhythm.analyse(s)
    print("Rhythm")
    compare("metronome BPM", r["tempo_bpm"], truth["tempoBpm"], 0)
    compare("mean asynchrony (ms)", r["mean_asynchrony_ms"], truth["meanAsynchronyMs"], 4.0)
    compare("asynchrony SD (ms)", r["asynchrony_sd_ms"], truth["asynchronySdMs"], 4.0)
    compare("tempo on your own (BPM)", r["continue_tempo_bpm"], truth["continueTempoBpm"], 0.8)
    compare("evenness on your own (CV %)", r["continue_interval_cv_pct"], truth["continueIntervalCvPct"], 1.0)
    compare("drift is negative (speeding up)", float(r["drift_pct"] < 0), 1.0, 0)

    s = load_session(FOLDER / "fingertip_independence_example")
    truth = s.meta["addOns"]["simulation"]["truth"]["independence"]
    r = independence.analyse(s)
    print("Finger independence")
    for side in HANDS:
        for f in FINGERS:
            compare(f"{side} {f} independence", r[side][f]["independence"], truth[side][f], 0.05)

    s = load_session(FOLDER / "fingertip_tremor_example")
    truth = s.meta["addOns"]["simulation"]["truth"]
    r = tremor.analyse(s)
    print("Tremor")
    compare("right tremor frequency (Hz)", r["right"]["hand"]["peak_hz"], truth["right"]["tremorHz"], 0.3)
    compare("right tremor size RMS (mm)", r["right"]["hand"]["rms_mm"], truth["right"]["tremorRmsMm"], 0.15)
    compare("right fingertip tremor size RMS (mm)", r["right"]["fingertip"]["rms_mm"], truth["right"]["tremorRmsMm"], 0.15)
    compare("right tremor regular (regularity > 0.5)", float(r["right"]["hand"]["regularity"] > 0.5), 1.0, 0)
    compare("left below the noise level (mm)", r["left"]["hand"]["rms_mm"], 0.0, tremor.NOISE_FLOOR_MM)
    compare("right still share (about 0.3)", r["right"]["hand"]["still_share"], 0.3, 0.1)
    print("\nALL GOOD" if ok else "\nSOMETHING IS OFF")
    return ok


if __name__ == "__main__":
    if "--check" not in sys.argv:
        for make in (make_tapping, make_rhythm, make_independence, make_tremor):
            print(f"Wrote {make()}")
    sys.exit(0 if check() else 1)
