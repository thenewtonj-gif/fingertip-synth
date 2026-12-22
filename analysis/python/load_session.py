"""
===============================================================================
 load_session.py  -  READ A FINGERTIP SYNTH RECORDING INTO PYTHON
===============================================================================
 WHAT THIS FILE DOES
   Opens the two files of one recording (the ..._frames.csv data file and the
   ..._meta.json info file) and hands them back as one tidy "session" object,
   with a few helpers for the things every analysis needs first:

       session = load_session("sessions/fingertip_20261219_184033")

       session.t                                  time of every frame, in seconds
       session.landmark("right", "index_tip")     x, y, z of one point over time
       session.position("right", "index_tip")     the same point in honest units
       session.speed("right", "index_tip")        how fast it moves
       session.present("left")                    was the hand in view?
       session.markers                            times of your markers, in seconds
       session.person                             the name typed into the app's Name box
       session.patient                            the patient ID typed into the app ("" if none)
       session.date_text, session.time_text       when it was recorded: "Sun 20 Dec 2026", "14:05"
       session.title                              all three: "Alex  -  Sun 20 Dec 2026, 14:05"
       session.resample(values, rate_hz=60)       put values on an even time grid

 WHAT THE NUMBERS MEAN
   The file format is described in docs/DATA_FORMAT.md. Read that page once.
   This loader follows it and nothing else, so it works with any recording
   the app makes, on any computer.

 WHAT YOU NEED
   Python 3.9 or newer with numpy and pandas:   pip install -r requirements.txt

 SPACE FOR LATER MODULES
   Keep this file small and dependable. New analyses (tremor, tapping, range
   of motion, smoothness) belong in their own files that start with
   "from load_session import load_session". See the README in this folder.
===============================================================================
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd

# ------------------------------------------------------------------------------
#  Names from the file format (docs/DATA_FORMAT.md)
# ------------------------------------------------------------------------------

FORMAT_NAME = "fingertip-synth-session"

#: The major version of the format this loader understands.
SUPPORTED_MAJOR_VERSION = 1

HANDS = ("left", "right")

#: The 21 points of a hand, in file order.
LANDMARKS = (
    "wrist",
    "thumb_cmc", "thumb_mcp", "thumb_ip", "thumb_tip",
    "index_mcp", "index_pip", "index_dip", "index_tip",
    "middle_mcp", "middle_pip", "middle_dip", "middle_tip",
    "ring_mcp", "ring_pip", "ring_dip", "ring_tip",
    "pinky_mcp", "pinky_pip", "pinky_dip", "pinky_tip",
)

#: Day and month names for dates in reports (fixed, so reports look the same on every computer).
DAY_NAMES = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
MONTH_NAMES = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")

#: The five fingertips, handy for loops.
FINGERTIPS = ("thumb_tip", "index_tip", "middle_tip", "ring_tip", "pinky_tip")


# ------------------------------------------------------------------------------
#  The session object
# ------------------------------------------------------------------------------

@dataclass
class Session:
    """One recording: the table of frames plus the information about it."""

    #: The data: one row per camera frame, columns named as in the file.
    frames: pd.DataFrame
    #: The contents of the info file, as nested Python dictionaries.
    meta: dict
    #: The beginning both file names share, e.g. "fingertip_20261219_184033".
    name: str

    # ----- time ----------------------------------------------------------------

    @property
    def t(self) -> np.ndarray:
        """Time of every frame in SECONDS, starting at 0."""
        return self.frames["t_ms"].to_numpy(dtype=float) / 1000.0

    @property
    def duration(self) -> float:
        """Seconds from the first to the last frame."""
        t = self.t
        return float(t[-1] - t[0]) if len(t) > 1 else 0.0

    @property
    def frame_rate(self) -> float:
        """Frames per second actually achieved (from the timestamps)."""
        return (len(self.t) - 1) / self.duration if self.duration > 0 else float("nan")

    # ----- the camera picture ----------------------------------------------------

    @property
    def aspect(self) -> float:
        """Picture width divided by height, e.g. 1.78 for 1280 x 720."""
        camera = self.meta["camera"]
        return camera["width"] / camera["height"]

    # ----- hands -----------------------------------------------------------------

    def present(self, hand: str) -> np.ndarray:
        """True for every frame in which this hand ("left" or "right") was found."""
        _check_hand(hand)
        return self.frames[f"{hand}_present"].to_numpy() == 1

    def landmark(self, hand: str, landmark: str) -> np.ndarray:
        """
        IMAGE coordinates of one point over time: an array with one row per
        frame and three columns x, y, z. Rows where the hand was not found
        are NaN ("not a number"), numpy's way of saying "missing".

        x and y are fractions of the camera picture (0..1), NOT mirrored.
        """
        _check_hand(hand)
        _check_landmark(landmark)
        columns = [f"{hand}_{landmark}_{axis}" for axis in ("x", "y", "z")]
        return self.frames[columns].to_numpy(dtype=float)

    def landmark_world(self, hand: str, landmark: str) -> np.ndarray:
        """
        WORLD coordinates of one point over time, in METRES from the centre of
        the hand: one row per frame, columns wx, wy, wz. Good for the SHAPE of
        the hand (finger lengths, joint angles), not for where it is.
        """
        _check_hand(hand)
        _check_landmark(landmark)
        columns = [f"{hand}_{landmark}_{axis}" for axis in ("wx", "wy", "wz")]
        return self.frames[columns].to_numpy(dtype=float)

    def position(self, hand: str, landmark: str, mirrored: bool = False) -> np.ndarray:
        """
        The flat position of one point in "picture heights": one row per frame,
        columns x and y. In this unit a step of 0.1 is the same real distance
        sideways as up and down, so distances and speeds come out right.

        mirrored=True flips x to match what the player saw on screen.
        """
        xyz = self.landmark(hand, landmark)
        x = 1.0 - xyz[:, 0] if mirrored else xyz[:, 0]
        return np.column_stack([x * self.aspect, xyz[:, 1]])

    def speed(self, hand: str, landmark: str) -> np.ndarray:
        """
        Speed of one point in picture heights per second, one value per frame.
        Computed from the real timestamps, so uneven frame spacing is handled.
        (This is the raw speed: it includes the tracker's jitter. Smooth the
        positions first if you need a calm curve.)
        """
        xy = self.position(hand, landmark)
        t = self.t
        if len(t) < 2:
            return np.full(len(t), np.nan)
        vx = np.gradient(xy[:, 0], t)
        vy = np.gradient(xy[:, 1], t)
        return np.hypot(vx, vy)

    # ----- even time grid ----------------------------------------------------------

    def resample(self, values: np.ndarray, rate_hz: float, max_gap: float = 0.25):
        """
        Put a signal on an evenly spaced time grid by straight-line
        interpolation. Needed before a spectrum or a digital filter.

        values    one number per frame (NaN where missing)
        rate_hz   samples per second of the new grid
        max_gap   gaps in the data longer than this many seconds stay missing
                  instead of being bridged by a straight line

        Returns (t_even, values_even).
        """
        t = self.t
        values = np.asarray(values, dtype=float)
        known = ~np.isnan(values)
        t_even = np.arange(t[0], t[-1], 1.0 / rate_hz)
        if known.sum() < 2:
            return t_even, np.full(len(t_even), np.nan)

        t_known = t[known]
        values_even = np.interp(t_even, t_known, values[known])

        # Blank out stretches that fall into a long gap between known samples.
        after = np.searchsorted(t_known, t_even, side="right")  # index of the next known sample
        before = np.clip(after - 1, 0, len(t_known) - 1)
        after = np.clip(after, 0, len(t_known) - 1)
        in_long_gap = (t_known[after] - t_known[before]) > max_gap
        outside = (t_even < t_known[0]) | (t_even > t_known[-1])
        values_even[in_long_gap | outside] = np.nan
        return t_even, values_even

    # ----- events ------------------------------------------------------------------

    @property
    def events(self) -> list:
        """Everything noted during the recording: markers and setting changes."""
        return list(self.meta.get("events", []))

    @property
    def markers(self) -> np.ndarray:
        """Times (in seconds) at which "Add marker" was pressed."""
        return np.array([e["t_ms"] / 1000.0 for e in self.events if e.get("type") == "marker"])

    @property
    def marker_labels(self) -> list:
        """The label of every marker, in the same order as `markers`."""
        markers = [e for e in self.events if e.get("type") == "marker"]
        return [str(e.get("label") or f"marker {number}") for number, e in enumerate(markers, start=1)]

    # ----- who and when (format 1.2) -----------------------------------------------

    @property
    def person(self) -> str:
        """The name typed into the app's Name box ("" if none, or a file older than format 1.2)."""
        return session_who(self.meta)[1]

    @property
    def patient(self) -> str:
        """The patient ID typed into the app ("" if none, or a file older than format 1.6)."""
        return session_who(self.meta)[0]

    @property
    def started_local(self):
        """
        When the recording started, as the recording computer's clock showed it
        (a datetime without a time zone), or None if the file does not say.

        Files from format 1.2 on store this directly (session.startedLocal).
        For older files it is worked out from the UTC time and the time zone;
        if Python does not know that time zone, the UTC time is returned and
        `started_is_utc` is True.
        """
        return self._local_start()[0]

    @property
    def started_is_utc(self) -> bool:
        """True when started_local could only be given in UTC (see started_local)."""
        return self._local_start()[1]

    @property
    def date_text(self) -> str:
        """The date of the recording, e.g. "Sun 20 Dec 2026" ("" if unknown)."""
        start = self.started_local
        if start is None:
            return ""
        return long_date(start)

    @property
    def time_text(self) -> str:
        """The local start time, e.g. "14:05" ("14:05 UTC" when only UTC is known; "" if unknown)."""
        start = self.started_local
        if start is None:
            return ""
        return f"{start.hour:02d}:{start.minute:02d}" + (" UTC" if self.started_is_utc else "")

    @property
    def title(self) -> str:
        """
        A heading for reports: name, date and time, e.g.
        "Alex  -  Sun 20 Dec 2026, 14:05". Without a name: the date and time
        only; without either: the file name. A patient ID comes first:
        "P001 (Alex)  -  Sun 20 Dec 2026, 14:05".
        """
        who = f"{self.patient} ({self.person})" if self.patient and self.person else self.patient or self.person
        when = ", ".join(part for part in (self.date_text, self.time_text) if part)
        parts = [part for part in (who, when) if part]
        return "  -  ".join(parts) if parts else self.name

    def _local_start(self):
        return started_local_of(self.meta)

    # ----- a short description -------------------------------------------------------

    def describe(self) -> str:
        """A few lines of plain text about this recording."""
        session = self.meta.get("session", {})
        camera = self.meta.get("camera", {})
        timing = self.meta.get("timing", {})
        gaps = np.diff(self.t) * 1000.0
        lines = [
            f"Session      {self.name}",
        ]
        if self.patient:
            lines.append(f"Patient ID   {self.patient}")
        if self.person:
            lines.append(f"Name         {self.person}")
        lines += [
            f"Recorded     {self.date_text or '?'}, {self.time_text or '?'}  ({session.get('timeZone', '?')})",
            f"Length       {self.duration:.2f} s, {len(self.frames)} frames, {self.frame_rate:.1f} frames per second",
            f"Camera       {camera.get('label', '?')}, {camera.get('width', '?')} x {camera.get('height', '?')}",
            f"Clock        {timing.get('source', '?')}",
        ]
        if len(gaps):
            lines.append(
                f"Frame gaps   median {np.median(gaps):.1f} ms, shortest {gaps.min():.1f} ms, longest {gaps.max():.1f} ms"
            )
        for hand in HANDS:
            seen = self.present(hand)
            lines.append(f"{hand.capitalize():<12} in view for {100.0 * seen.mean():.0f}% of the frames")
        check = self.meta.get("setupCheck")  # since app v0.8: light, frame rate, hands
        if isinstance(check, dict):
            notes = [f"{r.get('id')} {r.get('status')}" for r in check.get("results", []) if r.get("status") != "good"]
            lines.append(f"Setup check  {check.get('overall', '?')}" + (f"  ({', '.join(notes)})" if notes else ""))
        test = self.meta.get("measurement", {}).get("test") # since app v0.9: which guided test made this
        if not test and self.meta.get("measurement", {}).get("protocol", {}).get("id") == "hand-range-of-motion":
            test = "rom"
        if test:
            script = {"rom": "range_of_motion.py", "tapping": "tapping.py", "rhythm": "rhythm.py",
                      "independence": "independence.py", "tremor": "tremor.py"}.get(test, "?")
            lines.append(f"Test         {test}  (report: python {script} <this recording>)")
        markers = len(self.markers)
        lines.append(f"Events       {len(self.events)} ({markers} {'marker' if markers == 1 else 'markers'})")
        for time, label in zip(self.markers, self.marker_labels):
            lines.append(f"  marker     at {time:.2f} s: {label}")
        if session.get("notes"):
            lines.append("Notes        " + " ".join(str(session["notes"]).split())) # on one line
        return "\n".join(lines)


