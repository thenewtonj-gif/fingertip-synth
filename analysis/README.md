# Analysis starter kit

The instrument saves what the camera saw. This folder is where you look at it
afterwards. It holds the same small toolkit twice, once in **Python** and once
in **MATLAB**, so you can use whichever you prefer. Both read the files
exactly as [docs/DATA_FORMAT.md](../docs/DATA_FORMAT.md) describes them, and
both give the same numbers.

Nothing in here is needed to play the instrument, and nothing in here changes
the instrument. Any other tool that can read a CSV file and a JSON file works
just as well (R, Excel, Julia ...). The format page tells you what every
column means.

```
analysis/
  README.md            this page
  example_session/     a made-up recording with known answers, to practise on
  example_rom_session/ a made-up range of motion test with known answers (section 9)
  example_tests/       made-up tapping, rhythm, independence and tremor recordings (section 10)
  sessions/            put your own recordings here
  python/              loader, quick look, range of motion report, and the scripts that make the examples
  matlab/              the same for MATLAB or GNU Octave
```

## 1. Get a recording

In the app, press **R** (or "Start recording"), play, and press **R** again.
The browser saves two files into your Downloads folder:

```
fingertip_20261219_184033_frames.csv     the numbers, one row per camera frame
fingertip_20261219_184033_meta.json      what the numbers mean for this take
```

The two belong together. Move both into `analysis/sessions/`. To practise
first, use the made-up recording that is already in `example_session/`.

**The short way (since app v0.9.2):** in Terminal, in the `fingertip-synth`
folder, type `npm run report`. It finds the newest recording in Downloads (or
in `sessions/`) and runs the right script below. The libraries of section 2
have to be installed once.

## 2. Look at it with Python

You need Python 3.9 or newer. One-time setup, in Terminal, from this folder:

```
cd python
python3 -m venv .venv                 # a private corner for this project's libraries
source .venv/bin/activate             # switch it on (do this in every new Terminal window)
pip install -r requirements.txt       # numpy, pandas, matplotlib
```

Then:

```
python quick_look.py ../example_session/fingertip_20260101_120000
python quick_look.py ../sessions/fingertip_20261219_184033
```

It prints a summary and saves a picture next to the recording, named
`..._quick_look.png`. Add `--show` to open the picture in a window as well.

In your own script or notebook:

```python
from load_session import load_session

session = load_session("../sessions/fingertip_20261219_184033")
print(session.describe())

t = session.t                                         # seconds
tip = session.position("right", "index_tip")          # x, y in picture heights
thumb = session.position("right", "thumb_tip")
gap = ((tip - thumb) ** 2).sum(axis=1) ** 0.5         # thumb to index distance over time
```

`session.frames` is the whole table as a pandas DataFrame, with the column
names from the file, for anything the helpers do not cover.

**Who and when (app v0.7).** Every report starts with the name typed into the
app's Name box and the date and local time of the recording, for example
`Example player  -  Thu 1 Jan 2026, 12:00`. In your own code:

```python
session.person        # "Alex" ("" if no name was typed)
session.date_text     # "Sun 20 Dec 2026"
session.time_text     # "14:05" (local time of the recording computer)
session.title         # "Alex  -  Sun 20 Dec 2026, 14:05"
session.started_local # the same as a Python datetime, for sorting and maths
```

MATLAB has the same as `session.person`, `session.date_text`,
`session.time_text` and `session.title`. Recordings made before v0.7 have no
name; their date and time are worked out from the saved UTC time and time
zone (MATLAB shows the UTC time, marked "UTC").

## 3. Look at it with MATLAB

You need MATLAB R2016b or newer, or the free GNU Octave 7 or newer. No
toolboxes. In MATLAB, make `analysis/matlab` the current folder, then:

```matlab
check_example                 % does the code get the known answers? prints the result
quick_look                    % six graphs of the example recording
quick_look('../sessions/fingertip_20261219_184033')
quick_look('../sessions/fingertip_20261219_184033', true)   % also save the picture
```

In your own script:

