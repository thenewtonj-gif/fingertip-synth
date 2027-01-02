// =============================================================================
//  main.ts  -  THE FILE THAT TIES EVERYTHING TOGETHER
// =============================================================================
//  WHAT THIS FILE DOES
//    It is the conductor. It builds one of each module, and then, for every
//    camera frame, passes the frame from module to module in order:
//
//      1 CAPTURE    a new camera picture arrives, with its timestamp
//      2 TRACKING   find the hands                         -> frame.raw
//      3 SIGNAL     mirror and steady them for playing     -> frame.hands
//      4 FEATURES   measure speeds, curls, pinches ...     -> frame.features
//      5 MAPPING    gestures become knobs and pedals       -> frame.controls
//      6 MUSIC      decide which notes sound               -> frame.voices
//      7 SYNTH      make the sound
//      8 VISUALS    draw the picture
//      9 RECORDER   save the raw data (when recording)
//        ADD-ONS    anything extra that watches the frames
//
//    That loop is the function `processFrame` further down. It is the best
//    place to start reading.
//
//  WHAT THIS FILE DOES NOT DO
//    It contains no tracking maths, no music theory and no sound code. Each of
//    those lives in its own folder. If this file grows clever, something
//    belongs in a module instead.
//
//  THE SECTIONS OF THIS FILE
//    A. The current choices (key, scale, sound ...)
//    B. The modules
//    C. Starting up
//    D. The frame loop                      <- start reading here
//    E. Changing choices while running
//    F. Recording
//    G. What is shown on screen
//    H. Connecting the control panel
// =============================================================================

import packageInfo from '../package.json';
import { ADD_ONS } from './addons';
import type { Camera } from './capture/camera';
import { startCamera } from './capture/camera';
import { FeatureExtractor } from './features/features';
import type { MappingPreset, OneShotAction } from './mapping/mapping';
import { Mapper } from './mapping/mapping';
import type { Layout, LayoutSettings } from './music/layout';
import { areaForHand, buildLayout } from './music/layout';
import type { NoteMode } from './music/note-modes';
import { createNoteMode } from './music/note-modes';
import type { KeyName, ScaleName, Spelling } from './music/theory';
import { KEY_NAMES, SCALE_NAMES, setSpelling, stepKey } from './music/theory';
import { ChordSequencer, chordsOfKey, readSequence } from './music/chord-sequence';
import type { ChordLength } from './music/chord-sequence';
import { SustainGate } from './music/sustain-gate';
import { Theremin } from './music/theremin';
import type { ThereminSettings, ThereminStyle, ThereminView } from './music/theremin';
import { Drones } from './music/drone';
import type { NoteSettings } from './music/note-modes/note-mode';
import { RomTest } from './measure/rom-test';
import type { GuidedTest } from './measure/guided-test';
import { TappingTest } from './measure/tapping-test';
import { RhythmTest } from './measure/rhythm-test';
import { IndependenceTest } from './measure/independence-test';
import { TremorSession } from './measure/tremor-session';
import { SetupCheck } from './measure/setup-check';
import { Recorder, saveFilesToDownloads } from './recorder/recorder';
import type { RecordedSession, SessionFacts } from './recorder/recorder';
import { PatientList } from './recorder/patients';
import { RecordingLibrary, personWith } from './recorder/library';
import { LAYOUTS, findLayout } from './settings/layouts';
import { MAPPINGS, findMapping } from './settings/mappings';
import { BEATS, findBeat } from './settings/beats';
import { PROGRESSIONS } from './settings/progressions';
import { SETTINGS } from './settings/settings';
import { SOUNDS, findSound } from './settings/sounds';
import { thereminSound } from './settings/sounds/theremin';
import { SoundLibrary, soundFromJson, soundToJson, soundToPresetFile, uniqueId } from './synth/sound-library';
import { SoundMaker } from './ui/sound-maker';
import type { Choice, TestChoice } from './ui/controls';
import { HandSmoother } from './signal/smoother';
import { Band } from './synth/band';
import type { Synth } from './synth/engine';
import { createSynth } from './synth/engine';
import type { SoundPreset } from './synth/sound-preset';
import type { Tracker } from './tracking/tracker';
import { createTracker } from './tracking/tracker';
import type { BySide, ControlName, FingerName, FrameClock, HandFrame, ImageInfo, Side } from './types';
import { CONTROL_DEFAULTS, SECOND_MELODY_VOICE, SIDES, isOn, otherSide } from './types';
import type { PanelState, ThumbChoice, ToggleName } from './ui/controls';
import { Panel } from './ui/controls';
import { BandPanel } from './ui/band-panel';
import { SequencePanel } from './ui/sequence-panel';
import type { ChordChange } from './ui/sequence-panel';
import { ReportWindow } from './ui/report-window';
import { setUpHelp } from './ui/help';
import { formatNumbers } from './ui/numbers';
import type { VisualSettings } from './visuals/overlay';
import { Overlay } from './visuals/overlay';
import { PianoStrip } from './visuals/piano-strip';
import { APP_NAME, APP_VERSION } from './version';
import type { Moment } from './views/view';
import { ViewSwitch } from './views/view-switch';
import { standardView } from './views/standard';
import { MusicianView } from './views/musician';
import type { MedicalTest } from './views/medical';
import { MedicalView } from './views/medical';
import { EngineeringView } from './views/engineering';

// =============================================================================
//  A. THE CURRENT CHOICES
// =============================================================================
//  Everything the player can change while the instrument runs. It starts from
//  the settings files and is then changed by the control panel and by gestures.
// =============================================================================

const firstMapping = findMapping(SETTINGS.startWith.mapping);

const state = {
  /** The way of playing: which gesture controls what. */
  mapping: firstMapping as MappingPreset,
  /** The on-screen keyboard as chosen (a copy, so "Columns" can change it). */
  layoutSettings: startingLayoutSettings(firstMapping, firstMapping.startWith.layout),
  key: SETTINGS.startWith.key as KeyName,
  scale: firstMapping.startWith.scale as ScaleName,
  /** How notes with two names are written: C#, Db or both (i1.02, the "Note names" menu). */
  spelling: 'key' as Spelling,
  sound: findSound(SETTINGS.startWith.sound) as SoundPreset,
  /** Has the Sound maker changed the current sound since it was picked? (v0.4) */
  soundEdited: false,
  /** The theremin's sound (the "Theremin sound" menu, v0.4). */
  melodySound: thereminSound as SoundPreset,
  /** Which hand plays; the other one is the control hand. */
  playingHand: SETTINGS.hands.playingHand as Side,
  volume: SETTINGS.startWith.volume,
  /** What is drawn (a copy, so the checkboxes can change it). */
  visuals: { ...SETTINGS.visuals } as VisualSettings,
  smoothing: SETTINGS.smoothing.enabled,
  swapHandedness: SETTINGS.tracking.swapHandedness,
  /** What the thumb does: 'off', 'bass' or 'melody'. (The "Thumb" menu.) */
  thumb: SETTINGS.hands.thumb as ThumbChoice,
  /** The Brightness and Room sliders: used whenever no gesture controls them. */
  brightness: SETTINGS.startWith.brightness,
  room: SETTINGS.startWith.room,
  /** The beat, its tempo, the loop length and the two volumes (v0.10, "Beat and loops"). */
  beat: SETTINGS.band.beat,
  bpm: SETTINGS.band.bpm,
  loopBars: SETTINGS.band.loopBars,
  drumLevel: SETTINGS.band.drumLevel,
  loopLevel: SETTINGS.band.loopLevel,
  /** The chord sequence as written, and who changes its chords (i1.09). */
  sequence: rememberedSequence(),
  /** How the theremin sings (v0.8, the "Theremin style" menu): one note, or every finger. */
  thereminStyle: SETTINGS.theremin.style as ThereminStyle,
  /** The sustain gate's verdict on the current fist, for the status line ('' = pedal up). */
  pedalMessage: '',
};

/**
 * A fresh copy of a layout's settings, with the column count the mapping
 * preset asks for (if it asks, and only for its own starting layout).
 */
function startingLayoutSettings(mapping: MappingPreset, layoutId: string): LayoutSettings {
  const settings = { ...findLayout(layoutId) };
  if (mapping.startWith.columns && mapping.startWith.layout === layoutId) settings.columns = mapping.startWith.columns;
  return settings;
}

/**
 * The layout settings actually used for playing: the chosen ones, squeezed
 * into the playing hand's half of the screen when the mapping says so.
 */
