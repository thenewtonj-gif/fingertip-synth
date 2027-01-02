// =============================================================================
//  types.ts  -  THE SHARED DATA FORMAT
// =============================================================================
//  WHAT THIS FILE IS
//    A dictionary of the data that travels through the instrument. It contains
//    almost no code that "does" anything. It only DESCRIBES shapes of data, so
//    that every module agrees on what a hand, a frame or a note looks like.
//
//  WHY IT MATTERS
//    Modules never call into each other's insides. They only pass these shapes
//    along. As long as a module keeps reading and writing these shapes, you can
//    rewrite everything inside it without breaking its neighbours.
//
//  HOW TO READ TYPESCRIPT TYPES (30 second version)
//      type Point3 = { x: number; y: number; z: number };
//    means: "a Point3 is a bundle of three numbers called x, y and z".
//      side: 'left' | 'right'
//    means: "side is the text 'left' or the text 'right', nothing else".
//      landmarks: Point3[]
//    means: "landmarks is a list of Point3 bundles".
//      note?: string
//    means: "note is optional; it may be missing".
//    If you mistype a name anywhere in the project, the editor underlines it in
//    red, which is the whole point of writing these descriptions.
//
//  THE JOURNEY OF ONE CAMERA FRAME (each step fills in one part of HandFrame)
//      capture   ->  clock, image          when was this picture taken
//      tracking  ->  raw                   where the tracker saw the hands
//      signal    ->  hands                 the same hands, steadied for playing
//      features  ->  features              speeds, pinches, finger curl ...
//      mapping   ->  controls              loudness, pedal, sharp/flat ...
//      music     ->  voices                which notes should sound right now
//      synth, visuals, recorder            read the finished frame
// =============================================================================

// -----------------------------------------------------------------------------
//  1. SMALL BUILDING BLOCKS
// -----------------------------------------------------------------------------

/** A position (or a direction) described by three numbers. */
export type Point3 = { x: number; y: number; z: number };

/** Which hand. Always the PLAYER'S own left or right, not "left side of the screen". */
export type Side = 'left' | 'right';

/** Both sides in a fixed order, handy for loops: `for (const side of SIDES)`. */
export const SIDES: readonly Side[] = ['left', 'right'];

/** The five fingers, always in this order (thumb = 0 ... pinky = 4). */
export type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
export const FINGER_NAMES: readonly FingerName[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];

/** The four fingers that can pinch against the thumb. */
export type PinchFinger = Exclude<FingerName, 'thumb'>;
export const PINCH_FINGERS: readonly PinchFinger[] = ['index', 'middle', 'ring', 'pinky'];

/**
 * "One entry per hand, and either may be missing."
 * Example: `BySide<RawHand>` is `{ left?: RawHand; right?: RawHand }`.
 * If the left hand is not in view, `.left` is simply `undefined`.
 */
export type BySide<T> = { left?: T; right?: T };

/** Tiny helper: the opposite hand. */
export function otherSide(side: Side): Side {
  return side === 'left' ? 'right' : 'left';
}

// -----------------------------------------------------------------------------
//  2. TIME  (filled in by the capture module)
// -----------------------------------------------------------------------------

/**
 * Where a frame's timestamp came from. Best to worst:
 *   'capture'  the browser told us the moment the camera took the picture
 *   'media'    the video's own running clock (good for spacing between frames)
 *   'arrival'  the moment the picture reached our code (includes delays)
 */
export type TimeSource = 'capture' | 'media' | 'arrival';

/** Everything about WHEN one camera frame happened. */
export type FrameClock = {
  /** Frame counter since the camera started: 0, 1, 2, ... */
  index: number;
  /** Time of this frame in milliseconds. Only differences between frames are meaningful. */
  timeMs: number;
  /** Seconds since the previous frame (0 for the very first frame). */
  dt: number;
  /** Which clock `timeMs` uses (see TimeSource above). */
  timeSource: TimeSource;
  /** When the frame reached our code, in ms on the browser's clock (performance.now()). */
  arrivalMs: number;
  /**
   * The browser's own count of camera frames shown so far, or null if unknown.
   * If this jumps by 2 between two of our frames, we missed a camera frame.
   */
  cameraFrame: number | null;
};

