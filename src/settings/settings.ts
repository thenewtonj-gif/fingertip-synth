// =============================================================================
//  settings/settings.ts  -  THE MAIN SETTINGS FILE
// =============================================================================
//  WHAT THIS FILE IS
//    Every number you are likely to want to tune, in one place, with a note on
//    what it does. Change a value, save the file, and the page reloads by
//    itself with the new value ("npm run dev" watches for changes).
//
//    If you mistype a name or give the wrong kind of value, your editor
//    underlines it in red. Nothing here can break the code in other folders.
//
//  WHERE THE OTHER SETTINGS LIVE
//    settings/mappings/   which gesture controls what (the mapping presets)
//    settings/sounds/     the sound presets
//    settings/layouts.ts  the on-screen keyboards
//    settings/beats.ts    the drum beats (v0.10)
//
//  HOW TO TUNE BY EYE
//    Tick "Show numbers" in the app. It lists the live value of every gesture
//    number, so you can see where YOUR hand lands and set thresholds to match.
// =============================================================================

import type { CaptureSettings } from '../capture/camera';
import type { FeatureSettings } from '../features/features';
import type { MappingSettings } from '../mapping/mapping';
import type { NoteSettings } from '../music/note-modes/note-mode';
import type { SequenceShapeSettings } from '../music/note-modes/sequence-mode';
import type { ChordLength } from '../music/chord-sequence';
import type { KeyName } from '../music/theory';
import type { RecorderSettings } from '../recorder/recorder';
import type { SustainGateSettings } from '../music/sustain-gate';
import type { SmoothingSettings } from '../signal/smoother';
import type { ThereminSettings } from '../music/theremin';
import type { DroneSettings } from '../music/drone';
import type { SetupCheckSettings } from '../measure/setup-check';
import type { PianoSettings } from '../visuals/piano-strip';
import type { BandSettings } from '../synth/band';
import type { SynthSettings } from '../synth/engine';
import type { TrackingSettings } from '../tracking/tracker';
import type { Side } from '../types';
import type { VisualSettings } from '../visuals/overlay';

/** The shape of the settings: one block per module. Each block is described in its module. */
export type Settings = {
  capture: CaptureSettings;
  tracking: TrackingSettings;
  smoothing: SmoothingSettings;
  features: FeatureSettings;
  mapping: MappingSettings;
  /** (thumbJob is not set here: the app's Thumb menu chooses it.) */
  notes: Omit<NoteSettings, 'thumbJob'>;
  theremin: ThereminSettings;
  /** The two theremins of "Dual theremin" (v0.7): each hand's lowest note. Everything else comes from `theremin`. */
  dualTheremin: { lowestNote: Record<Side, string> };
  /** Drone notes caught from the theremin (v0.7). */
  drone: DroneSettings;
  sustainGate: SustainGateSettings;
  /** (The theremin's wah numbers are added from the theremin block in main.ts.) */
  synth: Omit<SynthSettings, 'wahOctaves' | 'wahResonance'>;
  /** The drums and the looper (v0.10). The beats are in settings/beats.ts. */
  band: BandSettings;
  /** The chord sequence (i1.09): what it starts with, and how the hand shapes it. */
  sequence: SequenceShapeSettings & { chords: string; length: ChordLength; change: 'beat' | 'hand' };
  visuals: VisualSettings;
  /** The piano keys under the picture (v0.7). */
  piano: PianoSettings;
  /** The setup check: light, frame rate, hands (v0.8). */
  setupCheck: SetupCheckSettings & { atStart: boolean };
  recorder: RecorderSettings;
  hands: {
    /** Which hand plays notes. The other one is the control hand. */
    playingHand: Side;
    /** Show the picture like a mirror (recommended: your right hand is on the right). */
    mirror: boolean;
    /**
     * What the thumb does in the chord presets (also the "Thumb" menu in the app):
     *   'off'     nothing (the default: a relaxed thumb sticks out enough to
     *             play notes by accident)
     *   'bass'    plays the chord's bass note when stuck out (v0.2's "Thumb plays")
     *   'melody'  plays a melody over the chord, picked by which way it points (v0.3)
     * In the keyboard presets 'bass' and 'melody' both mean "the thumb plays
     * the note under it, like the other fingers".
     */
    thumb: 'off' | 'bass' | 'melody';
    /**
     * In presets where one hand plays and the other controls, the keyboard
     * only covers the playing hand's side of the screen. This is where the
     * screen is divided (0.5 = the middle). Move it toward the control hand
     * to give the playing hand more room.
     */
    splitAt: number;
  };
  startWith: {
    /** The mapping preset to start in (an id from settings/mappings/). */
    mapping: string;
    /** The sound preset to start with (an id from settings/sounds/). */
    sound: string;
    /** The key to start in. */
    key: KeyName;
    /** The volume slider's starting position, 0..1. */
    volume: number;
    /**
     * Where the Brightness and Room sliders start, 0..1. They set the sound
     * whenever no gesture controls it (in "Theremin + chords", and in presets
     * without those connections). New in v0.3.
     */
    brightness: number;
    room: number;
  };
};

