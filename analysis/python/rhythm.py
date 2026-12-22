"""
===============================================================================
 rhythm.py  -  REPORT ON A RHYTHM TEST (v0.9)
===============================================================================
 WHAT THIS FILE DOES
   Reads a recording made with the app's Rhythm test: tapping along with a
   metronome ("sync"), then keeping the same tempo alone ("continue").

   With the click
     asynchrony    how early or late each tap was compared with its click, in
                   ms. Most people tap slightly BEFORE the click (a negative
                   average, often -20 to -80 ms); that is normal.
     spread        how much that varies from tap to tap (standard deviation)
   On your own
     tempo         your tempo in beats per minute, and how far it was from
                   the metronome's (+ = rushing, - = dragging)
     evenness      variation of the gaps between taps (coefficient of
                   variation, in %; under about 5% is very steady)
     drift         whether you sped up or slowed down during the phase
                   (+ = slowing down, as % of the gap)

 HOW TO RUN IT
     python rhythm.py ~/Downloads/fingertip_Alex_20261221_101500
     python rhythm.py ../example_tests/fingertip_rhythm_example

   It writes ..._rhythm_results.csv and ..._rhythm_report.png next to it.

 TIMING, HONESTLY
   The clicks are saved at the moment they should be heard. Each tap's time
   is the moment the thumb-index gap was smallest (the touch), found between
   camera frames (about 33 ms apart at 30 fps) by fitting a parabola. Camera
   and sound delays that the browser does not report can still shift the
   asynchrony by a constant few tens of ms, so compare sessions recorded on
   the same computer, and trust tempo, evenness and drift the most.
===============================================================================
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

from load_session import HANDS, Session, load_session
from taps import _base, coefficient_of_variation, find_taps, fmt, frames_in, linear_slope, tap_gap, task_windows, write_results

SKIP_FIRST_BEATS = 3 #   taps near the first few clicks are "finding the beat", not counted
ITI_LOW, ITI_HIGH = 0.5, 1.8 # gaps outside this share of the click period are a missed or doubled tap


def beats(session: Session) -> np.ndarray:
    """Times of the clicks (seconds), from the recording's beat events."""
    return np.array(sorted(e["t_ms"] / 1000.0 for e in session.events if e.get("type") == "beat"))


def tempo_bpm(session: Session, beat_times: np.ndarray) -> float:
    result = session.meta.get("measurement", {}).get("result", {})
    if result.get("tempoBpm"):
        return float(result["tempoBpm"])
    return 60.0 / float(np.median(np.diff(beat_times))) if len(beat_times) > 1 else float("nan")


def analyse(session: Session) -> dict:
    windows = task_windows(session)
    beat_times = beats(session)
    if len(beat_times) < 4 or "sync" not in windows:
        return {}
    bpm = tempo_bpm(session, beat_times)
    period = 60.0 / bpm
    sync_spans = windows["sync"]
    cont_spans = windows.get("continue", [])
    keep = frames_in(session, sync_spans + cont_spans)

    # The tapping hand = the one with more taps (without any taps: the one seen more).
    found = {}
    for hand in HANDS:
        found[hand] = find_taps(session.t, np.where(keep, tap_gap(session, hand), np.nan))
    hand = max(HANDS, key=lambda h: (len(found[h]["time"]), int(np.sum(keep & session.present(h)))))
    taps = found[hand]["contact"] # the moment of touching, not the threshold crossing

    # ---- With the click: asynchrony of each tap to its nearest click ----
    counted_from = beat_times[min(SKIP_FIRST_BEATS, len(beat_times) - 1)] - period / 2
    last_beat = beat_times[-1]
    sync_taps = taps[(taps >= counted_from) & (taps <= last_beat + period / 2)]
    nearest = beat_times[np.argmin(np.abs(sync_taps[:, None] - beat_times[None, :]), axis=1)] if len(sync_taps) else np.array([])
    asynchrony = (sync_taps - nearest) * 1000
    good = np.abs(asynchrony) <= period * 500
    asynchrony = asynchrony[good]

    # ---- On your own: the taps after the last click ----
    cont_end = max((end for _, end in cont_spans), default=session.t[-1])
    cont_taps = taps[(taps > last_beat + period / 2) & (taps <= cont_end)]
    iti = np.diff(cont_taps)
    valid = (iti > ITI_LOW * period) & (iti < ITI_HIGH * period)
    iti_ok = iti[valid]
    iti_time = cont_taps[1:][valid]
    mean_iti = float(iti_ok.mean()) if len(iti_ok) else float("nan")
    phase_seconds = float(cont_taps[-1] - cont_taps[0]) if len(cont_taps) > 1 else float("nan")
    drift = linear_slope(iti_time, iti_ok) * phase_seconds / mean_iti * 100 if len(iti_ok) >= 3 else float("nan")

    return {
        "hand": hand,
        "tempo_bpm": bpm,
        "period_ms": period * 1000,
        "beats": len(beat_times),
        "sync_seconds": float(sum(end - start for start, end in sync_spans)),
        "sync_taps": int(len(sync_taps)),
        "mean_asynchrony_ms": float(asynchrony.mean()) if len(asynchrony) else float("nan"),
        "asynchrony_sd_ms": float(asynchrony.std(ddof=1)) if len(asynchrony) > 2 else float("nan"),
        "continue_taps": int(len(cont_taps)),
        "continue_mean_interval_ms": mean_iti * 1000,
        "continue_tempo_bpm": 60.0 / mean_iti if np.isfinite(mean_iti) else float("nan"),
        "tempo_error_pct": (period / mean_iti - 1) * 100 if np.isfinite(mean_iti) else float("nan"),
        "continue_interval_cv_pct": coefficient_of_variation(iti_ok) * 100,
        "drift_pct": drift,
        "missed_or_extra_taps": int(np.sum(~valid)),
        # for the picture
        "_beats": beat_times, "_taps": taps, "_sync_taps": sync_taps[good], "_asynchrony": asynchrony,
        "_iti_time": iti_time, "_iti": iti_ok,
    }


