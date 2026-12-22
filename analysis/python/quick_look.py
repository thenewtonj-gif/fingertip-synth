"""
===============================================================================
 quick_look.py  -  A FIRST LOOK AT ONE RECORDING
===============================================================================
 WHAT THIS FILE DOES
   Prints a short summary of a recording and saves one picture with six small
   graphs, so you can see at a glance whether a take is usable:

     1. where the fingertips went (as the player saw it on screen)
     2. the height of both index fingertips over time, with your markers
     3. the speed of both index fingertips over time
     4. the time between frames (is the camera running evenly?)
     5. when each hand was in view
     6. which rhythms are in the movement (a spectrum of each index fingertip)

   In every graph BLUE is the left hand and ORANGE is the right hand.

 HOW TO RUN IT
     python quick_look.py ../example_session/fingertip_20260101_120000
     python quick_look.py path/to/your/fingertip_YYYYMMDD_HHMMSS

   The picture is saved next to the recording as ..._quick_look.png.
   Add --show to also open it in a window.

 WHAT YOU NEED
     pip install -r requirements.txt      (numpy, pandas, matplotlib)

 THIS IS A STARTING POINT
   Copy this file when you begin a real analysis. The useful building blocks
   are the functions near the top: spectrum, strongest_rhythm,
   longest_complete_stretch, movement_spectrum and runs_of_true. The plotting
   below them is ordinary matplotlib.
===============================================================================
"""

from __future__ import annotations

import argparse

import numpy as np

from load_session import FINGERTIPS, HANDS, Session, load_session

# ------------------------------------------------------------------------------
#  How the picture looks. Change colours and sizes here, in one place.
# ------------------------------------------------------------------------------

#: One colour per hand, the same in every graph. This blue and orange stay
#: easy to tell apart for people with colour-blindness too (checked with a
#: colour checker). Each hand is also always named in words, in the key at
#: the top or beside its graph, so nobody has to rely on colour alone.
HAND_COLORS = {"left": "#257de0", "right": "#f47230"}

INK = "#191919" #       titles and the most important text
INK_SOFT = "#666666" #  axis labels, tick numbers, marker lines
AXIS_LINE = "#c2c2c2" # the two axis lines of each graph
GRID_LINE = "#e7e7e7" # the faint background grid
PAPER = "#ffffff" #     the background

#: The saved picture is 15 x 9 inches at this many dots per inch = 1650 x 990 pixels.
FIGURE_INCHES = (15, 9)
DPI = 110

#: Rhythms slower than this (in Hz) are treated as slow drifting of the hand
#: and left out of the spectrum graphs.
LOWEST_HZ = 0.5


def px(pixels: float) -> float:
    """
    matplotlib measures line widths in "points" (1/72 inch). This turns a
    width in screen pixels of the saved picture into points.
    """
    return pixels * 72.0 / DPI


#: matplotlib settings used while drawing the picture ("rc" settings). They
#: make the grid and axes faint so that the data stands out.
STYLE = {
    "figure.facecolor": PAPER,
    "axes.facecolor": PAPER,
    "savefig.facecolor": PAPER,
    "font.size": 9.5,
    "text.color": INK,
    "axes.titlesize": 10.5,
    "axes.titleweight": "bold",
    "axes.titlelocation": "left",
    "axes.titlecolor": INK,
    "axes.titlepad": 8,
    "axes.labelcolor": INK_SOFT,
    "axes.labelsize": 9,
    "axes.edgecolor": AXIS_LINE,
    "axes.linewidth": px(1),
    "axes.spines.top": False,
    "axes.spines.right": False,
    "axes.grid": True,
    "axes.axisbelow": True, # grid behind the data
    "grid.color": GRID_LINE,
    "grid.linewidth": px(1),
    "grid.linestyle": "-",
    "xtick.color": AXIS_LINE,
    "ytick.color": AXIS_LINE,
    "xtick.labelcolor": INK_SOFT,
    "ytick.labelcolor": INK_SOFT,
    "xtick.labelsize": 8.5,
    "ytick.labelsize": 8.5,
    "lines.linewidth": px(2),
    "lines.solid_capstyle": "round",
    "lines.solid_joinstyle": "round",
    "legend.frameon": False,
}


