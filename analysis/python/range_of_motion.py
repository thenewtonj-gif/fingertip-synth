"""
===============================================================================
 range_of_motion.py  -  REPORT ON A RANGE OF MOTION TEST
===============================================================================
 WHAT THIS FILE DOES
   Reads a recording made with the app's "Range of motion test" button and
   reports, for each hand:

     Fist task     how far each finger joint bends in the fist (flexion), how
                   straight it gets when open (extension), and the difference
                   (the arc). Also each finger's TOTAL ACTIVE MOTION: the
                   three joints added up, as hand clinics score a finger.
     Spread task   the widest and the narrowest angle between the fingers,
                   and how far the thumb swings away from the index finger.
     Thumb task    how close the thumb tip got to each fingertip, and whether
                   that counts as touching.
     Relax task    the resting shape of the hand.

   It prints a table with left and right side by side, saves the same
   numbers as a CSV file (easy to open in a spreadsheet or to collect over
   many days), and draws a picture.

 HOW TO RUN IT
     python range_of_motion.py ../sessions/fingertip_20261221_101500
     python range_of_motion.py ../example_rom_session/fingertip_20260102_100000

   It writes, next to the recording:
     ..._rom_results.csv     one line per hand, task and measure
     ..._rom_report.png      the picture

   A recording made without the guided test still works: then the whole
   recording counts as every task, and the report says so.

 HOW THE EXTREMES ARE PICKED
   The tracker sometimes misreads a frame, so "the biggest value ever seen"
   would often be a glitch. Instead:
     most     = the value exceeded by only 5% of the frames of the task
     least    = the value undercut by only 5% of the frames
     closest  = (thumb reach) the smallest value after a 3-frame median,
                which ignores a single stray frame
   Change HIGH_PERCENTILE and LOW_PERCENTILE below to be stricter or looser.

 WHAT THE NUMBERS ARE, AND ARE NOT
   Estimates from one camera, good for COMPARING: left with right, this week
   with last week. Expect several degrees of error per joint. They are not
   a diagnosis, and a goniometer measured by a therapist is the reference.
   The "typical" column gives commonly quoted adult values for orientation.
===============================================================================
"""

from __future__ import annotations

import argparse
import csv
from pathlib import Path

import numpy as np

from hand_angles import LONG_FINGERS, SPREAD_PAIRS, hand_angles
from load_session import HANDS, Session, load_session

HIGH_PERCENTILE = 95
LOW_PERCENTILE = 5
MIN_FRAMES = 10 #          fewer frames than this with the hand in view: no result
TOUCH_REACH = 0.25 #       thumb tip within this many palm lengths of a fingertip = touching (same as the app)
DIFFERENCE_TO_FLAG = 15 #  degrees between left and right worth a second look

#: Commonly quoted active range of motion of a healthy adult (American Academy
#: of Orthopaedic Surgeons), for orientation only. Real hands vary a lot.
TYPICAL = {"mcp": 90, "pip": 100, "dip": 90, "total": 260}

TASK_IDS = ("rest", "fist", "spread", "thumb")
TASK_TITLES = {"rest": "Relax", "fist": "Fist, then open wide", "spread": "Spread, then close", "thumb": "Thumb to each fingertip"}


# ------------------------------------------------------------------------------
#  Cutting the recording into tasks
# ------------------------------------------------------------------------------

def task_windows(session: Session) -> dict:
    """{task id: [(start s, end s), ...]} from the recording's task events."""
    windows: dict = {}
    open_tasks: dict = {}
    for event in session.events:
        if event.get("type") != "task":
            continue
        task, t = event.get("task"), event["t_ms"] / 1000.0
        if event.get("phase") == "start":
            open_tasks[task] = t
        elif event.get("phase") == "end" and task in open_tasks:
            windows.setdefault(task, []).append((open_tasks.pop(task), t))
    end = session.t[-1] if len(session.t) else 0.0
    for task, start in open_tasks.items(): # a task that never ended (test stopped): up to the end
        windows.setdefault(task, []).append((start, end))
    return windows


