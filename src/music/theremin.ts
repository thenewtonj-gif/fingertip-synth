// =============================================================================
//  music/theremin.ts  -  MODULE 6 (MUSIC): THE THEREMIN HAND
// =============================================================================
//  New in v0.3. Used by the "Theremin + chords" way of playing, where the
//  control hand stops controlling and sings a melody instead.
//
//  WHAT A THEREMIN IS
//    An old electronic instrument played without touching it: one hand's
//    position sets the pitch, smoothly, with no keys or steps in between.
//    Here the camera plays the part of its antennas.
//
//  WHAT THE HAND DOES
//      hand height          -> pitch. Higher hand = higher note. The pitch
//                              slides smoothly as the hand moves.
//      open hand            -> the note sounds
//      close the hand       -> silence (a loose fist is enough)
//      nearer the camera    -> louder (hand size is the stand-in for distance)
//      shake it sideways    -> vibrato (the faster the shake, the deeper)
//      pinch (v0.5)         -> HARMONY: extra notes that follow the slide
//                                thumb + index   a third above
//                                thumb + middle  a fifth above
//                                thumb + ring    an octave below
//      fan the fingers      -> brighter (fingers together = dark and soft)
//      roll the hand        -> "wah": the tone sweeps darker (one way) or
//                              brighter and more vocal (the other way)
//
//    All of these keep the hand open, so the note keeps sounding.
//
//  THE PULL TOWARD SCALE NOTES ("pull" setting, 0..1)
//    A pure theremin is very hard to play in tune. With some pull, the pitch
//    still slides continuously, but it moves quickly through the gaps between
//    scale notes and lingers near the notes themselves, as if the notes were
//    shallow dents in the road:
//
//      pull 0     pitch follows the hand exactly (a real theremin)
//      pull 0.5   gentle help: still a smooth slide, easier to land on notes
//      pull 1     strong help: the pitch rests on each note and only moves
//                 through the gaps (still no jumps, the line stays unbroken)
//
//  VIBRATO
//    A real thereminist shakes the pitch hand to make the note "sing". Here a
//    quick side-to-side wobble of the hand does the same: the hand's sideways
//    speed, averaged over a quarter of a second, sets the vibrato depth. A
//    small built-in vibrato ("vibratoBase") keeps a still hand from sounding
//    like a test tone; set it to 0 for a plain note. Sideways is used, not up
//    and down, because up and down already changes the pitch itself.
//
//  HARMONY (v0.5)
//    The harmony notes are counted in steps of the SCALE, like a singer
//    adding a harmony line: "a third above" is two scale notes up from the
//    scale note nearest the theremin's pitch (E above C, F above D in C
//    major). The harmony slides along with the theremin, keeping that
//    distance. As the theremin passes halfway between two scale notes the
//    distance can change by a half step (a major third becomes a minor one);
//    that is what keeps the harmony in the key. Which pinch plays which
//    harmony is a setting ("harmony").
//
//  WHY IT LIVES IN ITS OWN FILE
//    A note mode (note-modes/) turns FINGERS into notes. The theremin turns a
//    whole HAND into one sliding note, and it runs alongside a note mode (the
//    other hand still plays chords). Keeping it separate means any way of
//    playing can switch it on with one line: `controlHand: 'theremin'`.
// =============================================================================

import { clamp, remap } from '../features/geometry';
import type { HandFeatures, Point3, Side, VoiceCommand } from '../types';
import { thumbCurve } from '../measure/hand-angles';
import { MELODY_VOICE } from '../types';
import type { PinchFinger } from '../types';
import type { KeyName, ScaleName } from './theory';
import { isInScale, isTonic, midiToFrequency, midiToNoteName, nearestTonic, noteNameToMidi } from './theory';

// -----------------------------------------------------------------------------
//  Settings  (values live in settings/settings.ts, "theremin")
// -----------------------------------------------------------------------------