/** Size of the camera picture. */
export type ImageInfo = {
  width: number; // pixels
  height: number; // pixels
  aspect: number; // width divided by height, e.g. 1.78 for a 16:9 picture
};

// -----------------------------------------------------------------------------
//  3. RAW HANDS  (filled in by the tracking module, NEVER changed afterwards)
// -----------------------------------------------------------------------------
//  This is the "raw stream": exactly what the tracker reported. The recorder
//  saves this, so analysis tools always start from untouched measurements.
// -----------------------------------------------------------------------------

export type RawHand = {
  /** Which hand slot this is stored in. */
  side: Side;
  /** How sure the tracker was about left versus right, from 0 to 1. */
  score: number;
  /**
   * true when the tracker called BOTH hands "left" (or both "right") and we
   * moved the less certain one into the free slot. Rare, but worth knowing.
   */
  relabeled: boolean;
  /**
   * 21 points in CAMERA IMAGE coordinates (the order is in tracking/hand-model.ts):
   *   x: 0 = left edge of the camera picture, 1 = right edge (NOT mirrored)
   *   y: 0 = top edge, 1 = bottom edge
   *   z: rough depth compared with the wrist; negative = closer to the camera.
   *      Same scale as x. Treat z as an estimate, it is the noisiest number.
   */
  landmarks: Point3[];
  /**
   * The same 21 points in metres, measured from the centre of the hand.
   * The tracker estimates these from a typical hand, so they describe the
   * hand's SHAPE in real units, wherever it is in the picture.
   */
  worldLandmarks: Point3[];
};

// -----------------------------------------------------------------------------
//  4. PLAY HANDS  (filled in by the signal module)
// -----------------------------------------------------------------------------
//  This is the "smoothed stream": the same hands, steadied by a filter and
//  flipped like a mirror so they match what the player sees on screen.
// -----------------------------------------------------------------------------

export type PlayHand = {
  side: Side;
  /**
   * 21 points in SCREEN coordinates:
   *   x: 0 = left edge of what the player sees, 1 = right edge (mirrored)
   *   y: 0 = top, 1 = bottom
   *   z: same meaning as in RawHand
   */
  landmarks: Point3[];
};

// -----------------------------------------------------------------------------
//  5. FEATURES  (filled in by the features module)
// -----------------------------------------------------------------------------
//  The shared "gesture vocabulary": plain numbers that describe what the hands
//  are doing. Mappings, note modes and add-ons all read from here.
//
//  UNITS
//    Positions x, y run from 0 to 1 across the screen.
//    Speeds are in "screen heights per second": 1.0 means the fingertip would
//    cross the whole picture from top to bottom in one second.
// -----------------------------------------------------------------------------

export type FingerFeatures = {
  /** Fingertip position on screen, 0..1. */
  x: number;
  y: number;
  /** Rough depth of the fingertip compared with the wrist (negative = closer to the camera). */
  z: number;
  /** Velocity: vx is rightward, vy is downward. Screen heights per second. */
  vx: number;
  vy: number;
  /** How fast the fingertip moves, whatever the direction. Never negative. */
  speed: number;
  /** How quickly the velocity is changing (screen heights per second, per second). */
  accel: number;
  /** 0 = finger curled into the palm ... 1 = finger straight. */
  extension: number;
  /** How fast the finger is opening (+) or curling (-), in "extensions per second". */
  extensionRate: number;
};