```matlab
session = load_session('../sessions/fingertip_20261219_184033');

t = session.t;                                        % seconds
tip = get_position(session, 'right', 'index_tip');    % x, y in picture heights
thumb = get_position(session, 'right', 'thumb_tip');
gap = sqrt(sum((tip - thumb) .^ 2, 2));               % thumb to index distance over time

x = session.data(:, session.col.right_index_tip_x);   % any single column, by name
```

| File | What it does |
|---|---|
| `load_session.m` | reads the two files into one struct |
| `get_landmark.m` | one point over time: x, y, z (or world coordinates) |
| `get_position.m` | the same point in picture heights, optionally mirrored |
| `resample_even.m` | puts a signal on an evenly spaced time grid |
| `amplitude_spectrum.m` | how strongly each rhythm is present |
| `movement_spectrum.m` | the spectrum of one point's movement, holes handled |
| `strongest_rhythm.m` | the tallest peak of a spectrum |
| `quick_look.m` | the summary and the six graphs |
| `check_example.m` | compares the results with the example's known answers |

## 4. What the quick look shows

![Quick look at the example session](example_session/fingertip_20260101_120000_quick_look.png)

Blue is the left hand and orange is the right hand, in every graph.

1. **Fingertip paths.** Where the ten fingertips went, as the player saw it
   on screen. The index fingertip is drawn thick.
2. **Index fingertip height.** Over time, with your markers as dashed lines.
3. **Index fingertip speed.** Raw and unsmoothed, so it shows the tracker's
   jitter too.
4. **Time between frames.** A flat line means the camera delivered frames
   evenly. Spikes are missed frames.
5. **Hand in view.** When the tracker saw each hand.
6. **Rhythms.** A spectrum of each index fingertip's movement. A steady shake
   or tap shows up as a peak, labelled with its frequency.

## 5. The example session

`example_session/` holds a recording that never happened. The script
`python/make_example_session.py` wrote it, in exactly the real file format,
with movements whose answers are known:

| What was made | True value |
|---|---|
| The right index fingertip shakes | 5.0 times a second, 0.004 picture heights to either side |
| The left thumb and index finger tap | 2.0 times a second |
| The left hand is in view | from second 2 to second 10, with a dropout at 6.0 to 6.4 s |
| Missing frames and uneven timing | about 1 frame in 100 dropped |

Running the script again writes the files again and checks that the loader
and the spectrum recover those values. It prints `RESULT: the analysis
recovers the made-up values.` when they do. `check_example` does the same
check in MATLAB.

Use the same idea for your own analyses: change the numbers at the top of
`make_example_session.py`, make a test recording, and see whether your code
finds what you put in. Only then trust it on real hands.

## 6. Things to know before measuring

- **Start from the raw data.** The files hold the tracker's output untouched.
  The smoothing the instrument uses for sound is not in them, on purpose.
  Smooth in your analysis, where you can state exactly how.
- **Picture heights.** Raw x and y are fractions of the picture's width and
  height, so 0.1 sideways is a longer real distance than 0.1 downward.
  `position` (Python) and `get_position` (MATLAB) fix that. Use them for any
  distance or speed.
- **Not mirrored.** The file holds the picture as the camera saw it. The app
  shows it mirrored. Pass `mirrored=True` (Python) or `true` (MATLAB) to get
  the player's view.
- **These are not centimetres.** Sizes are fractions of the picture. A hand
  twice as close to the camera moves twice as far in the picture. For real
  lengths you need a known length in the picture, or the world coordinates,
  which describe the hand's shape in metres as the tracker estimates it.
- **Frame rate limits what you can see.** A rhythm must be sampled more than
  twice per cycle to show up at all. At 30 frames per second nothing faster
  than 15 Hz is visible, and rhythms near that limit are unreliable. For
  tremor, which sits between about 4 and 12 Hz, record at 60 frames per
  second or more.
- **Uneven frames.** Real cameras drop frames. Always use the time column,
  never the row number, and put a signal on an even time grid (`resample`,
  `resample_even`) before a spectrum or a filter.
- **Missing hands.** When a hand is out of view its cells are empty, which
  loads as NaN. Decide in each analysis how long a gap you are willing to
  bridge.
- **This is not a medical device.** The numbers come from a general-purpose
  hand tracker whose error is largest at the fingertips. Nothing here has
  been checked against a clinical instrument.

