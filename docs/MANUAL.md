# Caprice: the manual

Caprice was called Fingertip Synth until i1.06.

This manual was written for **1.0.0**, the last version that ran only on your
own computer. The web version (i1.xx) plays the same way, so everything about
playing, the settings and the code still holds. What differs in the web version:

- Reports and tests over time are inside the app: press **Reports** or **O**.
  The `npm run report` and `npm run history` commands still work, for those
  who want the Python or MATLAB analysis.
- Recordings are kept in the browser, and saved to Downloads if you tick that.
- Visitors install nothing. The [README](../README.md) says how to change the
  app and put a new version online.

## The four views (i1.02)

The same instrument with four screens. Switch with the buttons at the top or
**V** (Shift+V goes back). A running test keeps its view until it ends.

| View | For | Good to know |
|---|---|---|
| Standard | everything | the control panel described below |
| Musician | playing for others | the chord in large type, key, beat, loop layers, and one row of controls |
| Medical | the hand tests | checklist per patient ID, instructions, live joint angles, camera check. The hands are silent except in the steadiness test |
| Engineering | seeing all the data | click a section for more. Every number is measured, none is made up. Distances in cm are estimates for a typical hand |

**Settings** opens the other controls in the last three. **F** is full screen
and **H** hides the menus. The code is in `src/views/`; `view.ts` explains how
to add a view.

**Engineering, section by section (i1.03).** Click any section, or *About this
picture*, and it opens under the camera picture: a bigger live chart, a table of
its numbers, what it shows, how it is measured and what it can't tell you. You
can keep playing meanwhile. Click it again, or press **Esc**, to close it; a
second **Esc** stops all sound. The texts and tables are in
`src/views/engineering-details.ts`. This view was called Larp in i1.02, and old
`#larp` links still open it.

**You start each part of a test (i1.04).** *Open* a test, read what to do, and
press **Start** or **Space** when you are ready. There is no countdown any more
before a part. It begins once your hands have been back in the picture for a
second, so that reaching for the button is not measured. If one of two hands
does not show up within about five seconds, it begins with the other. How long
each part is measured has not changed. The steadiness test begins as soon as you
press its Start. **Stop** ends the test early.