function effectiveLayoutSettings(): LayoutSettings {
  if (state.mapping.playArea !== 'own-half' || state.mapping.whoPlays !== 'play-hand') return state.layoutSettings;
  return { ...state.layoutSettings, area: areaForHand(state.layoutSettings.area, state.playingHand, SETTINGS.hands.splitAt) };
}

setSpelling(state.spelling, state.scale);
/** The keyboard built from the current layout, key and scale. Rebuilt when any of them changes. */
let layout: Layout = buildLayout(effectiveLayoutSettings(), state.key, state.scale);

// =============================================================================
//  B. THE MODULES
// =============================================================================

// ----- Page elements the modules draw into ------------------------------------
const videoElement = document.getElementById('camera') as HTMLVideoElement;
const canvasElement = document.getElementById('overlay') as HTMLCanvasElement;
const frameElement = document.getElementById('frame') as HTMLDivElement;
const pianoElement = document.getElementById('piano') as HTMLCanvasElement;
const stageElement = document.getElementById('stage') as HTMLElement;

// ----- Modules that can be built straight away --------------------------------
const smoother = new HandSmoother({ ...SETTINGS.smoothing, enabled: state.smoothing }); // 3 SIGNAL
const featureExtractor = new FeatureExtractor(SETTINGS.features); //                      4 FEATURES
const mapper = new Mapper(state.mapping, SETTINGS.mapping); //                            5 MAPPING
let noteMode: NoteMode = createNoteMode(state.mapping.noteMode); //                       6 MUSIC
const sequencer = new ChordSequencer(); //                                                6 MUSIC (the chord sequence, i1.09)
sequencer.length = state.sequence.length;
const sustainGate = new SustainGate(SETTINGS.sustainGate); //                              6 MUSIC (pedal check)
const theremin = new Theremin(); //                                                       6 MUSIC (theremin hand, v0.3)
const secondTheremin = new Theremin(SECOND_MELODY_VOICE); //                              6 MUSIC (the playing hand in Dual theremin, v0.7)
const drones = new Drones(); //                                                           6 MUSIC (held drone notes, v0.7)
const overlay = new Overlay(canvasElement); //                                            8 VISUALS
const piano = new PianoStrip(pianoElement, SETTINGS.piano); //                            8 VISUALS (piano keys, v0.7)
const recorder = new Recorder(SETTINGS.recorder); //                                      9 RECORDER
const recordings = new RecordingLibrary(globalThis.indexedDB); //                         the recordings kept in this browser (i1.00)
const reportWindow = new ReportWindow(recordings, SETTINGS.recorder.downloadGapMs); //    reports and history (i1.00)
const versionLine = document.getElementById('app-version'); // which version is running (v0.9.2)
document.title = APP_NAME;
for (const element of document.querySelectorAll('[data-app-name]')) element.textContent = APP_NAME;
if (versionLine) versionLine.textContent = `Version ${APP_VERSION}`;
// ----- The guided tests (v0.6, v0.9). Their task starts and ends become recording events.
const noteTask = ({ phase, task }: { phase: 'start' | 'end'; task: string }) => recorder.addEvent('task', { phase, task });
const romTest = new RomTest(noteTask); //                                        range of motion (v0.6)
const tappingTest = new TappingTest(noteTask, (tap) => recorder.addEvent('tap', tap)); // finger tapping (v0.9)
const rhythmTest = new RhythmTest( //                                            rhythm (v0.9)
  noteTask,
  {
    scheduleClick: (atPerfMs, accent) => synth?.click(atPerfMs, accent),
    markBeat: (atPerfMs, beat, accent) => recorder.addEventAt('beat', atPerfMs, { beat, accent }),
  },
  (tap) => recorder.addEvent('tap', tap),
);
const independenceTest = new IndependenceTest(noteTask); //                      finger independence (v0.9)
const tremorSession = new TremorSession(); //                                    tremor while playing (v0.9)
const MENU_TESTS: Record<TestChoice, GuidedTest> = {
  rom: romTest,
  tapping: tappingTest,
  rhythm: rhythmTest,
  independence: independenceTest,
};
/** The test the Start test button runs (the Test menu). */
let chosenTest: TestChoice = 'rom';
/** The test that is running, or whose results are still on screen. */
let shownTest: GuidedTest | null = null;

/** The setup check (v0.8): light, frame rate and hands. Runs after Start and on C. */
const setupCheck = new SetupCheck(SETTINGS.setupCheck);
/** Start the setup check on the next frame (its clock starts there). */
let setupCheckWanted = false;
/** A tiny canvas for measuring the picture's brightness during the setup check. */
const brightnessCanvas = document.createElement('canvas');
brightnessCanvas.width = 32;
brightnessCanvas.height = 18;

// ----- Modules that need a click or take time: built in start() ---------------
let camera: Camera | null = null; //   1 CAPTURE   (needs the user's permission)
let tracker: Tracker | null = null; // 2 TRACKING  (loads a model file)
let synth: Synth | null = null; //     7 SYNTH     (browsers allow sound only after a click)

let band: Band | null = null; //       7 SYNTH     (the drums and the looper, v0.10)

// Begin loading the hand tracker right away, so it is ready (or nearly) by the
// time Start is pressed. The result is collected in start().
const trackerLoading = createTracker(SETTINGS.tracking);
trackerLoading.catch(() => {}); // any error is reported later, in start()

// ----- Bits of bookkeeping ------------------------------------------------------
let image: ImageInfo = { width: 1280, height: 720, aspect: 1280 / 720 }; // replaced by the real camera size
let lastFrame: HandFrame | null = null; // the newest finished frame
let framesPerSecond = 0; //               smoothed frame rate, for the status line
let trackingMs = 0; //                    smoothed time the tracker takes per frame
let lastReadoutMs = 0; //                 when the on-screen numbers were last refreshed

// =============================================================================
//  C. STARTING UP  (runs when the Start button is pressed)
// =============================================================================

async function start(): Promise<void> {
  panel.setStartBusy(true);
  panel.clearError();

  try {
    // SOUND first: browsers only allow sound to begin right after a click.
    if (!synth) {
      panel.setStartStatus('Starting the sound ...');
      const synthSettings = { ...SETTINGS.synth, wahOctaves: SETTINGS.theremin.wahOctaves, wahResonance: SETTINGS.theremin.wahResonance };
      synth = await createSynth(state.sound, synthSettings, state.melodySound);
      synth.setVolume(state.volume);
      await startBand(synth);
    }

    // CAMERA: the browser asks the user for permission here.
    panel.setStartStatus('Waiting for the camera. Please allow it if your browser asks.');
    camera = await startCamera(videoElement, SETTINGS.capture);
    image = { width: camera.width, height: camera.height, aspect: camera.width / camera.height };

    // Give the frame on the page the same shape as the camera picture, and
    // flip the video like a mirror if that is switched on.
    frameElement.style.setProperty('--camera-aspect', String(image.aspect));
    videoElement.classList.toggle('mirrored', SETTINGS.hands.mirror);
    overlay.resize();
    piano.resize();

    // TRACKER: usually finished loading by now.
    panel.setStartStatus('Loading the hand tracker ...');
    tracker = await trackerLoading;
    tracker.setSwapHandedness(state.swapHandedness);

    // Everything is ready: show the instrument and start the frame loop.
    panel.setStarted();
    setupCheckWanted = SETTINGS.setupCheck.atStart; // check the light and hands first (v0.8)
    camera.onFrame(processFrame);
  } catch (error) {
    console.error(error);
    panel.setStartStatus('');
    panel.showError(explainError(error));
    panel.setStartBusy(false);
  }
}

/** Build the drums and the looper (v0.10). Without the looper, everything else still works. */
async function startBand(withSynth: Synth): Promise<void> {
  band = new Band(withSynth, findBeat(state.beat), state.bpm, state.loopBars, SETTINGS.band, (type, details, atPerfMs) =>
    recorder.addEventAt(type, atPerfMs, details),
  );
  band.setDrumLevel(state.drumLevel);
  band.setLoopLevel(state.loopLevel);
  try {
    await band.loadLooper(withSynth);
  } catch (error) {
    console.error('The looper could not start:', error);
  }
}

/** Turn a technical error into a sentence a person can act on. */
function explainError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') {
    return 'The camera is blocked for this page. Click the camera symbol in the address bar, allow the camera, then press Start again.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No camera was found. Connect one, then press Start again.';
  }
  if (name === 'NotReadableError') {
    return 'The camera is being used by another app (a video call, perhaps). Close that app, then press Start again.';
  }
  return error instanceof Error ? error.message : String(error);
}

