# Caprice session data format

Caprice was called Fingertip Synth until i1.06. The format keeps its old name, so
that recordings from every version can be read the same way.

**Format name:** `fingertip-synth-session`  
**Format version:** `1.7`

This document is the contract between the instrument (which writes the files)
and every tool that reads them (Python, MATLAB, R, a spreadsheet). The app and
the analysis code never talk to each other. They only share files that follow
this page. If a tool reads these files correctly, it works with the instrument.

The code that writes the files is `src/recorder/csv-format.ts` and
`src/recorder/recorder.ts`. An automatic test (`tests/csv-format.test.ts`)
compares this page with that code, so the two cannot drift apart unnoticed.

## 1. What one recording consists of

Each recording is two text files with the same beginning:

| File | Contents |
|---|---|
| `fingertip_YYYYMMDD_HHMMSS_frames.csv` | The measurements: one row per camera frame. |
| `fingertip_YYYYMMDD_HHMMSS_meta.json` | Everything needed to interpret the rows: camera, frame rate, clock, settings, notes, markers. |

`YYYYMMDD_HHMMSS` is the local date and time at which the recording started.
Since 1.2, when a name was typed into the app's Name box, the name comes
first, made safe for file names (letters and digits; anything else becomes
`-`; at most 30 characters): `fingertip_Alex_YYYYMMDD_HHMMSS_frames.csv`.
Tools should not take the name from the file name; it is in
`session.name` (section 3.2).
Since 1.6, when a patient ID was typed, the ID is there instead of the name:
`fingertip_P001_YYYYMMDD_HHMMSS_frames.csv`.
Keep the two files together. The app saves them to the browser's Downloads
folder.

The files contain **raw tracker output only**: no pictures, no video, no sound,
and none of the smoothing the instrument uses for playing. They contain no
names unless you type one into the Patient ID, Name or notes box.

## 2. The frames file (CSV)

- Plain text, UTF-8, comma separated, one header line, then one line per frame.
- Lines end with a line feed (`\n`).
- Every cell is a number written with a decimal point (`0.51234`), or empty.
- **An empty cell means "no measurement"**. It never means zero.
- 262 columns: 4 for timing, then 129 for the left hand and 129 for the right hand.

### 2.1 Column order

| Column | Name | Meaning |
|---|---|---|
| 1 | `frame` | Row counter: 0 for the first recorded frame, then 1, 2, 3 and so on. |
| 2 | `t_ms` | Time of the frame in milliseconds since the first recorded frame. Use this column as the time axis. Which clock it comes from is stated in the meta file (section 3.2). |
| 3 | `t_arrival_ms` | Milliseconds since the first recorded frame, measured when the picture reached the app's code. Compare with `t_ms` to see delays inside the computer. |
| 4 | `camera_frame` | The browser's own count of camera pictures shown so far. Only differences matter. A jump of 2 between rows means one camera picture was skipped. Empty if the browser does not provide it. |
| 5 | `left_present` | 1 if the left hand was found in this frame, otherwise 0. |
| 6 | `left_score` | How sure the tracker was that this hand is a left hand, from 0 to 1. |
| 7 | `left_relabeled` | 1 if the tracker called both hands the same side and the app moved this one over (rare), otherwise 0. |
| 8 to 70 | `left_wrist_x` ... `left_pinky_tip_z` | Image coordinates of the 21 landmarks: `x`, `y`, `z` for each landmark, landmarks in the order of section 2.2. |
| 71 to 133 | `left_wrist_wx` ... `left_pinky_tip_wz` | World coordinates of the same 21 landmarks: `wx`, `wy`, `wz` for each. |
| 134 | `right_present` | As column 5, for the right hand. |
| 135 | `right_score` | As column 6, for the right hand. |
| 136 | `right_relabeled` | As column 7, for the right hand. |
| 137 to 199 | `right_wrist_x` ... `right_pinky_tip_z` | Image coordinates of the right hand. |
| 200 to 262 | `right_wrist_wx` ... `right_pinky_tip_wz` | World coordinates of the right hand. |

Every landmark column is named `{hand}_{landmark}_{axis}`, for example
`left_index_tip_x` or `right_wrist_wz`. Reading columns **by name** is safer
than reading them by number.

When a hand is not found, its `present` cell is 0 and its other 128 cells are
empty. Short gaps of a frame or two are normal with any camera tracker.

### 2.2 The 21 landmarks

The order and the names come from the MediaPipe hand model.