**Note names (i1.02).** One key on the piano can have two names. *Note names*
chooses between the name the key and scale ask for (Eb in C minor, E# in F#
major), always sharps, always flats, or both (C#/Db). Only the names change,
never the notes.

## What's new in 0.11

**Follow one person's tests over time.**

1. In the new **Who** section of the panel, type a **Patient ID** such as
   `P001`. Use the same ID every time for the same person. The app remembers
   the IDs you used, so next time you can pick it from the list. The line under
   the Open test button says whose recording it will be: look at it before
   you start.
2. Do the tests as before. Each one is saved to Downloads.
3. In a second Terminal tab, in the `fingertip-synth` folder, type

       npm run history P001

   It finds all tests of P001 in Downloads and in `analysis/sessions/`,
   measures them and opens a picture of the main numbers, day by day.

| Command | Does |
|---|---|
| `npm run history example` | a made-up patient, to see what a history looks like |
| `npm run history` | lists who has tests (or runs at once if it is only one person) |
| `npm run history P001` | the history of P001 |
| `npm run history P001 Alex` | the same, plus older tests that have the name Alex but no ID |
| `npm run history P001 no-name` | the same, plus older tests with neither an ID nor a name (only if they are all this person's) |
| `npm run history P001 ~/my-folder` | looks in this folder too, with its sub-folders |

The report compares the newest day with the first day. From the fourth day on
it also says when the newest day is outside this person's usual range, and
when a number is steadily rising or falling. Tests on the same day are
averaged. The results are saved in `Downloads/fingertip-history/P001/`: the
picture, the same as text, and two tables for your own analysis. MATLAB:
`patient_history('P001')`.

Good to know:

- **Keep the recordings.** The history is made from them each time, so a
  recording you delete is gone from the history. If you tidy Downloads, move
  both files of each recording to a folder of their own, **not** one inside
  `fingertip-synth` (that folder is replaced when you update), and add the
  folder to the command.
- **Same set-up each time**: camera, distance, light, chair.
- **Wrong ID on a recording?** Open its `..._meta.json` in a text editor and
  change the text after `"patientId":`.
- Privacy: see [section 12](#12-privacy-and-licences).

## What's new in 0.10

A new section in the panel, **Beat and loops**.

**Drums.** Pick a **Beat** (rock, house, hip hop, bossa nova, blues shuffle,
waltz, or a plain metronome click), set the **Tempo**, and press **B** to
start or stop. Four lights on the picture show the beat; the first one is
yellow.

**Looper.** It records what you play and repeats it, in time with the beat.

1. Choose the **Loop length** (1, 2, 4 or 8 bars) and, if you like, start the
   drums with **B**.
2. Press **L**. The picture counts down to the next bar: get your hands
   ready. (Without drums you hear one bar of clicks first.)
3. Play. The message turns red while it records. After the last bar it stops
   by itself and your loop repeats straight away.
4. Press **L** again to play another layer on top, up to 8. Change the sound
   in between if you like: each layer keeps the sound it was played with.

| Key | Does |
|---|---|
| B | drums on or off |
| L | record a loop, or add a layer. Pressed again while waiting or recording: cancel |
| S | stop the loops, or play them again (they are kept) |
| U | undo: take away the newest layer |
| Esc | silence everything. The loops are kept; S plays them again |

**Clear loop** throws all layers away.

Good to know:

- The drums are not part of the loop, so you can change or stop the beat
  while the loop goes on. Tempo and loop length are fixed until you clear
  the loop, because a recording would not fit another tempo.
- A first note played up to 0.1 s early is kept.
- Loops live only while the page is open. Reloading it loses them, and
  they are not saved as sound files yet.
- The silent tests stop the drums and loops. "Record while playing"
  (tremor) leaves them on.
- To make your own beat, edit `src/settings/beats.ts`: each drum is a line of
  letters, one per step. The starting tempo, volumes and the number of
  layers are under `band` in `src/settings/settings.ts`.
- Recordings (format 1.5) note when the drums and loops started and stopped,
  not their sound.

## Fixed in 0.9.2

- **Tinny theremin.** Three things were wrong, and all of them showed most with
  two notes. (1) Both notes went through one distortion, which adds false
  tones that belong to neither note; now each note has its own. (2) A
  relaxed thumb bends back 10 to 25 degrees, and the tone colour treated that
  as "fully buzzy"; now full buzz needs about 50 degrees
  (`thumbBentBackDeg`). (3) Pinching bends the thumb, which changed the tone
  colour just as the harmony note came in; the colour now holds still during a
  pinch. The buzz also no longer makes the note quieter, and has a softer top.
- **One command for every report.** After a test, open a new Terminal tab in
  the `fingertip-synth` folder and type

      npm run report

  It finds the newest recording in Downloads, runs the right Python report
  and opens the picture. `npm run report rom` (or `tapping`, `rhythm`,
  `independence`, `tremor`) takes the newest of that kind, and
  `npm run report all` makes them all again.
- **The version shows on the start page**, so you can see which one is
  running.
- The tapping report now says why when a hand has no taps.

## Fixed in 0.9.1

The rhythm test and the finger tapping test could miss every tap. They
measured the thumb-to-index gap from the tracker's 3D points, and the tracker
keeps touching fingertips 3 to 4 cm apart in depth, so the gap never closed.
Both tests, and their Python and MATLAB reports, now measure the gap as seen
in the picture. Recordings made with 0.9.0 work too: just run the report
again. Keep your palm facing the camera, because a gap that opens straight
towards the camera cannot be seen. Tap sizes made with 0.9.0 reports should
be made again before you compare them with new ones.

## What's new in 0.9

Four new tests, in the **Measure** section of the panel. Pick one in the
**Test** menu and press **Open test** (or **T**). Each test silences the
instrument, shows its instructions and a countdown on the picture, records
itself, and saves the recording at the end. Then run its report:

| Test | What you do | What the report measures | Report |
|---|---|---|---|
| **Finger tapping** | Tap the index finger on the thumb as fast and as wide as you can: right hand 15 s, then left hand 15 s | speed (taps per second, rhythm variation), size (mm and palm lengths), opening speed, whether taps shrink towards the end, hesitations | `tapping.py` / `tapping.m` |
| **Rhythm** | Tap along with a metronome (60 to 120 BPM, **Metronome** menu); when you feel locked on press **Ready** (or **Space**, after at least 8 s); then keep the same tempo alone for 12 s | timing to the click (ms early or late, and its spread); your own tempo, how far off, how even, and whether you sped up or slowed down | `rhythm.py` / `rhythm.m` |
| **Finger independence** | Both hands: bend only the index fingers again and again for 8 s, keeping the others still; then middle, ring, pinky | how much each finger moved along with the one you moved, and an independence score per finger (1.0 = only that finger moved) | `independence.py` / `independence.m` |
| **Tremor while playing** | Choose 1, 2, 3 or 5 minutes and press **Record while playing** (or **W**). Just play, sound on. A small timer shows in the corner | tremor size (mm) and frequency (Hz) for each hand, how regular it is, while held still and while moving, and over time in 10-second windows | `tremor.py` / `tremor.m` |

Run `npm run report` (since 0.9.2, see above), or the script itself with the
recording's path:

    cd analysis/python
    python tapping.py ~/Downloads/fingertip_Alex_20261221_101500

It prints the numbers, and saves a results CSV (one number per row, with
the name, date and time on each row, so many sessions can be pasted into
one table) and a picture next to the recording. In MATLAB:
`results = tapping('~/Downloads/fingertip_Alex_20261221_101500')`.

To change a test (seconds, wording), edit its protocol at the top of its
file in `src/measure/`: `tapping-test.ts`, `rhythm-test.ts`,
`independence-test.ts`, `tremor-session.ts`. All the tests share one runner,
`src/measure/guided-test.ts`. Format 1.4 of the data adds `tap`, `beat` and
`ready` events and `measurement.test` (see `docs/DATA_FORMAT.md`).

Good to know:

- The tremor test is limited by the camera. At 30 frames a second, tremor
  faster than about 10 Hz cannot be measured, and the tracker's own jitter
  looks like a tiny tremor of a few tenths of a mm, so values that small
  mean "nothing measurable". Parkinsonian and most essential tremor (4 to
  8 Hz) are within reach. A 60 or 120 fps camera makes this much better.
- The rhythm test's clicks are timed on the sound card's clock, so each is
  saved at the moment it is heard. Bluetooth headphones add a delay the
  browser may not report: use the laptop speakers or wired headphones.
- These are estimates from one camera, good for comparing (left with right,
  this month with last). They are not a diagnosis.

## What's new in 0.8

- **Theremin style: every finger** (the new **Theremin style** menu under
  Play). Each open finger of the theremin hand (index to pinky) sings its
  own note at its own fingertip's height: hold the fingers at different
  heights for a sliding chord, curl a finger to drop its note, make a fist
  for silence. Height, nearness, vibrato and roll-wah work as before; the
  pinch harmonies and the spread brightness are off in this style (the
  fingers are busy). "One note" is the theremin as before. Each singing
  fingertip shows its note name. Pressing D catches every finger's note as
  a drone. Settings: `style`, `fingerOnAt`, `fingerOffAt` under `theremin`.
- **The thumb colours the theremin's tone.** Curl the thumb in ("concave")
  for a soft, round tone; bend it back ("convex", a hitchhiker's thumb) for
  a bright, buzzy one. A third, pink bar under the theremin's circle shows
  the colour, and Show numbers prints the thumb's curve in degrees (+ curled
  in, - bent back). Tune `thumbCurledDeg` and `thumbBentBackDeg` under
  `theremin` to your thumb; `thumbColour: false` switches it off. Works in
  both styles and on both hands in Dual theremin.
- **Setup check.** A 5-second check of the light, the frame rate, whether
  both hands are found, their distance, whether they stay inside the
  picture, and how sure and fast the tracking is. It runs by itself after
  Start (hold both hands up, palms to the camera), and again with **Check
  setup** or **C**. Each item is marked ok / note / fix with advice ("Too
  dark: add a lamp in front of you, not behind"), on the picture and in the
  new **Setup check** section of the panel. Every recording saves the latest
  check (`setupCheck` in the info file, format 1.3). Numbers: `setupCheck`
  in the settings. Code: `src/measure/setup-check.ts`.
- **House music sounds**, in the Sound menu under Synth sounds: **House pad**
  (wide, lush saw pad for long chords), **Deep house chord** (short, warm,
  filtered stab) and **Organ stab** (punchy 90s house organ). The theremin
  can use them too. Code: `src/settings/sounds/house-pads.ts`.

## What's new in 0.7

- **Piano keys under the picture.** Every note that sounds lights up on a
  piano keyboard: finger notes in the finger's colour (paler while only the
  pedal holds them), the theremin in orange with a small marker above the
  keys at its exact pitch (watch it slide), drones in pink with a dot. The C
  keys are named (C4 is middle C). Hide it with the **Piano keys** checkbox
  or the **P** key. Range C2 to C7; a note outside it widens the keys by an
  octave (`piano` in `src/settings/settings.ts`). Code:
  `src/visuals/piano-strip.ts`.
- **Drones.** Sing a note with the theremin, then press **Add drone** (under
  Play) or **D**: the note keeps sounding by itself, so the theremin is free
  to sing over it. Press again on other notes to stack up to 4 (C then G
  makes an open fifth). **Clear drones** or **X** stops them; Esc does too.
  The caught note snaps to the nearest note of the scale, so drones are in
  tune even when the theremin was sliding. They use the theremin's sound,
  quieter and darker (`drone` in the settings). Code: `src/music/drone.ts`.
- **Dual theremin** (way of playing 6). Both hands are theremins, each with
  every theremin gesture (pinch harmony, spread brightness, roll wah,
  vibrato). The left hand sings lower (C3 to C5) than the right (C4 to C6),
  set in `dualTheremin` in the settings. Press D to catch both hands' notes
  as drones at once.
- **Name, date and time for every recording.** Type a name into the new
  **Name** box under Record (it is remembered for next time). It is saved in
  the info file, together with the local start time, and it goes into the
  file names: `fingertip_Alex_20261220_140503_frames.csv`. The Python and
  MATLAB reports now head every printout and picture with
  "Alex  -  Sun 20 Dec 2026, 14:05", and the range of motion results table
  has `name`, `date` and `time` columns, so results from many sessions can be
  put in one table. Older recordings still work: their date and time come
  from the saved UTC time and time zone. Data format 1.2
  ([docs/DATA_FORMAT.md](DATA_FORMAT.md)): rows unchanged.

## What's new in 0.6

The first biomedical module: a **range of motion test**. It measures how far
each finger joint bends and straightens, how far the fingers spread, and
whether the thumb reaches each fingertip, for both hands at once.

**Doing the test** (about one minute)

1. Start the instrument as usual. Light the room well.
2. Rest your elbows on the table. Hold both hands up, palms towards the
   camera, fingers pointing up, about 50 cm from the screen. Both whole hands
   must be in the picture.
3. Under Measure, pick **Range of motion** in the Test menu (since 0.9) and
   press **Open test**, or the **T** key. The sound
   goes quiet and a banner tells you what to do, with a countdown:

   | Task | What you do | Seconds |
   |---|---|---|
   | Relax | fingers loosely open, still | 5 |
   | Fist, then open wide | slowly make a tight fist, then open as straight and wide as you can; repeat | 12 |
   | Spread, then close | fingers straight; spread as far as you can, then squeeze together; repeat | 10 |
   | Thumb to each fingertip | thumb tip to index, middle, ring, pinky and back; keep going | 12 |

   Each task waits until you press **Start** or **Space** (since i1.04). Live numbers at the bottom
   show the best values so far, and a red line warns when a hand has left
   the picture.
4. At the end the recording saves itself (the usual two files), and a short
   summary stays on screen. Press **T** again during the test to stop it
   early; what was recorded so far is still saved.

**The report.** Type `npm run report rom` in the `fingertip-synth` folder
(since 0.9.2). Or run the script itself: put the two files in
`analysis/sessions/` and run

```
cd analysis/python
python range_of_motion.py ../sessions/fingertip_YYYYMMDD_HHMMSS
```

It prints left and right side by side (bend in the fist, bend when open,
total active motion per finger, spread, thumb reach), flags left/right
differences of 15 degrees or more, and saves `..._rom_results.csv` and
`..._rom_report.png` next to the recording. In MATLAB:
`range_of_motion('../sessions/fingertip_YYYYMMDD_HHMMSS')`. Details in
[analysis/README.md](../analysis/README.md#9-range-of-motion).

**How good are the numbers?** They are the tracker's 3D estimate of the hand
from one ordinary camera, so expect errors of several degrees per joint,
more when fingers hide each other (in a tight fist, for example). One study
of the thumb found MediaPipe Hands within about 2 degrees of a goniometer on
average ([Dinh et al. 2025](https://doi.org/10.3390/s25154633)), but that
was the thumb, under good conditions. The numbers are best for **comparing**:
left with right, and the same hand from week to week, with the same camera,
light and distance. They are not a diagnosis.

**For the code curious**

- `src/measure/hand-angles.ts`: the angle math (also used by the live
  numbers). Twins in `analysis/python/hand_angles.py` and
  `analysis/matlab/hand_angles.m`; a test checks the app and Python agree.
- `src/measure/rom-test.ts`: the test itself. The task list (`ROM_PROTOCOL`)
  is at the top: change seconds or wording there.
- The data format is now **1.1**: a new `task` event marks where each task
  starts and ends, and the info file has a `measurement` section. The rows
  are unchanged, and older files still load.

## What's new in 0.5

All in **Theremin + chords**, for the theremin hand. None of these closes
the hand, so the note keeps sounding.

| Gesture | Effect | Setting (in `theremin`, `src/settings/settings.ts`) |
|---|---|---|
| **thumb + index** pinch | adds a **third above** | `harmony.index` |
| **thumb + middle** pinch | adds a **fifth above** | `harmony.middle` |
| **thumb + ring** pinch | adds an **octave below** | `harmony.ring` |
| **fan the fingers** apart | **brighter**; fingers together = dark and soft | `spreadDark`, `spreadBright` |
| **roll** the hand left or right | **wah**: the tone sweeps down or up and gets a vocal ring; a straight hand has none | `rollDeadZone`, `rollFull`, `wahOctaves`, `wahResonance` |

- The harmony notes slide along with the theremin and keep to the key:
  "a third above" is two scale notes up (E over C, F over D). Each pinch can
  be set to `'third'`, `'fifth'`, `'sixth'`, `'octave'`, `'third-below'`,
  `'octave-below'` or `'off'`. Only one pinch counts at a time.
- While a pinch is held, the brightness stays where it was, because bending
  a finger to the thumb changes the spread by itself.
- The theremin's own sound is now a filtered sawtooth instead of a pure
  sine. At rest it sounds nearly as soft, but brightness and wah need
  overtones to work on, and a sine has none. The old sound is still there
  as **Theremin (pure)** in the Theremin sound menu (brightness and wah
  barely change it).
- On screen: the note name shows its harmony ("C5 + E5"), and two small bars
  under the circle show the brightness (yellow) and the wah (blue).
- "Show numbers" adds bright, wah and harmony to the theremin line. Watch
  `spread` and `tilt` on the theremin hand's line to tune the settings.

## What's new in 0.4

| Change | How to use it | Where in the code |
|---|---|---|
| **11 recorded instruments**: piano, nylon guitar, harp, violin, cello, flute, clarinet, saxophone, trumpet, xylophone, electric bass. | Pick one in the **Sound** menu, under "Recorded instruments". It loads in a second the first time. Recordings cannot slide or wobble, so glide and vibrato do nothing with them, and a note rings as long as the recording does (a piano note fades by itself). | `src/settings/sounds/instruments.ts`, the recordings in `public/samples/`, the player in `src/synth/voices.ts` |
| **6 more synth sounds**: bright lead, strings, organ, flute, glass bell, deep bass. | Sound menu, under "Synth sounds". | `src/settings/sounds/` |
| **The Sound maker**: sliders for every number of a sound. | Open "Sound maker" under the Sound menu and move the sliders while you play: you hear the change at once. Type a name and press **Save as new sound**. It joins the Sound menu under "My sounds" and is kept in this browser, also after closing it. **Download sound file** saves it as a small file you can keep or share, and **Load sound file** reads one back. **Download preset file (.ts)** saves it as code, to make it built in (section 6). | `src/ui/sound-maker.ts`, `src/synth/sound-library.ts` |
| **Theremin sound menu.** | Choose the theremin's own sound in Theremin + chords, from any synth sound, including your own. Recorded instruments are left out of this menu, because a recording cannot slide. | `setMelodySound` in `src/synth/engine.ts` |

The data file format did not change (still version 1.0). The info file's
`instrument` part now holds every number of the sound as played
(`soundSettings`), since it may be one you made, and the theremin's sound
(`melodySound`).

The recordings come from the tonejs-instruments library and are licensed
CC BY 3.0, which asks for credit (see `public/samples/CREDITS.md`). They
make the download about 25 MB bigger.

## What's new in 0.3

| Change | How it plays | Where in the code |
|---|---|---|
| **Thumb = melody** in the chord presets. The panel's "Thumb plays" tick box is now a **Thumb** menu: Off, Bass note (the 0.2 behaviour) or **Melody**. | The four fingers hold the chord. Stick the thumb out to play a melody note; swing it up toward the fingers for higher notes, out and down toward the wrist for lower ones (8 scale notes, C4 to C5 in C). Moving the palm to another chord does not change the melody note. | `src/music/thumb-melody.ts`, `notes.thumbMelody` in the settings |
| **New way of playing: Theremin + chords** (number 5 in the menu). One hand plays chords as in Chords mode; the other hand is a **theremin**. | Open the theremin hand to sing, close it to stop. Hand higher = higher pitch, sliding smoothly, with a gentle pull toward the notes of the scale. Nearer the camera = louder. **Shake it sideways for vibrato.** Faint lines on its half of the screen show where each note is. | `src/music/theremin.ts`, `src/settings/mappings/theremin-chords.ts`, `theremin` in the settings |
| **The theremin has its own sound**, a pure singing tone, so changing the Sound menu changes only the chords. | | `src/settings/sounds/theremin.ts` |
| **Brightness and Room sliders** under Sound. | In Theremin + chords nothing is controlled by gestures, so these, the Key menu and the Sound menu set the sound, and they stay fixed while you play. There is no sustain pedal in that mode: chord notes ring out as long as the sound's release (Warm pad rings longest). In the other modes the control hand steers brightness and room, so the sliders are greyed out there. | `src/ui/controls.ts`, `startWith.brightness` and `room` in the settings |
| **New measurement: thumb angle**, shown by "Show numbers". | Which way the thumb points, in degrees, measured against the hand: 0 = up along the fingers, 90 = straight out sideways. | `src/features/features.ts` |

The data file format did not change (still version 1.0). The info file's
`instrument` part now says what the thumb did (`thumb`: off, bass or
melody) and, when used, the thumb melody and theremin settings.

## What's new in 0.2

| Change | Why | Where in the code |
|---|---|---|
| **New way of playing: Chords, finger = note** (now the default). The palm picks a chord zone; each finger plays one note of the chord. | With a keyboard, fingers could not reach every cell and often landed two to a cell. Here fingertip positions do not matter. | `src/music/note-modes/finger-mode.ts`, `src/settings/mappings/chords.ts` |
| **The thumb no longer plays** unless you tick "Thumb plays". When it does, it must stick out clearly. | A relaxed thumb counted as raised 87% of the time and played notes by accident. | `notes.thumbRaiseOn` in `src/settings/settings.ts` |
| **The palm picks the row** on the double rank and chromatic keyboards. | A resting fingertip sat right on the line between rows half the time. | `rankBy` in `src/settings/layouts.ts` |
| **The playing hand gets its own half of the screen** when the other hand controls. | The part of the keyboard under the control hand could never be played. | `playArea` in the mapping presets, `hands.splitAt` in the settings |
| **Fist and pinches must be held about 0.12 s** before they count. | Six accidental fist "flickers" shorter than 0.15 s in one minute. | `mapping.switchOnMs` and `switchOffMs` in the settings |
| **Sustain only works on a chord** that you struck on purpose and are holding when the fist closes. | A resting hand played F-A-C for 25 s; "is it a chord" alone would not have caught that. | `src/music/sustain-gate.ts`, `sustainGate` in the settings |
| **Safari saves both recording files** (it used to save only the info file). | Safari cancels a download when a second one starts at once. The two now start 0.8 s apart. | `saveFilesToDownloads` in `src/recorder/recorder.ts` |

The data file format did not change (still version 1.0), so analysis code
for 0.1 recordings works on 0.2 recordings as they are.

## Contents

1. [Run it](#1-run-it)
2. [Set up to play](#2-set-up-to-play)
3. [How to play](#3-how-to-play)
4. [Record data](#4-record-data)
5. [How the code is organised](#5-how-the-code-is-organised)
6. [Change things](#6-change-things)
7. [Add modules](#7-add-modules)
8. [Commands](#8-commands)
9. [What has been tested, and what has not](#9-what-has-been-tested-and-what-has-not)
10. [First things to check with real hands](#10-first-things-to-check-with-real-hands)
11. [If something goes wrong](#11-if-something-goes-wrong)
12. [Privacy and licences](#12-privacy-and-licences)

## 1. Run it

You need a computer with a webcam, the Chrome browser, and Node.js.

**One-time setup**

1. Install **Node.js**: download the LTS version from https://nodejs.org and
   run the installer. (The code needs version 22.12 or newer.) Node.js is the
   tool that runs the small local web server for the app.
2. Open the **Terminal** app and go to this folder. The easy way: type `cd `
   (with a space after it), drag this folder from Finder into the Terminal
   window, and press Return.
3. Download the libraries the app is built on:

   ```
   npm install
   ```

   This takes a minute or two and needs the internet once. It creates a
   `node_modules` folder (roughly 180 MB) and copies the hand tracking engine
   into `public/mediapipe/`.

**Every time**

```
npm run dev
```

The app opens in your browser at http://localhost:5173. Click **Start**, allow
the camera, and hold a hand up. To stop the server, click in the Terminal
window and press Ctrl+C.

While `npm run dev` is running, every time you save a change to a file the
page reloads by itself with the change in place.

For editing the code, the free editor [Visual Studio Code](https://code.visualstudio.com)
is a good choice. Open this folder in it. It underlines mistakes as you type.

**Updating from an older version (0.1 or 0.2)**

Replace your old `fingertip-synth` folder's contents with the new ones, then
run `npm install` once in that folder before `npm run dev`. (The install also
copies the tracking engine files into `public/mediapipe`; replacing the
folder removes them, and the app then says they are missing.) If you changed
any settings files in 0.1, note your numbers first: the settings files have
new entries, so copy your numbers into the new files rather than the old
files over the new ones.

## 2. Set up to play

- **Browser.** Chrome is the safest choice; it is what the app is tested
  with. Safari runs it too (0.1 was played in Safari), and 0.2 fixes
  Safari saving only one of the two recording files. Firefox is untested.
- **Camera permission.** The browser asks the first time. On a Mac, if the
  picture stays black, allow Chrome under System Settings, Privacy & Security,
  Camera.
- **Light and background.** Bright, even light on your hands and a calm
  background help the tracker a lot. Dim light makes the camera blur fast
  fingers.
- **Position.** Sit so that both hands fit in the picture with room to move,
  roughly 50 to 80 cm from the camera, palms facing it.
- **Sound.** Use the built-in speakers or wired headphones. Bluetooth
  headphones add a clear delay between movement and sound.
- **Another camera.** The app uses the browser's default camera. To use a
  different one (a 60 fps webcam, or an iPhone as a camera), choose it in
  Chrome under Settings, Privacy and security, Site settings, Camera, then
  reload the page. A camera menu inside the app is on the list of later
  modules.

The status line in the top left corner of the picture shows the frame rate,
how long tracking takes per frame, how many hands are seen, and the key.

## 3. How to play

The picture is shown like a mirror. Drawn over it, on the playing hand's
half of the screen, are big boxes, one per chord. A white diamond marks the
centre of your palm. There are six ways of playing: choose one under
**Way of playing**, or press 1 to 6.

**1. Chords: finger = note (the default since 0.2).** Move your **palm**
into a chord box, then **raise fingers** to play notes of that chord. Which
finger you raise decides which note; where your fingertips are does not
matter at all.

| Finger | Plays | In the C box |
|---|---|---|
| index | the chord's root | C |
| middle | its third | E |
| ring | its fifth | G |
| pinky | the root, an octave up | C (higher) |
| thumb, with the **Thumb** menu on "Bass note" | the root, an octave down | C (lower) |
| thumb, with the **Thumb** menu on "Melody" | a melody note (see below) | C4 to C5 |

In C major the boxes are C, Dm, Em, F, G and Am (the chords of the key,
labelled I to vi). The top row holds the same chords an octave higher (marked
with an arrow). Raise index, middle and ring together for a full chord; raise
one finger at a time for a broken chord. Move your palm to another box while
fingers are up and the chord changes under them. The box your palm is in has
a thick white outline. Boxes are slightly sticky, so a palm resting on a
border does not flicker between two chords.

**Thumb melody (new in 0.3).** Set the **Thumb** menu to "Melody". The four
fingers play the chord as above, and the thumb plays a melody of its own:

- **Stick the thumb out** to play a note, **tuck it in** to stop.
- **Swing it** to choose the note: pointing up toward the fingers is the
  highest note, pointing out and down toward the wrist is the lowest. There
  are 8 notes of the scale, from C4 to C5 in C major (an octave higher in the
  top row of boxes). Each new note is struck afresh.
- The melody note depends only on the thumb, not on which chord box the palm
  is in, so you can change chords under a held melody note.
- Everyone's thumb moves through a different range. Press N, watch
  **thumb angle** while you swing your thumb, and set `highAngle` and
  `lowAngle` under `notes.thumbMelody` in `src/settings/settings.ts` to the
  angles you can reach comfortably.

The other hand is the control hand, exactly as in Performance below.
Change which finger plays which chord note under `notes.fingerTones` in
`src/settings/settings.ts` (for example the pinky can play the seventh).

**2. Performance (keyboard).** One hand plays, the other controls, a
little like a theremin. Which hand plays is set under **Playing hand**.
**A finger plays the note of the cell under its fingertip while the finger
is raised** (stretched out). Curl the finger to stop the note. The keyboard
is the **double rank**: two rows of the same scale, the top row starting a
fifth higher. Since 0.2 it covers only the playing hand's half of the screen
(8 notes per row), and **your palm's height picks the row**, so all fingers
of the hand play in the same row. Notes outside the scale are left out, so
there are no wrong notes.

The control hand, in both Chords and Performance:

| Control hand does | Effect |
|---|---|
| moves up and down | loudness, like a volume pedal in the air (low is silent) |
| makes a fist | sustain pedal: notes keep ringing after the finger curls. Only works if a chord (3 different notes, such as C E G) that you struck in the last 4 seconds is sounding when the fist closes. The status line says "pedal held C" or why it was ignored. |
| thumb touches index finger | sharp: notes sound a half step higher while held |
| thumb touches middle finger | flat: notes sound a half step lower while held |
| thumb touches ring finger, held briefly | step to the next key (C, G, D, A ...) |
| tilts left and right | brightness of the sound |
| moves closer to the camera | more room (reverb) |

Keep at least two other fingers open while pinching. That is how the app
tells a pinch from a fist. A fist or pinch only counts once it has been held
for about 0.12 seconds, so a passing flicker does nothing.

**3. Free play.** Both hands play, up to eight notes at once (ten with the thumbs), on a pentatonic
scale where any group of notes sounds good. Open a finger quickly for a loud
note and slowly for a soft one.

**5. Theremin + chords (new in 0.3).** The playing hand plays chords
exactly as in Chords mode (the Thumb menu works here too). The other hand
is a **theremin**: it sings one smooth melody line, with no keys.

| Theremin hand does | Effect |
|---|---|
| opens | the note sounds |
| closes (a loose fist is enough) | silence |
| moves up and down | pitch: two octaves from C4 (bottom) to C6 (top) in C. The pitch slides smoothly; faint lines on that half of the screen show where the notes of the scale are, with the key notes brighter |
| moves closer to the camera | louder |
| shakes quickly from side to side | vibrato: the faster the shake, the deeper. A little vibrato is always there; set `vibratoBase` to 0 for none |
| thumb touches index / middle / ring (0.5) | adds a harmony note: a third above / a fifth above / an octave below |
| fans the fingers apart (0.5) | brighter tone |
| rolls left or right (0.5) | wah |

The pitch is gently **pulled toward the notes of the scale**: it still slides
without any steps, but it passes quickly through the gaps between notes and
lingers on the notes, so it is easier to play in tune. Set `pull` under
`theremin` in `src/settings/settings.ts`: 0 is a pure theremin, 1 is strong
help. The other numbers there set the range, the loudness and the vibrato.

In this mode no gesture changes the key, loudness, brightness or room. Set
them before a song with the Key menu, the Volume, **Brightness** and **Room**
sliders, and the Sound menu (which changes the chord sound; the theremin
keeps its own pure tone). There is no sustain pedal: chord notes ring out
for as long as the chord sound lets them (Warm pad rings longest).

**6. Dual theremin (new in 0.7).** Both hands are theremins, each on its own
half of the screen, with every theremin gesture above. The left hand sings
lower than the right: C3 to C5 on the left, C4 to C6 on the right (in C;
`dualTheremin` in the settings). The middle octave is shared, so the hands
can meet in unison or sing close harmony. No keyboard is drawn.

**Theremin style (new in 0.8)**, in Theremin + chords and Dual theremin:
**One note** (the palm's height sings one note, as above) or **Every finger**
(each open finger sings its own note at its fingertip's height). In both
styles the thumb colours the tone: curled in = soft and round, bent back =
bright and buzzy.

**Drones (new in 0.7)**, in Theremin + chords and Dual theremin: sing a
note, then press **D** (or **Add drone** under Play). The note keeps sounding
until **X** (Clear drones) or Esc. Stack up to 4; in Dual theremin one press
catches both hands. The note snaps to the nearest scale note.

**7. Chord sequence (new in i1.09).** You write the chords beforehand, under
**Chord sequence** in the panel. They then play by themselves, and your hands
decide how each one sounds.

| Playing hand (SHAPE) | The chord |
|---|---|
| moves up and down | moves lower or higher, always to the nearest notes of the chord |
| fans its fingers (all four up) | its notes spread apart (open); fingers together = close |
| raises single fingers | index is the lowest note, pinky the highest. One after another makes a broken chord |
| makes a fist | silence |
| thumb out (Thumb menu: Bass or Melody) | adds the bass note |
| leaves the picture | the whole chord plays by itself, so you can listen to what you wrote |

The control hand (DYNAMICS) sets the loudness with its height, the brightness
with its tilt and the room with its nearness. It has no pedal or pinches here.

*Writing chords.* By name they stay as written: `C Am7 Fmaj7 G/B`. By number
they follow the Key menu: `I vi7 IV V` (capitals major, small letters minor,
`bVII` for a chord from outside the key). `F x2` lasts twice as long. Known
endings: m, 7, maj7, m7, dim, dim7, m7b5, aug, sus2, sus4, 7sus4, 6, m6, add9,
9, maj9, m9, 5. The buttons add the chords of the key. The browser remembers
your last sequence.

*Changing chords.* **With the beat**: press **A** or **Play sequence**. The
Tempo slider sets the speed, and the drums (B) and loops (L) keep time with it.
**By hand**: close your playing hand and open it, and the next chord comes.

The numbers to tune are under `sequence` in `src/settings/settings.ts`, and
the ready-made sequences are in `src/settings/progressions.ts`.

**4. First steps.** One finger. Point with the index finger of the playing
hand: left and right picks the note, up and down sets the loudness. This is
the smallest complete instrument, and the best place to start reading the
code (`src/settings/mappings/first-steps.ts`).

### The panel on the right

| Section | What is there |
|---|---|
| Play | the way of playing, with a reminder of its gestures, the playing hand, the theremin style (0.8) and the drone buttons (0.7) |
| Chord sequence | (i1.09) the chords, how long each lasts, and who changes them: the beat or your hand |
| Beat and loops | (0.10) the drums, their tempo and volume, and the looper |
| Notes | key, scale, keyboard layout, how many notes (or chords) fit across, and what the thumb does (off, bass note, melody) |
| Sound | the sound (synth sounds, recorded instruments, your own), the theremin's sound, the volume, brightness and room (when no gesture controls them), the Sound maker, a test tone and a level meter |
| Setup check | (0.8) check the light, frame rate and hands, with advice for each |
| Controls right now | live meters for loudness, brightness and room, and lights for sustain, sharp and flat |
| View | what is drawn: keyboard, hand skeleton, fingertip trails, the numbers readout, the piano keys (0.7); plus smoothing on or off |
| Record | start and stop a recording, add a marker, the Name (0.7) and notes for the take |

### Keyboard shortcuts

| Key | Does |
|---|---|
| R | start or stop recording |
| M | add a marker to the recording |
| T | start or stop the test chosen in the Test menu (0.6, 0.9) |
| Space | Start the next part of a test (i1.04), or Ready in the rhythm test (0.9) |
| W | start or stop a tremor recording while you play (0.9) |
| K, Shift+K | next key, previous key |
| 1, 2, 3, 4, 5, 6, 7 | way of playing |
| A | play or stop the chord sequence (i1.09) |
| D | add a drone: keep the theremin's note sounding (0.7) |
| X | clear the drones (0.7) |
| G | show or hide the keyboard |
| N | show or hide the numbers |
| P | show or hide the piano keys (0.7) |
| C | check the setup: light, frame rate, hands (0.8) |
| B | drums on or off (0.10) |
| L | record a loop, add a layer, or cancel (0.10) |
| S | stop the loops, or play them again (0.10) |
| U | undo the newest layer (0.10) |
| V, Shift+V | next view, previous view (i1.02) |
| F | full screen (i1.02) |
| H | hide or show the menus (i1.02) |
| Esc | stop all sound; loops are kept |

## 4. Record data

Type a **Patient ID** or a **Name** under Who first (whose hands, or any
label; the app remembers it). With an ID, the ID is in the file names instead
of the name. Press **R** or "Start recording", play, and press **R** again.
The browser saves two files into your Downloads folder:

```
fingertip_Alex_YYYYMMDD_HHMMSS_frames.csv     one row per camera frame
fingertip_Alex_YYYYMMDD_HHMMSS_meta.json      what the numbers mean for this take
```

(Without a name the files are called `fingertip_YYYYMMDD_HHMMSS_...` as
before.) The name, the date and the local start time are saved in the info
file, and the analysis reports show them at the top.

The two files are saved a moment apart (0.8 s), because Safari drops the
first file if both start at once. The first time, the browser may ask
whether this page may download more than one file. Say yes (Safari: Allow).
If a file is still missing, both are listed by name under the Record
section: click the missing one to save it.

- The data file holds the **raw, unsmoothed** tracker output: 21 points per
  hand per frame, in picture coordinates and in metres, plus precise timing.
  Recording does not depend on the way of playing or on any setting of the
  instrument.
- The info file holds the camera, the frame rate, the settings in use, your
  notes, your markers, and any change of setting made during the take.
- Press **M** during a take to drop a numbered marker ("the exercise started
  here"). The count shows next to the REC clock.
- A recording stops by itself after 20 minutes
  (`recorder.maxMinutes` in the settings).

The exact meaning of every column is written down in
[docs/DATA_FORMAT.md](DATA_FORMAT.md). A test keeps that page and the
code in step. Starter analysis code for Python and MATLAB, with a practice
recording, is in [analysis/](../analysis/README.md).

## 5. How the code is organised

A camera frame travels through the modules in order. `src/main.ts` is the
conductor that passes it along, and it reads top to bottom as steps 1 to 9.

```
 1 CAPTURE      2 TRACKING
 camera frame -> 21 points per hand --+--> 9 RECORDER -> CSV + JSON files
                                      |    (raw, untouched)
                                      v
                                 3 SIGNAL        smoothing, mirroring
                                      v
                                 4 FEATURES      finger raised? pinch? speed? tilt?
                                      v
                                 5 MAPPING       gestures -> loudness, pedal, sharp ...
                                      v
                                 6 MUSIC         fingers + keyboard -> notes
                                      v
                                 7 SYNTH         notes -> sound
                                      v
                                 8 VISUALS       draw keyboard, hands, notes
```

There are two streams on purpose. The **raw** stream goes to the recorder
untouched, so measurements never depend on how the instrument is tuned. The
**smoothed** stream is what you play and see.

| Folder | Module | What it does |
|---|---|---|
| `src/capture/` | 1 Capture | opens the camera and times every frame |
| `src/tracking/` | 2 Tracking | finds hands (MediaPipe) and sorts them into left and right |
| `src/signal/` | 3 Signal | steadies the points (One Euro filter) without adding much delay |
| `src/features/` | 4 Features | turns hand shape into numbers from 0 to 1: finger raised, pinch, openness, tilt, speed |
| `src/mapping/` | 5 Mapping | the patch bay: connects gesture numbers to controls |
| `src/music/` | 6 Music | scales, keys and chords, the keyboard and chord layouts, the rules for when a finger plays (`note-modes/`), the sustain gate, the theremin and the drones (0.7) |
| `src/synth/` | 7 Synth | ten voices, filter, reverb, limiter (Tone.js), and the drums and looper (0.10: `band.ts`, `drum-kit.ts`, `loop-processor.js`) |
| `src/visuals/` | 8 Visuals | everything drawn over the camera picture, and the piano keys under it (0.7) |
| `src/recorder/` | 9 Recorder | writes the two files |
| `src/settings/` | | every tunable number, the mappings, the sounds, the keyboards |
| `src/addons/` | | extras that watch the frames without touching the instrument |
| `src/measure/` | | guided measurement tests (0.6: range of motion; 0.9: tapping, rhythm, finger independence, tremor while playing; `guided-test.ts` is their shared runner), the setup check, angle and tap math |
| `src/ui/` | | the panel on the right and the numbers readout |
| `src/types.ts` | | the shapes of the data passed between modules |
| `tests/` | | automatic tests of the maths, the music rules and the file format |
| `docs/` | | the written data format |
| `analysis/` | | Python and MATLAB starter code |
| `public/` | | files the browser loads as they are: the hand model, the tracking engine |

Each module only knows the data shapes in `src/types.ts`, not the other
modules. That is what makes it safe to rewrite one module without touching
the rest.

The code is TypeScript, which is JavaScript plus labels that say what kind of
value each thing is. The labels let the editor catch mistakes before the code
runs.

## 6. Change things

Most changes need no programming, only editing a settings file while
`npm run dev` is running.

| You want to change | Edit |
|---|---|
| any threshold or number (smoothing, when a finger counts as raised, note loudness ...) | `src/settings/settings.ts` |
| which gesture controls what | `src/settings/mappings/` (one file per way of playing) |
| a sound, or add one | the **Sound maker** in the app, or `src/settings/sounds/` (copy a file, add it to `index.ts`) |
| make a Sound maker sound built in | press **Download preset file (.ts)**, move the file into `src/settings/sounds/`, and follow the two steps written at the top of that file |
| add a recorded instrument | put its mp3 files in `public/samples/<name>/` (named C4.mp3, Ds4.mp3 ...) and copy an entry in `src/settings/sounds/instruments.ts` |
| a drum beat, or add one | `src/settings/beats.ts` |
| a keyboard layout, or add one | `src/settings/layouts.ts` |
| which chord note each finger plays (Chords) | `notes.fingerTones` in `src/settings/settings.ts` |
| how many chords across, or add vii | `columns` of `chord-zones` in `src/settings/layouts.ts` (or the Columns slider) |
| how long a fist or pinch must be held | `mapping.switchOnMs` in `src/settings/settings.ts` |
| when the sustain pedal is allowed | `sustainGate` in `src/settings/settings.ts` (`needs: 'anything'` brings back the 0.1 behaviour) |
| where the screen is split between the hands | `hands.splitAt` in `src/settings/settings.ts` |
| scales and the order of keys | `src/music/theory.ts` |
| colours and sizes of the page | `src/style.css` |

**Tuning to your hands.** Hands and cameras differ, and the starting numbers
were set from test photos. Tick **Show numbers** (or press N). The readout
lists the live value of every gesture number: how far each finger is
extended, each pinch, openness, tilt, size. Make the gesture, read the value
your hand reaches, and set the matching threshold in
`src/settings/settings.ts` or in the mapping file. For example, if your
raised index finger only reaches 0.65, lower `notes.raiseOn` from 0.7 to 0.55.

## 7. Add modules

The base is built horizontally: every module exists in a thin form, and the
files where something can grow end with a **SPACE FOR LATER MODULES** list of
what could go there. There are three kinds of plug-in point.

**Add-ons** (`src/addons/`) watch the finished frames and do something of
their own: count, measure, send data elsewhere. The instrument never depends
on them. `tap-counter.ts` is a small working example to copy, and
[src/addons/README.md](../src/addons/README.md) has the how-to and a wish list
(tremor meter, finger tapping test, range of motion, MIDI out, looper ...).

**Note modes** (`src/music/note-modes/`) decide which notes sound. `free-mode.ts`
is the working one. `shape-mode.ts` (one hand picks a chord, the other plays
it) and `interval-mode.ts` are placeholders with their plan written inside.

**Settings files** for mappings, sounds and keyboards, as in section 6.

To see every marked place at once, search the project for
`SPACE FOR LATER MODULES`.

## 8. Commands

Run these in Terminal, in this folder.

| Command | What it does |
|---|---|
| `npm install` | downloads the libraries (once, and again after `package.json` changes) |
| `npm run dev` | starts the app at http://localhost:5173 and reloads on every change |
| `npm test` | runs the automatic tests (a few seconds) |
| `npm run report` | makes the report on the newest recording (see [0.9.2](#fixed-in-092)) |
| `npm run history` | shows one person's tests over time (see [0.11](#whats-new-in-011)) |
| `npm run check` | checks the whole code for type mistakes without running it |
| `npm run build` | packs the app into the `dist/` folder, ready to put on a web server |
| `npm run preview` | serves the packed app from `dist/` to try it |

Run `npm test` after changing anything in `src/features`, `src/mapping`,
`src/music` or `src/recorder`. If a test fails, it names the rule that broke.

## 9. What has been tested, and what has not

See [the README](../README.md#tested-and-not-tested).

## 10. First things to check with real hands

In this order, since each step depends on the one before:

1. **Tracking.** Does the skeleton sit on your hands, and does the status
   line show a frame rate near your camera's (30 or 60)?
2. **Left and right.** Each wrist is labelled PLAY or CONTROL. If they are
   the wrong way round, tick "Swap left and right labels".
3. **One finger.** Choose "First steps", point with your index finger, and
   move it around. Press "Test tone" first if you hear nothing.
4. **Raised and curled.** Press N and watch the extension numbers while you
   raise and curl each finger. Raised should be above 0.7 and curled below
   0.5. If not, tune as described in section 6.
5. **Chords.** Move your palm from box to box with index, middle and ring
   raised. Does the outline follow your palm, and is changing chord easy?
   If the palm keeps landing in the wrong row, move your hand up or down, or
   change `area` in `src/settings/layouts.ts`.
6. **Pedal and pinches.** Play a chord, then make a fist: the status line
   should say "pedal held ...". Try the three pinches and watch the Sustain,
   Sharp and Flat lights.
7. **Thumb melody (0.3).** Set Thumb to Melody, press N and swing your
   stuck-out thumb. Note the **thumb angle** at the top and bottom of a
   comfortable swing and put them in `notes.thumbMelody` (`highAngle`,
   `lowAngle`). If a relaxed thumb plays by accident, raise `onAt`.
8. **Theremin (0.3).** Choose Theremin + chords. Open and close the
   theremin hand: does it start and stop cleanly? (Tune `openAt` and
   `closeAt` with the "open" number.) Move it from the bottom to the top of
   the picture: is two octaves too much? (Change `rangeSemitones`.) Watch
   the "theremin" line in the numbers for loudness and vibrato while you move
   closer and shake; tune `farSize`, `nearSize`, `shakeFrom` and `shakeFull`.
9. **Chord sequence (i1.09).** Press 7, then A. Press N and watch **spread**
   with your fingers together and fanned: put `openAt` and `closeAt` between
   the two. Does the chord move too far for a small lift of the hand? Raise
   `lowest` or lower `highest`.
10. **Recording.** Record ten seconds with a marker, then run the quick look
   from [analysis/](../analysis/README.md) on it.

## 11. If something goes wrong

| What you see | What to do |
|---|---|
| `npm: command not found` | Node.js is not installed, or Terminal was open during the install. Install it, then open a new Terminal window. |
| The page says the camera is blocked, not found, or in use | Follow the message on the page. On a Mac, also check that Chrome is allowed under System Settings, Privacy & Security, Camera. |
| The page says a tracking or model file is missing | Run `npm install` again. For the model, see [public/models/README.md](../public/models/README.md). |
| No sound | Click "Test tone". If that is silent, check the volume slider and the computer's volume. If the test tone works but playing is silent in Performance, raise your control hand: low means quiet. |
| Notes hang | Press Esc. |
| The drums stumble | The computer is busy: close other tabs. If it stays, raise `band.lookAheadSeconds` in the settings to 0.4. |
| B, L, S or U do nothing | Click once on the picture: keys are ignored while a menu or text box is selected. |
| The fist does not hold notes | Look at the status line. "needs 3 notes": play a full chord first. "notes are too old": strike the chord again, then make the fist within 4 seconds. "no chord": the notes do not form a chord. To turn the check off, set `sustainGate.needs` to `'anything'`. |
| A fist or pinch feels slow to respond | Lower `mapping.switchOnMs` (for example to 80). |
| Only one recording file arrives (Safari) | Click the missing file's name under Record. If it keeps happening, raise `recorder.downloadGapMs` to 1500. |
| The picture stutters | Close other tabs and apps. Lower `capture.width` and `capture.height` in the settings to 640 and 360. |
| Fingers flicker between notes | Lower `smoothing.minCutoff`, or raise `stickiness` in `src/settings/layouts.ts`. |
| Notes start or stop when you did not mean it | Tune `notes.raiseOn` and `notes.raiseOff` with the numbers readout (section 6). |
| Terminal shows another address, such as `http://localhost:5174` | The app was already running in another Terminal window, so the new one took the next free number. Both work. Stop the extra one with Ctrl+C. |
| A red error in Terminal after you edited a file | It names the file and line. Undo the last change, or compare with the comments around that line. |

## 12. Privacy and licences

The camera picture is processed in the browser on your computer and is not
sent anywhere. After `npm install`, the app needs no internet connection: the
hand model and the tracking engine are local files. Recordings are saved only
when you start one, and only to your Downloads folder. They contain hand
positions, not pictures.

**About patients.** Recordings and histories are ordinary, unencrypted files
on this computer: anyone who can use your account can open them. Prefer an ID
that says nothing about the person (`P001`, not initials or a birth date),
leave the Name empty, and keep the list of who is who somewhere else. The IDs
and names the browser suggests are kept in this browser only; "Forget the list
of IDs" clears them. History files show the ID and not the name. Hand movement
data about a patient is health data, and laws or your clinic's rules may apply
before you collect or share it.

This is a music and research prototype. It is **not a medical device**, and
its measurements have not been checked against clinical instruments.

Built on:

| Piece | Version | Licence |
|---|---|---|
| [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) (hand tracking) | 1.5.0 | Apache 2.0 |
| MediaPipe Hand Landmarker model (`public/models/`) | float16, version 1 | Apache 2.0, per its model card |
| [Tone.js](https://tonejs.github.io) (sound) | 15.1.22 | MIT |
| Recorded instruments (`public/samples/`), from [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments) by Nicholas Brosowsky, built from public domain recordings | npm packages 1.1.x | Samples CC BY 3.0 (credit kept in `public/samples/CREDITS.md`) |
| [Vite](https://vite.dev), [Vitest](https://vitest.dev) (development server, tests) | 8.4, 5.1 | MIT |
| [TypeScript](https://www.typescriptlang.org) | 7.1 | Apache 2.0 |