// =============================================================================
//  D. THE FRAME LOOP  (runs once for every new camera picture)
// =============================================================================
//  One frame travels through the whole pipeline here, top to bottom. Each step
//  reads what earlier steps wrote into `frame` and adds its own part.
// =============================================================================

function processFrame(clock: FrameClock): void {
  if (!camera || !tracker || !synth) return; // not started yet

  // ----- 1 CAPTURE -------------------------------------------------------------
  // The camera module has already done its job: `clock` says when this picture
  // was taken. Start an empty frame for the other modules to fill in.
  const frame: HandFrame = {
    clock,
    image,
    raw: {},
    hands: {},
    features: {},
    controls: { ...CONTROL_DEFAULTS },
    voices: [],
  };

  // ----- 2 TRACKING: where are the hands? (the RAW stream) -----------------------
  const trackingStarted = performance.now();
  frame.raw = tracker.detect(camera.video, clock.timeMs);
  trackingMs += (performance.now() - trackingStarted - trackingMs) * 0.1; // running average

  // ----- 3 SIGNAL: mirror and steady the hands (the SMOOTHED stream) -------------
  frame.hands = smoother.update(frame.raw, clock.timeMs / 1000, SETTINGS.hands.mirror);

  // ----- 4 FEATURES: measure what the hands are doing ----------------------------
  frame.features = featureExtractor.update(frame.hands, clock.dt, image.aspect);

  // ----- 5 MAPPING: gestures become knobs and pedals ----------------------------
  const mapped = mapper.update(frame.features, state.playingHand, clock.timeMs, clock.dt);
  frame.controls = mapped.controls;
  if (!reportWindow.isOpen && viewPlaysMusic()) for (const action of mapped.actions) runAction(action); // e.g. "next key"
  // Controls that no gesture steers in this preset come from the panel's sliders.
  if (!isRouted('brightness')) frame.controls.brightness = state.brightness;
  if (!isRouted('reverb')) frame.controls.reverb = state.room;

  // ----- 6 MUSIC: which notes should sound right now? ----------------------------
  // First the sustain gate: the fist only becomes a pedal if a chord that was
  // played on purpose is sounding when the fist closes.
  const pedal = sustainGate.update(isOn(frame.controls.sustain), clock.timeMs, state.key);
  frame.controls.sustain = pedal.sustain ? 1 : 0;
  state.pedalMessage = pedal.message;

  // The chord sequence (i1.09): has a beat fallen due that brings the next chord?
  const struckAt = isSequence() ? followBeat() : null;

  // In Dual theremin (v0.7) the playing hand is a theremin too: no finger notes.
  frame.voices = isDualTheremin() ? [] : noteMode.update({
    features: frame.features,
    controls: frame.controls,
    layout,
    timeMs: clock.timeMs,
    playingHand: state.playingHand,
    playingSides: playingSides(),
    fingers: playingFingers(),
    onMove: state.mapping.onMove,
    settings: noteSettings(),
    sequence: isSequence()
      ? { sequencer, shape: SETTINGS.sequence, playing: band?.sequenceRunning ?? false, byHand: state.sequence.change === 'hand', struckAt }
      : undefined,
  });
  sustainGate.noteVoices(frame.voices, clock.timeMs); // the gate remembers when each note was struck

  // The theremin hand (only in presets that ask for it): one more, sliding note.
  // In Dual theremin (v0.7) the playing hand is a second theremin.
  for (const { instrument, side } of activeTheremins()) {
    const melodyNotes = instrument.update({
      hand: frame.features[side],
      world: frame.raw[side]?.worldLandmarks, // for the thumb's curve -> tone colour (v0.8)
      style: state.thereminStyle,
      side,
      key: state.key,
      scale: state.scale,
      timeMs: clock.timeMs,
      settings: thereminSettingsFor(side),
    });
    frame.voices.push(...melodyNotes); // the theremin note, plus any harmony notes
  }

  // Drone notes caught from the theremin (v0.7): they hold until cleared.
  frame.voices.push(...drones.commands(SETTINGS.drone));

  // During a guided test (or the setup check) the hands are busy, not playing.
  const testRunning = shownTest?.isRunning ?? false;
  if (setupCheckWanted && !testRunning) {
    setupCheckWanted = false;
    setupCheck.start(clock.timeMs);
    panel.setSetupCheckRunning(true);
  }
  // Nor while a report is being read (i1.00).
  // Nor in a view without music, the Medical one (i1.02).
  if ((testRunning && shownTest?.silencesMusic) || setupCheck.isRunning || reportWindow.isOpen || !viewPlaysMusic()) frame.voices = [];

  // ----- 7 SYNTH: make the sound -------------------------------------------------
  synth.apply(frame.voices, frame.controls);

  // The drums and loops keep their own time (synth/band.ts); here only their lights.
  if (band) bandPanel.show(band.view(), bandBlocked());
  sequencePanel.show({
    inUse: isSequence(),
    playing: band?.sequenceRunning ?? false,
    change: state.sequence.change,
    chords: sequencer.chords,
    index: sequencer.index,
    caption: frame.voices.length ? (noteMode.caption?.() ?? '') : '',
    blocked: !band || bandBlocked(),
  });

  // ----- 8 VISUALS: draw the picture ----------------------------------------------
  // The open view (i1.02) may change what is drawn, and add its own.
  const testView = shownTest?.view(clock.timeMs);
  const banner = testView ?? setupCheck.view(clock.timeMs);
  const moment: Moment = {
    frame,
    key: state.key,
    scale: state.scale,
    band: band?.view() ?? null,
    framesPerSecond,
    trackingMs,
    running: runningTest,
    banner: banner ? { of: testView ? 'test' : 'setup', view: banner } : null,
    brightness: pictureBrightness,
    sequenceChord: isSequence() ? sequencer.chord?.name : undefined,
    listen: () => synth?.listen() ?? null,
  };
  const view = views.current;
  const visuals = visualsNow();
  const instrumentShown = viewPlaysMusic();
  overlay.draw({
    frame,
    layout,
    roleLabels: instrumentShown ? roleLabels() : {},
    settings: visuals,
    zones: isDualTheremin() ? {} : (noteMode.zones?.() ?? {}),
    playingSides: isDualTheremin() || !instrumentShown ? [] : playingSides(),
    theremins: (instrumentShown ? activeTheremins() : [])
      .map(({ instrument }) => instrument.view())
      .filter((view): view is ThereminView => view !== null),
    hideKeyboard: isDualTheremin() || isSequence(),
    underHands: view.drawOnPicture && ((ctx) => view.drawOnPicture!(ctx, moment)),
    measurement: view.showsInstructions ? undefined : (banner ?? undefined),
  });
  view.onFrame?.(moment);
  if (visuals.showPiano) piano.draw(frame.voices, state.key); // the piano keys under the picture (v0.7)

  // ----- 9 RECORDER: save the raw data (does nothing unless recording) ------------
  const withinTimeLimit = recorder.addFrame(frame);
  if (!withinTimeLimit) {
    if (shownTest?.isRunning) stopTest(); // (left waiting for Start until the longest recording was full)
    else stopRecording();
  }

  // ----- GUIDED TEST: next step, live numbers; stop the recording when it ends ----
  if (shownTest?.update(frame)) finishTest();
  panel.setWaitingFor(shownTest?.isRunning ? shownTest.view(clock.timeMs)?.waitingFor : undefined);

  // ----- SETUP CHECK (v0.8): collect light, frame rate and hands; judge at the end
  if (setupCheck.isRunning && setupCheck.update(frame, pictureBrightness(), trackingMs)) {
    panel.setSetupCheckRunning(false);
    panel.showSetupResults(setupCheck.results ?? []);
    recorder.addEvent('setupCheck', { overall: setupCheck.summary()?.overall });
  }

  // ----- ADD-ONS: anything extra that watches the frames --------------------------
  for (const addOn of ADD_ONS) addOn.onFrame?.(frame);

  // ----- Screen readouts, a few times a second ------------------------------------
  lastFrame = frame;
  if (clock.dt > 0) {
    const rateNow = 1 / clock.dt;
    // A running average, so the number on screen is calm. (The very first
    // measurement is taken as it is, instead of creeping up from zero.)
    framesPerSecond = framesPerSecond === 0 ? rateNow : framesPerSecond + (rateNow - framesPerSecond) * 0.1;
  }
  if (clock.arrivalMs - lastReadoutMs > 100) {
    lastReadoutMs = clock.arrivalMs;
    updateReadouts(frame);
  }
}