export type ThereminSettings = {
  /** The lowest note: the key note nearest to this (e.g. 'C4'). Hand at `bottomY`. */
  lowestNote: string;
  /** How far the pitch reaches above the lowest note, in half steps. 24 = two octaves. */
  rangeSemitones: number;
  /** Palm height (0 = top of the picture, 1 = bottom) that gives the LOWEST note. */
  bottomY: number;
  /** Palm height that gives the HIGHEST note. */
  topY: number;
  /** Pull toward scale notes: 0 = none (pure theremin) ... 1 = strong. See the top of this file. */
  pull: number;
  /** The note starts when the hand's openness rises above this (0 = fist, 1 = flat hand). */
  openAt: number;
  /** ...and stops when the openness falls below this. */
  closeAt: number;
  /** Hand size (screen heights) when the hand is FAR from the camera: quietest. */
  farSize: number;
  /** Hand size when the hand is NEAR the camera: loudest. */
  nearSize: number;
  /** Loudness when far (0..1). Above 0 so the note never quite vanishes. */
  quietest: number;
  /** Seconds for the pitch to follow each new hand position. About one camera frame. */
  glideSeconds: number;
  /** If the tracker loses the hand for less than this (ms), the note carries on. */
  dropoutGraceMs: number;
  /** Vibrato depth (0..1) with a still hand. 0 = none. */
  vibratoBase: number;
  /** Sideways hand speed (screen heights per second) where shaking starts to add vibrato. */
  shakeFrom: number;
  /** Sideways speed that gives the full vibrato depth. */
  shakeFull: number;
  /** How long (seconds) the shake is averaged over. Longer = the vibrato swells and fades more slowly. */
  shakeMemorySeconds: number;

  // ----- v0.5: the rest of the hand ------------------------------------------
  /** Which harmony each pinch adds ('off' = that pinch does nothing). */
  harmony: Record<Exclude<PinchFinger, 'pinky'>, HarmonyInterval>;
  /** A pinch adds its harmony when the pinch value rises above this (0 = apart, 1 = touching) ... */
  pinchOn: number;
  /** ... and drops it when the value falls below this. */
  pinchOff: number;
  /** Loudness of a harmony note compared with the theremin note (0..1). */
  harmonyLevel: number;
  /** Finger spread (features: spread, 0 = together, 1 = fanned) that gives the DARKEST tone ... */
  spreadDark: number;
  /** ... and the spread that gives the BRIGHTEST. */
  spreadBright: number;
  /** Hand roll (features: tilt, -1..1) smaller than this does nothing: a straight hand is "no wah". */
  rollDeadZone: number;
  /** Roll that gives the full wah. */
  rollFull: number;
  /** How far the full wah moves the tone, in octaves (up for one roll, down for the other). */
  wahOctaves: number;
  /** How much "vocal" ring the full wah adds to the filter (added to the sound's own resonance). */
  wahResonance: number;

  // ----- v0.8 -------------------------------------------------------------------
  /** The starting style (also the "Theremin style" menu): one note, or every open finger sings. */
  style: ThereminStyle;
  /** Every-finger style: a finger sings when its extension (Show numbers) rises above this ... */
  fingerOnAt: number;
  /** ... and stops when it falls below this. */
  fingerOffAt: number;
  /** Thumb curve -> tone colour (v0.8). false = off (the colour stays at `colourWhenOff`). */
  thumbColour: boolean;
  /** Thumb curve (degrees, + = curled in) that gives the softest, roundest tone ... */
  thumbCurledDeg: number;
  /** ... and the curve (negative = bent back) that gives the buzziest tone. */
  thumbBentBackDeg: number;
  /** Seconds over which the thumb curve is smoothed (the raw curve is jittery). */
  thumbSmoothingSeconds: number;
  /** Tone colour (0..1) when thumbColour is off, or before the thumb is seen. */
  colourWhenOff: number;
};

/**
 * How the theremin hand sings (v0.8, the "Theremin style" menu):
 *   'one-note'      the whole hand sings one note at the palm's height (as before)
 *   'every-finger'  each open finger (index to pinky) sings its own note at
 *                   its own fingertip's height: spread the fingers up and down
 *                   for a sliding chord. Close a finger to drop its note.
 */