export type HandFeatures = {
  side: Side;
  /** Centre of the palm on screen, 0..1. */
  x: number;
  y: number;
  /** Palm velocity and speed, same units as for fingertips. */
  vx: number;
  vy: number;
  speed: number;
  /**
   * Apparent size of the hand (wrist to middle knuckle) in screen heights.
   * A bigger number means the hand is closer to the camera, so this doubles
   * as a dependable stand-in for depth.
   */
  size: number;
  /** 0 = fist ... 1 = flat open hand (the average extension of the four fingers). */
  openness: number;
  /** 0 = fingers held together ... 1 = fingers fanned wide apart. */
  spread: number;
  /** Roll of the hand: -1 = fingers point left, 0 = straight up, +1 = fingers point right. */
  tilt: number;
  /**
   * Which way the THUMB points, in degrees, measured against the hand itself
   * (so it does not change when the whole hand moves or leans):
   *     0  thumb points the same way as the fingers (up, alongside the index)
   *    90  thumb sticks straight out sideways, away from the palm
   *   180  thumb points back down toward the wrist
   *   below 0  thumb lies across the palm
   * New in v0.3. The "thumb = melody" option reads it to pick the melody note.
   */
  thumbAngle: number;
  /** One bundle of numbers per finger, e.g. `hand.fingers.index.speed`. */
  fingers: Record<FingerName, FingerFeatures>;
  /**
   * Pinch amount of each finger against the thumb: 0 = far apart ... 1 = touching.
   * Two rules keep it dependable:
   *   - only the fingertip NEAREST to the thumb gets a value; the others are 0,
   *     so two pinches are never reported at once
   *   - it only counts while at least two of the OTHER fingers are open, so a
   *     fist is never mistaken for a pinch
   * (For the plain distances between all fingertips, see `tipGaps` below.)
   */
  pinch: Record<PinchFinger, number>;
  /**
   * Distance between every pair of fingertips, measured in hand sizes.
   * `tipGaps[1][2]` is index to middle (0 = thumb ... 4 = pinky).
   */
  tipGaps: number[][];
};

// -----------------------------------------------------------------------------
//  6. CONTROLS  (filled in by the mapping module)
// -----------------------------------------------------------------------------
//  The "knobs and pedals" of the instrument. A mapping preset decides which
//  gesture turns which knob. The synth and the note logic only look at these
//  numbers; they never look at hands.
//
//  To add a new control later: add one line here, then teach the synth (or the
//  note mode) what to do with it. Every mapping can use it straight away.
// -----------------------------------------------------------------------------

export const CONTROL_DEFAULTS = {
  dynamics: 0.8, //   0..1   overall loudness, like a volume pedal
  brightness: 0.6, // 0..1   dull ... bright (opens the filter)
  reverb: 0.25, //    0..1   how much "room" is added to the sound
  vibrato: 0, //      0..1   depth of the pitch wobble
  bend: 0, //        -1..+1  pitch bend, down ... up
  sustain: 0, //      0 or 1 sustain pedal: 1 keeps notes ringing
  sharp: 0, //        0 or 1 raise played notes by a half step
  flat: 0, //         0 or 1 lower played notes by a half step
};

/** The name of one control: 'dynamics' | 'brightness' | ... */
export type ControlName = keyof typeof CONTROL_DEFAULTS;

/** One number per control. */
export type Controls = Record<ControlName, number>;

/** The pedal-like controls are stored as 0 or 1. This reads one as yes/no. */
export function isOn(value: number): boolean {
  return value > 0.5;
}

// -----------------------------------------------------------------------------
//  7. VOICES  (filled in by the music module)
// -----------------------------------------------------------------------------
//  The list of notes that should be sounding at this moment. This is all the
//  synth ever receives: it does not know that hands or cameras exist.
// -----------------------------------------------------------------------------