| Number | Name | What it is |
|---|---|---|
| 0 | `wrist` | Wrist |
| 1 | `thumb_cmc` | Base of the thumb, near the wrist |
| 2 | `thumb_mcp` | Thumb knuckle |
| 3 | `thumb_ip` | The joint inside the thumb |
| 4 | `thumb_tip` | Thumb tip |
| 5 | `index_mcp` | Index knuckle |
| 6 | `index_pip` | Index middle joint |
| 7 | `index_dip` | Index last joint |
| 8 | `index_tip` | Index fingertip |
| 9 | `middle_mcp` | Middle knuckle |
| 10 | `middle_pip` | Middle finger, middle joint |
| 11 | `middle_dip` | Middle finger, last joint |
| 12 | `middle_tip` | Middle fingertip |
| 13 | `ring_mcp` | Ring knuckle |
| 14 | `ring_pip` | Ring finger, middle joint |
| 15 | `ring_dip` | Ring finger, last joint |
| 16 | `ring_tip` | Ring fingertip |
| 17 | `pinky_mcp` | Pinky knuckle |
| 18 | `pinky_pip` | Pinky, middle joint |
| 19 | `pinky_dip` | Pinky, last joint |
| 20 | `pinky_tip` | Pinky fingertip |

### 2.3 Image coordinates (`x`, `y`, `z`)

- `x` is the position across the camera picture: 0 at its left edge, 1 at its
  right edge.
- `y` is the position down the picture: 0 at the top edge, 1 at the bottom edge.
- The picture is the one **the camera saw, not mirrored**. The app shows a
  mirrored picture on screen, so a point drawn at the right of the screen has a
  small `x` here. To get the on-screen position, use `1 - x`.
- Values slightly below 0 or above 1 happen when part of a hand is outside the
  picture.
- To get pixels, multiply `x` by the picture width and `y` by the picture
  height (both are in the meta file under `camera`).
- `x` and `y` use different rulers, because the picture is wider than it is
  tall. To measure a distance or a speed, first multiply `x` by
  width divided by height. Both directions are then in "picture heights".
- `z` is the tracker's estimate of depth compared with the wrist of the same
  hand: negative is closer to the camera, and the wrist itself is always 0.
  Its scale is roughly that of `x`. It is the least dependable number in the
  file. Treat it as a hint.

### 2.4 World coordinates (`wx`, `wy`, `wz`)

- In **metres**, measured from the approximate centre of the hand.
- The directions match the picture: `wx` to the right of the picture, `wy`
  downward, `wz` away from the camera (negative is closer).
- They describe the **shape and the orientation** of the hand in real units.
  They do not say where the hand is in the room, because the origin moves with
  the hand.
- The tracker estimates them by fitting a typical hand, so absolute lengths
  carry the error of that assumption. Changes over time within one session are
  more dependable than absolute sizes.

### 2.5 Left and right

`left` and `right` are the **player's own** left and right hands, as the
tracker labels them. If the app's "Swap left and right labels" box was ticked,
the meta file says so under `tracking.swapHandedness`, and the swap is already
applied in the file.

### 2.6 Time

- `t_ms` is the time axis. The first recorded frame is at 0.
- Frames are **not perfectly evenly spaced**. Cameras and browsers drop or
  delay frames. Always compute time differences from `t_ms`, never from an
  assumed frame rate.
- The real average rate of a session is in the meta file under
  `session.meanFrameRate`.
- Analyses that need even spacing (a spectrum for tremor, digital filters)
  should first resample onto an even time grid.
- The frame rate limits what can be measured. At 30 frames per second,
  movements faster than 15 cycles per second cannot be seen at all, and
  anything above about 10 is doubtful.

## 3. The meta file (JSON)

Plain JSON text. Tools should ignore fields they do not know, so that new
fields can be added later without breaking anything.

### 3.1 Identity

| Field | Meaning |
|---|---|
| `format` | Always `fingertip-synth-session`. Check it before reading. |
| `formatVersion` | The version of this document the files follow, as text, for example `"1.0"`. |
| `app.name`, `app.version` | The program that wrote the files. |
| `files.frames`, `files.meta` | The names of the two files. |

### 3.2 Session and timing

