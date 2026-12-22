"""
===============================================================================
 history.py  -  ONE PERSON'S TESTS OVER TIME (v0.11)
===============================================================================
 WHAT THIS FILE DOES
   Finds every test recording of one person, measures each one again with the
   same code as the single reports, and shows how the numbers changed from day
   to day: a picture, a text report and two tables.

 HOW TO RUN IT
   The short way, in Terminal, in the fingertip-synth folder:
     npm run history                     who is there? (runs at once if only one)
     npm run history P001                the history of patient P001
     npm run history P001 Alex          the same, plus older recordings that have
                                         no patient ID but the name Alex
     npm run history P001 no-name        the same, plus older recordings that have
                                         neither an ID nor a name
     npm run history P001 ~/my-folder    look in this folder too
   Directly:
     python history.py P001 --folder ~/Downloads --also-name Alex

 WHO IS WHO
   Recordings belong together when their patient ID is the same (the Patient ID
   box in the app; capitals and spaces do not matter). Recordings without an ID
   are grouped by name. The files this script writes show the ID and leave the
   name out, so they can be shared without it.

 HOW CHANGE IS JUDGED
   - Several tests on one day are averaged into one value for that day.
   - "Change" is the newest day minus the first day.
   - From the 4th day on, the newest day is also compared with the USUAL RANGE:
     where a new day would land 95 times out of 100 if nothing had changed,
     worked out from the spread of the earlier days (a prediction interval).
     Few days give a wide range. This catches a sudden change.
   - Also from the 4th day on, a straight line is fitted through all days. If
     its slope is clearly not zero (t-test, 5% level), the number is called
     "rising" or "falling". This catches a slow, steady change, which the usual
     range misses because the earlier days are already spread out.
   - Even when nothing changes, each of these two is wrong about 1 time in 20,
     and a report holds many numbers, so look for changes that repeat.
   - Rhythm tests are only compared at the same metronome speed.
   - Tests that were stopped early are listed but not used.

 WHAT IT WRITES   (into <first folder>/fingertip-history/<ID>/, replaced each time)
     history_report.png    the main numbers over time
     history_report.txt    the same as text
     history_days.csv      the main numbers, one row per day, hand and measure
     history_all.csv       every number of every test, for your own analysis

 TO ADD A MEASURE   add a line to MEASURES below.

 Camera estimates, for comparing over time. Not a diagnosis.
===============================================================================
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

import numpy as np

import independence
import range_of_motion
import rhythm
import tapping
import tremor
from load_session import HANDS, long_date, load_session, session_who, started_local_of

LONG_FINGERS = range_of_motion.LONG_FINGERS

#: Days needed BEFORE the newest one to say what is usual.
MIN_EARLIER_DAYS = 3

#: 97.5% point of Student's t for 1, 2, 3 ... degrees of freedom (a standard table).
T_TABLE = (12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
           2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086,
           2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042)

TESTS = {
    "rom": "Range of motion",
    "tapping": "Finger tapping",
    "rhythm": "Rhythm",
    "independence": "Finger independence",
    "tremor": "Tremor while playing",
}


# ------------------------------------------------------------------------------
#  The main numbers of each test
# ------------------------------------------------------------------------------

@dataclass
class Measure:
    key: str #            name in the tables
    label: str #          name in the report
    unit: str
    decimals: int
    find: object #        numbers -> value; numbers = {(task, measure): value} of one hand
    up_means: str #       what a higher number means
    down_means: str #     what a lower number means
    picture: bool = True
    least_span: float = 0.0 # the graph never zooms in further than this, so tiny wobbles look tiny
    signed: bool = False #    can be below zero


def mean_of(names):
    """The average of several numbers, or nothing if one of them is missing."""
    return lambda n: float(np.mean([n.get(name, np.nan) for name in names]))


def one(task, measure):
    return lambda n: n.get((task, measure), np.nan)


def tremor_frequency(n):
    """The fingertip's main frequency, or nothing when the shake is no bigger than the camera's own noise."""
    size = n.get(("fingertip", "rms_mm"), np.nan)
    return n.get(("fingertip", "peak_hz"), np.nan) if size > tremor.NOISE_FLOOR_MM else np.nan


MEASURES = {
    "rom": [
        Measure("finger_motion", "Finger motion, average", "degrees", 0,
                mean_of([("fist", f"{f}_total.arc") for f in LONG_FINGERS]), "bends and straightens further", "bends and straightens less", least_span=60),
        *[Measure(f"{f}_motion", f"  {f} finger", "degrees", 0, one("fist", f"{f}_total.arc"), "bends and straightens further", "bends and straightens less", False)
          for f in LONG_FINGERS],
        Measure("spread", "Spread, index to pinky", "degrees", 0, one("spread", "spread_index_pinky.most"), "spreads wider", "spreads less", least_span=20),
        Measure("thumb_away", "Thumb away from index", "degrees", 0, one("spread", "thumb_abduction.most"), "swings out further", "swings out less", least_span=20),
    ],
    "tapping": [
        Measure("tap_speed", "Tapping speed", "taps/s", 2, one(None, "rate"), "faster", "slower", least_span=2),
        Measure("tap_size", "Tap size", "palm lengths", 2, one(None, "amplitude"), "wider taps", "smaller taps", least_span=0.3),
        Measure("tap_unevenness", "Rhythm variation", "%", 1, one(None, "interval_cv_pct"), "less even", "more even", least_span=10),
        Measure("tap_size_change", "Size, last third vs first", "%", 0, one(None, "amplitude_change_pct"), "taps shrink less", "taps shrink more", False, signed=True),
    ],
    "rhythm": [
        Measure("click_spread", "Timing spread to the click", "ms", 0, one("rhythm", "asynchrony_sd_ms"), "less steady", "steadier", least_span=20),
        Measure("own_unevenness", "Variation without the click", "%", 1, one("rhythm", "continue_interval_cv_pct"), "less even", "more even", least_span=5),
        Measure("tempo_error", "Tempo off by, without the click", "%", 1, one("rhythm", "tempo_error_pct"), "rushing more", "rushing less, or dragging", False, signed=True),
    ],
    "independence": [
        Measure("independence", "Independence, average", "0 to 1", 2,
                mean_of([(f"move-{f}", "independence") for f in LONG_FINGERS]), "other fingers follow less", "other fingers follow more", least_span=0.3),
        *[Measure(f"{f}_independence", f"  {f} finger", "0 to 1", 2, one(f"move-{f}", "independence"), "other fingers follow less", "other fingers follow more", False)
          for f in LONG_FINGERS],
    ],
    "tremor": [
        Measure("tremor_size", "Tremor size, fingertip", "mm", 2, one("fingertip", "rms_mm"), "more shaking", "less shaking", least_span=1),
        Measure("tremor_still", "Tremor size while held still", "mm", 2, one("fingertip", "still_rms_mm"), "more shaking", "less shaking", least_span=1),
        Measure("tremor_hz", "Main frequency, fingertip", "Hz", 1, tremor_frequency, "quicker shaking", "slower shaking", False),
    ],
}


# ------------------------------------------------------------------------------
#  Finding recordings
# ------------------------------------------------------------------------------

@dataclass
class Recording:
    base: str
    patient: str #         the patient ID ("" = none)
    name: str
    test: str #            "rom", "tapping" ... or "play"
    start: datetime
    started_at: str #      UTC text, to recognise copies
    completed: bool
    frames: int = 0
    rate: float = float("nan")
    condition: str = "" #  recordings are only compared within the same condition
    numbers: dict = field(default_factory=dict) #  {hand: {(task, measure): value}}
    rows: list = field(default_factory=list) #     (hand, task, measure, value, unit)
    problem: str = ""

    @property
    def group(self) -> tuple:
        return (self.test, self.condition)


#: Typed in place of a name: recordings with neither an ID nor a name.
NO_NAME = "no-name"


def has_name(r: Recording, name: str) -> bool:
    """Is this a recording WITHOUT an ID that carries this name (or, for "no-name", none)?"""
    if r.patient:
        return False
    return same(r.name, name) if r.name else same(name, NO_NAME)


def same(a: str, b: str) -> bool:
    """IDs and names match whatever their capitals and spaces."""
    return "".join(a.split()).casefold() == "".join(b.split()).casefold()


def test_of(meta: dict) -> str:
    measurement = meta.get("measurement") or {}
    if measurement.get("test") in TESTS:
        return measurement["test"]
    if (measurement.get("protocol") or {}).get("id") == "hand-range-of-motion":
        return "rom" # before 0.9
    return "play"


def find_recordings(folders, everywhere=()) -> list:
    """
    All complete recordings, oldest first. `folders` are searched on the top
    level only (Downloads can be huge), `everywhere` with their sub-folders.
    A recording that is in two places counts once.
    """
    paths = []
    for folder in folders:
        paths += sorted(Path(folder).expanduser().glob("fingertip_*_meta.json"))
    for folder in everywhere:
        paths += sorted(Path(folder).expanduser().rglob("fingertip_*_meta.json"))
    found, seen = [], set()
    for path in paths:
        base = str(path)[: -len("_meta.json")]
        if not Path(base + "_frames.csv").exists():
            continue
        try:
            meta = json.loads(path.read_text(encoding="utf-8"))
            session = meta["session"]
            start = started_local_of(meta)[0]
            patient, name = session_who(meta)
        except (ValueError, KeyError, TypeError, AttributeError, OSError):
            print(f"Skipped an info file that could not be read: {path.name}")
            continue
        if start is None:
            print(f"Skipped a recording without a date: {path.name}")
            continue
        started_at = str(session.get("startedAt") or start)
        same_take = (started_at, session.get("frameCount"), test_of(meta))
        if same_take in seen:
            continue
        seen.add(same_take)
        result = (meta.get("measurement") or {}).get("result") or {}
        found.append(Recording(base, patient, name, test_of(meta), start, started_at, result.get("completed") is not False))
    return sorted(found, key=lambda r: r.start)


def list_people(recordings: list) -> list:
    """[(label, key, recordings)] : one entry per patient ID, then one per name without an ID."""
    people = []
    for r in recordings:
        key = ("id", "".join(r.patient.split()).casefold()) if r.patient else ("name", "".join(r.name.split()).casefold())
        for person in people:
            if person[1] == key:
                person[2].append(r)
                break
        else:
            people.append((r.patient or r.name or NO_NAME, key, [r]))
    return sorted(people, key=lambda p: p[1])


def choose(recordings: list, who: str, also_names=()) -> tuple:
    """(label for the reports, recordings) of one person. By ID first, then by name."""
    chosen = [r for r in recordings if r.patient and same(r.patient, who)]
    label = chosen[-1].patient if chosen else who
    if not chosen:
        chosen = [r for r in recordings if has_name(r, who)]
        label = (chosen[-1].name or NO_NAME) if chosen else who
    for name in also_names: # older recordings, from before there were IDs
        chosen += [r for r in recordings if has_name(r, name) and r not in chosen]
    return label, sorted(chosen, key=lambda r: r.start)


# ------------------------------------------------------------------------------
#  Measuring one recording (the same code as the single reports)
# ------------------------------------------------------------------------------

def measure(recording: Recording) -> None:
    session = load_session(recording.base)
    recording.frames = len(session.frames)
    recording.rate = session.frame_rate
    test = recording.test
    if test == "rom":
        results = range_of_motion.analyse(session)
        recording.problem = " ".join(results["warnings"])
        rows = [(hand, task, f"{name}.{stat}", value, unit)
                for hand, task, name, stat, value, unit, _ in range_of_motion.result_rows(results)]
    elif test == "tapping":
        rows = tapping.result_rows(tapping.analyse(session))
    elif test == "rhythm":
        results = rhythm.analyse(session)
        rows = rhythm.result_rows(results)
        if results:
            recording.condition = f"{results['tempo_bpm']:.0f} BPM"
    elif test == "independence":
        rows = independence.result_rows(independence.analyse(session))
    else:
        rows = [row for row in tremor.result_rows(tremor.analyse(session)) if not row[1].startswith("hand window")]
    recording.rows = rows
    for hand, task, name, value, _ in rows:
        value = float(value) if value is not None else np.nan
        numbers = recording.numbers.setdefault(hand, {})
        numbers[(task, name)] = value
        if test == "tapping":
            numbers[(None, name)] = value # one task per hand
    if not rows:
        recording.problem = "nothing could be measured"


# ------------------------------------------------------------------------------
#  Days, change and the usual range
# ------------------------------------------------------------------------------

def day_averages(recordings: list, m: Measure, hand: str) -> tuple:
    """(dates, averages, tests per day) for one measure; days without a value are left out."""
    days = {}
    for r in recordings:
        value = m.find(r.numbers[hand]) if hand in r.numbers else np.nan
        if np.isfinite(value):
            days.setdefault(r.start.date(), []).append(value)
    dates = sorted(days)
    return dates, np.array([np.mean(days[d]) for d in dates]), [len(days[d]) for d in dates]


def usual_range(earlier: np.ndarray, signed: bool = False):
    """(low, high) where a new day is expected, from the earlier days; None if they are too few or all equal."""
    n = len(earlier)
    if n < MIN_EARLIER_DAYS:
        return None
    spread = float(np.std(earlier, ddof=1))
    if spread <= 1e-9:
        return None
    half = student_t(n - 1) * spread * np.sqrt(1 + 1 / n)
    low, high = float(np.mean(earlier) - half), float(np.mean(earlier) + half)
    return (low if signed else max(low, 0.0)), high # a speed or a size cannot be below zero


def student_t(degrees_of_freedom: int) -> float:
    return T_TABLE[degrees_of_freedom - 1] if degrees_of_freedom <= len(T_TABLE) else 1.96


def trend(dates: list, values: np.ndarray) -> str:
    """"rising" or "falling" when a straight line through the days clearly slopes, else ""."""
    n = len(values)
    if n < MIN_EARLIER_DAYS + 1:
        return ""
    x = np.array([(d - dates[0]).days for d in dates], dtype=float)
    x -= x.mean()
    y = values - values.mean()
    if np.sum(y * y) <= 1e-18:
        return ""
    slope = np.sum(x * y) / np.sum(x * x)
    error = np.sqrt(np.sum((y - slope * x) ** 2) / (n - 2) / np.sum(x * x))
    if abs(slope) <= student_t(n - 2) * error:
        return ""
    return "rising" if slope > 0 else "falling"


def compare(dates: list, values: np.ndarray, signed: bool = False) -> dict:
    result = {"first": values[0], "latest": values[-1], "change": values[-1] - values[0], "range": usual_range(values[:-1], signed), "outside": "", "trend": trend(dates, values)}
    if result["range"]:
        low, high = result["range"]
        result["outside"] = "above" if values[-1] > high else "below" if values[-1] < low else ""
    return result


def show(value: float, decimals: int, plus: bool = False) -> str:
    """A rounded number as text, without a "-0"."""
    return f"{round(value, decimals) + 0.0:{'+' if plus else ''}.{decimals}f}"


def groups_of(recordings: list) -> list:
    """[((test, condition), recordings)] in the order of TESTS."""
    groups = {}
    for r in recordings:
        groups.setdefault(r.group, []).append(r)
    return sorted(groups.items(), key=lambda g: (list(TESTS).index(g[0][0]), g[0][1]))


def group_title(group: tuple) -> str:
    return TESTS[group[0]] + (f" at {group[1]}" if group[1] else "")


# ------------------------------------------------------------------------------
#  The text report
# ------------------------------------------------------------------------------

def report_text(label: str, used: list, left_out: list) -> str:
    dates = sorted({r.start.date() for r in used})
    lines = [f"History of {label}", ""]
    if not dates:
        return "\n".join(lines + ["No finished tests to compare yet."] + left_out_lines(left_out))
    span = long_date(dates[0]) if len(dates) == 1 else f"{long_date(dates[0])} to {long_date(dates[-1])}"
    lines.append(f"{len(used)} test{'s' * (len(used) != 1)} on {len(dates)} day{'s' * (len(dates) != 1)}, {span}")
    if len(dates) == 1:
        lines.append("Change can be shown once there are tests on a second day.")

    notable, steady = [], []
    for group, recordings in groups_of(used):
        days = sorted({r.start.date() for r in recordings})
        lines += ["", f"{group_title(group).upper()}   {len(recordings)} test{'s' * (len(recordings) != 1)}, {len(days)} day{'s' * (len(days) != 1)}",
                  f"  {'':<32} {'hand':<6} {'first':>8} {'latest':>8} {'change':>8}   {'usual range':<18}"]
        for m in MEASURES[group[0]]:
            for hand in HANDS:
                dates_seen, values, _ = day_averages(recordings, m, hand)
                if not len(values):
                    continue
                c = compare(dates_seen, values, m.signed)
                d = m.decimals
                change = show(c['change'], d, plus=True) if len(values) > 1 else "-"
                usual = f"{show(c['range'][0], d)} to {show(c['range'][1], d)}" if c["range"] else "-"
                # Say so when this measure is missing on the newest day of the test.
                stale = "" if dates_seen[-1] == days[-1] else f"  (latest is from {long_date(dates_seen[-1])})"
                marks = ", ".join(word for word in (c["outside"], c["trend"]) if word)
                mark = f"<- {marks}" if marks else ""
                lines.append(f"  {m.label:<32} {hand:<6} {show(c['first'], d):>8} {show(c['latest'], d):>8} {change:>8}   {usual:<18}{mark}{stale}".rstrip())
                if c["outside"] and not stale:
                    meaning = m.up_means if c["outside"] == "above" else m.down_means
                    notable.append(f"  {group_title(group)}, {m.label.strip().lower()}, {hand} hand: {show(c['latest'], d)} {m.unit}, "
                                   f"{c['outside']} the usual {usual} ({meaning})")

                if c["trend"]:
                    meaning = m.up_means if c["trend"] == "rising" else m.down_means
                    steady.append(f"  {group_title(group)}, {m.label.strip().lower()}, {hand} hand: from {show(c['first'], d)} to {show(c['latest'], d)} {m.unit} ({meaning})")

    lines += ["", "OUTSIDE THE USUAL RANGE ON THE NEWEST DAY"]
    enough = any(len({r.start.date() for r in rs}) > MIN_EARLIER_DAYS for _, rs in groups_of(used))
    if notable:
        lines += notable
    elif enough:
        lines.append("  Nothing.")
    else:
        lines.append(f"  Not known yet: this needs the same test on at least {MIN_EARLIER_DAYS + 1} days.")

    if steady:
        lines += ["", "STEADY CHANGE OVER ALL DAYS"] + steady
    if notable or steady:
        lines += ["", "Each of these can also happen by chance, about 1 time in 20 per number. Look for changes that repeat."]

    notes = checks(used)
    if notes:
        lines += ["", "CHECK THESE"] + [f"  {note}" for note in notes]
    lines += left_out_lines(left_out)
    lines += ["", "The thumb touches of the range of motion test are not followed here: the camera's",
              "depth estimate is not reliable enough for them yet.",
              "Camera estimates, for comparing over time. Not a diagnosis."]
    return "\n".join(lines)


def left_out_lines(left_out: list) -> list:
    if not left_out:
        return []
    return ["", "NOT USED"] + [f"  {TESTS[r.test]}, {long_date(r.start.date())} {r.start:%H:%M}: {r.problem}" for r in left_out]


def checks(used: list) -> list:
    """Things that could make days hard to compare, or mean that recordings of two people got mixed."""
    notes = []
    names = Counter(" ".join(r.name.split()).casefold() for r in used if r.name)
    if len(names) > 1:
        notes.append(f"These recordings carry {len(names)} different names. Is the ID right on all of them? "
                     "(history_all.csv lists the recordings.)")
    rates = [r.rate for r in used if np.isfinite(r.rate)]
    if rates and max(rates) > 1.25 * min(rates):
        notes.append(f"The frame rate differed: {min(rates):.0f} to {max(rates):.0f} pictures per second. "
                     "Timing and tremor numbers may differ because of that.")
    for r in used:
        if r.problem:
            notes.append(f"{TESTS[r.test]}, {long_date(r.start.date())} {r.start:%H:%M}: {r.problem}")
    return notes


# ------------------------------------------------------------------------------
#  The tables
# ------------------------------------------------------------------------------

def number_text(value) -> str:
    value = float(value)
    return f"{value:.4f}" if np.isfinite(value) else ""


def write_days(label: str, used: list, path: Path) -> None:
    with open(path, "w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(["patient", "test", "condition", "date", "hand", "measure", "value", "unit", "tests_that_day"])
        for (test, condition), recordings in groups_of(used):
            for m in MEASURES[test]:
                for hand in HANDS:
                    for date, value, count in zip(*day_averages(recordings, m, hand)):
                        writer.writerow([label, test, condition, date.isoformat(), hand, m.key, number_text(value), m.unit, count])


def write_all(label: str, used: list, path: Path) -> None:
    # The file names can hold a person's name, so only the date and time part of them is written.
    with open(path, "w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(["patient", "date", "time", "started_at", "recording", "test", "condition", "frames_per_second", "hand", "task", "measure", "value", "unit"])
        for r in used:
            for hand, task, name, value, unit in r.rows:
                writer.writerow([label, f"{r.start:%Y-%m-%d}", f"{r.start:%H:%M:%S}", r.started_at, f"{r.start:%Y%m%d_%H%M%S}", r.test, r.condition,
                                 f"{r.rate:.1f}", hand, task, name, number_text(value), unit])


# ------------------------------------------------------------------------------
#  The picture
# ------------------------------------------------------------------------------

COLORS = {"left": "#4c78a8", "right": "#f58518"} # the same as in every other report
MARKERS = {"left": "o", "right": "s"} #            told apart without colour too
INK, SOFT = "#222222", "#666666"


def make_figure(label: str, used: list):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.dates as mdates
    import matplotlib.pyplot as plt
    from matplotlib.lines import Line2D
    from matplotlib.patches import Patch

    # One row per test, one small graph per main number.
    rows = [(group, recordings, [m for m in MEASURES[group[0]] if m.picture]) for group, recordings in groups_of(used)]
    columns = max(len(ms) for _, _, ms in rows)
    height = 2.7 * len(rows) + 1.5
    fig, axes = plt.subplots(len(rows), columns, figsize=(4.4 * columns, height), squeeze=False)
    dates = sorted({r.start.date() for r in used})
    first, last = mdates.date2num(dates[0]), mdates.date2num(dates[-1])
    margin = max(1.0, (last - first) * 0.06)
    any_band = False
    # Dates under the days that have tests, leaving out those that would run into each other.
    date_ticks = [last]
    for day in reversed(mdates.date2num(dates)):
        if date_ticks[-1] - day >= (last - first + 3.1 * margin) / 6:
            date_ticks.append(day)

    for row, (group, recordings, measures) in enumerate(rows):
        for column in range(columns):
            ax = axes[row, column]
            if column >= len(measures):
                ax.set_visible(False)
                continue
            m = measures[column]
            newest = []
            for k, hand in enumerate(HANDS):
                days, values, _ = day_averages(recordings, m, hand)
                if not len(values):
                    continue
                x = mdates.date2num(days)
                ax.plot(x, values, color=COLORS[hand], lw=2, marker=MARKERS[hand], ms=7, mec="white", mew=1.2, zorder=3)
                # Every single test as a faint dot, when a day has several.
                singles = [(mdates.date2num(r.start.date()), m.find(r.numbers[hand])) for r in recordings if hand in r.numbers]
                if len(singles) > len(values):
                    ax.plot(*zip(*singles), ls="", marker=".", ms=5, color=COLORS[hand], alpha=0.45, zorder=2)
                # The usual range, as a bar beside the newest day.
                band = usual_range(values[:-1], m.signed)
                if band:
                    any_band = True
                    at = last + margin * (0.9 + 0.7 * k)
                    ax.plot([at, at], band, color=COLORS[hand], lw=6, alpha=0.35, solid_capstyle="butt", zorder=1)
                # The newest value is also written in figures, beside the bars (below).
                newest.append(values[-1])
            low, high = ax.get_ylim()
            if high - low < m.least_span:
                middle = (low + high) / 2
                low, high = middle - m.least_span / 2, middle + m.least_span / 2
                if low < 0 and not m.signed:
                    low, high = -0.03 * m.least_span, m.least_span
            ax.set_ylim(low, high)
            newest.sort()
            heights = list(newest)
            if len(heights) == 2 and heights[1] - heights[0] < 0.08 * (high - low): # keep the two figures apart
                middle = sum(heights) / 2
                heights = [middle - 0.04 * (high - low), middle + 0.04 * (high - low)]
            for value, y in zip(newest, heights):
                ax.annotate(show(value, m.decimals), (last + margin * 2.2, y), fontsize=8, va="center", color=INK, annotation_clip=False)
            ax.set_title(f"{group_title(group)}\n{m.label} ({m.unit})", fontsize=9.5, loc="left", color=INK)
            ax.set_xlabel(f"higher = {m.up_means}", fontsize=8, color=SOFT)
            ax.set_xlim(first - margin, last + margin * 2.1)
            ax.set_xticks(date_ticks)
            ax.xaxis.set_major_formatter(mdates.DateFormatter("%d %b" if dates[0].year == dates[-1].year else "%d %b %y"))
            ax.tick_params(labelsize=8, colors=SOFT)
            ax.grid(axis="y", color="#e6e6e6", lw=0.8)
            ax.set_axisbelow(True)
            ax.spines[["top", "right"]].set_visible(False)
            ax.spines[["left", "bottom"]].set_color("#bbbbbb")

    handles = [Line2D([], [], color=COLORS[h], marker=MARKERS[h], lw=2, ms=7, mec="white", label=f"{h} hand") for h in HANDS]
    if any_band:
        handles.append(Patch(color="#aaaaaa", label="usual range, from the earlier days"))
    inch = 1 / height
    fig.suptitle(f"History of {label}", x=0.02, y=1 - 0.12 * inch, ha="left", va="top", fontsize=14, color=INK)
    fig.legend(handles=handles, loc="upper left", bbox_to_anchor=(0.012, 1 - 0.42 * inch), ncol=3, fontsize=9, frameon=False)
    fig.text(0.02, 0.1 * inch, "Each point is the average of one day. Camera estimates, for comparing over time. Not a diagnosis.",
             fontsize=8, color=SOFT)
    fig.tight_layout(rect=(0, 0.3 * inch, 1, 1 - 0.5 * inch), h_pad=1.6)
    return fig


# ------------------------------------------------------------------------------
#  Putting it together
# ------------------------------------------------------------------------------

def folder_name(label: str) -> str:
    """An ID made safe for a folder name."""
    return re.sub(r"[^\w]+", "-", label).strip("-") or "person"


def make_history(label: str, recordings: list, out: Path, picture: bool = True, quiet: bool = False) -> tuple:
    """Measure, write the four files into `out`, return (used recordings, report text)."""
    tests = [r for r in recordings if r.test in TESTS]
    used, left_out = [], []
    for k, r in enumerate(tests, start=1):
        if not r.completed:
            r.problem = "stopped before the end"
            left_out.append(r)
            continue
        if not quiet:
            print(f"  measuring {k} of {len(tests)}: {TESTS[r.test]}, {r.start:%Y-%m-%d %H:%M}", flush=True)
        try:
            measure(r)
        except Exception as error: # one damaged file must not hide the rest
            r.problem = "could not be read"
            print(f"    could not be read: {error}")
            left_out.append(r)
            continue
        (used if r.rows else left_out).append(r)
    text = report_text(label, used, left_out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "history_report.txt").write_text(text + "\n", encoding="utf-8")
    write_days(label, used, out / "history_days.csv")
    write_all(label, used, out / "history_all.csv")
    png = out / "history_report.png"
    png.unlink(missing_ok=True) # never leave an old picture beside new numbers
    if picture and used:
        make_figure(label, used).savefig(png, dpi=110)
    return used, text


def print_people(people: list) -> None:
    print("People with test recordings:\n")
    for label, (kind, _), recordings in people:
        tests = [r for r in recordings if r.test in TESTS]
        days = len({r.start.date() for r in tests})
        who = label if kind == "id" else f"{label}   ({'neither ID nor name' if label == NO_NAME else 'a name, no patient ID'})"
        print(f"  {who:<40} {len(tests):>3} test{' ' if len(tests) == 1 else 's'} on {days} day{'s' * (days != 1)}")
    print("\nType one of them, for example:  npm run history " + quoted(people[0][0]))


def quoted(text: str) -> str:
    return f'"{text}"' if " " in text else text


def main() -> int:
    parser = argparse.ArgumentParser(description="One person's Fingertip Synth tests over time.")
    parser.add_argument("who", nargs="?", default="", help="patient ID, or a name for recordings without an ID. Leave out for a list")
    parser.add_argument("--who", dest="who_option", default="", help=argparse.SUPPRESS) # for npm: also takes an ID such as -5
    parser.add_argument("--folder", action="append", default=[], help="folder with recordings, without its sub-folders (can be repeated)")
    parser.add_argument("--everywhere", action="append", default=[], help="folder with recordings, with its sub-folders (can be repeated)")
    parser.add_argument("--also-name", action="append", default=[], help="also use recordings without an ID that carry this name")
    parser.add_argument("--out", help="folder for the results (default: fingertip-history in the first folder)")
    parser.add_argument("--no-picture", action="store_true", help="skip the picture")
    arguments = parser.parse_args()
    if not arguments.folder and not arguments.everywhere:
        arguments.folder = ["~/Downloads"]

    recordings = find_recordings(arguments.folder, arguments.everywhere)
    people = [p for p in list_people(recordings) if any(r.test in TESTS for r in p[2])]
    searched = "\n  ".join(str(Path(f).expanduser()) for f in arguments.folder + arguments.everywhere)
    if not people:
        print(f"No test recordings found in:\n  {searched}")
        return 1
    who = (arguments.who_option or arguments.who).strip()
    if not who:
        if len(people) > 1:
            print_people(people)
            return 0
        who = people[0][0]

    label, chosen = choose(recordings, who, arguments.also_name)
    if not any(r.test in TESTS for r in chosen):
        print(f"No test recordings of {who} in:\n  {searched}\n")
        print_people(people)
        return 1
    for name in arguments.also_name:
        if not any(has_name(r, name) for r in recordings):
            print(f"Note: no recordings without an ID were found for {name}.")
    out = Path(arguments.out or Path((arguments.folder + arguments.everywhere)[0]) / "fingertip-history").expanduser() / folder_name(label)
    _, text = make_history(label, chosen, out, picture=not arguments.no_picture)
    print("\n" + text)
    # Older recordings of the same person that have no ID yet.
    names = {" ".join(r.name.split()) for r in chosen if r.name}
    loose = [r for r in recordings if not r.patient and r.test in TESTS and r not in chosen and any(same(r.name, n) for n in names)]
    if loose:
        print(f"\n{len(loose)} more test{'s' * (len(loose) != 1)} with the name {loose[0].name} but no ID. To add them:"
              f"  npm run history {quoted(label)} {quoted(loose[0].name)}")
    nameless = [r for r in recordings if not r.patient and not r.name and r.test in TESTS and r not in chosen]
    if nameless:
        print(f"\n{len(nameless)} test{'s' * (len(nameless) != 1)} here with neither an ID nor a name. If all of them are this person's:"
              f"  npm run history {quoted(label)} {NO_NAME}")
    print(f"\nSaved in: {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