# ------------------------------------------------------------------------------
#  Building blocks (no drawing here: these are safe to reuse in any analysis)
# ------------------------------------------------------------------------------

def spectrum(values_even: np.ndarray, rate_hz: float):
    """
    How strongly each rhythm is present in an evenly sampled signal.

    Returns (frequencies in Hz, amplitudes in the signal's own unit).
    A clean shake of size A at 5 Hz shows up as a peak of height A at 5 Hz.

    The signal must be on an even time grid (see Session.resample) and must
    not contain missing values (see longest_complete_stretch).
    """
    values = np.asarray(values_even, dtype=float)
    values = values - values.mean() # remove the resting position
    window = np.hanning(len(values)) # fade in and out, to avoid edge artefacts
    transformed = np.fft.rfft(values * window)
    frequencies = np.fft.rfftfreq(len(values), d=1.0 / rate_hz)
    amplitudes = np.abs(transformed) * 2.0 / window.sum()
    return frequencies, amplitudes


def strongest_rhythm(frequencies: np.ndarray, amplitudes: np.ndarray, lowest_hz: float = LOWEST_HZ):
    """
    The tallest PEAK of a spectrum at or above `lowest_hz`.
    Returns (frequency in Hz, amplitude), or (nan, nan) if there is no peak.

    A peak is a point that is higher than both of its neighbours. That rule
    keeps the falling slope of a slow drift from being mistaken for a rhythm.
    """
    frequencies = np.asarray(frequencies, dtype=float)
    amplitudes = np.asarray(amplitudes, dtype=float)
    if len(amplitudes) < 3:
        return float("nan"), float("nan")

    is_peak = np.zeros(len(amplitudes), dtype=bool)
    is_peak[1:-1] = (amplitudes[1:-1] > amplitudes[:-2]) & (amplitudes[1:-1] >= amplitudes[2:])
    is_peak &= frequencies >= lowest_hz
    if not is_peak.any():
        return float("nan"), float("nan")

    best = np.argmax(np.where(is_peak, amplitudes, -np.inf))
    return float(frequencies[best]), float(amplitudes[best])


def dominant_frequency(values_even: np.ndarray, rate_hz: float, lowest_hz: float = LOWEST_HZ):
    """
    The strongest rhythm in an evenly sampled signal, in one step.
    Returns (frequency in Hz, amplitude). Slow drifts below `lowest_hz` are ignored.
    """
    frequencies, amplitudes = spectrum(values_even, rate_hz)
    return strongest_rhythm(frequencies, amplitudes, lowest_hz)


def longest_complete_stretch(values: np.ndarray):
    """
    The longest run without missing values, as a slice. A spectrum needs a
    stretch without holes; this finds the best one to use.
    """
    known = ~np.isnan(np.asarray(values, dtype=float))
    runs = runs_of_true(known)
    if not runs:
        return slice(0, 0)
    start, end = max(runs, key=lambda run: run[1] - run[0])
    return slice(start, end)


def runs_of_true(flags: np.ndarray) -> list:
    """
    Where the unbroken runs of True are in a list of True/False values.
    Returns a list of (start, end) positions; `end` is one past the last True,
    so flags[start:end] is the whole run.

        runs_of_true([False, True, True, False, True])   gives   [(1, 3), (4, 5)]
    """
    flags = np.asarray(flags, dtype=bool)
    padded = np.concatenate([[False], flags, [False]]).astype(int)
    steps = np.diff(padded) #                        +1 where a run starts, -1 where it ends
    starts = np.flatnonzero(steps == 1)
    ends = np.flatnonzero(steps == -1)
    return [(int(start), int(end)) for start, end in zip(starts, ends)]