export type ThereminStyle = 'one-note' | 'every-finger';

/** The fingers that sing in the every-finger style, in voice order. */
export const SINGING_FINGERS = ['index', 'middle', 'ring', 'pinky'] as const;

/**
 * Tone colour 0..1 from the thumb's curve (v0.8): 0 = soft and round (thumb
 * curled in, "concave"), 1 = bright and buzzy (thumb bent back, "convex").
 */
export function colourForThumb(curveDegrees: number, settings: ThereminSettings): number {
  return remap(curveDegrees, settings.thumbCurledDeg, settings.thumbBentBackDeg, 0, 1);
}

/** The harmonies a pinch can add. */
export type HarmonyInterval = 'third' | 'fifth' | 'sixth' | 'octave' | 'third-below' | 'octave-below' | 'off';

/** Scale steps for each harmony ('octave' and 'octave-below' are exactly 12 half steps instead). */
const HARMONY_STEPS: Record<Exclude<HarmonyInterval, 'octave' | 'octave-below' | 'off'>, number> = {
  third: 2,
  fifth: 4,
  sixth: 5,
  'third-below': -2,
};

/** The pinches that can add harmony, in voice order: harmony voices MELODY_VOICE + 1, + 2, + 3. */
export const HARMONY_FINGERS = ['index', 'middle', 'ring'] as const;

// -----------------------------------------------------------------------------
//  The maths, as small functions (each one is checked in tests/theremin.test.ts)
// -----------------------------------------------------------------------------

/**
 * Pull a pitch toward the nearest scale notes, without ever jumping.
 *
 * Between two neighbouring scale notes `below` and `above`, the pitch's
 * position t (0 at `below`, 1 at `above`) is bent along an S-shaped curve
 * that is flat at both ends: near a note the pitch barely moves, in the
 * middle of the gap it moves fast. `pull` blends between a straight line
 * (0) and the full S-curve (1). Both ends stay fixed, so the result is
 * continuous: no jumps, however the hand moves.
 *
 * @param midi   the raw pitch, as a MIDI number with decimals (60.5 = a quarter tone above C4)
 * @param key    the key, e.g. 'C'
 * @param scale  the scale, e.g. 'major'
 * @param pull   0..1
 */
export function pullToScale(midi: number, key: KeyName, scale: ScaleName, pull: number): number {
  const amount = clamp(pull, 0, 1);
  if (amount === 0) return midi;

  // The scale notes just below (or at) and just above the pitch.
  let below = Math.floor(midi);
  while (!isInScale(below, key, scale)) below -= 1;
  let above = below + 1;
  while (!isInScale(above, key, scale)) above += 1;

  const t = (midi - below) / (above - below); // 0..1 across the gap
  // The S-curve: t - sin(2 pi t) / (2 pi). Flat at t = 0 and t = 1, steep at 0.5.
  const curved = t - Math.sin(2 * Math.PI * t) / (2 * Math.PI);
  return below + (above - below) * (t + amount * (curved - t));
}

/**
 * The raw pitch (before the pull) for a palm height.
 * Hand at `bottomY` = the lowest note, hand at `topY` = lowest + range.
 * Heights outside that band are held at the ends.
 */
export function pitchForHeight(y: number, key: KeyName, settings: ThereminSettings): number {
  const lowest = nearestTonic(key, noteNameToMidi(settings.lowestNote));
  return lowest + remap(y, settings.bottomY, settings.topY, 0, settings.rangeSemitones);
}

/** The palm height for a pitch: the reverse of pitchForHeight (used for drawing the note lines). */
export function heightForPitch(midi: number, key: KeyName, settings: ThereminSettings): number {
  const lowest = nearestTonic(key, noteNameToMidi(settings.lowestNote));
  const fraction = (midi - lowest) / settings.rangeSemitones;
  return settings.bottomY + fraction * (settings.topY - settings.bottomY);
}