// `import.meta.env.BASE_URL` is the folder the app is served from ("/" while
// developing). Putting it in front makes the file paths work wherever the app lives.
const base = import.meta.env.BASE_URL;

export const SETTINGS: Settings = {
  // ---------------------------------------------------------------------------
  //  1. CAPTURE: the camera
  // ---------------------------------------------------------------------------
  capture: {
    width: 1280, //    picture size to ask for. 1280 x 720 is plenty for hand tracking.
    height: 720,
    frameRate: 60, //  frames per second to ask for. You get the closest the camera can do.
  },

  // ---------------------------------------------------------------------------
  //  2. TRACKING: finding the hands
  // ---------------------------------------------------------------------------
  tracking: {
    modelPath: `${base}models/hand_landmarker.task`,
    wasmPath: `${base}mediapipe/wasm`,
    maxHands: 2,
    delegate: 'GPU', //               'GPU' = fast. Falls back to 'CPU' by itself if needed.
    minDetectionConfidence: 0.5, //   raise (0.6 to 0.7) if hands appear where there are none
    minPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5, //    lower (0.3 to 0.4) if fast hands get dropped
    swapHandedness: false, //         true only if left and right come out reversed on your setup
  },

  // ---------------------------------------------------------------------------
  //  3. SIGNAL: steadying the points for playing (One Euro filter)
  // ---------------------------------------------------------------------------
  smoothing: {
    enabled: true,
    minCutoff: 1.5, //  LOWER = steadier when still, but laggier.       Try 1.0 to 3.0
    beta: 8, //         HIGHER = snappier on fast moves, a bit shakier. Try 2 to 15
    dCutoff: 1.0, //    leave as is
  },

  // ---------------------------------------------------------------------------
  //  4. FEATURES: turning hand shape into numbers from 0 to 1
  // ---------------------------------------------------------------------------
  //  These say where your hand's measurements map onto 0 and 1. The starting
  //  values were set from test photos of open hands, fists and pointing hands.
  //  Hands differ: check "Show numbers" and adjust.
  features: {
    // Finger straightness (knuckle-to-tip distance / finger length):
    fingerCurledAt: 0.6, //    this straight or less = extension 0 (fully curled)
    fingerStraightAt: 0.95, // this straight or more = extension 1 (fully straight)

    // Thumb tip to index knuckle, in hand sizes:
    thumbInAt: 0.42, //        this close or closer = thumb extension 0 (tucked in)
    thumbOutAt: 0.62, //       this far or farther = thumb extension 1 (sticking out)

    // Thumb tip to fingertip, in hand sizes:
    pinchFarAt: 0.5, //        this far apart or more = pinch 0
    pinchTouchAt: 0.15, //     this close = pinch 1 (tips touching)
    pinchNeedsOpenFingers: 2, // a pinch only counts with at least 2 other fingers open

    // Average gap between neighbouring fingertips, in hand sizes:
    spreadClosedAt: 0.25, //   fingers together = spread 0
    spreadOpenAt: 0.6, //      fingers fanned out = spread 1

    motionSmoothing: 0.5, //   smoothing of speeds: 0 = none, 0.9 = heavy
    maxGapSeconds: 0.25, //    after a gap this long, speeds restart from zero
  },

  // ---------------------------------------------------------------------------
  //  5. MAPPING: how controls move
  // ---------------------------------------------------------------------------
  mapping: {
    controlGlideMs: 80, //  smoothing of loudness, brightness and so on. 0 = instant.
    switchMargin: 0.1, //   how far a gesture must retreat before a switch turns off again
    switchOnMs: 120, //     a fist or pinch must be held this long (ms) before it counts. Try 100 to 150
    switchOffMs: 60, //     ...and let go this long before it turns off (rides over tracking flickers)
  },

  // ---------------------------------------------------------------------------
  //  6. NOTES: when a finger plays
  // ---------------------------------------------------------------------------
  notes: {
    raiseOn: 0.7, //   a finger STARTS its note when its extension rises above this
    raiseOff: 0.5, //  ...and STOPS when it falls below this (keep it lower than raiseOn)
    dropoutGraceMs: 150, // notes survive tracking dropouts shorter than this

    level: 0.75, //               loudness of an ordinary note, 0..1
    velocitySensitivity: 0.6, //  0 = all notes equally loud, 1 = fully set by how fast the finger opens
    slowRate: 1.5, //             a finger opening this slowly (extensions per second) plays softest
    fastRate: 9, //               a finger opening this fast plays loudest

    // The thumb (only if the Thumb menu is not "Off") must be stuck out further:
    thumbRaiseOn: 0.9,
    thumbRaiseOff: 0.7,

    // Finger = note mode: which note of the chord each finger plays.
    // Choices: 'bass' (root, octave down), 'root', 'third', 'fifth', 'seventh',
    //          'octave' (root, octave up), 'ninth'
    fingerTones: {
      thumb: 'bass',
      index: 'root',
      middle: 'third',
      ring: 'fifth',
      pinky: 'octave', //  try 'seventh' for jazzier chords
    },

    // THUMB MELODY (the app's Thumb menu set to "Melody"). Details in
    // music/thumb-melody.ts. Tick "Show numbers" and watch "thumb angle" while
    // you swing your thumb, then set highAngle and lowAngle to YOUR range.
    thumbMelody: {
      highAngle: 45, //   thumb pointing up near the fingers (degrees) = highest note
      lowAngle: 120, //   thumb pointing out and down toward the wrist = lowest note
      notes: 8, //        scale notes in between: 8 = a full octave (C4 to C5)
      lowestStep: 7, //   scale steps above the chord zones' first note (7 = an octave up)
      followRow: true, // the top row of chord zones moves the melody up an octave too
      stickiness: 0.3, // how far past a border (in notes) before the note changes
      onAt: 0.75, //      the melody starts when the thumb's "extend" rises above this
      offAt: 0.5, //      ...and stops when it falls below this
    },
  },

  // ---------------------------------------------------------------------------
  //  6a. THEREMIN: the singing hand in "Theremin + chords" (music/theremin.ts)
  // ---------------------------------------------------------------------------
  theremin: {
    lowestNote: 'C4', //     the key note nearest to this is the lowest note
    rangeSemitones: 24, //   two octaves from bottom to top
    bottomY: 0.85, //        palm this low on screen = the lowest note (0 = top, 1 = bottom)
    topY: 0.15, //           palm this high = the highest note
    pull: 0.5, //            help landing on scale notes: 0 = pure theremin, 1 = strong
    openAt: 0.6, //          hand openness above this: the note sounds
    closeAt: 0.35, //        ...below this: silence (a loose fist is enough)
    farSize: 0.12, //        hand this small (far from the camera) = quietest
    nearSize: 0.28, //       hand this big (near the camera) = loudest
    quietest: 0.2, //        loudness when far, 0..1
    glideSeconds: 0.05, //   pitch follows each new hand position over this time (about 1.5 frames)
    dropoutGraceMs: 150, //  the note survives tracking dropouts shorter than this
    // VIBRATO: shake the hand sideways. Speeds are in screen heights per second.
    vibratoBase: 0.15, //    a little vibrato even with a still hand. 0 = none
    shakeFrom: 0.15, //      sideways speed where shaking starts to add vibrato
    shakeFull: 0.8, //       sideways speed that gives full vibrato
    shakeMemorySeconds: 0.25, // vibrato swells and fades over about this long
    // HARMONY (v0.5): pinch while singing to add a note that slides along.
    // Choices: 'third' | 'fifth' | 'sixth' | 'octave' | 'third-below' | 'octave-below' | 'off'
    harmony: {
      index: 'third', //        thumb + index  = a third above (in the scale)
      middle: 'fifth', //       thumb + middle = a fifth above
      ring: 'octave-below', //  thumb + ring   = an octave below
    },
    pinchOn: 0.7, //          the pinch value (Show numbers) above which the harmony starts
    pinchOff: 0.5, //         ...and below which it stops
    harmonyLevel: 0.7, //     harmony loudness compared with the theremin note
    // TONE (v0.5): fan the fingers for brightness, roll the hand for wah.
    spreadDark: 0.1, //       fingers together (spread this low) = darkest
    spreadBright: 0.8, //     fingers fanned (spread this high) = brightest
    rollDeadZone: 0.12, //    a roll smaller than this (tilt in Show numbers) does nothing
    rollFull: 0.55, //        the roll that gives the full wah
    wahOctaves: 1.5, //       the full wah moves the tone this many octaves up or down
    wahResonance: 5, //       and adds this much "vocal" ring
    // STYLE (v0.8): 'one-note' = the palm's height sings one note | 'every-finger' =
    // each open finger sings its own note at its own height (also the Theremin style menu).
    style: 'one-note',
    fingerOnAt: 0.7, //       every-finger: a finger sings above this extension (Show numbers) ...
    fingerOffAt: 0.5, //      ... and stops below this
    // THUMB COLOUR (v0.8): curl the thumb in = soft and round, bend it back = bright and buzzy.
    thumbColour: true,
    thumbCurledDeg: 35, //    thumb curve (Show numbers, "thumb") this curled gives the roundest tone
    // A relaxed open hand already bends the thumb back 10 to 25 degrees (seen in real recordings),
    // so the buzz needs clearly more than that. Until 0.9.1 this was -20: always buzzing.
    thumbBentBackDeg: -50, // ... and bent back this far the buzziest
    thumbSmoothingSeconds: 0.12, // the raw curve jitters; this calms it
    colourWhenOff: 0.3, //    the colour when thumbColour is false (0 = round ... 1 = buzzy)
  },

  // ---------------------------------------------------------------------------
  //  6a. DUAL THEREMIN (v0.7): both hands sing
  // ---------------------------------------------------------------------------
  //  Each hand uses the theremin block above, except for its lowest note.
  //  With a range of 24 half steps: left C3..C5, right C4..C6.
  dualTheremin: {
    lowestNote: { left: 'C3', right: 'C4' },
  },

  // ---------------------------------------------------------------------------
  //  6a. DRONES (v0.7): keep the theremin's note sounding (D key / Add drone)
  // ---------------------------------------------------------------------------
  drone: {
    snap: 'scale', //    'scale' = nearest scale note | 'semitone' = nearest half step | 'off' = exactly as sung
    level: 0.55, //      drone loudness, 0..1 (the theremin at full loudness is 1)
    vibrato: 0, //       0 = perfectly still
    brightness: 0.35, // a darker tone sits better under a melody, 0..1
  },

  // ---------------------------------------------------------------------------
  //  6b. SUSTAIN GATE: when the sustain pedal (a fist) is allowed to go down
  // ---------------------------------------------------------------------------
  //  The pedal only goes down if, at the moment the fist closes, a chord is
  //  sounding that you played on purpose. Details in music/sustain-gate.ts.
  sustainGate: {
    needs: 'chord', //       'chord' | 'notes' (any notes) | 'anything' (the v0.1 behaviour)
    minNotes: 3, //          at least this many different notes (C E G = 3)
    minHeldMs: 100, //       each note held at least this long (ms): flickers do not count
    struckWithinMs: 4000, // ...and struck at most this long ago (ms): a forgotten resting chord does not count
  },

  // ---------------------------------------------------------------------------
  //  7. SYNTH: the sound engine (the sounds themselves are in settings/sounds/)
  // ---------------------------------------------------------------------------
  synth: {
    voiceCount: 10, //           one voice per finger
    bendRangeSemitones: 2, //    full pitch bend = this many half steps
    controlEaseSeconds: 0.05, // easing of control changes between camera frames
    lookAheadSeconds: 0.01, //   scheduling safety margin. Lower = less delay, 0 is allowed.
    samplesFolder: `${base}samples/`, // where the recorded instruments are (public/samples/)
  },

  // ---------------------------------------------------------------------------
  //  7b. BEAT AND LOOPS (v0.10): the drums and the looper
  // ---------------------------------------------------------------------------
  band: {
    beat: 'rock', //           an id from settings/beats.ts
    bpm: 100,
    slowestBpm: 50,
    fastestBpm: 180,
    drumLevel: 0.6,
    loopLevel: 0.9, //         a little under what you play live, so you stand out
    loopBars: 2,
    loopBarChoices: [1, 2, 4, 8],
    maxLayers: 8,
    leadBeats: 2, //           at least this many beats to get your hands ready before a loop records
    lookAheadSeconds: 0.2, //  how far ahead drum hits are booked. Raise it if the drums stumble
  },

  // ---------------------------------------------------------------------------
  //  7c. CHORD SEQUENCE (i1.09): music/note-modes/sequence-mode.ts
  // ---------------------------------------------------------------------------
  sequence: {
    chords: 'I V vi IV', //  what is in the box the first time (more in settings/progressions.ts)
    length: '1-bar', //      '1-beat' | '2-beats' | '1-bar' | '2-bars'
    change: 'beat', //       'beat' = the chords come by themselves | 'hand' = close and open the hand
    bottomY: 0.85, //        palm this low on screen = the lowest shape (0 = top, 1 = bottom)
    topY: 0.2, //            palm this high = the highest
    lowest: 45, //           the chord's lowest note goes from about A2 ...
    highest: 69, //          ... to about A4 (MIDI numbers, 60 = middle C)
    restingLowest: 48, //    with no hand in the picture: about C3
    stickiness: 1, //        half steps of slack before the shape changes. Raise it if notes flicker
    openAt: 0.55, //         spread (Show numbers) above this = open shape ...
    closeAt: 0.4, //         ... below this = close again
    bassFrom: 33, //         the thumb's bass note: from A1 up
    fistMs: 80, //           by hand: a fist this long, then opening = next chord
    leadSeconds: 0.07, //    chords are booked this early. Must be longer than one camera picture (0.042 at 24 fps)
  },

  // ---------------------------------------------------------------------------
  //  8. VISUALS: what is drawn (each also has a checkbox in the app)
  // ---------------------------------------------------------------------------
  visuals: {
    dimCamera: 0.35, //   darken the camera picture so the drawing stands out. 0 = off, 1 = black
    showGrid: true,
    showSkeleton: true,
    showTrails: true,
    trailLength: 18, //   how many past positions each fingertip tail keeps
    showNumbers: false,
    showPiano: true, //   the piano keys under the picture (v0.7)
  },

  // ---------------------------------------------------------------------------
  //  8b. PIANO KEYS (v0.7): the strip under the picture that lights up the notes
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  //  8c. SETUP CHECK (v0.8): light, frame rate and hands, after Start and on C
  // ---------------------------------------------------------------------------
  setupCheck: {
    atStart: true, //     run the check by itself after Start
    seconds: 5,
    darkPoor: 45, //      picture brightness (0..255) below this: too dark
    darkOk: 80, //        ... below this: a bit dark
    tooBright: 215, //    ... above this: washed out
    fpsPoor: 20, //       frames per second below this: poor
    fpsOk: 28, //         ... below this: so-so (a Mac camera gives 30 at best)
    handsPoor: 0.5, //    both hands found less than half the time: poor
    handsOk: 0.85,
    sizeFar: 0.12, //     hand size (as in Show numbers) below this: move closer
    sizeNear: 0.32, //    ... above this: move back
    edgeMargin: 0.02, //  a hand point this close to the picture edge counts as "at the edge"
    edgeShare: 0.2, //    complain if hands are at the edge more than this share of the time
    confidenceOk: 0.8, // tracker confidence below this: unsure
    slowTrackingMs: 30, // tracking slower than this per frame: the computer struggles
  },

  piano: {
    lowest: 'C2', //    the leftmost key (a C, ideally)
    highest: 'C7', //   the rightmost key. A note outside this range widens it by an octave
    heightPx: 86, //    the strip's height on screen
  },

  // ---------------------------------------------------------------------------
  //  9. RECORDER: saving raw data
  // ---------------------------------------------------------------------------
  recorder: {
    decimals: 5, //     digits after the decimal point for coordinates
    maxMinutes: 20, //  a recording stops by itself after this long
    downloadGapMs: 800, // pause between saving the two files. Safari drops the first file without it
  },

  // ---------------------------------------------------------------------------
  //  HANDS: who does what
  // ---------------------------------------------------------------------------
  hands: {
    playingHand: 'right', // 'left' for left-handed playing (also a menu in the app)
    mirror: true,
    thumb: 'off', //     'off' | 'bass' | 'melody'  (the Thumb menu in the app)
    splitAt: 0.5,
  },

  // ---------------------------------------------------------------------------
  //  START WITH: what the app shows when it opens
  // ---------------------------------------------------------------------------
  startWith: {
    mapping: 'chords', //      'chords' | 'performance' | 'free-play' | 'first-steps' | 'theremin-chords' | 'dual-theremin'
    sound: 'soft-keys', //     'soft-keys' | 'warm-pad' | 'pluck'
    key: 'C',
    volume: 0.8,
    brightness: 0.6, //        Brightness slider (used when no gesture controls brightness)
    room: 0.25, //             Room slider (used when no gesture controls the room)
  },
};