def movement_spectrum(session: Session, hand: str, landmark: str, rate_hz: float):
    """
    The spectrum of one point's sideways and up-down movement together.
    Returns (frequencies, amplitudes) or None if there is too little data.
    """
    xy = session.position(hand, landmark)

    # Short holes (a few missed frames) are bridged with a straight line;
    # longer ones stay holes. "A few frames" is measured in the recording's
    # own frame spacing, so slow recordings are treated fairly too.
    t = session.t
    typical_gap = float(np.median(np.diff(t))) if len(t) > 1 else 0.0
    max_gap = max(0.25, 3 * typical_gap)
    _, x_even = session.resample(xy[:, 0], rate_hz, max_gap)
    _, y_even = session.resample(xy[:, 1], rate_hz, max_gap)

    # A spectrum needs an unbroken stretch: at least two seconds and 16 samples.
    stretch = longest_complete_stretch(x_even + y_even)
    length = stretch.stop - stretch.start
    if length < rate_hz * 2 or length < 16:
        return None
    frequencies, amp_x = spectrum(x_even[stretch], rate_hz)
    _, amp_y = spectrum(y_even[stretch], rate_hz)
    return frequencies, np.hypot(amp_x, amp_y)


def analysis_rate(session: Session) -> float:
    """
    The even time grid used for the spectra: about the recording's own frame
    rate. Rhythms faster than HALF of this cannot be seen at all (this is
    called the Nyquist limit), so 30 frames per second shows rhythms up to 15 Hz.
    """
    rate = session.frame_rate
    return max(1.0, float(round(rate))) if np.isfinite(rate) else 1.0


# ------------------------------------------------------------------------------
#  The picture
# ------------------------------------------------------------------------------

def make_figure(session: Session, show: bool = False):
    """Draw the six graphs and return the matplotlib figure."""
    import matplotlib

    if not show:
        matplotlib.use("Agg") # draw straight to a file; no window needed
    import matplotlib.pyplot as plt

    if len(session.t) < 2:
        raise ValueError("This recording has fewer than two frames, so there is nothing to draw.")

    # Use our settings while drawing, then put matplotlib back as it was.
    with plt.rc_context(STYLE):
        return _draw(session, plt)


