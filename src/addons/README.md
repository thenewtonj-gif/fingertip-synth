# Add-ons: where later modules plug in

An add-on is an extra that watches the finished frames and does something of
its own with them. The instrument never depends on an add-on, so add-ons can
be added, changed or removed without risk to the instrument.

## How to write one

1. Copy `tap-counter.ts` to a new file in this folder.
2. Change `id`, `name` and the code inside `onFrame`.
3. Add it to the list in `index.ts`.

Each add-on can use any of these optional functions (see `addon.ts`):

| Function | When it runs | Use it for |
| --- | --- | --- |
| `onFrame(frame)` | after every camera frame | measuring, counting, sending data |
| `report()` | a few times a second | text lines for the "Show numbers" panel |
| `summary()` | when a recording stops | results saved into the session info file |
| `reset()` | when a recording starts | starting over |

Inside `onFrame` the whole frame is available:

| Part of the frame | What it is |
| --- | --- |
| `frame.clock` | frame number and timestamps |
| `frame.raw` | untouched tracker output (use this for measurement) |
| `frame.hands` | smoothed, mirrored hands (use this for display and games) |
| `frame.features` | speeds, finger extension, pinches, openness, tilt, size |
| `frame.controls` | the instrument's knobs and pedals |
| `frame.voices` | the notes sounding right now |

## Wish list

Ideas collected so far, roughly from nearest to furthest. None of these are
written yet except the tap counter example.

### Measurement and biomedical

- **Finger tapping test.** Fixed 10 or 15 second trial, tap count, rate,
  amplitude, slowing and rhythm variability. Grow it from `tap-counter.ts`.
- **Tremor meter.** Frequency and size of a fingertip's shake while holding a
  pose. Needs an even time grid and a frequency analysis; best at 60 fps or more.
- **Range of motion.** Done in v0.6, as a guided test in `src/measure/`
  (not an add-on, because it steers the screen and the recording).
- **Smoothness.** Jerk-based smoothness of reaching movements.
- **Reaction time.** Time from an on-screen cue to the start of a movement.
- **Biofeedback and rehab games.** Targets to reach, sound as reward.
- **Session trends.** Compare the same measure over days (needs a session library).

### Music and performance

- **MIDI out.** Send the notes to a DAW or hardware synth (Web MIDI API).
- **OSC out.** Send gesture numbers to other music software.
- **Looper.** Built in since 0.10 (`src/synth/band.ts`). Still open: save a loop as a sound file.
- **Metronome and tap tempo.**

### Data

- **Live stream to Python.** Send each frame's rows over a local WebSocket for
  real-time analysis. Same columns as the saved file.
- **Event log.** Note on, note off and gesture events with timestamps, saved as
  a third file next to the frames and the session info.

## Where other kinds of change belong

Not everything is an add-on. Changes to how the instrument itself works go
into the module concerned. Each module file ends with its own
"SPACE FOR LATER MODULES" list.

| You want to... | Go to |
| --- | --- |
| pick a camera, change frame rate | `capture/camera.ts` |
| swap or extend the hand tracker | `tracking/tracker.ts` |
| change smoothing | `signal/smoother.ts` |
| measure something new about the hand | `features/features.ts` |
| connect a gesture to a control | `settings/mappings/` |
| add a scale or chord logic | `music/theory.ts` |
| add a keyboard layout | `settings/layouts.ts` |
| add a way of choosing notes (chord modes) | `music/note-modes/` |
| add a sound | `settings/sounds/` |
| add an effect | `synth/engine.ts` |
| draw something new | `visuals/overlay.ts` |
| save something new | `recorder/` and `docs/DATA_FORMAT.md` |
