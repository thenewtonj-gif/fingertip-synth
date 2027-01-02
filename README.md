# Caprice

(Called Fingertip Synth until i1.06. The web address and this repository keep the old name.)

An instrument you play with your ten fingertips in front of a webcam.

**Play it: https://thenewtonj-gif.github.io/fingertip-synth/**

You need a computer with a webcam (not a phone). Open the link, press
**Start**, allow the camera and hold up your hands. The start page has a short
guide. The first visit downloads about 25 MB.

The app also has five hand tests (range of motion, finger tapping, rhythm,
finger independence, steadiness while playing). It writes a report after each
one, shows a person's tests over time, and puts all five on one page beside
normal ranges from published studies (**Reports**, then **Big picture**). They are estimates from an ordinary
webcam, for fun and for comparing. **They are not a diagnosis, and this is not
a medical device.**

This is web version **i1.09**. The full guide to playing, settings and code is
[docs/MANUAL.md](docs/MANUAL.md).

## New in i1.09: chord sequences

Way of playing **7**. Write a row of chords (`C Am F x2 G7`, or `I vi IV V` to
follow the key), press **A**, and shape each chord with your hands: one hand
sets its notes, the other its loudness. See
[the manual](docs/MANUAL.md#3-how-to-play).

## Four views

The buttons at the top (or the **V** key) change the screen, not the instrument:
**Standard** has every control, **Musician** shows chords in large type,
**Medical** has the five tests as a checklist, and **Engineering** shows all the data
at once (click a section to see it bigger and read what it means). A link can open one directly: add `#musician`, `#medical` or `#engineering`
to the address. **F** is full screen, **H** hides the menus.

## Privacy

- The camera picture is used on your own computer to find your hands, and then
  thrown away. It is never saved or sent.
- Recordings hold hand positions, settings, and the name, ID and notes you
  typed. They stay in your browser and, if you like, in your Downloads folder.
- There are no accounts, cookies or visitor counters in the app.
- The hand tracking library normally sends usage statistics (not pictures) to
  Google. The page tells the browser to block that: see
  `Content-Security-Policy` in `index.html`.

**Never put real people's recordings or reports in this repository. It is
public, and old versions stay visible after you delete a file.** The recordings
in `analysis/example_*` are made up by the `make_example_*.py` scripts.

## Change it

You need [Node.js](https://nodejs.org) 22.12 or newer.

| Command | Does |
|---|---|
| `npm install` | downloads the libraries (once, and after an update) |
| `npm run dev` | runs the app on your computer at http://localhost:5173 |
| `npm test` | runs the automatic tests |
| `npm run build` | makes the finished site in `dist/` |

**Put a new version online:** raise the number in `src/version.ts`, then push
to the `main` branch. GitHub runs the tests, builds the site and publishes it
in a few minutes (`.github/workflows/publish.yml`). If a test fails, the old
version stays online.

## Where things are

Each folder in `src/` is one module. They only share the data shapes in
`src/types.ts`, so one can be changed without touching the others.

| To change or add | Go to |
|---|---|
| any number (thresholds, volumes, ranges) | `src/settings/settings.ts` |
| a sound | `src/settings/sounds/` (or the Sound maker in the app) |
| a drum beat | `src/settings/beats.ts` |
| a way of playing | `src/settings/mappings/` |
| a hand test | `src/measure/` |
| a report | `src/report/tests/`, then list it in `src/report/index.ts` |
| the tests over time | `src/report/history.ts` |
| the big picture page | `src/report/overview.ts` |
| the normal ranges and their sources | `src/report/norms.ts` |
| where recordings are kept | `src/recorder/library.ts` |
| charts and the report window | `src/ui/charts.ts`, `src/ui/report-window.ts` |
| the start page and help texts | `index.html` |
| the recording format | [docs/DATA_FORMAT.md](docs/DATA_FORMAT.md) |
| Python and MATLAB analysis | [analysis/](analysis/README.md) |

If a new feature must talk to another website, add that address to the
`Content-Security-Policy` line in `index.html`, or the browser will block it.

## Tested, and not tested

- All automatic tests pass. The reports in the app give the same numbers as the
  Python reports on the made-up recordings.
- The built site was run in Chrome with a pretend camera: start, playing, a
  tapping test, all five reports, tests over time, saving and deleting.
- **Not tested yet:** Safari, Firefox and Edge, and the web version with real
  moving hands and by ear.
- How much these numbers change from day to day in a healthy hand is not known.
  The finger-to-thumb touches in the range of motion test are often missed,
  because one camera has to guess depth.

## Licences

The code has no open-source licence yet, so all rights are reserved. It uses:

- [MediaPipe Hand Landmarker](https://www.npmjs.com/package/@mediapipe/tasks-vision) by Google, Apache License 2.0
- [Tone.js](https://tonejs.github.io), MIT License
- recorded instruments from [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments)
  by Nicholas Brosowsky, CC BY 3.0 (see `public/samples/CREDITS.md`)