export type VoiceCommand = {
  /** Which of the ten voices: left thumb..pinky = 0..4, right thumb..pinky = 5..9. */
  voice: number;
  /** true only on the frame where a NEW note starts, so the synth restarts the note. */
  attack: boolean;
  /**
   * With `attack`: start the note at this moment (seconds on the sound card's
   * clock) instead of at once. Lets a chord fall exactly on the beat (i1.09).
   */
  startAt?: number;
  /** Pitch as a MIDI note number (60 = middle C, +1 = one half step up). */
  midi: number;
  /** The same pitch in hertz (vibrations per second). */
  frequency: number;
  /** How hard the note was played, 0..1. */
  level: number;

  // ----- Extra information for drawing. The synth ignores everything below. -----
  /** Note name for the screen, e.g. "E4". */
  label: string;
  /** Which finger plays this voice. */
  side: Side;
  finger: FingerName;
  /** Which cell of the on-screen keyboard the note came from. */
  column: number;
  rank: number;
  /** true = the finger has let go and only the sustain pedal keeps the note alive. */
  held: boolean;

  // ----- Optional extras (new in v0.3). Leave them out for ordinary notes. -----
  /**
   * What made this note, for drawing:
   *   'finger'    an ordinary finger note (the same as leaving it out)
   *   'thumb'     the thumb melody in the chords preset
   *   'theremin'  the theremin hand's melody (it has no keyboard cell)
   *   'drone'     a held drone note, taken from the theremin (v0.7)
   */
  source?: 'finger' | 'thumb' | 'theremin' | 'drone';
  /**
   * Seconds the pitch takes to slide when this voice changes pitch. Leave out
   * to use the sound preset's glide. The theremin uses a very short value so
   * its pitch follows the hand smoothly, frame after frame.
   */
  glideSeconds?: number;
  /**
   * A loudness (0..1) that may change while the note sounds, unlike `level`,
   * which is fixed when the note starts. The theremin hand's distance from the
   * camera drives it. Leave out for "1" (no change).
   */
  loudness?: number;
  /**
   * Vibrato depth 0..1 for this note. Only the melody voice (the theremin)
   * reads it; it has its own vibrato, separate from the "vibrato" control.
   */
  vibrato?: number;
  /**
   * The tone of a theremin note, changing while it sounds (v0.5). Only the
   * theremin voices read it.
   *   brightness  0 = dark ... 1 = bright (between the sound's darkest and brightest)
   *   wah         -1 .. +1: sweeps the tone down or up and adds a vocal ring; 0 = none
   */
  tone?: { brightness: number; wah: number; /** v0.8: 0 = soft and round ... 1 = bright and buzzy (the thumb's curve). */ colour?: number };
};

/**
 * The extra, eleventh voice: the theremin melody. It has its own sound (see
 * settings/sounds/theremin.ts), so the chord sound can be changed without
 * changing the melody's. Since v0.5 three more voices follow it (11, 12, 13)
 * for the theremin's harmony notes, with the same sound.
 */
export const MELODY_VOICE = 10;
/** How many voices the theremin has: the melody plus three harmony notes (v0.5). */
export const MELODY_VOICE_COUNT = 4;
/**
 * The SECOND theremin's voices (v0.7, "Dual theremin"): 14 is its melody,
 * 15 to 17 its harmony notes. Same sound as the first theremin.
 */
export const SECOND_MELODY_VOICE = MELODY_VOICE + MELODY_VOICE_COUNT;
/** The drone notes (v0.7): voices 18 to 21, held notes taken from the theremin. */
export const DRONE_VOICE = SECOND_MELODY_VOICE + MELODY_VOICE_COUNT;
/** How many drone notes can sound at once. Adding one more replaces the oldest. */
export const DRONE_VOICE_COUNT = 4;

// -----------------------------------------------------------------------------
//  8. THE FRAME  (the one object that travels through the whole pipeline)
// -----------------------------------------------------------------------------

export type HandFrame = {
  /** WHEN: frame number and timestamps. From capture. */
  clock: FrameClock;
  /** Size of the camera picture. From capture. */
  image: ImageInfo;
  /** RAW stream: untouched tracker output. From tracking. Saved by the recorder. */
  raw: BySide<RawHand>;
  /** SMOOTHED stream: steadied and mirrored. From signal. Used for playing and drawing. */
  hands: BySide<PlayHand>;
  /** The gesture vocabulary. From features. */
  features: BySide<HandFeatures>;
  /** Knobs and pedals. From mapping. */
  controls: Controls;
  /** Notes that should sound now. From music. */
  voices: VoiceCommand[];
};

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//  When a later module needs to pass new data along, describe it here first.
//  Ideas already on the list:
//    [ ] events        note on/off and gesture events with timestamps
//    [ ] metrics       live measurements (tremor frequency, tap rate, range)
//    [ ] bothHands     features that need two hands at once (distance between
//                      the hands, all 45 fingertip pairs)
//  Add new parts as OPTIONAL fields (with a ?) so older modules keep working.
// =============================================================================