| Field | Meaning |
|---|---|
| `session.id` | The `YYYYMMDD_HHMMSS` part of the file names. |
| `session.patientId` | Since 1.6. The Patient ID box, trimmed: the same text on every recording of one person. Capitals and spaces do not count when comparing. Empty text when nothing was typed. To correct a wrong ID, change this line in a text editor; nothing else depends on it. |
| `session.name` | Since 1.2. Whatever was typed into the Name box (whose hands, or any label), trimmed. Empty text when nothing was typed. |
| `session.startedAt` | Start of the recording in universal time (UTC), ISO 8601 text. |
| `session.startedLocal` | Since 1.2. The same moment as the computer's clock showed it, ISO 8601 text without a zone, for example `2026-12-20T14:05:03`. Use this for the date and time in reports. For older files, work it out from `startedAt` and `timeZone`. |
| `session.utcOffsetMinutes` | Since 1.2. Local time minus universal time, in minutes, for example `60` for Paris in winter, `-300` for New York in winter. |
| `session.timeZone` | The time zone of the computer, for example `Europe/London`. |
| `session.durationSeconds` | Time from the first to the last recorded frame. |
| `session.frameCount` | Number of rows in the frames file. |
| `session.meanFrameRate` | Rows per second actually achieved. |
| `session.notes` | Whatever was typed into the notes box. |
| `timing.unit` | A reminder that times are milliseconds since the first recorded frame. |
| `timing.source` | Which clock `t_ms` uses. `capture`: the moment the camera took the picture, as reported by the browser (best). `media`: the video stream's own clock (good for spacing between frames). `arrival`: the moment the picture reached the app (includes delays). |
| `timing.firstFrameDelayMs` | Only with the `capture` clock: how old the first picture already was when it reached the app. Otherwise `null`. |

### 3.3 Camera and tracking

| Field | Meaning |
|---|---|
| `camera.label` | The camera's name as the browser reports it. |
| `camera.width`, `camera.height` | Picture size in pixels. |
| `camera.frameRate` | The rate the camera says it delivers. May be `null`. |
| `camera.requested` | What the app asked the camera for. |
| `tracking.library`, `tracking.libraryVersion`, `tracking.model` | The hand tracker that produced the numbers. |
| `tracking.engine` | `GPU` or `CPU`. |
| `tracking.maxHands` and the three `min...Confidence` values | The tracker's settings. |
| `tracking.swapHandedness` | See section 2.5. |
| `setupCheck` | Since 1.3. The latest setup check before or during the recording (light, frame rate, hands), or `null` if none ran: `checkedAt` (UTC time of the check), `overall` (`good`, `so-so` or `poor`) and `results`, one entry per aspect with `id` (`light`, `frameRate`, `hands`, `distance`, `inFrame`, `tracking`), `status` and `value` (the measurement as text). Useful to tell a poorly lit session from a real change in the hands. |

### 3.4 Reminders, instrument state, events