/** Loudness 0..1 for a hand size (nearer = bigger = louder). */
export function loudnessForSize(size: number, settings: ThereminSettings): number {
  return remap(size, settings.farSize, settings.nearSize, settings.quietest, 1);
}

/** The scale note nearest to a pitch (C major: 61.2 -> 60, 61.6 -> 62). */
export function nearestScaleNote(midi: number, key: KeyName, scale: ScaleName): number {
  let below = Math.floor(midi);
  while (!isInScale(below, key, scale)) below -= 1;
  let above = Math.ceil(midi);
  while (!isInScale(above, key, scale)) above += 1;
  return midi - below <= above - midi ? below : above;
}

/**
 * How many half steps above (or below, negative) the theremin's pitch a
 * harmony sounds. Counted in scale steps from the nearest scale note, so the
 * harmony stays in the key.
 *
 *   harmonyOffset(60, 'C', 'major', 'third')  -> 4   (C -> E, a major third)
 *   harmonyOffset(62, 'C', 'major', 'third')  -> 3   (D -> F, a minor third)
 *   harmonyOffset(62, 'C', 'major', 'octave-below') -> -12
 */
export function harmonyOffset(midi: number, key: KeyName, scale: ScaleName, interval: HarmonyInterval): number {
  if (interval === 'off') return 0;
  if (interval === 'octave') return 12;
  if (interval === 'octave-below') return -12;
  const start = nearestScaleNote(midi, key, scale);
  let steps = HARMONY_STEPS[interval];
  let note = start;
  const direction = steps > 0 ? 1 : -1;
  while (steps !== 0) {
    note += direction;
    if (isInScale(note, key, scale)) steps -= direction;
  }
  return note - start;
}

/** Tone brightness 0..1 for a finger spread. */
export function brightnessForSpread(spread: number, settings: ThereminSettings): number {
  return remap(spread, settings.spreadDark, settings.spreadBright, 0, 1);
}

/**
 * The wah for a hand roll: -1 (full one way) .. 0 (none) .. +1 (full the other way).
 * Small rolls inside the dead zone give 0, so a hand held roughly straight has no wah.
 */
export function wahForRoll(tilt: number, settings: ThereminSettings): number {
  const amount = remap(Math.abs(tilt), settings.rollDeadZone, settings.rollFull, 0, 1);
  return tilt < 0 ? -amount : amount;
}

/**
 * Vibrato depth 0..1 from how hard the hand is shaking sideways.
 * @param shake  the averaged sideways speed (screen heights per second)
 */
export function vibratoForShake(shake: number, settings: ThereminSettings): number {
  return remap(shake, settings.shakeFrom, settings.shakeFull, settings.vibratoBase, 1);
}

// -----------------------------------------------------------------------------
//  What the overlay needs to draw the theremin
// -----------------------------------------------------------------------------

/** One horizontal note line on screen. */
export type ThereminLine = { y: number; label: string; isTonic: boolean };

export type ThereminView = {
  /** Which hand plays the theremin. */
  side: Side;
  /** One line per scale note in the range, bottom to top. */
  lines: ThereminLine[];
  /** Where the hand is and what it plays (missing = hand not in view). */
  hand?: {
    x: number;
    y: number;
    label: string;
    sounding: boolean;
    loudness: number;
    vibrato: number;
    /** Names of the harmony notes sounding (v0.5), e.g. ['E5', 'G5']. */
    harmony: string[];
    /** Tone brightness 0..1 and wah -1..1 (v0.5). */
    brightness: number;
    wah: number;
    /** Tone colour 0..1 from the thumb (v0.8) and the thumb's curve in degrees. */
    colour: number;
    thumbCurve: number | null;
    /** Every-finger style (v0.8): the note at each singing fingertip. */
    fingerNotes?: { x: number; y: number; label: string }[];
  };
};

// -----------------------------------------------------------------------------
//  The theremin itself
// -----------------------------------------------------------------------------