/** Average brightness of the camera picture, 0 (black) .. 255 (white). null if it cannot be read. */
function pictureBrightness(): number | null {
  if (!camera) return null;
  try {
    const ctx = brightnessCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(camera.video, 0, 0, brightnessCanvas.width, brightnessCanvas.height);
    const pixels = ctx.getImageData(0, 0, brightnessCanvas.width, brightnessCanvas.height).data;
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 4) sum += 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]; // how bright the eye finds each colour
    return sum / (pixels.length / 4);
  } catch {
    return null;
  }
}

/** Start the setup check (the button or the C key), or stop it if it runs. */
function toggleSetupCheck(): void {
  if (!camera || !tracker || shownTest?.isRunning) return;
  if (setupCheck.isRunning) {
    setupCheck.cancel();
    panel.setSetupCheckRunning(false);
    return;
  }
  panic();
  setupCheckWanted = true;
}

/** Is the current way of playing Dual theremin (both hands sing)? (v0.7) */
function isDualTheremin(): boolean {
  return state.mapping.playHand === 'theremin' && state.mapping.controlHand === 'theremin';
}

/** Is the current way of playing the chord sequence? (i1.09) */
function isSequence(): boolean {
  return state.mapping.noteMode === 'sequence';
}

/** The theremins in use and the hand each one follows: none, one, or two (Dual theremin). */
function activeTheremins(): { instrument: Theremin; side: Side }[] {
  if (state.mapping.controlHand !== 'theremin') return [];
  const list = [{ instrument: theremin, side: otherSide(state.playingHand) }];
  if (isDualTheremin()) list.push({ instrument: secondTheremin, side: state.playingHand });
  return list;
}

/**
 * The theremin settings for one hand. In Dual theremin each hand has its own
 * lowest note (the left hand sings lower); otherwise the theremin block as it is.
 */
function thereminSettingsFor(side: Side): ThereminSettings {
  if (!isDualTheremin()) return SETTINGS.theremin;
  return { ...SETTINGS.theremin, lowestNote: SETTINGS.dualTheremin.lowestNote[side] };
}

/** Which hands play notes under the current mapping. */
function playingSides(): Side[] {
  return state.mapping.whoPlays === 'both-hands' ? ['left', 'right'] : [state.playingHand];
}

/**
 * Which fingers may play: the mapping's list, with the thumb added or removed
 * by the "Thumb" menu. (A one-finger preset such as First steps is left as it is.)
 */
function playingFingers(): FingerName[] {
  const fingers = state.mapping.fingers;
  if (fingers.length <= 1) return fingers;
  const withoutThumb = fingers.filter((finger) => finger !== 'thumb');
  return state.thumb !== 'off' ? ['thumb', ...withoutThumb] : withoutThumb;
}

/** The note settings, with the thumb's job from the "Thumb" menu. */
function noteSettings(): NoteSettings {
  return { ...SETTINGS.notes, thumbJob: state.thumb === 'melody' ? 'melody' : 'bass' };
}

/** Does a gesture steer this control in the current preset? (If not, the panel's slider does.) */
function isRouted(control: ControlName): boolean {
  return state.mapping.routes.some((route) => route.to === control);
}

/** Carry out a one-off action that a gesture (or a key press) asked for. */
function runAction(action: OneShotAction): void {
  if (action === 'nextKey') setKey(stepKey(state.key, 1));
  else if (action === 'previousKey') setKey(stepKey(state.key, -1));
  else if (action === 'nextScale') setScale(nextInList(SCALE_NAMES, state.scale));
  else if (action === 'nextSound') void setSound(nextInList(allSounds(), findAnySound(state.sound.id)).id);
}

/** The entry after `current` in a list, wrapping round to the start. */
function nextInList<T>(list: readonly T[], current: T): T {
  return list[(list.indexOf(current) + 1) % list.length];
}

// =============================================================================
//  E. CHANGING CHOICES WHILE RUNNING
// =============================================================================
//  Each function below changes one choice, tells the modules that care, notes
//  the change in the recording (if one is running) and refreshes the panel.
// =============================================================================

function rebuildLayout(): void {
  layout = buildLayout(effectiveLayoutSettings(), state.key, state.scale);
  // The cells now hold different notes, so start from silence. Fingers that
  // are still raised strike their NEW notes on the next frame.
  noteMode.reset();
  sustainGate.reset();
  readChords(); // chords written as numbers follow the key
}

function setMapping(id: string): void {
  state.mapping = findMapping(id);
  mapper.setPreset(state.mapping);
  noteMode = createNoteMode(state.mapping.noteMode); // a fresh note mode: all notes off
  band?.stopSequence();
  sequencer.rewind();
  theremin.reset();
  secondTheremin.reset();
  refreshDroneStatus(); // drones keep sounding, but the button may change

  // A mapping brings its own starting keyboard and scale.
  state.layoutSettings = startingLayoutSettings(state.mapping, state.mapping.startWith.layout);
  state.scale = state.mapping.startWith.scale;
  setSpelling(state.spelling, state.scale);
  rebuildLayout();

  recorder.addEvent('setting', { name: 'mapping', value: id });
  refreshPanel();
}

function setKey(key: KeyName): void {
  state.key = key;
  rebuildLayout();
  recorder.addEvent('setting', { name: 'key', value: key });
  refreshPanel();
}

function setScale(scale: ScaleName): void {
  state.scale = scale;
  setSpelling(state.spelling, scale);
  rebuildLayout();
  recorder.addEvent('setting', { name: 'scale', value: scale });
  refreshPanel();
}

/** The "Note names" menu (i1.02): only the names change, not the notes. */
function chooseSpelling(spelling: Spelling): void {
  state.spelling = spelling;
  setSpelling(spelling, state.scale);
  rebuildLayout();
  recorder.addEvent('setting', { name: 'spelling', value: spelling });
  refreshPanel();
}

function setLayout(id: string): void {
  state.layoutSettings = startingLayoutSettings(state.mapping, id);
  rebuildLayout();
  recorder.addEvent('setting', { name: 'layout', value: id });
  refreshPanel();
}

function setColumns(columns: number): void {
  state.layoutSettings = { ...state.layoutSettings, columns };
  rebuildLayout();
  recorder.addEvent('setting', { name: 'columns', value: columns });
  refreshPanel();
}

async function setSound(id: string): Promise<void> {
  await useSound(findAnySound(id));
  recorder.addEvent('setting', { name: 'sound', value: id });
}

/**
 * Make `sound` the chord sound: in the synth, the panel and the Sound maker.
 * A recorded instrument takes a moment to load the first time; meanwhile
 * the old sound keeps playing. If loading fails, the old sound stays.
 */
async function useSound(sound: SoundPreset, edited = false): Promise<void> {
  const before = state.sound;
  const beforeEdited = state.soundEdited;
  state.sound = sound;
  state.soundEdited = edited;
  refreshPanel();
  if (!synth) return; // not started yet: the synth is built with state.sound on Start
  if (sound.samples) panel.setSoundStatus(`Loading ${sound.name} ...`);
  try {
    await synth.setSound(sound); // rebuilding the sound takes a moment
    panel.setSoundStatus('');
  } catch (error) {
    state.sound = before;
    state.soundEdited = beforeEdited;
    panel.setSoundStatus(error instanceof Error ? error.message : String(error));
    refreshPanel();
  }
}

function setMelodySound(id: string): void {
  state.melodySound = findAnySound(id);
  synth?.setMelodySound(state.melodySound);
  recorder.addEvent('setting', { name: 'melodySound', value: id });
  refreshPanel();
}

// ----- Your own sounds (the Sound maker, v0.4) ----------------------------------

/** Where the Name box's text is remembered in this browser (v0.7). */
const NAME_STORAGE_KEY = 'fingertip-synth.name';

/** Where the "Also save the files to Downloads" choice is remembered (i1.00). */
const DOWNLOAD_STORAGE_KEY = 'fingertip-synth.download';

/** The patient IDs used in this browser (v0.11). */
const patients = new PatientList(browserStorage());

/** Sounds saved with the Sound maker, kept in this browser. */
const library = new SoundLibrary(browserStorage());