def _draw(session: Session, plt):
    from matplotlib.lines import Line2D
    from matplotlib.patheffects import withStroke
    from matplotlib.ticker import MaxNLocator

    t = session.t
    # A white outline around text that sits on top of data, to keep it readable.
    halo = [withStroke(linewidth=3, foreground=PAPER)]

    # The page: a thin strip for the heading, then two rows of three graphs.
    # "constrained" layout makes matplotlib arrange everything without overlaps.
    figure = plt.figure(figsize=FIGURE_INCHES, layout="constrained")
    grid = figure.add_gridspec(3, 3, height_ratios=[0.16, 1, 1])

    # ----- the heading: name, length, your notes, and the colour key ---------------
    heading = figure.add_subplot(grid[0, :])
    heading.axis("off")
    heading.text(0, 1.0, f"{session.title}     {session.duration:.1f} s at {session.frame_rate:.1f} frames per second",
                 transform=heading.transAxes, va="top", ha="left", fontsize=13, fontweight="bold", color=INK)
    if session.title != session.name:  # the file name too, so the picture can be traced back to its files
        heading.text(0, 0.55, session.name, transform=heading.transAxes, va="top", ha="left", fontsize=9, color=INK_SOFT)
    notes = " ".join(str(session.meta.get("session", {}).get("notes", "")).split()) # on one line
    if notes:
        if len(notes) > 150:
            notes = notes[:147] + "..."
        heading.text(0, 0.0, f"Notes: {notes}", transform=heading.transAxes, va="bottom", ha="left", fontsize=10, color=INK_SOFT)
    key = [Line2D([], [], color=HAND_COLORS[hand], linewidth=px(3), label=f"{hand} hand") for hand in HANDS]
    heading.legend(handles=key, loc="upper right", ncol=2, fontsize=10, labelcolor=INK, borderaxespad=0, handlelength=1.6)

    # ----- 1. fingertip paths, as the player saw them ---------------------------
    ax = figure.add_subplot(grid[1, 0])
    for hand in HANDS:
        for tip in FINGERTIPS:
            xy = session.position(hand, tip, mirrored=True)
            # The index fingertip (the one graphs 2, 3 and 6 look at) is drawn
            # thick; the other four fingertips are thin and faint.
            is_index = tip == "index_tip"
            ax.plot(xy[:, 0], xy[:, 1], color=HAND_COLORS[hand],
                    linewidth=px(2) if is_index else px(1), alpha=1.0 if is_index else 0.45, zorder=3 if is_index else 2)
    ax.set_xlim(0, session.aspect)
    ax.set_ylim(1, 0) # y runs downward in pictures
    ax.set_aspect("equal") # one step sideways looks as long as one step down
    ax.set_anchor("N") #     keep this graph's top in line with its neighbours
    ax.set_title("Fingertip paths as seen on screen (thick: index)")
    ax.set_xlabel("across, in picture heights")
    ax.set_ylabel("down, in picture heights")

    # ----- 2. height of the index fingertips -------------------------------------
    ax = figure.add_subplot(grid[1, 1])
    for hand in HANDS:
        y = session.landmark(hand, "index_tip")[:, 1]
        ax.plot(t, 1.0 - y, color=HAND_COLORS[hand])
    # Your markers: a dashed line with its label written along it.
    for time, label in zip(session.markers, session.marker_labels):
        ax.axvline(time, color=INK_SOFT, linestyle=(0, (4, 3)), linewidth=px(1.5), zorder=1)
        # The label goes to the left of its line, or to the right if the
        # marker is so early that there is no room on the left.
        early = time < t[0] + 0.08 * session.duration
        ax.annotate(label, xy=(time, 0.98), xycoords=ax.get_xaxis_transform(),
                    xytext=(4 if early else -4, 0), textcoords="offset points",
                    rotation=90, ha="left" if early else "right", va="top",
                    fontsize=8, color=INK_SOFT, path_effects=halo)
    ax.set_xlim(t[0], t[-1])
    ax.set_title("Index fingertip height (dashed: markers)")
    ax.set_xlabel("time, seconds")
    ax.set_ylabel("height (0 = bottom of picture, 1 = top)")
    ax.grid(axis="x", visible=False)

    # ----- 3. speed of the index fingertips --------------------------------------
    ax = figure.add_subplot(grid[1, 2])
    for hand in HANDS:
        ax.plot(t, session.speed(hand, "index_tip"), color=HAND_COLORS[hand])
    ax.set_ylim(bottom=0)
    ax.set_xlim(t[0], t[-1])
    ax.set_title("Index fingertip speed (raw, unsmoothed)")
    ax.set_xlabel("time, seconds")
    ax.set_ylabel("picture heights per second")
    ax.grid(axis="x", visible=False)

    # ----- 4. time between frames --------------------------------------------------
    # This graph is about the whole recording, not about a hand, so it is grey.
    ax = figure.add_subplot(grid[2, 0])
    gaps = np.diff(t) * 1000.0
    ax.plot(t[1:], gaps, color=INK, linewidth=px(1.5))
    ax.set_ylim(0, gaps.max() * 1.25)
    ax.set_xlim(t[0], t[-1])
    ax.text(0.99, 0.97, f"median {np.median(gaps):.1f} ms, longest {gaps.max():.1f} ms", transform=ax.transAxes,
            ha="right", va="top", fontsize=9, color=INK_SOFT, path_effects=halo)
    ax.set_title("Time between frames (flat is good)")
    ax.set_xlabel("time, seconds")
    ax.set_ylabel("milliseconds")
    ax.grid(axis="x", visible=False)

    # ----- 5. when each hand was in view --------------------------------------------
    ax = figure.add_subplot(grid[2, 1])
    typical_gap = float(np.median(np.diff(t)))
    row_labels = []
    for row, hand in enumerate(HANDS):
        seen = session.present(hand)
        # One bar per unbroken stretch: (where it starts, how long it lasts).
        bars = [(t[start], t[end - 1] - t[start] + typical_gap) for start, end in runs_of_true(seen)]
        ax.broken_barh(bars, (row - 0.14, 0.28), facecolors=HAND_COLORS[hand])
        row_labels.append(f"{hand} hand\n{100 * seen.mean():.0f}% of frames")
    ax.set_yticks(range(len(HANDS)))
    ax.set_yticklabels(row_labels)
    ax.set_ylim(len(HANDS) - 0.5, -0.5) # first hand on top
    ax.set_xlim(t[0], t[-1] + typical_gap)
    ax.set_title("Hand in view")
    ax.set_xlabel("time, seconds")
    ax.grid(axis="y", visible=False)
    ax.tick_params(axis="y", length=0)

    # ----- 6. rhythms in the movement -----------------------------------------------
    # One small graph per hand, each with its own height scale. (On one shared
    # scale a big movement of one hand would flatten a small tremor of the other.)
    rate = analysis_rate(session)
    small = grid[2, 2].subgridspec(len(HANDS), 1)
    shared_x = None
    for row, hand in enumerate(HANDS):
        ax = figure.add_subplot(small[row], sharex=shared_x)
        shared_x = shared_x or ax
        is_last = row == len(HANDS) - 1

        result = movement_spectrum(session, hand, "index_tip", rate)
        if result is None:
            ax.text(0.5, 0.5, "not enough unbroken data", ha="center", va="center", transform=ax.transAxes, color=INK_SOFT)
            ax.set_yticks([])
        else:
            frequencies, amplitudes = result
            shown = frequencies >= LOWEST_HZ
            ax.plot(frequencies[shown], amplitudes[shown], color=HAND_COLORS[hand])
            top = float(amplitudes[shown].max())
            if top > 0:
                ax.set_ylim(0, top * 1.35)
            # Mark the strongest rhythm with a dot and write its frequency beside it.
            peak_hz, peak_size = strongest_rhythm(frequencies, amplitudes)
            if np.isfinite(peak_hz):
                ax.plot([peak_hz], [peak_size], marker="o", markersize=px(9), color=HAND_COLORS[hand],
                        markeredgecolor=PAPER, markeredgewidth=px(2), zorder=4)
                ax.annotate(f"{peak_hz:.1f} Hz", (peak_hz, peak_size), xytext=(7, 0), textcoords="offset points",
                            ha="left", va="center", fontsize=9, color=INK, path_effects=halo)
            ax.yaxis.set_major_locator(MaxNLocator(nbins=3))
            ax.ticklabel_format(axis="y", style="plain")

        ax.text(0.99, 0.93, f"{hand} index", transform=ax.transAxes, ha="right", va="top", fontsize=9, color=INK, path_effects=halo)
        ax.set_xlim(0, rate / 2)
        ax.set_ylabel("size (picture heights)", fontsize=8)
        ax.grid(axis="x", visible=False)
        if row == 0:
            ax.set_title("Rhythms in the index fingertip movement")
        if is_last:
            ax.set_xlabel("cycles per second (Hz)")
        else:
            ax.tick_params(axis="x", labelbottom=False)

    return figure


