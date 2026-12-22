"""
===============================================================================
 tremor.py  -  TREMOR AND STEADINESS WHILE PLAYING (v0.9)
===============================================================================
 WHAT THIS FILE DOES
   Reads a recording (made with "Record while playing" in the Measure
   section, but any recording works) and measures, for each hand:

     tremor size      how much the hand shakes, in mm: the typical (RMS)
                      movement faster than 3.5 Hz. Playing movements are
                      slower than that, so they are left out.
     tremor frequency the main shaking speed in Hz (shakes per second)
     regularity       how much of that fast movement sits at one frequency
                      (0..1). A real tremor is regular (often above 0.4);
                      tracker jitter is spread out (low).
     still vs moving  tremor size while the hand is held fairly still (a
                      posture tremor) and while it moves (an action tremor)
     over time        tremor size in 10-second windows, to see changes
                      during the minutes of playing (fatigue, warming up)

   It looks at two points: the HAND (the middle finger's knuckle) and the
   FINGERTIP (index tip, which also shows finger tremor).

 HOW TO RUN IT
     python tremor.py ~/Downloads/fingertip_Alex_20261221_101500
     python tremor.py ../example_tests/fingertip_tremor_example

   It writes ..._tremor_results.csv and ..._tremor_report.png next to it.

 HOW IT WORKS (for the curious)
   1. Picture positions are turned into mm with the hand itself as a ruler:
      the tracker's palm length in mm (world landmarks) divided by the palm
      length in the picture.
   2. Each hand's positions are put on an even time grid; stretches without
      the hand split the recording into pieces (pieces under 4 s are skipped).
   3. Each piece is filtered to keep only 3.5 Hz up to just under half the
      frame rate (an FFT filter, with the piece point-mirrored at its ends
      so the edges do not ring; the first and last second of each piece
      are still left out of the numbers).
   4. The spectrum (Welch's method: 4 s windows, Hann taper, half overlap)
      gives the main frequency.

 LIMITS, HONESTLY
   At 30 frames a second nothing above 15 Hz can be seen, and 10 to 12 Hz is
   unreliable, so normal physiological tremor (8 to 12 Hz) is at the edge.
   Tracker jitter looks like a tiny irregular tremor of a few tenths of a mm;
   values that small mean "nothing measurable". Parkinsonian rest tremor
   (4 to 6 Hz) and most essential tremor (4 to 8 Hz) are well within reach.
   A 60 or 120 fps camera makes this much better. Not a diagnosis.
===============================================================================
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

from load_session import HANDS, Session, load_session
from taps import _base, fmt, write_results

LOW_HZ = 3.5 #           tremor band starts here (playing is mostly slower)
SLOW_HZ = 3.0 #          "playing" movement is below this
TOP_SHARE = 0.95 #       tremor band ends at this share of half the frame rate
SEGMENT_MIN_S = 4.0 #    shorter pieces of recording are skipped
EDGE_S = 1.0 #           seconds left out at each end of a piece (filter edges)
WELCH_S = 4.0 #          spectrum window length
WINDOW_S = 10.0 #        time course window length
STILL_MM_S = 30.0 #      slow movement under this speed = "held still"
NOISE_FLOOR_MM = 0.3 #   tremor RMS below this is probably tracker jitter
PEAK_HALF_WIDTH_HZ = 0.75
POINTS = {"hand": "middle_mcp", "fingertip": "index_tip"}


def mm_per_picture_height(session: Session, hand: str) -> float:
    """The hand as a ruler: tracker palm length (mm) / picture palm length (picture heights)."""
    world = np.linalg.norm(session.landmark_world(hand, "middle_mcp") - session.landmark_world(hand, "wrist"), axis=1) * 1000
    image = np.linalg.norm(session.position(hand, "middle_mcp") - session.position(hand, "wrist"), axis=1)
    ratio = world / image
    ratio = ratio[np.isfinite(ratio) & (image > 0.02)]
    return float(np.median(ratio)) if len(ratio) else float("nan")


def segments(values: np.ndarray, rate: float) -> list:
    """(start, stop) index pairs of stretches with no missing values, at least SEGMENT_MIN_S long."""
    finite = np.isfinite(values)
    edges = np.diff(np.concatenate([[0], finite.astype(int), [0]]))
    starts, stops = np.where(edges == 1)[0], np.where(edges == -1)[0]
    return [(a, b) for a, b in zip(starts, stops) if (b - a) >= SEGMENT_MIN_S * rate]


def fft_filter(x: np.ndarray, rate: float, low: float | None, high: float | None) -> np.ndarray:
    """Keep frequencies between low and high (None = no limit). Mirrored ends, linear trend removed."""
    n = len(x)
    k = np.arange(n)
    slope, intercept = np.polyfit(k, x, 1)
    x = x - (slope * k + intercept)
    # Point-mirrored at both ends, so the signal AND its slope continue smoothly.
    padded = np.concatenate([2 * x[0] - x[::-1], x, 2 * x[-1] - x[::-1]])
    spectrum = np.fft.rfft(padded)
    freqs = np.fft.rfftfreq(len(padded), 1.0 / rate)
    keep = np.ones(len(freqs), dtype=bool)
    if low is not None:
        keep &= freqs >= low
    if high is not None:
        keep &= freqs <= high
    spectrum[~keep] = 0
    return np.fft.irfft(spectrum, len(padded))[n : 2 * n]


def welch(x: np.ndarray, rate: float) -> tuple:
    """Power spectrum by Welch's method. Returns (freqs, power, windows used)."""
    n = int(round(WELCH_S * rate))
    if len(x) < n:
        return None, None, 0
    taper = np.hanning(n)
    total, count = None, 0
    for start in range(0, len(x) - n + 1, n // 2):
        piece = x[start : start + n]
        piece = (piece - piece.mean()) * taper
        power = np.abs(np.fft.rfft(piece)) ** 2
        total = power if total is None else total + power
        count += 1
    return np.fft.rfftfreq(n, 1.0 / rate), total / count, count


def analyse_point(session: Session, hand: str, landmark: str, rate: float, mm: float) -> dict:
    xy = session.position(hand, landmark)
    t_even, x = session.resample(xy[:, 0], rate)
    _, y = session.resample(xy[:, 1], rate)
    high = TOP_SHARE * rate / 2
    tremor_x = np.full(len(t_even), np.nan)
    tremor_y = np.full(len(t_even), np.nan)
    slow_speed = np.full(len(t_even), np.nan)
    power_sum, windows, freqs = None, 0, None
    for a, b in segments(x + y, rate):
        tremor_x[a:b] = fft_filter(x[a:b], rate, LOW_HZ, high) * mm
        tremor_y[a:b] = fft_filter(y[a:b], rate, LOW_HZ, high) * mm
        sx = fft_filter(x[a:b], rate, None, SLOW_HZ) * mm
        sy = fft_filter(y[a:b], rate, None, SLOW_HZ) * mm
        slow_speed[a:b] = np.hypot(np.gradient(sx, 1 / rate), np.gradient(sy, 1 / rate))
        # The filter is least sure at the very ends of a piece: leave out EDGE_S at each end.
        edge = int(EDGE_S * rate)
        for signal in (tremor_x, tremor_y, slow_speed):
            signal[a : a + edge] = np.nan
            signal[b - edge : b] = np.nan
        for signal in (x[a:b], y[a:b]):
            f, p, count = welch(signal * mm, rate)
            if count:
                freqs = f
                power_sum = p * count if power_sum is None else power_sum + p * count
                windows += count

    magnitude2 = tremor_x**2 + tremor_y**2
    have = np.isfinite(magnitude2)
    result = {"seconds": float(have.sum() / rate)}
    if have.sum() < SEGMENT_MIN_S * rate:
        return result | {"rms_mm": np.nan, "peak_hz": np.nan, "regularity": np.nan, "still_rms_mm": np.nan, "moving_rms_mm": np.nan,
                         "still_share": np.nan, "_t": t_even, "_rms_windows": ([], [])}
    result["rms_mm"] = float(np.sqrt(np.mean(magnitude2[have])))
    still = have & (slow_speed < STILL_MM_S)
    moving = have & (slow_speed >= STILL_MM_S)
    result["still_share"] = float(still.sum() / have.sum())
    result["still_rms_mm"] = float(np.sqrt(np.mean(magnitude2[still]))) if still.sum() > rate else float("nan")
    result["moving_rms_mm"] = float(np.sqrt(np.mean(magnitude2[moving]))) if moving.sum() > rate else float("nan")

    band = (freqs >= LOW_HZ) & (freqs <= high)
    power = power_sum / windows
    peak = freqs[band][np.argmax(power[band])]
    near = band & (np.abs(freqs - peak) <= PEAK_HALF_WIDTH_HZ)
    result["peak_hz"] = float(peak)
    result["regularity"] = float(power[near].sum() / power[band].sum())

    # Time course in 10-second windows.
    starts, values = [], []
    step = int(WINDOW_S * rate)
    for i in range(0, len(t_even) - step + 1, step):
        part = magnitude2[i : i + step]
        if np.isfinite(part).mean() >= 0.5:
            starts.append(float(t_even[i]))
            values.append(float(np.sqrt(np.nanmean(part))))
    result["_rms_windows"] = (starts, values)
    result["_freqs"], result["_power"] = freqs, power
    return result


def analyse(session: Session) -> dict:
    rate = float(np.round(session.frame_rate))
    results = {"rate": rate, "top_hz": TOP_SHARE * rate / 2}
    for hand in HANDS:
        if session.present(hand).sum() < SEGMENT_MIN_S * rate:
            continue
        mm = mm_per_picture_height(session, hand)
        results[hand] = {name: analyse_point(session, hand, lm, rate, mm) for name, lm in POINTS.items()}
        results[hand]["mm_per_picture_height"] = mm
    return results


def band_name(hz: float) -> str:
    if not np.isfinite(hz):
        return ""
    if hz < 6:
        return "(4-6 Hz: the range of rest/parkinsonian tremor and slow essential tremor)"
    if hz < 8:
        return "(6-8 Hz: the range of essential tremor)"
    return "(8-12 Hz: the range of normal physiological tremor; near the camera's limit)"


ROWS = [
    ("seconds", "Seconds analysed", 0, " s", "s"),
    ("rms_mm", "Tremor size (RMS)", 2, " mm", "mm"),
    ("peak_hz", "Main frequency", 1, " Hz", "Hz"),
    ("regularity", "Regularity", 2, "", "0..1"),
    ("still_rms_mm", "  while held still", 2, " mm", "mm"),
    ("moving_rms_mm", "  while moving", 2, " mm", "mm"),
    ("still_share", "Share of time held still", 2, "", "0..1"),
]


def report_text(session: Session, results: dict) -> str:
    lines = [session.title, "Tremor and steadiness while playing", ""]
    lines.append(f"Frame rate {results['rate']:.0f} per second: tremor band {LOW_HZ}-{results['top_hz']:.1f} Hz.")
    if results["rate"] < 50:
        lines.append("At this frame rate tremor above about 10 Hz cannot be measured reliably.")
    for hand in HANDS:
        if hand not in results:
            lines += ["", f"{hand.capitalize()} hand: not enough time in the picture."]
            continue
        lines += ["", f"{hand.capitalize()} hand{'':22}{'hand':>12}{'fingertip':>12}"]
        for key, label, decimals, unit, _ in ROWS:
            values = [fmt(results[hand][p].get(key, np.nan), decimals, unit) for p in POINTS]
            lines.append(f"  {label:32}{values[0]:>12}{values[1]:>12}")
        main = results[hand]["hand"]
        rms, peak, regular = main.get("rms_mm", np.nan), main.get("peak_hz", np.nan), main.get("regularity", np.nan)
        if np.isfinite(rms) and rms < NOISE_FLOOR_MM:
            lines.append("  -> Below the tracker's noise level: no measurable tremor.")
        elif np.isfinite(rms) and regular >= 0.4:
            lines.append(f"  -> A regular rhythm at {peak:.1f} Hz {band_name(peak)}.")
        elif np.isfinite(rms):
            lines.append("  -> Some fast movement, but not at one steady frequency (jitter or irregular movement).")
    lines += ["", "Estimates from one camera, for comparing over time. Not a diagnosis."]
    return "\n".join(lines)


def result_rows(results: dict) -> list:
    rows = []
    for hand in HANDS:
        if hand not in results:
            continue
        for point in POINTS:
            for key, _, _, _, unit in ROWS:
                rows.append((hand, point, key, results[hand][point].get(key, np.nan), unit))
        for start, value in zip(*results[hand]["hand"]["_rms_windows"]):
            rows.append((hand, f"hand window {start:.0f} s", "rms_mm", value, "mm"))
    return rows


def make_figure(session: Session, results: dict):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    colors = {"left": "#4c78a8", "right": "#f58518"}
    fig, axes = plt.subplots(1, 2, figsize=(12, 4.2))
    for hand in HANDS:
        if hand not in results or "_freqs" not in results[hand]["hand"]:
            continue
        r = results[hand]["hand"]
        f = r["_freqs"]
        keep = f >= 1.0
        axes[0].semilogy(f[keep], r["_power"][keep], color=colors[hand], label=f"{hand} hand")
        starts, values = r["_rms_windows"]
        axes[1].plot(np.array(starts) + WINDOW_S / 2, values, "o-", color=colors[hand], label=f"{hand} hand")
    axes[0].axvspan(LOW_HZ, results["top_hz"], color="#eee", zorder=0)
    axes[0].set_xlabel("frequency (Hz)")
    axes[0].set_ylabel("power (mm², relative)")
    axes[0].set_title("Spectrum of hand movement (shaded = tremor band)")
    axes[1].axhline(NOISE_FLOOR_MM, color="#999", ls="--", lw=0.8, label="about the noise level")
    axes[1].set_xlabel("time (s)")
    axes[1].set_ylabel("tremor size, RMS (mm)")
    axes[1].set_title("Tremor size in 10-second windows")
    axes[1].set_ylim(bottom=0)
    for ax in axes:
        ax.grid(alpha=0.3)
        ax.legend(fontsize=8)
    fig.suptitle(f"{session.title}  -  tremor while playing")
    fig.tight_layout()
    return fig


def main() -> None:
    parser = argparse.ArgumentParser(description="Tremor and steadiness from a Fingertip Synth recording.")
    parser.add_argument("session", help="path of the recording: either of its two files, or the beginning they share")
    parser.add_argument("--no-picture", action="store_true", help="skip the picture")
    arguments = parser.parse_args()

    session = load_session(arguments.session)
    results = analyse(session)
    print(report_text(session, results))
    base = _base(str(arguments.session))
    csv_path = Path(base + "_tremor_results.csv")
    write_results(session, result_rows(results), csv_path)
    print(f"\nSaved the numbers: {csv_path}")
    if not arguments.no_picture:
        png_path = Path(base + "_tremor_report.png")
        make_figure(session, results).savefig(png_path, dpi=110)
        print(f"Saved the picture: {png_path}")


if __name__ == "__main__":
    main()