/** The browser's storage, or null where it is blocked (some private windows). */
function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Built-in sounds first, then your own. */
function allSounds(): SoundPreset[] {
  return [...SOUNDS, ...library.list()];
}

/** Find a sound by id among built-in and saved sounds. */
function findAnySound(id: string): SoundPreset {
  return library.list().find((s) => s.id === id) ?? findSound(id);
}

/** Entries for the Sound menu (grouped) and the Theremin sound menu (synth sounds only). */
function soundChoices(): { sounds: Choice[]; melodySounds: Choice[] } {
  const group = (s: SoundPreset) => (library.has(s.id) ? 'My sounds' : s.samples ? 'Recorded instruments' : 'Synth sounds');
  const sounds = allSounds().map((s) => ({ id: s.id, name: s.name, group: group(s) }));
  const melodySounds = allSounds()
    .filter((s) => !s.samples)
    .map((s) => ({ id: s.id, name: s.name, group: group(s) }));
  return { sounds, melodySounds };
}

function refreshSoundMenus(): void {
  const { sounds, melodySounds } = soundChoices();
  panel.setSoundChoices(sounds, melodySounds);
}

/** Offer a text file for download. */
function downloadText(contents: string, fileName: string, type: string): void {
  saveFilesToDownloads([{ contents: new Blob([contents], { type }), fileName }], 0);
}

const soundMaker = new SoundMaker(document.getElementById('sound-maker-body') as HTMLElement, {
  onChange(sound, rebuild) {
    state.sound = sound;
    state.soundEdited = true;
    if (rebuild) void synth?.setSound(sound);
    else synth?.tweakSound(sound);
    refreshPanel();
  },
  onSaveNew(name) {
    const cleanName = name.trim() || `${state.sound.name} (mine)`;
    const taken = allSounds().map((s) => s.id);
    const saved = library.save({ ...state.sound, id: uniqueId(cleanName, taken), name: cleanName, description: `My sound, made from ${state.sound.name}.` });
    refreshSoundMenus();
    state.sound = saved;
    state.soundEdited = false;
    synth?.tweakSound(saved);
    recorder.addEvent('setting', { name: 'soundSaved', value: saved.id });
    refreshPanel();
    soundMaker.say(`Saved "${saved.name}". It is in the Sound menu under "My sounds".`);
  },
  onSave(name) {
    if (!library.has(state.sound.id)) return;
    const saved = library.save({ ...state.sound, name: name.trim() || state.sound.name });
    refreshSoundMenus();
    state.sound = saved;
    state.soundEdited = false;
    refreshPanel();
    soundMaker.say(`Saved "${saved.name}".`);
  },
  onRevert() {
    void useSound(findAnySound(state.sound.id));
  },
  onDelete() {
    const id = state.sound.id;
    if (!library.has(id)) return;
    library.remove(id);
    refreshSoundMenus();
    if (state.melodySound.id === id) setMelodySound(thereminSound.id);
    void useSound(findSound(SETTINGS.startWith.sound));
  },
  onDownload(kind) {
    if (kind === 'json') downloadText(soundToJson(state.sound), `${state.sound.id}.sound.json`, 'application/json');
    else downloadText(soundToPresetFile(state.sound), `${state.sound.id}.ts`, 'text/plain');
  },
  onLoadFile(text, fileName) {
    try {
      const loaded = soundFromJson(text);
      // A loaded sound never replaces a built-in one; it gets a free id.
      const builtInIds = SOUNDS.map((s) => s.id);
      const sound = builtInIds.includes(loaded.id) ? { ...loaded, id: uniqueId(loaded.id, [...builtInIds, ...library.list().map((s) => s.id)]) } : loaded;
      const saved = library.save(sound);
      refreshSoundMenus();
      void useSound(saved);
      soundMaker.say(`Loaded "${saved.name}" from ${fileName}.`);
    } catch (error) {
      soundMaker.say(error instanceof Error ? error.message : String(error));
    }
  },
});

function setPlayingHand(side: Side): void {
  state.playingHand = side;
  rebuildLayout(); // the keyboard may move to the other half of the screen; all notes stop
  theremin.reset(); // the theremin moves to the other hand
  secondTheremin.reset();
  recorder.addEvent('setting', { name: 'playingHand', value: side });
  refreshPanel();
}

function setVolume(volume: number): void {
  state.volume = volume;
  synth?.setVolume(volume);
}

function setToggle(name: ToggleName, on: boolean): void {
  if (name === 'smoothing') {
    state.smoothing = on;
    smoother.setSettings({ ...SETTINGS.smoothing, enabled: on });
  } else if (name === 'swapHandedness') {
    state.swapHandedness = on;
    tracker?.setSwapHandedness(on);
  } else {
    state.visuals[name] = on; // showGrid, showSkeleton, showTrails, showNumbers, showPiano
    if (name === 'showPiano') showPianoStrip(visualsNow().showPiano);
  }
  recorder.addEvent('setting', { name, value: on });
  refreshPanel();
}

function setThereminStyle(style: ThereminStyle): void {
  state.thereminStyle = style;
  theremin.reset(); // start clean: no note may get stuck on a voice the new style does not use
  secondTheremin.reset();
  recorder.addEvent('setting', { name: 'thereminStyle', value: style });
  refreshPanel();
}

function setThumb(choice: ThumbChoice): void {
  state.thumb = choice;
  noteMode.reset(); // start clean, so a thumb note cannot get stuck
  recorder.addEvent('setting', { name: 'thumb', value: choice });
  refreshPanel();
}

function setBrightness(value: number): void {
  state.brightness = value;
  recorder.addEvent('setting', { name: 'brightness', value });
}

function setRoom(value: number): void {
  state.room = value;
  recorder.addEvent('setting', { name: 'room', value });
}

/** Does the open view let the hands make music? (i1.02) */
function viewPlaysMusic(): boolean {
  return views.current.playsMusic?.(runningTest) ?? true;
}

/** What is drawn: the check boxes, except where the open view decides. (i1.02) */
function visualsNow(): VisualSettings {
  return { ...state.visuals, ...views.current.visuals?.(runningTest) };
}

/** The view, or the test running in it, changed: show the right things. (i1.02) */
function refreshView(): void {
  panel.setFixedToggles(Object.keys(views.current.visuals?.(runningTest) ?? {}));
  showPianoStrip(visualsNow().showPiano);
  refreshPanel();
}

/** Show or hide the piano keys under the picture (v0.7). */
function showPianoStrip(on: boolean): void {
  stageElement.style.setProperty('--piano-height', `${SETTINGS.piano.heightPx}px`);
  stageElement.classList.toggle('with-piano', on);
  pianoElement.hidden = !on;
  piano.resize();
  piano.clear(state.key);
}

/** Stop every note at once. */
function panic(): void {
  noteMode.reset();
  theremin.reset();
  secondTheremin.reset();
  if (drones.count > 0) clearDrones();
  sustainGate.reset();
  synth?.allNotesOff();
}

/** Stop all sound: your notes, the drums and the loops (which are kept). (v0.10) */
function stopAllSound(): void {
  panic();
  band?.stop();
}

// ----- Beat and loops (v0.10) ------------------------------------------------------

/** A silent guided test is running, so no drums or loops may start. */
function bandBlocked(): boolean {
  return !viewPlaysMusic() || (shownTest?.isRunning ?? false) && shownTest?.silencesMusic === true;
}

/** Do something with the band, if it is there and may play. */
function withBand(action: (b: Band) => void): void {
  if (band && !bandBlocked()) action(band);
}

const bandPanel = new BandPanel(BEATS, SETTINGS.band, {
  onBeat: (id) => {
    state.beat = id;
    band?.setPattern(findBeat(id));
    recorder.addEvent('setting', { name: 'beat', value: id });
  },
  onTempo: (bpm) => {
    state.bpm = bpm;
    band?.setTempo(bpm);
    recorder.addEvent('setting', { name: 'bpm', value: bpm });
  },
  onDrumLevel: (level) => {
    state.drumLevel = level;
    band?.setDrumLevel(level);
  },
  onLoopLevel: (level) => {
    state.loopLevel = level;
    band?.setLoopLevel(level);
  },
  onBars: (bars) => {
    state.loopBars = bars;
    band?.setBars(bars);
  },
  onDrums: () => withBand((b) => b.toggleDrums()),
  onRecord: () => withBand((b) => b.pressRecord()),
  onPlay: () => withBand((b) => b.toggleLoops()),
  onUndo: () => withBand((b) => b.undoLayer()),
  onClear: () => withBand((b) => b.clearLoops()),
});

