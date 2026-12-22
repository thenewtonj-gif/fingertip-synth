"""
===============================================================================
 independence.py  -  REPORT ON A FINGER INDEPENDENCE TEST (v0.9)
===============================================================================
 WHAT THIS FILE DOES
   Reads a recording made with the app's Finger independence test: bend one
   finger again and again while the others stay still, finger by finger,
   both hands at once. For each hand and each instructed finger it reports

     moved       how far the instructed finger moved: the range of its total
                 bend (its three joints added up), 95th minus 5th percentile
     others      how far each of the other fingers moved along
     independence 1 - (average movement of the other three) / (moved)
                 1.0 = only that finger moved, 0 = everything moved together

   and a table of who moves with whom (the "enslaving" matrix).

 HOW TO RUN IT
     python independence.py ~/Downloads/fingertip_Alex_20261221_101500
     python independence.py ../example_tests/fingertip_independence_example

   It writes ..._independence_results.csv and ..._independence_report.png.

 FOR ORIENTATION
   Healthy hands: the index is the most independent (often above 0.85), the
   ring finger the least (often 0.5 to 0.7, it shares tendons with its
   neighbours). Lower values, or a big left-right difference, can follow a
   stroke or a nerve or tendon injury and often improve with training.
   Estimates from one camera, for comparing. Not a diagnosis.
===============================================================================
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

from hand_angles import LONG_FINGERS, hand_angles
from load_session import HANDS, Session, load_session
from taps import _base, fmt, frames_in, task_windows, write_results

MIN_FRAMES = 10
MIN_MOVEMENT_DEG = 10 # the instructed finger must move at least this much for a score


def movement_range(values: np.ndarray) -> float:
    good = values[np.isfinite(values)]
    if len(good) < MIN_FRAMES:
        return float("nan")
    return float(np.percentile(good, 95) - np.percentile(good, 5))


def score(ranges: dict, finger: str) -> float:
    moved = ranges[finger]
    if not (np.isfinite(moved) and moved > MIN_MOVEMENT_DEG):
        return float("nan")
    others = np.mean([ranges[f] for f in LONG_FINGERS if f != finger])
    return float(np.clip(1 - others / moved, 0, 1))


def analyse(session: Session) -> dict:
    """{hand: {finger: {"ranges": {finger: deg}, "independence": x}}}"""
    windows = task_windows(session)
    results = {}
    for hand in HANDS:
        if session.present(hand).sum() < MIN_FRAMES:
            continue
        angles = hand_angles(session, hand)
        totals = {f: angles[f"{f}_mcp"] + angles[f"{f}_pip"] + angles[f"{f}_dip"] for f in LONG_FINGERS}
        per_finger = {}
        for finger in LONG_FINGERS:
            spans = windows.get(f"move-{finger}")
            if not spans:
                continue
            keep = frames_in(session, spans) & session.present(hand)
            ranges = {f: movement_range(totals[f][keep]) for f in LONG_FINGERS}
            per_finger[finger] = {"ranges": ranges, "independence": score(ranges, finger), "frames": int(keep.sum())}
        if per_finger:
            results[hand] = per_finger
    return results


def report_text(session: Session, results: dict) -> str:
    lines = [session.title, "Finger independence test", ""]
    if not results:
        return "\n".join(lines + ["No move-finger tasks found. Was this a finger independence test recording?"])
    lines.append("Independence (1.0 = only that finger moved)")
    lines.append(f"{'':12}{'Left':>10}{'Right':>10}")
    for finger in LONG_FINGERS:
        values = [fmt(results.get(h, {}).get(finger, {}).get("independence", float("nan")), 2) for h in HANDS]
        lines.append(f"{finger:12}{values[0]:>10}{values[1]:>10}")
    for hand in HANDS:
        if hand not in results:
            continue
        lines += ["", f"{hand.capitalize()} hand: movement of each finger (degrees of total bend) during each task"]
        lines.append(f"{'task':16}" + "".join(f"{f:>9}" for f in LONG_FINGERS))
        for finger, numbers in results[hand].items():
            lines.append(f"{'move ' + finger:16}" + "".join(f"{fmt(numbers['ranges'][f], 0):>9}" for f in LONG_FINGERS))
    for finger in LONG_FINGERS:
        l = results.get("left", {}).get(finger, {}).get("independence", float("nan"))
        r = results.get("right", {}).get(finger, {}).get("independence", float("nan"))
        if np.isfinite(l) and np.isfinite(r) and abs(l - r) >= 0.2:
            lines.append(f"Note: the {finger} finger differs between hands by {abs(l - r):.2f}.")
    lines += ["", "Estimates from one camera, for comparing over time. Not a diagnosis."]
    return "\n".join(lines)


def result_rows(results: dict) -> list:
    rows = []
    for hand, per_finger in results.items():
        for finger, numbers in per_finger.items():
            task = f"move-{finger}"
            rows.append((hand, task, "independence", numbers["independence"], "0..1"))
            for f in LONG_FINGERS:
                rows.append((hand, task, f"range_{f}", numbers["ranges"][f], "degrees"))
    return rows


def make_figure(session: Session, results: dict):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, axes = plt.subplots(1, 3, figsize=(12, 4), gridspec_kw={"width_ratios": [1.2, 1, 1]})
    colors = {"left": "#4c78a8", "right": "#f58518"}
    x = np.arange(len(LONG_FINGERS))
    for k, hand in enumerate(HANDS):
        values = [results.get(hand, {}).get(f, {}).get("independence", np.nan) for f in LONG_FINGERS]
        axes[0].bar(x + (k - 0.5) * 0.38, values, 0.38, color=colors[hand], label=f"{hand} hand")
    axes[0].set_xticks(x, LONG_FINGERS)
    axes[0].set_ylim(0, 1)
    axes[0].set_ylabel("independence")
    axes[0].set_title("Independence per finger")
    axes[0].legend(fontsize=8)
    axes[0].grid(axis="y", alpha=0.3)
    for k, hand in enumerate(HANDS):
        ax = axes[1 + k]
        matrix = np.array([[results.get(hand, {}).get(task, {}).get("ranges", {}).get(f, np.nan) for f in LONG_FINGERS] for task in LONG_FINGERS])
        image = ax.imshow(matrix, cmap="Blues", vmin=0)
        for i in range(4):
            for j in range(4):
                if np.isfinite(matrix[i, j]):
                    ax.text(j, i, f"{matrix[i, j]:.0f}", ha="center", va="center", fontsize=8,
                            color="white" if matrix[i, j] > np.nanmax(matrix) * 0.6 else "black")
        ax.set_xticks(range(4), LONG_FINGERS, fontsize=8)
        ax.set_yticks(range(4), [f"move {f}" for f in LONG_FINGERS], fontsize=8)
        ax.set_title(f"{hand.capitalize()}: movement (°)")
        fig.colorbar(image, ax=ax, shrink=0.7)
    fig.suptitle(f"{session.title}  -  finger independence")
    fig.tight_layout()
    return fig


def main() -> None:
    parser = argparse.ArgumentParser(description="Report on a Fingertip Synth finger independence test.")
    parser.add_argument("session", help="path of the recording: either of its two files, or the beginning they share")
    parser.add_argument("--no-picture", action="store_true", help="skip the picture")
    arguments = parser.parse_args()

    session = load_session(arguments.session)
    results = analyse(session)
    print(report_text(session, results))
    base = _base(str(arguments.session))
    csv_path = Path(base + "_independence_results.csv")
    write_results(session, result_rows(results), csv_path)
    print(f"\nSaved the numbers: {csv_path}")
    if not arguments.no_picture and results:
        png_path = Path(base + "_independence_report.png")
        make_figure(session, results).savefig(png_path, dpi=110)
        print(f"Saved the picture: {png_path}")


if __name__ == "__main__":
    main()