# ------------------------------------------------------------------------------
#  Loading
# ------------------------------------------------------------------------------

def load_session(path) -> Session:
    """
    Load one recording.

    `path` may be the data file, the info file, or just the beginning they
    share. All three of these load the same session:

        load_session("sessions/fingertip_20261219_184033_frames.csv")
        load_session("sessions/fingertip_20261219_184033_meta.json")
        load_session("sessions/fingertip_20261219_184033")
    """
    frames_path, meta_path, name = _find_files(Path(path))

    # ----- the info file ---------------------------------------------------------
    with open(meta_path, encoding="utf-8") as file:
        meta = json.load(file)

    if meta.get("format") != FORMAT_NAME:
        raise ValueError(f"{meta_path.name} is not a Fingertip Synth session (format is {meta.get('format')!r}).")
    version = str(meta.get("formatVersion", "0"))
    if int(version.split(".")[0]) != SUPPORTED_MAJOR_VERSION:
        raise ValueError(
            f"{meta_path.name} uses format version {version}. This loader understands version "
            f"{SUPPORTED_MAJOR_VERSION}.x. Check docs/DATA_FORMAT.md for what changed."
        )

    # ----- the data file ---------------------------------------------------------
    # pandas turns empty cells into NaN by itself, which is exactly what the
    # format means by an empty cell: "no measurement".
    frames = pd.read_csv(frames_path)

    # A quick sanity check that the file holds what the info file promises.
    expected = meta.get("columns", {}).get("count")
    if expected is not None and len(frames.columns) != expected:
        raise ValueError(f"{frames_path.name} has {len(frames.columns)} columns, but its info file says {expected}.")
    for column in ("frame", "t_ms", "left_present", "right_present"):
        if column not in frames.columns:
            raise ValueError(f"{frames_path.name} has no column called {column!r}.")

    return Session(frames=frames, meta=meta, name=name)