# ------------------------------------------------------------------------------
#  Running from the command line
# ------------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(description="Print a summary of a Fingertip Synth recording and save a picture of it.")
    parser.add_argument("session", help="path of the recording: either of its two files, or the beginning they share")
    parser.add_argument("--show", action="store_true", help="also open the picture in a window")
    parser.add_argument("--out", help="where to save the picture (default: next to the recording)")
    arguments = parser.parse_args()

    session = load_session(arguments.session)
    print(session.describe())

    # The strongest rhythm of each index fingertip, as a first number to look at.
    rate = analysis_rate(session)
    for hand in HANDS:
        result = movement_spectrum(session, hand, "index_tip", rate)
        if result is None:
            continue
        peak_hz, peak_size = strongest_rhythm(*result)
        if np.isfinite(peak_hz):
            print(f"{hand.capitalize():<12} index fingertip: strongest rhythm is {peak_hz:.2f} Hz "
                  f"(size {peak_size:.4f} picture heights)")

    figure = make_figure(session, show=arguments.show)
    text = str(arguments.session)
    for ending in ("_frames.csv", "_meta.json"):
        if text.endswith(ending):
            text = text[: -len(ending)]
    out = arguments.out or text + "_quick_look.png"
    figure.savefig(out, dpi=DPI)
    print(f"Saved the picture: {out}")

    if arguments.show:
        import matplotlib.pyplot as plt

        plt.show()


if __name__ == "__main__":
    main()