def frames_in(session: Session, spans) -> np.ndarray:
    t = session.t
    keep = np.zeros(len(t), dtype=bool)
    for start, end in spans:
        keep |= (t >= start) & (t < end)
    return keep


# ------------------------------------------------------------------------------
#  The analysis
# ------------------------------------------------------------------------------

def _extremes(values: np.ndarray) -> dict:
    good = values[np.isfinite(values)]
    if len(good) < MIN_FRAMES:
        return {"most": np.nan, "least": np.nan, "arc": np.nan, "typical": np.nan, "frames": len(good)}
    most = float(np.percentile(good, HIGH_PERCENTILE))
    least = float(np.percentile(good, LOW_PERCENTILE))
    return {"most": most, "least": least, "arc": most - least, "typical": float(np.median(good)), "frames": len(good)}


def _closest(values: np.ndarray) -> dict:
    good = values[np.isfinite(values)]
    if len(good) < MIN_FRAMES:
        return {"closest": np.nan, "touched": False, "frames": len(good)}
    # A running median of 3 frames: one stray frame cannot fake a touch.
    padded = np.concatenate([good[:1], good, good[-1:]])
    median3 = np.median(np.stack([padded[:-2], padded[1:-1], padded[2:]]), axis=0)
    closest = float(median3.min())
    return {"closest": closest, "touched": closest < TOUCH_REACH, "frames": len(good)}


def analyse(session: Session) -> dict:
    """
    Returns results[hand][task][measure] = a small dictionary of numbers.
    Also results["whole_recording"] = True when there were no task events.
    """
    windows = task_windows(session)
    whole = not windows
    results: dict = {"whole_recording": whole, "warnings": []}

    for hand in HANDS:
        if not session.present(hand).any():
            results["warnings"].append(f"The {hand} hand was never seen in this recording.")
        angles = hand_angles(session, hand)
        per_task: dict = {}
        for task in TASK_IDS:
            keep = np.ones(len(session.t), dtype=bool) if whole else frames_in(session, windows.get(task, []))
            if not keep.any():
                continue
            measures: dict = {}
            if task == "thumb":
                for finger in LONG_FINGERS:
                    measures[f"reach_{finger}"] = _closest(angles[f"reach_{finger}"][keep])
            else:
                names = [f"{f}_{j}" for f in LONG_FINGERS for j in ("mcp", "pip", "dip", "total")]
                names += ["thumb_mcp", "thumb_ip"] + [f"spread_{a}_{b}" for a, b in SPREAD_PAIRS] + ["thumb_abduction"]
                for name in names:
                    measures[name] = _extremes(angles[name][keep])
            per_task[task] = measures
        results[hand] = per_task

        # A hint if the hand label looks swapped: fingers would "bend backwards" in a fist.
        fist = per_task.get("fist", {})
        mcp_most = [fist[f"{f}_mcp"]["most"] for f in LONG_FINGERS if f"{f}_mcp" in fist]
        if mcp_most and np.nanmean(mcp_most) < -20:
            results["warnings"].append(
                f"The {hand} hand's fingers seem to bend backwards in the fist. The tracker may have called it the "
                f"wrong hand: tick or untick 'Swap left and right labels' in the app and record again."
            )
    return results


# ------------------------------------------------------------------------------
#  The printed report
# ------------------------------------------------------------------------------

def _f(value, decimals=0):
    return "   -" if value is None or not np.isfinite(value) else f"{value:4.{decimals}f}"


def _row(label, left, right, typical="", flag_degrees=True):
    diff = ""
    if flag_degrees and np.isfinite(left) and np.isfinite(right) and abs(left - right) >= DIFFERENCE_TO_FLAG:
        diff = f"  <- differs by {abs(left - right):.0f}"
    return f"  {label:<30} {_f(left):>7} {_f(right):>7} {typical:>8}{diff}"