/** Everything one frame of the theremin needs to know. */
export type ThereminInput = {
  /** The theremin hand's features (undefined = not in view). */
  hand: HandFeatures | undefined;
  /** The same hand's raw WORLD landmarks, for the thumb's curve (v0.8). Optional. */
  world?: Point3[];
  /** One note or every finger (v0.8). Leave out for the settings' style. */
  style?: ThereminStyle;
  /** Which hand that is. */
  side: Side;
  key: KeyName;
  scale: ScaleName;
  timeMs: number;
  settings: ThereminSettings;
};

export class Theremin {
  /**
   * The first voice number this theremin uses (its melody); its harmony notes
   * use the next three. The first theremin uses MELODY_VOICE; the second one
   * in "Dual theremin" (v0.7) uses SECOND_MELODY_VOICE.
   */
  private readonly firstVoice: number;
  /** The last pitches that actually sounded (v0.7, for the drone button; several in the every-finger style). */
  private lastSung: number[] = [];
  /** Every-finger style (v0.8): which fingers sing, and their pitches. */
  private fingerOn: Record<(typeof SINGING_FINGERS)[number], boolean> = { index: false, middle: false, ring: false, pinky: false };
  private fingerMidi: Record<(typeof SINGING_FINGERS)[number], number> = { index: 60, middle: 60, ring: 60, pinky: 60 };
  /** Thumb curve (degrees, smoothed) and the tone colour made from it (v0.8). */
  private thumbCurveDeg: number | null = null;
  private colour = -1;
  private thumbTimeMs: number | null = null;
  /** Is the note on? */
  private sounding = false;
  /** When the hand was last seen (ms). */
  private lastSeenMs = -Infinity;
  /** The last pitch and loudness, kept through short dropouts. */
  private midi = 60;
  private loudness = 1;
  /** The sideways speed, averaged (see VIBRATO above), and when it was last updated. */
  private shake = 0;
  private shakeTimeMs: number | null = null;
  /** Which harmony pinches are on (v0.5), and which just came on (for a new strike). */
  private pinched: Record<(typeof HARMONY_FINGERS)[number], boolean> = { index: false, middle: false, ring: false };
  /** The tone: brightness 0..1 (from the spread) and wah -1..1 (from the roll). */
  private brightness = 0.5;
  private wah = 0;
  /** For drawing. */
  private lastView: ThereminView | null = null;

  constructor(firstVoice: number = MELODY_VOICE) {
    this.firstVoice = firstVoice;
  }

  /** Is the theremin singing right now? */
  get isSounding(): boolean {
    return this.sounding;
  }

  /**
   * The pitch it is singing now, or the last pitch it sang (MIDI number with
   * decimals). null if it has not sung since the last reset. Used by the
   * drone button (v0.7).
   */
  get sungPitch(): number | null {
    return this.lastSung.length ? this.lastSung[0] : null;
  }

  /** All the pitches it is singing now, or sang last (several in the every-finger style, v0.8). */
  get sungPitches(): number[] {
    return [...this.lastSung];
  }

  /** Silence, and forget the past. */
  reset(): void {
    this.sounding = false;
    this.lastSeenMs = -Infinity;
    this.lastView = null;
    this.lastSung = [];
    this.fingerOn = { index: false, middle: false, ring: false, pinky: false };
    this.thumbCurveDeg = null;
    this.colour = -1;
    this.thumbTimeMs = null;
    this.shake = 0;
    this.shakeTimeMs = null;
    this.pinched = { index: false, middle: false, ring: false };
    this.brightness = 0.5;
    this.wah = 0;
  }

