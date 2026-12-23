"""
===============================================================================
 tapping.py  -  REPORT ON A FINGER TAPPING TEST (v0.9)
===============================================================================
 WHAT THIS FILE DOES
   Reads a recording made with the app's Finger tapping test (Measure section,
   Test menu) and reports, for each hand:

     speed      taps per second, the average time between taps, and how even
                the rhythm was (variation of the gaps, in %)
     size       how wide the thumb and index opened on each tap, in palm
                lengths and in mm, and how even that was
     opening    the fastest opening speed on each tap (mm per second)
     fatigue    whether taps got smaller as the test went on: the last third
                compared with the first third, and the trend per 10 taps
     hesitations gaps more than twice the usual gap (a pause or a freeze)

 HOW TO RUN IT
     python tapping.py ~/Downloads/fingertip_Alex_20261221_101500
     python tapping.py ../example_tests/fingertip_tapping_example

   It writes, next to the recording:
     ..._tapping_results.csv     one number per row (name, date, time on each)
     ..._tapping_report.png      the picture

 WHAT THE NUMBERS ARE, AND ARE NOT
   Taps are found from the camera, 30 times a second on most laptops, so very
   fast tapping (above about 6 per second) can lose taps, and each tap's time
   is known to about 1/60 s. Good for COMPARING: left with right, today with
   last month. Not a diagnosis. For orientation, 83 healthy adults who tapped
   fast and wide like this made about 3 taps a second, most of them 1 to 5
   (Kwon 2022, doi.org/10.3233/THC-228011); in Parkinson's disease the
   taps are often slower and shrink as the test goes on.
===============================================================================
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

from load_session import HANDS, Session, load_session
from taps import (
    _base, coefficient_of_variation, find_taps, fmt, frames_in, linear_slope, palm_length_mm, tap_gap, task_windows, write_results,
)

TASK_HAND = {"tap-right": "right", "tap-left": "left"}
HESITATION_FACTOR = 2.0 # a gap longer than this many times the usual gap counts as a hesitation


def analyse_taps(t: np.ndarray, gap: np.ndarray, keep: np.ndarray, palm_mm: float) -> dict:
    """All the numbers for one hand in one stretch of the recording."""
    g = np.where(keep, gap, np.nan)
    taps = find_taps(t, g)
    times, sizes = taps["time"], taps["amplitude"]
    n = len(times)
    intervals = np.diff(times)
    result = {
        "taps": n,
        "seconds": float(t[keep][-1] - t[keep][0]) if keep.any() else float("nan"),
        "rate": (n - 1) / (times[-1] - times[0]) if n >= 2 and times[-1] > times[0] else float("nan"),
        "mean_interval_ms": float(intervals.mean() * 1000) if len(intervals) else float("nan"),
        "interval_cv_pct": coefficient_of_variation(intervals) * 100,
        "amplitude": float(sizes.mean()) if n else float("nan"),
        "amplitude_mm": float(sizes.mean() * palm_mm) if n else float("nan"),
        "amplitude_cv_pct": coefficient_of_variation(sizes) * 100,
        "hesitations": int(np.sum(intervals > HESITATION_FACTOR * np.median(intervals))) if len(intervals) >= 3 else 0,
        "times": times,
        "sizes": sizes,
    }
    third = max(1, n // 3)
    result["amplitude_change_pct"] = (sizes[-third:].mean() / sizes[:third].mean() - 1) * 100 if n >= 6 else float("nan")
    slope = linear_slope(np.arange(n), sizes)
    result["amplitude_trend_pct_per_10_taps"] = slope * 10 / sizes.mean() * 100 if n >= 6 else float("nan")

    # Fastest opening speed in each tap cycle (palm lengths per second -> mm/s).
    speed = np.gradient(g, t) * palm_mm
    peaks = []
    for a, b in zip(taps["frame"][:-1], taps["frame"][1:]):
        cycle = speed[a:b]
        if np.isfinite(cycle).any():
            peaks.append(np.nanmax(cycle))
    result["opening_speed_mm_s"] = float(np.mean(peaks)) if peaks else float("nan")
    return result


def analyse(session: Session) -> dict:
    """{hand: numbers}. Uses the tap-right / tap-left tasks, or the whole recording without them."""
    windows = task_windows(session)
    results = {}
    guided = any(task in windows for task in TASK_HAND)
    for task, hand in TASK_HAND.items():
        if guided and task not in windows:
            continue
        keep = frames_in(session, windows[task]) if guided else np.ones(len(session.t), dtype=bool)
        keep &= session.present(hand)
        if keep.sum() < 10:
            continue
        results[hand] = analyse_taps(session.t, tap_gap(session, hand), keep, palm_length_mm(session, hand))
        results[hand]["task"] = task if guided else "whole recording"
    return results


ROWS = [
    ("taps", "Taps", 0, "", "count"),
    ("rate", "Speed", 2, " per s", "taps per second"),
    ("mean_interval_ms", "Time between taps", 0, " ms", "ms"),
    ("interval_cv_pct", "Rhythm variation", 1, " %", "%"),
    ("amplitude_mm", "Size", 1, " mm", "mm"),
    ("amplitude", "Size", 2, " palm", "palm lengths"),
    ("amplitude_cv_pct", "Size variation", 1, " %", "%"),
    ("opening_speed_mm_s", "Opening speed", 0, " mm/s", "mm per second"),
    ("amplitude_change_pct", "Size, last third vs first", 1, " %", "%"),
    ("amplitude_trend_pct_per_10_taps", "Size trend", 1, " % per 10 taps", "% per 10 taps"),
    ("hesitations", "Hesitations", 0, "", "count"),
]


def report_text(session: Session, results: dict) -> str:
    lines = [session.title, "Finger tapping test", ""]
    if not results:
        return "\n".join(lines + ["No taps found. Was this a tapping test recording?"])
    lines.append(f"{'':28}{'Left':>20}{'Right':>20}")
    for key, label, decimals, unit, _ in ROWS:
        values = [fmt(results[h][key], decimals, unit) if h in results else "-" for h in HANDS]
        lines.append(f"{label:28}{values[0]:>20}{values[1]:>20}")
    if all(h in results for h in HANDS):
        l, r = results["left"]["rate"], results["right"]["rate"]
        if np.isfinite(l) and np.isfinite(r) and max(l, r) > 0 and abs(l - r) / max(l, r) > 0.2:
            lines.append("\nNote: one hand tapped more than 20% slower than the other.")
    for hand in HANDS:
        if hand in results and results[hand]["taps"] == 0:
            lines.append(f"Note: the {hand} hand was in the picture, but its thumb and index finger never closed after opening. Keep the palm towards the camera.")
        elif hand not in results:
            lines.append(f"Note: the {hand} hand was not seen during its part of the test.")
        change = results.get(hand, {}).get("amplitude_change_pct", float("nan"))
        if np.isfinite(change) and change < -20:
            lines.append(f"Note: the {hand} hand's taps shrank by {-change:.0f}% from the first third to the last.")
    lines += ["", "Estimates from one camera, for comparing over time. Not a diagnosis."]
    return "\n".join(lines)


def result_rows(results: dict) -> list:
    rows = []
    for hand, numbers in results.items():
        for key, _, _, _, unit in ROWS:
            rows.append((hand, numbers["task"], key, numbers[key], unit))
    return rows


def make_figure(session: Session, results: dict):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    colors = {"left": "#4c78a8", "right": "#f58518"}
    fig, axes = plt.subplots(2, 1, figsize=(10, 6.5))
    windows = task_windows(session)
    for hand, numbers in results.items():
        task = numbers["task"]
        keep = frames_in(session, windows[task]) if task in windows else np.ones(len(session.t), dtype=bool)
        gap = np.where(keep, tap_gap(session, hand), np.nan)
        axes[0].plot(session.t, gap, color=colors[hand], lw=1, label=f"{hand} hand")
        idx = np.searchsorted(session.t, numbers["times"])
        axes[0].plot(numbers["times"], gap[np.clip(idx, 0, len(gap) - 1)], "v", color="k", ms=3)
        axes[1].plot(numbers["times"], numbers["sizes"], "o-", color=colors[hand], ms=3, lw=1, label=f"{hand} hand")
    axes[0].axhline(0.25, color="#999", lw=0.8, ls="--")
    axes[0].axhline(0.33, color="#999", lw=0.8, ls=":")
    axes[0].set_ylabel("thumb-index gap (palm lengths)")
    axes[0].set_title("Gap between thumb and index (▼ = a tap)")
    axes[1].set_ylabel("tap size (palm lengths)")
    axes[1].set_xlabel("time (s)")
    axes[1].set_title("Size of each tap")
    for ax in axes:
        ax.legend(loc="upper right", fontsize=8)
        ax.grid(alpha=0.3)
    fig.suptitle(f"{session.title}  -  finger tapping")
    fig.tight_layout()
    return fig


def main() -> None:
    parser = argparse.ArgumentParser(description="Report on a Fingertip Synth finger tapping test.")
    parser.add_argument("session", help="path of the recording: either of its two files, or the beginning they share")
    parser.add_argument("--no-picture", action="store_true", help="skip the picture")
    arguments = parser.parse_args()

    session = load_session(arguments.session)
    results = analyse(session)
    print(report_text(session, results))
    base = _base(str(arguments.session))
    csv_path = Path(base + "_tapping_results.csv")
    write_results(session, result_rows(results), csv_path)
    print(f"\nSaved the numbers: {csv_path}")
    if not arguments.no_picture and results:
        png_path = Path(base + "_tapping_report.png")
        make_figure(session, results).savefig(png_path, dpi=110)
        print(f"Saved the picture: {png_path}")


if __name__ == "__main__":
    main()