def report_text(session: Session, results: dict) -> str:
    lines = [session.describe(), ""]
    protocol = session.meta.get("measurement", {}).get("protocol", {})
    if results["whole_recording"]:
        lines.append("This recording has no task events (it was not made with the guided test).")
        lines.append("Every number below is over the WHOLE recording.")
    else:
        lines.append(f"Guided test: {protocol.get('id', '?')} version {protocol.get('version', '?')}")
        completed = session.meta.get("measurement", {}).get("result", {}).get("completed")
        if completed is False:
            lines.append("The test was stopped early; tasks after that point are missing.")
    lines += ["", "Degrees. 0 = straight, + = bent towards the palm, - = bent backwards.",
              f"'most' and 'least' ignore the top and bottom {100 - HIGH_PERCENTILE}% of frames (glitches)."]
    for w in results["warnings"]:
        lines += ["", "WARNING: " + w]

    L, R = results.get("left", {}), results.get("right", {})

    def get(side, task, name, key):
        return side.get(task, {}).get(name, {}).get(key, np.nan)

    header = f"  {'':<30} {'left':>7} {'right':>7} {'typical':>8}"

    if "fist" in L or "fist" in R:
        lines += ["", "FIST, THEN OPEN WIDE  (bend in the fist / bend when open)",
                  f"  {'':<16} {'left':>11} {'right':>11} {'typical':>11}"]
        for finger in LONG_FINGERS:
            for joint in ("mcp", "pip", "dip"):
                name = f"{finger}_{joint}"
                cells = [f"{_f(get(side, 'fist', name, 'most'))} /{_f(get(side, 'fist', name, 'least'))}" for side in (L, R)]
                lf, rf = get(L, "fist", name, "most"), get(R, "fist", name, "most")
                flag = f"  <- fist differs by {abs(lf - rf):.0f}" if np.isfinite(lf) and np.isfinite(rf) and abs(lf - rf) >= DIFFERENCE_TO_FLAG else ""
                lines.append(f"  {finger + ' ' + joint:<16} {cells[0]:>11} {cells[1]:>11} {str(TYPICAL[joint]) + ' /   0':>11}{flag}")
        lines += ["", "  Total active motion (knuckle + middle + last joint, fist minus open)", header]
        for finger in LONG_FINGERS:
            name = f"{finger}_total"
            lines.append(_row(f"{finger}", get(L, "fist", name, "arc"), get(R, "fist", name, "arc"), str(TYPICAL["total"])))
        lines.append(_row("thumb knuckle, largest bend", get(L, "fist", "thumb_mcp", "most"), get(R, "fist", "thumb_mcp", "most"), "50"))
        lines.append(_row("thumb last joint, largest bend", get(L, "fist", "thumb_ip", "most"), get(R, "fist", "thumb_ip", "most"), "80"))

    if "spread" in L or "spread" in R:
        lines += ["", "SPREAD, THEN CLOSE", header]
        for a, b in SPREAD_PAIRS:
            name = f"spread_{a}_{b}"
            lines.append(_row(f"{a} to {b}, widest", get(L, "spread", name, "most"), get(R, "spread", name, "most")))
        lines.append(_row("index to pinky, closest", get(L, "spread", "spread_index_pinky", "least"), get(R, "spread", "spread_index_pinky", "least")))
        lines.append(_row("thumb away from index, widest", get(L, "spread", "thumb_abduction", "most"), get(R, "spread", "thumb_abduction", "most")))

    if "thumb" in L or "thumb" in R:
        lines += ["", f"THUMB TO EACH FINGERTIP (closest distance, in palm lengths; under {TOUCH_REACH} = touching)",
                  f"  {'':<30} {'left':>7} {'right':>7}"]
        for finger in LONG_FINGERS:
            name = f"reach_{finger}"
            cells = []
            for side in (L, R):
                r = side.get("thumb", {}).get(name)
                cells.append("   -" if not r or not np.isfinite(r["closest"]) else f"{r['closest']:.2f} {'yes' if r['touched'] else 'no '}")
            lines.append(f"  {'to ' + finger:<30} {cells[0]:>8} {cells[1]:>8}")

    if "rest" in L or "rest" in R:
        lines += ["", "RELAXED HAND (typical value while resting)", header]
        for joint in ("mcp", "pip", "dip"):
            left = np.nanmean([get(L, "rest", f"{f}_{joint}", "typical") for f in LONG_FINGERS]) if "rest" in L else np.nan
            right = np.nanmean([get(R, "rest", f"{f}_{joint}", "typical") for f in LONG_FINGERS]) if "rest" in R else np.nan
            lines.append(_row(f"{joint} bend, average of fingers", left, right))

    lines += ["", "These are camera estimates for comparing left with right and day with day. Not a diagnosis."]
    return "\n".join(lines)