  /**
   * One frame. Returns the theremin's notes: none (silence), the theremin
   * note on its first voice (MELODY_VOICE for the first theremin), and up to three harmony notes on the voices
   * after it. All of them use the theremin's own sound.
   */
  update(input: ThereminInput): VoiceCommand[] {
    const { hand, settings } = input;
    const style = input.style ?? settings.style;
    const everyFinger = style === 'every-finger';
    let attack = false;
    const harmonyAttack: Record<(typeof HARMONY_FINGERS)[number], boolean> = { index: false, middle: false, ring: false };
    const fingerAttack: Record<(typeof SINGING_FINGERS)[number], boolean> = { index: false, middle: false, ring: false, pinky: false };
    if (this.colour < 0) this.colour = settings.colourWhenOff;

    if (hand) {
      this.lastSeenMs = input.timeMs;
      // Open hand sings, closed hand is silent. Two thresholds against flicker.
      const wasSounding = this.sounding;
      if (everyFinger) {
        // v0.8: each finger decides for itself, and sings at its own height.
        for (const finger of SINGING_FINGERS) {
          const f = hand.fingers[finger];
          const was = this.fingerOn[finger];
          this.fingerOn[finger] = f.extension > (was ? settings.fingerOffAt : settings.fingerOnAt);
          fingerAttack[finger] = this.fingerOn[finger] && !was;
          this.fingerMidi[finger] = pullToScale(pitchForHeight(f.y, input.key, settings), input.key, input.scale, settings.pull);
        }
        this.sounding = SINGING_FINGERS.some((finger) => this.fingerOn[finger]);
      } else {
        this.sounding = hand.openness > (wasSounding ? settings.closeAt : settings.openAt);
        this.fingerOn = { index: false, middle: false, ring: false, pinky: false };
      }
      attack = this.sounding && !wasSounding;

      // v0.8: the thumb's curve sets the tone colour (smoothed: the raw curve jitters).
      if (input.world && input.world.length >= 21) {
        const curve = thumbCurve(input.world, input.side);
        const dtThumb = this.thumbTimeMs === null ? 0 : Math.max(0, (input.timeMs - this.thumbTimeMs) / 1000);
        const keepThumb = Math.exp(-dtThumb / Math.max(settings.thumbSmoothingSeconds, 0.001));
        this.thumbCurveDeg = this.thumbCurveDeg === null ? curve : this.thumbCurveDeg * keepThumb + curve * (1 - keepThumb);
        this.thumbTimeMs = input.timeMs;
      }
      this.midi = pullToScale(pitchForHeight(hand.y, input.key, settings), input.key, input.scale, settings.pull);
      this.loudness = loudnessForSize(hand.size, settings);

      // Average the sideways speed over about `shakeMemorySeconds`. A shake
      // swings left and right, so the SIZE of the speed is averaged, not its
      // direction (which would cancel out).
      const dt = this.shakeTimeMs === null ? 0 : Math.max(0, (input.timeMs - this.shakeTimeMs) / 1000);
      const keep = Math.exp(-dt / Math.max(settings.shakeMemorySeconds, 0.001));
      this.shake = this.shakeTimeMs === null ? Math.abs(hand.vx) : this.shake * keep + Math.abs(hand.vx) * (1 - keep);
      this.shakeTimeMs = input.timeMs;

      // Pinches add harmony (two thresholds against flicker). Only one pinch
      // can be on at a time: the features module reports only the finger
      // nearest to the thumb.
      for (const finger of HARMONY_FINGERS) {
        const was = this.pinched[finger];
        const now = !everyFinger && settings.harmony[finger] !== 'off' && hand.pinch[finger] > (was ? settings.pinchOff : settings.pinchOn);
        harmonyAttack[finger] = now && (!was || attack);
        this.pinched[finger] = now;
      }

      // The tone: spread -> brightness, roll -> wah. A pinch bends one
      // finger toward the thumb, which changes the spread by itself, so the
      // brightness is held still while any pinch is on.
      const pinchingNow = Object.values(hand.pinch).some((value) => value > settings.pinchOff);
      // In the every-finger style the spread is part of playing, so it does not change the brightness.
      if (everyFinger) this.brightness = 0.5;
      else if (!pinchingNow) this.brightness = brightnessForSpread(hand.spread, settings);
      // The colour is held still too (v0.9.2): pressing the thumb on a finger
      // bends it, and that made the tone jump whenever a harmony note joined in.
      if (!settings.thumbColour || this.thumbCurveDeg === null) this.colour = settings.colourWhenOff;
      else if (everyFinger || !pinchingNow) this.colour = colourForThumb(this.thumbCurveDeg, settings);
      this.wah = wahForRoll(hand.tilt, settings);
    } else if (input.timeMs - this.lastSeenMs >= settings.dropoutGraceMs) {
      this.sounding = false; // the hand has really gone
      this.fingerOn = { index: false, middle: false, ring: false, pinky: false };
    }

    const vibrato = vibratoForShake(this.shake, settings);
    const tone = { brightness: this.brightness, wah: this.wah, colour: this.colour };

    /** One theremin-voice note. */
    const note = (voice: number, midi: number, loudness: number, isNew: boolean): VoiceCommand => ({
      voice,
      attack: isNew,
      midi,
      frequency: midiToFrequency(midi),
      level: 1, // the envelope opens fully; `loudness` does the shaping
      loudness,
      vibrato,
      glideSeconds: settings.glideSeconds,
      tone,
      label: midiToNoteName(Math.round(midi), input.key),
      side: input.side,
      finger: 'index', // not a finger note; the overlay draws it at the palm instead
      column: -1, //      no keyboard cell
      rank: -1,
      held: false,
      source: 'theremin',
    });

    const commands: VoiceCommand[] = [];
    const fingerNotes: { x: number; y: number; label: string }[] = [];
    if (this.sounding && everyFinger) {
      // One voice per finger: index = the first voice, then middle, ring, pinky.
      SINGING_FINGERS.forEach((finger, i) => {
        if (!this.fingerOn[finger]) return;
        const command = note(this.firstVoice + i, this.fingerMidi[finger], this.loudness, fingerAttack[finger]);
        commands.push(command);
        if (hand) fingerNotes.push({ x: hand.fingers[finger].x, y: hand.fingers[finger].y, label: command.label });
      });
      this.lastSung = commands.map((c) => c.midi);
    } else if (this.sounding) {
      this.lastSung = [this.midi];
      commands.push(note(this.firstVoice, this.midi, this.loudness, attack));
      HARMONY_FINGERS.forEach((finger, i) => {
        if (!this.pinched[finger]) return;
        const offset = harmonyOffset(this.midi, input.key, input.scale, settings.harmony[finger]);
        commands.push(note(this.firstVoice + 1 + i, this.midi + offset, this.loudness * settings.harmonyLevel, harmonyAttack[finger]));
      });
    }

    const label = midiToNoteName(Math.round(this.midi), input.key);
    this.lastView = {
      side: input.side,
      lines: this.noteLines(input.key, input.scale, settings),
      hand: hand
        ? {
            x: hand.x,
            y: hand.y,
            label,
            sounding: this.sounding,
            loudness: this.loudness,
            vibrato,
            harmony: everyFinger ? [] : commands.slice(1).map((c) => c.label),
            brightness: this.brightness,
            wah: this.wah,
            colour: this.colour,
            thumbCurve: this.thumbCurveDeg,
            fingerNotes: everyFinger ? fingerNotes : undefined,
          }
        : undefined,
    };
    return commands;
  }

  /** What to draw this frame (null before the first update). */
  view(): ThereminView | null {
    return this.lastView;
  }

  /** The scale notes in the theremin's range, as lines at their palm heights. */
  private noteLines(key: KeyName, scale: ScaleName, settings: ThereminSettings): ThereminLine[] {
    const lowest = nearestTonic(key, noteNameToMidi(settings.lowestNote));
    const lines: ThereminLine[] = [];
    for (let midi = lowest; midi <= lowest + settings.rangeSemitones; midi++) {
      if (!isInScale(midi, key, scale)) continue;
      lines.push({ y: heightForPitch(midi, key, settings), label: midiToNoteName(midi, key), isTonic: isTonic(midi, key) });
    }
    return lines;
  }
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Vibrato speed from the shake's own rhythm (now the speed is fixed
//        by the sound preset; only the depth follows the hand).
//    [ ] Pitch from left-right position instead of height (a setting).
//    [ ] Hard snap with a short glide: a "stepped theremin".
//    [ ] Pitch from the distance between the two hands (a real theremin's
//        pitch antenna works by nearness).
// =============================================================================