## 7. Space for later modules

Keep the loaders small and dependable, and give each analysis its own file
that starts by loading a session. Ideas, none of them written yet:

| Analysis | What it would measure |
|---|---|
| `tremor` | frequency and size of a fingertip's shake while holding a pose |
| `tapping` | tap count, rate, amplitude, slowing and rhythm variability |
| `smoothness` | how smooth a reaching movement is (jerk based) |
| `reaction_time` | time from a marker to the start of a movement |

A good first exercise is to grow `count_taps` in
`python/make_example_session.py` into a `tapping.py` of its own.

## 8. What has been tested

- The Python scripts were run on the example session and on a recording made
  by the app itself, with Python 3.13, numpy 2.5, pandas 3.1 and matplotlib
  3.11.
- The MATLAB files were run in GNU Octave 8.4, on the same two recordings.
  The loader read exactly the same numbers as pandas, and the summary and the
  spectrum results matched the Python ones to the printed digit.
- The MATLAB files have **not** been run in MATLAB itself. They use only
  functions that MATLAB and Octave share, but treat the first run in MATLAB
  as a test.

## 9. Range of motion

New in app v0.6. Record with the app's **Range of motion test** button (see
the main README), then:

| | Python | MATLAB |
|---|---|---|
| Report on a test | `python range_of_motion.py ../sessions/fingertip_...` | `range_of_motion('../sessions/fingertip_...')` |
| Angles for every frame | `hand_angles(session, "right")` in `hand_angles.py` | `hand_angles(session, 'right')` |
| Check on the made-up test | `python make_example_rom_session.py` | `check_rom_example` |

**What it measures, per hand**

| Task | Measure | Meaning |
|---|---|---|
| Fist | `index_mcp` ... `pinky_dip` | bend of each finger joint: `most` = in the fist, `least` = when open (negative = bent backwards) |
| Fist | `index_total` ... `pinky_total`, `arc` | total active motion: the three joints added up, fist minus open. About 260 degrees is commonly quoted for a healthy finger |
| Fist | `thumb_mcp`, `thumb_ip` | thumb joint bends (size only) |
| Spread | `spread_index_middle` ... `spread_index_pinky` | angle between fingers, flattened onto the palm |
| Spread | `thumb_abduction` | how far the thumb swings away from the index finger |
| Thumb | `reach_index` ... `reach_pinky`, `closest` | closest the thumb tip came to each fingertip, in palm lengths; under 0.25 counts as touching |
| Relax | any angle, `typical` | the resting shape of the hand (median) |

**How the angles are found.** From the world landmarks (the tracker's 3D
estimate in metres). The palm is taken as a flat plate through the wrist and
the index and pinky knuckles. The knuckle bend is how far the first finger
bone tips out of that plate; the middle and last joints are the angles
between neighbouring bones. Full explanation at the top of `hand_angles.py`.
`most` and `least` skip the top and bottom 5% of frames so one bad frame
cannot set a record.

**The made-up test** (`example_rom_session/`) has a "typical" right hand
(fist 85/100/70 degrees, opens 5 degrees past straight, 48 degrees of spread,
thumb reaches every tip) and a "stiff" left hand (fist 70/85/50, stops 5 to
10 degrees short of straight, 32 degrees of spread, thumb misses the pinky).
The report finds all of it; its output is in that folder.

**Tips for real recordings**

- Same set-up each time (camera, light, distance, chair) if you want to
  compare days. Write anything unusual in the notes box.
- If both hands read as bending backwards in the fist, the tracker swapped
  the hand labels: tick "Swap left and right labels" and record again. The
  report warns about this.
- The results CSV has one line per hand, task, measure and statistic, with
  the session (file) name, the person's **name**, the local **date** and
  **time** (since v0.7) and the UTC start time, so many sessions can be
  stacked into one table to follow a measure over time, per person.

## 10. Tapping, rhythm, finger independence, tremor

New in app v0.9. Record with the app's **Measure** section (Test menu and
Start test, or Record while playing for tremor; see the main README), then:

| Test | Python | MATLAB | Writes next to the recording |
|---|---|---|---|
| Finger tapping | `python tapping.py <recording>` | `tapping('<recording>')` | `_tapping_results.csv`, `_tapping_report.png` |
| Rhythm | `python rhythm.py <recording>` | `rhythm('<recording>')` | `_rhythm_results.csv`, `_rhythm_report.png` |
| Finger independence | `python independence.py <recording>` | `independence('<recording>')` | `_independence_results.csv`, `_independence_report.png` |
| Tremor while playing | `python tremor.py <recording>` | `tremor('<recording>')` | `_tremor_results.csv`, `_tremor_report.png` |
| Check on the made-up tests | `python make_example_tests.py` (remakes them and compares with the truth; `--check` only compares) | `check_tests_example` (compares MATLAB with Python) | |

`<recording>` is the path of either file, or the beginning they share, for
example `~/Downloads/fingertip_Alex_20261221_101500`. `quick_look.py` (and
`quick_look.m`) now also say which test made a recording.

**The results CSV** of these four reports has one number per row:
`session, name, date, time, started_at, hand, task, measure, value, unit`.
Paste many of them under each other to follow a person over weeks.

**Shared parts.** `taps.py` (Python) and `tap_gap.m`, `find_taps.m`
(MATLAB) find thumb-to-index taps with the same rule as the app: the gap
(thumb tip to index tip as seen in the picture, in palm lengths) opens above
0.33 and then closes below 0.25. (App v0.9.0 used the 3D points and missed
taps; these reports find them in its recordings too.) Each tap has a size (widest gap since the last tap), a time
(when it closed) and a contact time (when the gap was smallest, refined
between frames), which the rhythm report uses. The MATLAB helpers
`task_windows.m`, `in_windows.m`, `percentile_np.m`, `gradient_np.m`,
`linear_slope.m` and `variation.m` copy numpy's behaviour exactly, so both
languages agree to a few hundredths of a percent.

**What each report measures** is explained at the top of its Python file,
with ranges seen in healthy adults for orientation. In short:

- **Tapping:** taps, speed (per second), time between taps and its
  variation, size (mm, palm lengths) and its variation, opening speed,
  size change from the first third to the last third of taps, size trend
  per 10 taps, hesitations (a gap more than twice the usual).
- **Rhythm:** with the click: average timing to the click (negative = early;
  people usually tap 20 to 80 ms early) and its spread. Alone: tempo (BPM),
  how far from the metronome, evenness (variation of the gaps), drift
  (+ = slowing down), missed or extra taps.
- **Finger independence:** for each instructed finger, how far all four
  fingers moved (range of total bend, degrees), and independence =
  1 - mean(others) / moved.
- **Tremor:** at the hand (middle knuckle) and fingertip (index tip): size
  (RMS of movement faster than 3.5 Hz, mm), main frequency, regularity,
  size while held still and while moving, and 10-second windows over time.

**The made-up tests** (`example_tests/`, truth in each info file under
`addOns.simulation`): a right hand tapping 4.5 times a second with steady
0.75 palm-length taps and a left hand at 3 per second whose taps shrink from
0.75 to 0.45 with one pause; a rhythm at 100 BPM tapped 40 ms early, then
alone speeding up from 600 to 570 ms gaps; a right hand with typical finger
coupling and a left hand twice as coupled; one minute of slow playing with a
5 Hz, 1.5 mm tremor on the right hand only. The reports' text outputs are in
that folder.

## 11. One person over time

New in app v0.11. Give each person a **Patient ID** in the app, then:

| | Python | MATLAB |
|---|---|---|
| History | `npm run history P001`, or `python history.py P001 --folder ~/Downloads` | `patient_history('P001')` |
| Made-up patient | `npm run history example`, or `python make_example_history.py` | |

![History of a made-up patient](example_history/history_report.png)

Every recording is measured again each time, with today's code, so old and
new days are always measured the same way. The main numbers and the rules for
"usual range", "rising" and "falling" are explained at the top of
`python/history.py`; to follow another number, add a line to `MEASURES` there.

| File | One row per | Use it for |
|---|---|---|
| `history_days.csv` | day, hand and main number | graphs, R, Excel |
| `history_all.csv` | number of every test | anything else |

Since v0.11 the results CSV of every single report also ends with a `patient`
column. If you paste new results under old ones, add that word to the old header line.