# ------------------------------------------------------------------------------
#  The CSV file of results
# ------------------------------------------------------------------------------

def result_rows(results: dict) -> list:
    """Every number as (hand, task, measure, statistic, value, unit, frames)."""
    rows = []
    for hand in HANDS:
        for task, measures in results.get(hand, {}).items():
            for name, numbers in measures.items():
                unit = "palm lengths" if name.startswith("reach_") else "degrees"
                for stat, value in numbers.items():
                    if stat == "frames":
                        continue
                    if isinstance(value, (bool, np.bool_)):
                        rows.append((hand, task, name, stat, int(value), "yes=1", numbers.get("frames", "")))
                    else:
                        rows.append((hand, task, name, stat, value, unit, numbers.get("frames", "")))
    return rows


def write_results_csv(session: Session, results: dict, path: Path) -> None:
    started = session.meta.get("session", {}).get("startedAt", "")
    # Who and when, on every row, so results from many sessions can be pasted
    # into one table and still be told apart (v0.7, patient ID since v0.11).
    start = session.started_local
    date = start.strftime("%Y-%m-%d") if start else ""
    time = start.strftime("%H:%M:%S") if start else ""
    with open(path, "w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(["session", "name", "date", "time", "started_at", "hand", "task", "measure", "statistic", "value", "unit", "frames", "patient"])
        for hand, task, name, stat, value, unit, frames in result_rows(results):
            text = "" if not np.isfinite(value) else f"{value:.3f}" if isinstance(value, float) else str(value)
            writer.writerow([session.name, session.person, date, time, started, hand, task, name, stat, text, unit, frames, session.patient])


# ------------------------------------------------------------------------------
#  The picture
# ------------------------------------------------------------------------------

COLORS = {"left": "#4c78a8", "right": "#f58518"}


def make_figure(session: Session, results: dict):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    windows = task_windows(session)
    fig, axes = plt.subplots(2, 2, figsize=(13, 8.5))
    fig.suptitle(f"Range of motion  -  {session.title}", fontsize=13)
    t = session.t

    # 1. Average finger bend over time, with the tasks shaded.
    ax = axes[0, 0]
    for hand in HANDS:
        a = hand_angles(session, hand)
        bend = np.mean([a[f"{f}_total"] for f in LONG_FINGERS], axis=0)
        ax.plot(t, bend, color=COLORS[hand], lw=1.2, label=f"{hand} hand")
    for task, spans in windows.items():
        for start, end in spans:
            ax.axvspan(start, end, color="0.92", zorder=0)
            ax.text((start + end) / 2, 1.0, task, transform=ax.get_xaxis_transform(), ha="center", va="bottom", fontsize=8, color="0.4")
    ax.set_xlabel("time (s)")
    ax.set_ylabel("finger bend, all 3 joints (degrees)")
    ax.set_title("Average finger bend over the test", pad=14)
    ax.legend(loc="upper right", fontsize=8, frameon=False)

    # 2. Total active motion per finger, left vs right.
    ax = axes[0, 1]
    x = np.arange(len(LONG_FINGERS))
    for k, hand in enumerate(HANDS):
        values = [results.get(hand, {}).get("fist", {}).get(f"{f}_total", {}).get("arc", np.nan) for f in LONG_FINGERS]
        ax.bar(x + (k - 0.5) * 0.38, values, width=0.36, color=COLORS[hand], label=hand)
    ax.axhline(TYPICAL["total"], color="0.5", ls="--", lw=1)
    ax.text(len(LONG_FINGERS) - 0.5, TYPICAL["total"], " typical", va="bottom", ha="right", fontsize=8, color="0.4")
    ax.set_xticks(x, LONG_FINGERS)
    ax.set_ylabel("degrees")
    ax.set_title("Total active motion per finger (fist task)")
    ax.legend(fontsize=8, frameon=False)

    # 3. Spread: widest angles.
    ax = axes[1, 0]
    names = [f"spread_{a}_{b}" for a, b in SPREAD_PAIRS] + ["thumb_abduction"]
    labels = [f"{a}-{b}" for a, b in SPREAD_PAIRS] + ["thumb"]
    x = np.arange(len(names))
    for k, hand in enumerate(HANDS):
        values = [results.get(hand, {}).get("spread", {}).get(n, {}).get("most", np.nan) for n in names]
        ax.bar(x + (k - 0.5) * 0.38, values, width=0.36, color=COLORS[hand], label=hand)
    ax.set_xticks(x, labels)
    ax.set_ylabel("degrees")
    ax.set_title("Widest spread (spread task)")
    ax.legend(fontsize=8, frameon=False)

    # 4. Thumb reach.
    ax = axes[1, 1]
    x = np.arange(len(LONG_FINGERS))
    for k, hand in enumerate(HANDS):
        values = [results.get(hand, {}).get("thumb", {}).get(f"reach_{f}", {}).get("closest", np.nan) for f in LONG_FINGERS]
        ax.bar(x + (k - 0.5) * 0.38, values, width=0.36, color=COLORS[hand], label=hand)
    ax.axhline(TOUCH_REACH, color="0.5", ls="--", lw=1)
    ax.text(-0.6, TOUCH_REACH, "touching below this line", va="bottom", ha="left", fontsize=8, color="0.4")
    ax.set_xticks(x, LONG_FINGERS)
    ax.set_ylabel("closest distance (palm lengths)")
    ax.set_title("Thumb tip to each fingertip (lower is better)")
    ax.legend(fontsize=8, frameon=False)

    for ax in axes.flat:
        ax.spines[["top", "right"]].set_visible(False)
    fig.text(0.5, 0.005, "Camera estimates for comparing left with right and day with day. Not a diagnosis.", ha="center", fontsize=8, color="0.4")
    fig.tight_layout(rect=(0, 0.02, 1, 0.97))
    return fig


# ------------------------------------------------------------------------------

def _base(path_text: str) -> str:
    for ending in ("_frames.csv", "_meta.json"):
        if path_text.endswith(ending):
            return path_text[: -len(ending)]
    return path_text


def main() -> None:
    parser = argparse.ArgumentParser(description="Report on a Fingertip Synth range of motion test.")
    parser.add_argument("session", help="path of the recording: either of its two files, or the beginning they share")
    parser.add_argument("--no-picture", action="store_true", help="skip the picture")
    arguments = parser.parse_args()

    session = load_session(arguments.session)
    results = analyse(session)
    print(report_text(session, results))

    base = _base(str(arguments.session))
    csv_path = Path(base + "_rom_results.csv")
    write_results_csv(session, results, csv_path)
    print(f"\nSaved the numbers: {csv_path}")
    if not arguments.no_picture:
        png_path = Path(base + "_rom_report.png")
        make_figure(session, results).savefig(png_path, dpi=110)
        print(f"Saved the picture: {png_path}")


if __name__ == "__main__":
    main()