// ----- The chord sequence (i1.09) ---------------------------------------------------

type SequenceState = { text: string; length: ChordLength; change: ChordChange };

/** The sequence from last time, kept in this browser. */
function rememberedSequence(): SequenceState {
  const start: SequenceState = { text: SETTINGS.sequence.chords, length: SETTINGS.sequence.length, change: SETTINGS.sequence.change };
  try {
    const text = browserStorage()?.getItem('fingertip-synth.sequence');
    if (text) start.text = text;
  } catch {
    // storage blocked: start with the first one
  }
  return start;
}

/** Turn the text into chords, in the present key. What cannot be read is left out and reported. */
function readChords(): void {
  const { chords, unknown } = readSequence(state.sequence.text, state.key, state.scale);
  sequencer.setChords(chords);
  if (chords.length === 0) band?.stopSequence();
  sequencePanel.setPalette(chordsOfKey(state.key, state.scale));
  sequencePanel.setUnknown(unknown, chords.length === 0);
}

/** Move the sequence along with the clock. Returns when a new chord is due (sound card seconds), or null. */
function followBeat(): number | null {
  let struckAt: number | null = null;
  for (const beat of band?.takeSequenceBeats(SETTINGS.sequence.leadSeconds) ?? []) {
    if (!sequencer.beat(beat.beatsPerBar)) continue;
    struckAt = beat.at;
    recorder.addEventAt('chord', beat.atPerfMs, { name: sequencer.chord?.name, index: sequencer.index });
  }
  return struckAt;
}

/** The Play sequence button and the A key. From another way of playing it changes to this one first. */
function toggleSequence(): void {
  if (!band || bandBlocked()) return;
  if (!isSequence()) setMapping('chord-sequence');
  const wasPlaying = band.sequenceRunning;
  band.stopSequence();
  sequencer.rewind();
  noteMode.reset();
  if (!wasPlaying && state.sequence.change === 'beat' && sequencer.chords.length > 0) band.startSequence();
}

const sequencePanel = new SequencePanel(PROGRESSIONS, state.sequence, {
  onText: (text) => {
    state.sequence.text = text;
    readChords();
    noteMode.reset(); // the chord under your fingers may be another one now
    recorder.addEvent('setting', { name: 'sequence', value: text });
    try {
      browserStorage()?.setItem('fingertip-synth.sequence', text);
    } catch {
      // storage blocked or full: it still works for this visit
    }
  },
  onLength: (length) => {
    state.sequence.length = length;
    sequencer.length = length;
    recorder.addEvent('setting', { name: 'sequenceLength', value: length });
  },
  onChange: (change) => {
    state.sequence.change = change;
    band?.stopSequence();
    sequencer.rewind();
    noteMode.reset();
    recorder.addEvent('setting', { name: 'sequenceChange', value: change });
  },
  onPlay: toggleSequence,
});

// ----- Drones (v0.7): keep the theremin's note sounding ----------------------------

/**
 * Catch the note the theremin is singing as a drone. In Dual theremin, both
 * hands' notes if both are singing. If no theremin is singing, the last note
 * one sang is used.
 */
function addDrone(): void {
  const singers = activeTheremins();
  if (singers.length === 0) {
    panel.setDroneStatus('Drones come from the theremin. Pick Theremin + chords (5) or Dual theremin (6) first.');
    return;
  }
  const singing = singers.filter(({ instrument }) => instrument.isSounding);
  const from = singing.length > 0 ? singing : singers;
  const pitches = from.flatMap(({ instrument }) => instrument.sungPitches); // every finger's note in the every-finger style
  if (pitches.length === 0) {
    panel.setDroneStatus('Sing a note with the theremin first (open hand), then press Add drone.');
    return;
  }
  const added = drones.add(pitches, state.key, state.scale, SETTINGS.drone);
  if (added.length > 0) {
    recorder.addEvent('drone', { action: 'add', notes: added.map((n) => n.label), midi: added.map((n) => round2(n.midi)) });
  }
  refreshDroneStatus();
}

/** Stop every drone. */
function clearDrones(): void {
  drones.clear();
  recorder.addEvent('drone', { action: 'clear' });
  refreshDroneStatus();
}