ROWS = [
    ("tempo_bpm", "Metronome", 0, " BPM", "beats per minute"),
    ("sync_seconds", "Time with the click", 1, " s", "s"),
    ("sync_taps", "Taps counted (with click)", 0, "", "count"),
    ("mean_asynchrony_ms", "Average timing to click", 0, " ms", "ms (negative = early)"),
    ("asynchrony_sd_ms", "Timing spread", 0, " ms", "ms"),
    ("continue_taps", "Taps on your own", 0, "", "count"),
    ("continue_tempo_bpm", "Your tempo", 1, " BPM", "beats per minute"),
    ("tempo_error_pct", "Tempo off by", 1, " %", "% (+ = rushing)"),
    ("continue_interval_cv_pct", "Evenness (variation)", 1, " %", "%"),
    ("drift_pct", "Drift over the phase", 1, " %", "% (+ = slowing down)"),
    ("missed_or_extra_taps", "Missed or extra taps", 0, "", "count"),
]


def report_text(session: Session, r: dict) -> str:
    lines = [session.title, "Rhythm test: tap with the click, then keep the beat alone", ""]
    if not r:
        return "\n".join(lines + ["No beats or no sync task found. Was this a rhythm test recording?"])
    lines.append(f"Tapping hand: {r['hand']}")
    for key, label, decimals, unit, _ in ROWS:
        lines.append(f"  {label:30}{fmt(r[key], decimals, unit):>14}")
    if not len(r["_taps"]):
        lines += ["", "No taps were found. Keep your palm facing the camera, with thumb and index finger",
                  "in the picture, and open the fingers clearly between taps."]
    lines += ["", "Taps are found from camera frames: compare sessions made the same way. Not a diagnosis."]
    return "\n".join(lines)


def result_rows(r: dict) -> list:
    return [(r["hand"], "rhythm", key, r[key], unit) for key, _, _, _, unit in ROWS] if r else []


def make_figure(session: Session, r: dict):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, axes = plt.subplots(3, 1, figsize=(10, 7.5))
    ax = axes[0]
    for b in r["_beats"]:
        ax.axvline(b, color="#bbb", lw=0.8)
    ax.plot(r["_taps"], np.ones(len(r["_taps"])), "v", color="#f58518", label="your taps")
    ax.set_yticks([])
    ax.set_title("Clicks (grey lines) and taps")
    ax.set_xlabel("time (s)")
    ax.legend(loc="upper right", fontsize=8)

    ax = axes[1]
    ax.axhline(0, color="#999", lw=0.8)
    ax.plot(r["_sync_taps"], r["_asynchrony"], "o-", ms=3, lw=1, color="#4c78a8")
    ax.set_ylabel("ms (− early, + late)")
    ax.set_title("With the click: each tap's timing")

    ax = axes[2]
    ax.axhline(r["period_ms"], color="#999", lw=0.8, ls="--", label="metronome")
    ax.plot(r["_iti_time"], r["_iti"] * 1000, "o-", ms=3, lw=1, color="#54a24b", label="your gaps")
    ax.set_ylabel("gap between taps (ms)")
    ax.set_xlabel("time (s)")
    ax.set_title("On your own: gaps between taps")
    ax.legend(loc="upper right", fontsize=8)
    for a in axes:
        a.grid(alpha=0.3)
    fig.suptitle(f"{session.title}  -  rhythm")
    fig.tight_layout()
    return fig


def main() -> None:
    parser = argparse.ArgumentParser(description="Report on a Fingertip Synth rhythm test.")
    parser.add_argument("session", help="path of the recording: either of its two files, or the beginning they share")
    parser.add_argument("--no-picture", action="store_true", help="skip the picture")
    arguments = parser.parse_args()

    session = load_session(arguments.session)
    r = analyse(session)
    print(report_text(session, r))
    base = _base(str(arguments.session))
    csv_path = Path(base + "_rhythm_results.csv")
    write_results(session, result_rows(r), csv_path)
    print(f"\nSaved the numbers: {csv_path}")
    if not arguments.no_picture and r:
        png_path = Path(base + "_rhythm_report.png")
        make_figure(session, r).savefig(png_path, dpi=110)
        print(f"Saved the picture: {png_path}")


if __name__ == "__main__":
    main()
