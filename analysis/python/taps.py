"""
===============================================================================
 taps.py  -  SHARED PARTS OF THE v0.9 TEST REPORTS
===============================================================================
 WHAT IS IN HERE
   - the thumb-to-index GAP of a hand, frame by frame, in palm lengths
   - find_taps(): the same tap rule as the app (src/measure/taps.ts)
   - who_when() and write_results(): the results CSV that every v0.9 report
     writes, one number per row, with the person's name, date and time on
     every row so many sessions can be pasted into one table
   - task windows (re-used from range_of_motion.py)

 THE TAP RULE
   The gap (thumb tip to index tip, divided by wrist-to-middle-knuckle, both
   measured in the PICTURE) must open wider than OPEN_ABOVE, then close below CLOSE_BELOW. The closing frame
   is the tap's time; the widest gap since the previous tap is its size.
   A frame without the hand resets the rule (the next tap needs a fresh
   opening). analysis/matlab/find_taps.m is the MATLAB twin.

 WHY THE PICTURE AND NOT THE 3D POINTS (changed in v0.9.1)
   The tracker guesses depth. In a real recording it kept touching fingertips
   3 to 4 cm apart in 3D, so no tap was ever found. Older recordings work with
   this version too: both kinds of points are in every file.
===============================================================================
"""

from __future__ import annotations

import csv
from pathlib import Path

import numpy as np

from load_session import Session
from range_of_motion import _base, frames_in, task_windows  # noqa: F401  (re-exported for the reports)

CLOSE_BELOW = 0.25 # palm lengths (the same numbers as the app)
OPEN_ABOVE = 0.33


def tap_gap(session: Session, hand: str) -> np.ndarray:
    """Thumb tip to index tip in the picture, in palm lengths, one value per frame (NaN without the hand)."""
    thumb = session.position(hand, "thumb_tip")
    index = session.position(hand, "index_tip")
    wrist = session.position(hand, "wrist")
    knuckle = session.position(hand, "middle_mcp")
    palm = np.linalg.norm(knuckle - wrist, axis=1)
    with np.errstate(invalid="ignore", divide="ignore"):
        gap = np.linalg.norm(thumb - index, axis=1) / palm
    gap[~session.present(hand)] = np.nan
    return gap


def palm_length_mm(session: Session, hand: str) -> float:
    """Median wrist-to-middle-knuckle length in mm (the tracker's estimate), NaN without the hand."""
    wrist = session.landmark_world(hand, "wrist")
    knuckle = session.landmark_world(hand, "middle_mcp")
    lengths = np.linalg.norm(knuckle - wrist, axis=1)[session.present(hand)]
    return float(np.median(lengths) * 1000) if len(lengths) else float("nan")


def find_taps(t: np.ndarray, gap: np.ndarray, close_below: float = CLOSE_BELOW, open_above: float = OPEN_ABOVE) -> dict:
    """
    Taps in a gap signal. t in seconds, gap in palm lengths (NaN = no hand).
    Returns arrays:
      time       when the gap closed below close_below (the app's tap time)
      contact    when the gap was smallest during that closing, refined
                 between frames with a parabola (the moment of touching;
                 the rhythm report uses this)
      amplitude  widest gap since the previous tap, palm lengths
      frame      row number of the closing frame
    """
    times, contacts, sizes, frames = [], [], [], []
    is_open = False
    widest = 0.0
    for i, g in enumerate(gap):
        if not np.isfinite(g):
            is_open, widest = False, 0.0
            continue
        widest = max(widest, g)
        if not is_open:
            if g > open_above:
                is_open = True
            continue
        if g >= close_below:
            continue
        times.append(t[i])
        sizes.append(widest)
        frames.append(i)
        contacts.append(_contact_time(t, gap, i, close_below))
        is_open, widest = False, g
    return {"time": np.array(times), "contact": np.array(contacts), "amplitude": np.array(sizes), "frame": np.array(frames, dtype=int)}


def _contact_time(t: np.ndarray, gap: np.ndarray, i: int, close_below: float) -> float:
    """Time of the smallest gap from frame i until the gap rises above close_below again."""
    j = i
    while j + 1 < len(gap) and np.isfinite(gap[j + 1]) and gap[j + 1] < close_below:
        j += 1
    k = i + int(np.argmin(gap[i : j + 1]))
    if 0 < k < len(gap) - 1 and np.isfinite(gap[k - 1]) and np.isfinite(gap[k + 1]):
        a, b, c = gap[k - 1], gap[k], gap[k + 1]
        bend = a - 2 * b + c
        if bend > 0:
            shift = float(np.clip(0.5 * (a - c) / bend, -1, 1))
            # the time between frames is not quite even: step towards the side the shift points to
            other = k + 1 if shift > 0 else k - 1
            return float(t[k] + abs(shift) * (t[other] - t[k]))
    return float(t[k])


def who_when(session: Session) -> tuple:
    start = session.started_local
    date = start.strftime("%Y-%m-%d") if start else ""
    time = start.strftime("%H:%M:%S") if start else ""
    return session.person, date, time


def write_results(session: Session, rows: list, path: Path) -> None:
    """rows = [(hand, task, measure, value, unit), ...] -> the results CSV."""
    person, date, time = who_when(session)
    started = session.meta.get("session", {}).get("startedAt", "")
    with open(path, "w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(["session", "name", "date", "time", "started_at", "hand", "task", "measure", "value", "unit", "patient"])
        for hand, task, measure, value, unit in rows:
            if value is None or (isinstance(value, float) and not np.isfinite(value)):
                text = ""
            elif isinstance(value, (int, np.integer)):
                text = str(int(value))
            else:
                text = f"{float(value):.4f}"
            writer.writerow([session.name, person, date, time, started, hand, task, measure, text, unit, session.patient])


def fmt(value, decimals=1, unit="") -> str:
    """A number for the printed report, or '-' when missing."""
    if value is None or (isinstance(value, float) and not np.isfinite(value)):
        return "-"
    return f"{value:.{decimals}f}{unit}"


def linear_slope(x: np.ndarray, y: np.ndarray) -> float:
    """Least-squares slope of y against x (NaN with fewer than 3 points)."""
    if len(x) < 3:
        return float("nan")
    x = np.asarray(x, dtype=float)
    y = np.asarray(y, dtype=float)
    xm = x - x.mean()
    denominator = float(np.sum(xm * xm))
    return float(np.sum(xm * (y - y.mean())) / denominator) if denominator > 0 else float("nan")


def coefficient_of_variation(values: np.ndarray) -> float:
    """Standard deviation / mean (NaN with fewer than 3 values)."""
    values = np.asarray(values, dtype=float)
    if len(values) < 3 or values.mean() == 0:
        return float("nan")
    return float(values.std(ddof=1) / values.mean())