/** The line under the drone buttons: which drones are sounding. */
function refreshDroneStatus(): void {
  const notes = drones.list().map((n) => n.label);
  panel.setDroneStatus(notes.length ? `Drone: ${notes.join(' ')}` : '');
  panel.setDroneButtons(state.mapping.controlHand === 'theremin', notes.length > 0);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

// =============================================================================
//  F. RECORDING
// =============================================================================

function toggleRecording(): void {
  if (shownTest?.isRunning) return; // the test starts and stops its own recording
  if (recorder.isRecording) stopRecording();
  else startRecording();
}

function startRecording(): void {
  if (!camera || !tracker) return; // nothing to record before the instrument runs
  // Only now is the ID added to the list, so typing mistakes do not collect there.
  patients.remember(panel.getPatientId(), panel.getName());
  panel.setPatientList(patients.ids());
  recorder.start(sessionFacts(camera, tracker));
  for (const addOn of ADD_ONS) addOn.reset?.(); // add-ons start counting from zero
  panel.setRecording(true, 0);
}

/** @param showReport  open the report as soon as the recording is stored (a finished test) */
function stopRecording(showReport = false): void {
  // Collect what the add-ons want to save, e.g. { 'tap-counter': { ... } }.
  const addOnResults: Record<string, unknown> = {};
  for (const addOn of ADD_ONS) {
    if (addOn.summary) addOnResults[addOn.id] = addOn.summary();
  }

  // A guided test that ran in this recording: its protocol and live results.
  const measurement = measuredTest
    ? {
        test: measuredTest.id, // 'rom', 'tapping', 'rhythm', 'independence' or 'tremor' (v0.9)
        protocol: measuredTest.protocol,
        ...(measuredTest.measurementInfo?.() ?? {}),
        result: measuredTest.summary(),
      }
    : undefined;
  measuredTest = null;

  const session = recorder.stop(panel.getNotes(), addOnResults, measurement);
  panel.setRecording(false, 0);
  if (!session) return;

  void keepRecording(session, showReport);
}

/** Put a finished recording into the library (i1.00) and, if wanted, into the Downloads folder. */
async function keepRecording(session: RecordedSession, showReport: boolean): Promise<void> {
  const files = [
    { contents: session.frames, fileName: session.framesFileName },
    { contents: session.meta, fileName: session.metaFileName },
  ];
  // Both files, a moment apart (Safari drops the first one if both start at
  // once). The first time, the browser may ask whether this page may download
  // more than one file. Say yes / Allow.
  const downloaded = panel.savesToDownloads;
  if (downloaded) saveFilesToDownloads(files, SETTINGS.recorder.downloadGapMs);

  const { recording, kept } = await recordings.add(session.framesFileName.replace(/_frames\.csv$/, ''), await session.meta.text(), session.frames);
  // Never lose a recording: if the browser cannot keep it, it goes to Downloads after all.
  if (!kept && !downloaded) saveFilesToDownloads(files, SETTINGS.recorder.downloadGapMs);

  // List it in the panel, with links to save its files (again).
  const summary =
    `${session.durationSeconds.toFixed(1)} s, ${session.frameCount} frames, ${session.meanFrameRate.toFixed(1)} per second` +
    (kept ? '' : '. This browser cannot keep recordings after the page closes, so look after the files in Downloads.');
  panel.addSavedSession(
    summary,
    files.map((file) => ({ name: file.fileName, address: URL.createObjectURL(file.contents) })),
    () => void openReports(recording.id),
  );
  views.current.refresh?.(); // e.g. tick the test off
  if (showReport) await openReports(recording.id);
}

/** Open the report window: the list of recordings, or one report. Not in the middle of a test. (i1.00) */
async function openReports(recordingId?: string): Promise<void> {
  if (shownTest?.isRunning || reportWindow.isOpen) return;
  stopAllSound();
  if (recordingId) await reportWindow.openReport(recordingId);
  else await reportWindow.openList();
}

/** Open the big picture or the tests over time of the person in the Who boxes. (i1.02) */
async function openPerson(page: 'overview' | 'history'): Promise<void> {
  if (shownTest?.isRunning || reportWindow.isOpen) return;
  const person = personWith(await recordings.list(), panel.getPatientId(), panel.getName());
  if (!person) return;
  stopAllSound();
  await (page === 'overview' ? reportWindow.openOverview(person) : reportWindow.openHistory(person));
}

/** Start one test, or stop it if it is the one running. (i1.02, the Medical view) */
function toggleTest(test: MedicalTest): void {
  if (test === 'tremor') return toggleTremorRecording();
  if (!runningTest) {
    chosenTest = test;
    panel.setChosenTest(test);
  }
  toggleMenuTest();
}

// ----- The guided tests (v0.6, v0.9) --------------------------------------------------

/** The test whose results go into the recording being made, if any. */
let measuredTest: GuidedTest | null = null;
/** The test that is running now, by its short name. */
let runningTest: TestChoice | 'tremor' | null = null;

/** Start the test chosen in the Test menu, or stop the test that is running. */
function toggleMenuTest(): void {
  if (shownTest?.isRunning) {
    if (shownTest === tremorSession) return; // the tremor recording has its own button
    stopTest();
    return;
  }
  startTest(MENU_TESTS[chosenTest], chosenTest);
}

/** Start or stop the tremor recording (music stays on). */
function toggleTremorRecording(): void {
  if (shownTest?.isRunning) {
    if (shownTest === tremorSession) stopTest();
    return;
  }
  startTest(tremorSession, 'tremor');
}

function startTest(test: GuidedTest, label: TestChoice | 'tremor'): void {
  if (!camera || !tracker) return;
  const now = lastFrame?.clock.timeMs ?? 0;
  if (setupCheck.isRunning) {
    setupCheck.cancel();
    panel.setSetupCheckRunning(false);
  }
  if (recorder.isRecording) stopRecording(); // a test always gets a recording of its own
  if (test.silencesMusic) stopAllSound(); // silence
  startRecording();
  measuredTest = test;
  shownTest = test;
  test.start(now);
  runningTest = label;
  panel.setTestRunning(label);
  views.setLocked(true);
  refreshView();
}

/** Stop the running test early (the results so far are saved). */
function stopTest(): void {
  if (!shownTest?.isRunning) return;
  shownTest.cancel(lastFrame?.clock.timeMs ?? 0);
  recorder.addEvent('marker', { label: 'test stopped early' });
  finishTest(false);
}

/** The test has ended (or was stopped): save the recording. A test that was finished opens its report. */
function finishTest(completed = true): void {
  stopRecording(completed);
  runningTest = null;
  panel.setTestRunning(null);
  views.setLocked(false);
  refreshView();
  if (!viewPlaysMusic()) stopAllSound();
  panel.setWaitingFor(undefined);
}

/** The Start or Ready button, or Space: tell the running test. */
function pressReady(): void {
  if (!shownTest?.isRunning || !shownTest.ready) return;
  const accepted = shownTest.ready(lastFrame?.clock.timeMs ?? 0);
  recorder.addEvent('ready', { accepted }); // not accepted = pressed before the minimum time
}

/** Drop a time marker into the recording ("the exercise started here"). */
function addMarker(): void {
  // Markers are numbered within each recording: "marker 1", "marker 2", ...
  // The number also shows next to the REC clock, as proof the press was noted.
  recorder.addEvent('marker', { label: `marker ${recorder.markerCount + 1}` });
}

/** The drums and the loops, for the info file (v0.10). */
function bandFacts(): Record<string, unknown> | undefined {
  const view = band?.view();
  if (!view) return undefined;
  return { beat: state.beat, bpm: state.bpm, drumsOn: view.drumsOn, loop: view.phase, loopBars: view.bars, layers: view.layers };
}

/** The facts about this session that go into the info file. */
function sessionFacts(cam: Camera, track: Tracker): SessionFacts {
  return {
    patientId: panel.getPatientId(), // the Patient ID box (v0.11)
    name: panel.getName(), // the Name box (v0.7): goes into the info file and the file names
    setupCheck: setupCheck.summary(), // the latest setup check (v0.8), or null
    app: { name: packageInfo.name, version: APP_VERSION },
    camera: { label: cam.label, width: cam.width, height: cam.height, frameRate: cam.frameRate, requested: cam.requested },
    tracking: {
      library: '@mediapipe/tasks-vision',
      libraryVersion: packageInfo.dependencies['@mediapipe/tasks-vision'],
      model: 'hand_landmarker.task (MediaPipe Hand Landmarker, float16)',
      engine: track.delegate,
      maxHands: SETTINGS.tracking.maxHands,
      minDetectionConfidence: SETTINGS.tracking.minDetectionConfidence,
      minPresenceConfidence: SETTINGS.tracking.minPresenceConfidence,
      minTrackingConfidence: SETTINGS.tracking.minTrackingConfidence,
      swapHandedness: state.swapHandedness,
    },
    instrument: {
      view: views.current.id, // since i1.02: which screen view was open
      // None of this affects the raw data. It records what was being played.
      mapping: state.mapping,
      layout: layout.settings, // as played: includes the half-screen area, if used
      fingers: playingFingers(),
      thumb: state.thumb, // since v0.3: 'off' | 'bass' | 'melody' (v0.2 saved thumbPlays: true/false)
      fingerTones: SETTINGS.notes.fingerTones,
      thumbMelody: state.thumb === 'melody' ? SETTINGS.notes.thumbMelody : undefined,
      theremin: state.mapping.controlHand === 'theremin' ? SETTINGS.theremin : undefined,
      thereminStyle: state.mapping.controlHand === 'theremin' ? state.thereminStyle : undefined, // since v0.8
      dualTheremin: isDualTheremin() ? SETTINGS.dualTheremin : undefined, // since v0.7: each hand's lowest note
      drone: SETTINGS.drone, // since v0.7: how drones sound (see the 'drone' events)
      drones: drones.list(), // since v0.7: drones already sounding when the recording started
      fixedSound: { brightness: isRouted('brightness') ? undefined : state.brightness, room: isRouted('reverb') ? undefined : state.room },
      sustainGate: SETTINGS.sustainGate,
      switchDebounceMs: { on: SETTINGS.mapping.switchOnMs, off: SETTINGS.mapping.switchOffMs },
      sequence: isSequence() ? { ...state.sequence, chords: sequencer.chords.map((c) => c.name), playing: band?.sequenceRunning ?? false } : undefined, // since i1.09
      band: bandFacts(), // since v0.10: the drums and loops as the recording started
      key: state.key,
      scale: state.scale,
      sound: state.sound.id,
      soundSettings: state.sound, // since v0.4: every number of the sound, as played (it may be your own or edited)
      melodySound: state.mapping.controlHand === 'theremin' ? state.melodySound : undefined,
      playingHand: state.playingHand,
      mirroredDisplay: SETTINGS.hands.mirror,
      smoothing: { ...SETTINGS.smoothing, enabled: state.smoothing },
    },
  };
}

// =============================================================================
//  G. WHAT IS SHOWN ON SCREEN
// =============================================================================

/** The label drawn at each wrist: which job each hand has under the current mapping. */
function roleLabels(): BySide<string> {
  if (state.mapping.whoPlays === 'both-hands') return { left: 'PLAY', right: 'PLAY' };
  if (isDualTheremin()) return { left: 'THEREMIN', right: 'THEREMIN' };

  // Does this mapping use the control hand at all?
  const usesControlHand =
    state.mapping.routes.some((route) => route.from.startsWith('control.')) ||
    state.mapping.switches.some((sw) => sw.when.startsWith('control.'));

  const labels: BySide<string> = {};
  labels[state.playingHand] = isSequence() ? 'SHAPE' : 'PLAY';
  labels[otherSide(state.playingHand)] = state.mapping.controlHand === 'theremin' ? 'THEREMIN' : isSequence() ? 'DYNAMICS' : usesControlHand ? 'CONTROL' : '';
  return labels;
}

/** Refresh the status line, the meters and the numbers readout. */
function updateReadouts(frame: HandFrame): void {
  const handCount = SIDES.filter((side) => frame.raw[side]).length;
  panel.setHud(
    `${framesPerSecond.toFixed(0)} fps  |  tracking ${trackingMs.toFixed(0)} ms  |  ` +
      `${handCount} ${handCount === 1 ? 'hand' : 'hands'}  |  ${state.key} ${state.scale}` +
      (state.pedalMessage ? `  |  pedal ${state.pedalMessage}` : '') +
      (drones.count ? `  |  drone ${drones.list().map((n) => n.label).join(' ')}` : ''),
  );
  panel.setReadouts(frame.controls, synth ? synth.getLevel() : 0);
  panel.setRecording(recorder.isRecording, recorder.elapsedSeconds, recorder.markerCount);

  if (visualsNow().showNumbers) {
    const addOnLines = ADD_ONS.flatMap((addOn) => addOn.report?.() ?? []);
    // The theremin thumb's curve (v0.8), to tune thumbCurledDeg and thumbBentBackDeg.
    for (const { instrument, side } of activeTheremins()) {
      const curve = instrument.view()?.hand?.thumbCurve;
      if (curve !== null && curve !== undefined) addOnLines.push(`thumb curve ${side} ${curve.toFixed(0)} deg (+ curled in, - bent back)`);
    }
    panel.setNumbers(formatNumbers(frame, roleLabels(), addOnLines));
  }
}

/** Push every current choice into the control panel. */
function refreshPanel(): void {
  const panelState: PanelState = {
    mappingId: state.mapping.id,
    howToPlay: state.mapping.howToPlay,
    playingHand: state.playingHand,
    key: state.key,
    scale: state.scale,
    spelling: state.spelling,
    layoutId: state.layoutSettings.id,
    columns: state.layoutSettings.columns,
    soundId: state.sound.id,
    soundDescription: state.sound.description + (state.soundEdited ? ' (changed in the Sound maker)' : ''),
    melodySoundId: state.melodySound.id,
    melodyInUse: state.mapping.controlHand === 'theremin',
    thereminStyle: state.thereminStyle,
    volume: state.volume,
    showGrid: state.visuals.showGrid,
    showSkeleton: state.visuals.showSkeleton,
    showTrails: state.visuals.showTrails,
    showNumbers: state.visuals.showNumbers,
    showPiano: state.visuals.showPiano,
    smoothing: state.smoothing,
    swapHandedness: state.swapHandedness,
    thumb: state.thumb,
    brightness: state.brightness,
    room: state.room,
    brightnessBySlider: !isRouted('brightness'),
    roomBySlider: !isRouted('reverb'),
  };
  panel.show(panelState);
  soundMaker.show({ sound: state.sound, isOwn: library.has(state.sound.id), edited: state.soundEdited });
}

// =============================================================================
//  H. CONNECTING THE CONTROL PANEL
// =============================================================================
//  The panel gets the lists for its menus, and one function to call for each
//  thing the user can do. Those functions are the ones defined above.
// =============================================================================

const panel = new Panel(
  {
    mappings: MAPPINGS.map((m) => ({ id: m.id, name: m.name })),
    layouts: LAYOUTS.map((l) => ({ id: l.id, name: l.name })),
    sounds: soundChoices().sounds,
    keys: KEY_NAMES,
    scales: SCALE_NAMES,
  },
  {
    onStart: () => void start(),
    onMapping: setMapping,
    onPlayingHand: setPlayingHand,
    onKey: setKey,
    onScale: setScale,
    onSpelling: chooseSpelling,
    onLayout: setLayout,
    onColumns: setColumns,
    onSound: (id) => void setSound(id),
    onMelodySound: setMelodySound,
    onThereminStyle: setThereminStyle,
    onVolume: setVolume,
    onTestTone: () => synth?.testTone(),
    onToggle: setToggle,
    onThumb: setThumb,
    onBrightness: setBrightness,
    onRoom: setRoom,
    onRecordToggle: toggleRecording,
    onMarker: addMarker,
    onStartTest: toggleMenuTest,
    onTestChoice: (id) => {
      chosenTest = id;
    },
    onTempo: (bpm) => rhythmTest.setTempo(bpm),
    onReady: pressReady,
    onTremorRecording: toggleTremorRecording,
    onTremorMinutes: (minutes) => tremorSession.setMinutes(minutes),
    onAddDrone: addDrone,
    onSetupCheck: toggleSetupCheck,
    onClearDrones: clearDrones,
    onName: (name) => {
      rememberName(name);
      views.current.refresh?.();
    },
    onPatientId: changePatient,
    onForgetPatients: () => {
      patients.forget();
      panel.setPatientId('');
      panel.setName('');
      rememberName('');
      panel.setPatientList([]);
    },
    onStepKey: (step) => setKey(stepKey(state.key, step)),
    onPanic: stopAllSound,
    onDrums: () => withBand((b) => b.toggleDrums()),
    onLoopRecord: () => withBand((b) => b.pressRecord()),
    onLoopPlay: () => withBand((b) => b.toggleLoops()),
    onLoopUndo: () => withBand((b) => b.undoLayer()),
    onSequence: toggleSequence,
    onReports: () => void openReports(),
    onStepView: (step) => views.step(step),
    onFullScreen: () => views.toggleFullScreen(),
    onHideMenus: () => views.toggleMenus(),
  },
);

// ----- The four views (i1.02): the same instrument, a different screen --------------
const engineeringView = new EngineeringView();
const views = new ViewSwitch(
  [
    standardView,
    new MusicianView(),
    new MedicalView(
      {
        stopTest,
        recordings: () => recordings.list(),
        who: () => ({ id: panel.getPatientId(), name: panel.getName() }),
        toggleTest,
        openReport: (id) => void openReports(id),
        openBigPicture: () => void openPerson('overview'),
        openHistory: () => void openPerson('history'),
        openAll: () => void openReports(),
      },
      SETTINGS.setupCheck,
    ),
    engineeringView,
  ],
  (view) => {
    // Into or out of a view without music: start from silence.
    if (!viewPlaysMusic() || viewWasSilent) stopAllSound();
    viewWasSilent = !viewPlaysMusic();
    recorder.addEvent('setting', { name: 'view', value: view.id });
    refreshView();
    view.refresh?.();
  },
);
let viewWasSilent = false;
reportWindow.onClose(() => views.current.refresh?.());
panel.setSavesToDownloads(browserStorage()?.getItem(DOWNLOAD_STORAGE_KEY) !== 'no', (on) => {
  try {
    browserStorage()?.setItem(DOWNLOAD_STORAGE_KEY, on ? 'yes' : 'no');
  } catch {
    // storage blocked: the choice lasts until the page closes
  }
});
setUpHelp();
refreshSoundMenus();
refreshPanel();
readChords();
refreshDroneStatus();
panel.setName(rememberedName());
panel.setPatientId(patients.current());
panel.setPatientList(patients.ids());
views.begin();

// Keep the drawing surface sharp when the window changes size.
new ResizeObserver(() => {
  overlay.resize();
  piano.resize();
  if (!lastFrame) piano.clear(state.key);
}).observe(frameElement);

// ----- The Name box (v0.7): remembered in this browser for next time ----------

function rememberedName(): string {
  try {
    return browserStorage()?.getItem(NAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function rememberName(name: string): void {
  try {
    browserStorage()?.setItem(NAME_STORAGE_KEY, name);
  } catch {
    // storage blocked or full: the name still works for this visit
  }
}

/** Another patient ID was typed or picked (v0.11): bring up the name that belongs to it. */
function changePatient(typed: string): void {
  const { id, name } = patients.choose(typed, panel.getName());
  panel.setPatientId(id);
  panel.setName(name);
  rememberName(name);
  views.current.refresh?.();
}

// If the page is hidden (another tab, minimised window) the camera frames stop
// coming, so stop the notes rather than let them ring on.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopAllSound();
});

// For curious minds and for testing: type `fingertipSynth` in the browser's
// developer console to inspect the live state and the newest frame.
Object.assign(window, {
  fingertipSynth: {
    state,
    settings: SETTINGS,
    recorder,
    lastFrame: () => lastFrame,
    layout: () => layout,
    synth: () => synth,
    band: () => band,
    theremin: () => theremin.view(),
    secondTheremin: () => secondTheremin.view(),
    drones,
    sequencer,
    romTest,
    tappingTest,
    rhythmTest,
    independenceTest,
    tremorSession,
    activeTest: () => shownTest,
    setupCheck,
    recordings,
    reportWindow,
    views,
    engineeringDrawingMs: () => engineeringView.drawingMs,
    camera: () => camera,
    tracker: () => tracker,
  },
});

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//  New modules rarely need changes here. The usual pattern is:
//    - a new way of doing an existing job (another note mode, sound, layout,
//      mapping): add a file in that module's folder and list it there
//    - an extra that watches the frames (a test, a meter, MIDI out, streaming):
//      add it under addons/ and list it in addons/index.ts
//  A change here is only needed for a NEW STEP in the frame loop itself.
// =============================================================================