| Field | Meaning |
|---|---|
| `coordinates` | Short reminders of sections 2.3 to 2.5, so that a lone file explains itself. |
| `columns` | The parts the column names are built from, and the column count. |
| `instrument` | How the instrument was set when the recording **started**: mapping preset, keyboard layout (as played, including the half-screen area if used), key, scale, sound, playing hand, smoothing. Since app v0.2 also: which fingers could play (`fingers`, `thumbPlays`), which chord tone each finger plays in the chords preset (`fingerTones`), the sustain gate settings (`sustainGate`) and the fist/pinch hold times (`switchDebounceMs`). Since app v0.3: `thumb` (`off`, `bass` or `melody`; replaces `thumbPlays`), `thumbMelody` and `theremin` (their settings, only when used) and `fixedSound` (the Brightness and Room sliders, when no gesture controlled them). Since app v0.4: `soundSettings` (every number of the sound as played, which may be one made in the Sound maker) and `melodySound` (the theremin's sound, when used). Since app v0.8: `thereminStyle` (`one-note` or `every-finger`, when a theremin is used; the theremin settings now also hold the thumb colour numbers). Since app v0.7: `dualTheremin` (each hand's lowest note, only in the Dual theremin way of playing), `drone` (how drone notes sound) and `drones` (drone notes already sounding when the recording started, each with `midi` and `label`). Since app v0.10: `band`, the drums and the looper when the recording started: `beat` (the beat's id), `bpm`, `drumsOn`, `loop` (`empty`, `waiting`, `recording`, `playing` or `stopped`), `loopBars` and `layers` (how many). Since app i1.02: `view`, the screen view that was open (`standard`, `musician`, `medical` or `engineering`; `engineering` was called `larp` in i1.02). Since app i1.09: `sequence`, only in the Chord sequence way of playing: `text` (as typed), `chords` (the chord names), `length`, `change` (`beat` or `hand`) and `playing`. None of this affects the rows. It records what was being played. |
| `events` | A list of things that happened during the recording, in time order (see below). |
| `addOns` | Results that add-ons chose to save, one entry per add-on. |
| `browser` | The browser's identification text. |

Each entry of `events` has `t_ms` (on the same clock as the `t_ms` column) and
a `type`:

| `type` | Other fields | Meaning |
|---|---|---|
| `marker` | `label` | The player pressed "Add marker" (or the M key). The app numbers them within a recording: `marker 1`, `marker 2`, and so on. |
| `setting` | `name`, `value` | A setting was changed during the recording, for example the key. |
| `drone` | `action`, and with `add` also `notes`, `midi` | Since 1.2. Drone notes (held notes caught from the theremin) were added (`action` = `add`; `notes` are their names such as `["C4"]`, `midi` their pitches) or all stopped (`action` = `clear`). |
| `setupCheck` | `overall` | Since 1.3. A setup check finished during the recording; `overall` is its verdict. |
| `task` | `phase`, `task` | Since 1.1. A guided test (section 3.5) started (`phase` = `start`) or ended (`phase` = `end`) one of its tasks. `task` is the task's id, for example `fist`. The rows between a task's start and its end are that task. |
| `tap` | `side`, and `amplitude` or `task` | Since 1.4. The tapping or rhythm test saw a thumb-to-index tap (live, at the frame the gap closed). `amplitude` (tapping test) is the widest gap since the previous tap in palm lengths; `task` (rhythm test) is `sync` or `continue`. For a quick look only: the reports find the taps again in the rows. |
| `beat` | `beat`, `accent`, `t_arrival_ms` | Since 1.4. A rhythm test metronome click. `t_ms` is the moment it was meant to be HEARD (sound card output time, matched to the frame clock); `t_arrival_ms` is the same moment on the `t_arrival_ms` column's clock. `beat` counts from 1; `accent` marks every fourth. Clicks are booked about 0.25 s ahead, so the last one or two can come just after the player pressed Ready. With the `media` clock the match to the frames can be a few tens of ms late. |
| `drums` | `action`, and with `start` also `beat`, `bpm`; `t_arrival_ms` | Since 1.5. The drums were started or stopped (`action` = `start` or `stop`). `t_ms` is the moment it is heard, as for `beat`. The single drum hits are not saved; from `start` on, beats are 60 / `bpm` seconds apart until a `setting` event changes `bpm`. |
| `loop` | `action`, and some of `layer`, `layers`, `bars`, `bpm`; `t_arrival_ms` | Since 1.5. The looper: `record` (a layer began recording: which `layer`, how many `bars`, at which `bpm`), `layer` (it was finished and now repeats; `layers` = how many there are), `cancel`, `stop`, `play`, `undo` (`layers` = how many are left) or `clear`. The sound itself is not saved. |
| `chord` | `name`, `index`, `t_arrival_ms` | Since 1.7. The chord sequence moved to its next chord with the beat: its `name` and its place (`index`, from 0). `t_ms` is the moment it is heard, as for `beat`. Chords changed by hand are not listed. |
| `ready` | `accepted` | Since 1.4. The player pressed Ready (or Space) in the rhythm test. `accepted` is false if it was before the minimum time (it was then ignored). Since app i1.04 also: Start (or Space) was pressed before a task, in every test with tasks. |

### 3.5 Guided tests (since 1.1)

When the recording was made by a guided test, such as the range of motion
test, the meta file has a `measurement` field. Free playing leaves it out.

| Field | Meaning |
|---|---|
| `measurement.test` | Since 1.4. Which test: `rom` (range of motion), `tapping`, `rhythm`, `independence` or `tremor` (tremor while playing). Older range of motion files have no `test`; their `protocol.id` is `hand-range-of-motion`. |
| `measurement.protocol` | The test as it was run: its `id` (`hand-range-of-motion`, `finger-tapping`, `rhythm-sync-continue`, `finger-independence` or `tremor-while-playing`), `version`, the `setup` instruction, `settleSeconds` (since app i1.04: after Start is pressed, the task begins once the hands have been in the picture this long; before that `prepareSeconds`, a get-ready countdown before each task) and `tasks`, a list of `id`, `title`, `instruction` and `seconds`. A rhythm task can also have `untilReady` (it ran until Ready was pressed, `seconds` is then the longest it may run), `minSeconds` and `noPrepare` (it followed the previous task straight away). The tremor recording has `minutes` instead of tasks. |
| `measurement.angles` | How the app measured angles live (range of motion, finger independence): `source` (`world landmarks`) and how each number is made. |
| `measurement.taps` | Since 1.4 (tapping test). The tap rule: thumb tip to index tip distance in palm lengths (measured in the picture since app v0.9.1, protocol version 1.1; from the world landmarks in v0.9.0), `closeBelow` and `openAbove` thresholds. |
| `measurement.beats`, `measurement.tremor` | Since 1.4. Sentences on how beat times (rhythm) and tremor (tremor recording) are measured. |
| `measurement.result` | What the app measured live: `completed` (false if the test was stopped early) and usually `live`, quick figures for the screen per task and hand (best angles; taps, speed and size; tempo; independence). The rhythm test adds `tempoBpm`, `periodMs`, `beats` and `syncSeconds`; the tremor recording `seconds` and `handSeenFraction`. The analysis recomputes everything from the rows. |

Task ids by test: range of motion `rest`, `fist`, `spread`, `thumb`; tapping
`tap-right`, `tap-left`; rhythm `sync`, `continue`; finger independence
`move-index`, `move-middle`, `move-ring`, `move-pinky`. The tremor recording
has no tasks: the whole recording is the measurement.

The rows themselves are the same as in any recording. A test's tasks are
found with the `task` events of section 3.4.

## 4. What is deliberately not saved

Smoothed positions, speeds, gesture numbers, control values and notes are not
in these files. They all depend on settings that can be tuned. Analysis should
start from the raw measurements here and apply its own processing, written
down in the analysis itself.

## 5. Reading the files

Python:

```python
import json
import pandas as pd

frames = pd.read_csv("fingertip_20261219_184033_frames.csv")
with open("fingertip_20261219_184033_meta.json") as f:
    meta = json.load(f)

t = frames["t_ms"] / 1000            # seconds
x = frames["right_index_tip_x"]      # empty cells arrive as NaN
```

MATLAB:

```matlab
frames = readtable('fingertip_20261219_184033_frames.csv');
meta = jsondecode(fileread('fingertip_20261219_184033_meta.json'));

t = frames.t_ms / 1000;              % seconds
x = frames.right_index_tip_x;        % empty cells arrive as NaN
```

`readtable` exists in MATLAB only, and it guesses the type of each column. If
a hand was never in view, its columns hold no numbers at all and the guess
may not be "number". The loader `analysis/matlab/load_session.m` reads every
cell as a number or NaN whatever the file holds, and also runs in GNU Octave.

Ready-made loaders with a few more conveniences, for Python and for MATLAB,
are in the `analysis` folder, together with a practice recording.

## 6. Versions

The version has two numbers, `major.minor`.

- The **minor** number goes up when something is added that old tools can
  safely ignore: a new field in the meta file, or new columns added after the
  existing ones.
- The **major** number goes up when existing columns are renamed, removed,
  reordered, or change meaning. Tools should refuse a major version they do
  not know.

| Version | Change |
|---|---|
| 1.0 | First version. |
| 1.1 | Added the `task` event and the `measurement` field for guided tests (app v0.6). Rows unchanged. |
| 1.2 | Added `session.name`, `session.startedLocal` and `session.utcOffsetMinutes`, the optional name in the file names, the `drone` event and the instrument's `dualTheremin`, `drone` and `drones` (app v0.7). Rows unchanged. |
| 1.3 | Added `setupCheck` (the latest setup check) and the `setupCheck` event, and `instrument.thereminStyle` (app v0.8). Rows unchanged. |
| 1.4 | Four more guided tests (app v0.9): `measurement.test`, the tapping, rhythm, finger independence and tremor-while-playing protocols, and the `tap`, `beat` and `ready` events. Events are now saved in time order. Rows unchanged. |
| 1.5 | Drum beats and looping (app v0.10): the `drums` and `loop` events and `instrument.band`. Rows unchanged. |
| 1.6 | Added `session.patientId`, and the ID instead of the name in the file names (app v0.11). Rows unchanged. |
| 1.7 | Chord sequences (app i1.09): the `chord` event and `instrument.sequence`. Rows unchanged. |

To change the format: edit `src/recorder/csv-format.ts`, raise
`FORMAT_VERSION` there, update this page, and run `npm test`.