def find_sessions(folder) -> list:
    """The names of all recordings in a folder (and its sub-folders), oldest first."""
    names = []
    for frames_path in sorted(Path(folder).rglob("*_frames.csv")):
        beginning = str(frames_path)[: -len("_frames.csv")]
        if Path(beginning + "_meta.json").exists():
            names.append(beginning)
    return names


# ------------------------------------------------------------------------------
#  Small helpers
# ------------------------------------------------------------------------------

def session_who(meta: dict) -> tuple:
    """(patient ID, name) from an info file, "" where there is none."""
    session = meta.get("session", {})
    return tuple(" ".join(str(session.get(key) or "").split()) for key in ("patientId", "name"))


def long_date(day) -> str:
    """A date for reports, e.g. "Sun 20 Dec 2026"."""
    return f"{DAY_NAMES[day.weekday()]} {day.day} {MONTH_NAMES[day.month - 1]} {day.year}"


def started_local_of(meta: dict) -> tuple:
    """(local start time or None, True if it is only known in UTC), from an info file."""
    session = meta.get("session", {})
    local = session.get("startedLocal")
    if local:
        try:
            return datetime.fromisoformat(str(local)), False
        except ValueError:
            pass
    utc_text = session.get("startedAt")
    if not utc_text:
        return None, False
    try:
        utc = datetime.fromisoformat(str(utc_text).replace("Z", "+00:00"))
    except ValueError:
        return None, False
    if utc.tzinfo is None:
        utc = utc.replace(tzinfo=timezone.utc)
    offset = session.get("utcOffsetMinutes")
    if isinstance(offset, (int, float)):
        return (utc + timedelta(minutes=offset)).replace(tzinfo=None), False
    try:
        from zoneinfo import ZoneInfo
        return utc.astimezone(ZoneInfo(str(session.get("timeZone")))).replace(tzinfo=None), False
    except Exception:  # unknown zone, or no time zone data on this computer
        return utc.replace(tzinfo=None), True


def _find_files(path: Path):
    """Work out the two file names from whatever the user passed in."""
    text = str(path)
    for ending in ("_frames.csv", "_meta.json"):
        if text.endswith(ending):
            text = text[: -len(ending)]
    frames_path = Path(text + "_frames.csv")
    meta_path = Path(text + "_meta.json")
    for needed in (frames_path, meta_path):
        if not needed.exists():
            raise FileNotFoundError(
                f"Cannot find {needed}. A recording is two files that belong together: "
                "..._frames.csv and ..._meta.json."
            )
    return frames_path, meta_path, Path(text).name


def _check_hand(hand: str) -> None:
    if hand not in HANDS:
        raise ValueError(f"hand must be 'left' or 'right', not {hand!r}.")


def _check_landmark(landmark: str) -> None:
    if landmark not in LANDMARKS:
        raise ValueError(f"{landmark!r} is not a landmark. The landmarks are: {', '.join(LANDMARKS)}.")
