// =============================================================================
//  music/note-modes/note-mode.ts  -  MODULE 6 (MUSIC): WHAT EVERY NOTE MODE LOOKS LIKE
// =============================================================================
//  WHAT A NOTE MODE IS
//    The piece that decides WHICH NOTES SOUND, given what the hands are doing.
//    It is the "music theory module" from the plan: gestures go in, a plain
//    list of notes comes out, and the synth plays whatever is on that list.
//
//    Separating "which notes" (here) from "how they sound" (synth) is what
//    lets chord modes be swapped like presets:
//
//      free      each raised finger is its own note, at the
//                keyboard cell under its fingertip           (built)
//      finger    finger = note: the palm picks a chord, each
//                finger plays one note of it                  (built in v0.2)
//      shape     the control hand picks a chord, the playing
//                hand plays it                                (placeholder)
//      sequence  the chords are written down beforehand, the
//                playing hand shapes them                     (built in i1.09)
//      interval  the distance between two fingertips sets
//                the musical interval                         (placeholder)
//
//  THE CONTRACT
//    Every note mode is an object with the three things listed in `NoteMode`
//    below. To add a mode: copy free-mode.ts, change the logic inside update(),
//    and list the new mode in note-modes/index.ts. Nothing else changes.
// =============================================================================

import type { BySide, Controls, FingerName, HandFeatures, Side, VoiceCommand } from '../../types';
import type { CellPosition, Layout } from '../layout';
import type { ChordTone } from '../theory';
import type { ThumbMelodySettings } from '../thumb-melody';
import type { ChordSequencer } from '../chord-sequence';
import type { SequenceShapeSettings } from './sequence-mode';
import { remap } from '../../features/geometry';

// -----------------------------------------------------------------------------
//  Settings shared by note modes  (values live in settings/settings.ts, "notes")
// -----------------------------------------------------------------------------

export type NoteSettings = {
  /**
   * A finger STARTS its note when its extension rises above this
   * (0 = curled, 1 = straight).
   */
  raiseOn: number;
  /**
   * ...and STOPS when extension falls below this. Keeping the two apart
   * prevents a half-raised finger from stuttering on and off.
   */
  raiseOff: number;
  /**
   * If the tracker loses a hand for less than this many milliseconds, its
   * notes simply carry on. Hides the short dropouts every camera tracker has.
   */
  dropoutGraceMs: number;
  /** Loudness (0..1) of a note played at an ordinary speed. */
  level: number;
  /**
   * How much the speed of the finger changes the loudness of its note.
   * 0 = every note is equally loud. 1 = slow raises are soft, fast raises are loud.
   */
  velocitySensitivity: number;
  /** A finger opening this slowly (extensions per second) gives the softest note. */
  slowRate: number;
  /** A finger opening this fast gives the loudest note. */
  fastRate: number;
  /**
   * The THUMB's own, stricter thresholds (only used when the thumb is allowed
   * to play). A relaxed thumb sticks out a little, so with the ordinary
   * thresholds it played notes by accident 87% of the time in the first
   * recording. With these it has to be clearly stuck out.
   */
  thumbRaiseOn: number;
  thumbRaiseOff: number;
  /**
   * Finger = note mode: which chord tone each finger plays.
   * Example: index 'root', middle 'third', ring 'fifth', pinky 'octave'.
   */
  fingerTones: Record<FingerName, ChordTone>;
  /**
   * Finger = note mode: what the thumb does when it may play (new in v0.3).
   *   'bass'    plays its chord tone from fingerTones (normally the bass note)
   *   'melody'  plays scale notes picked by which way it points (see
   *             music/thumb-melody.ts), while the four fingers hold the chord
   * The app's "Thumb" menu sets this.
   */
  thumbJob: 'bass' | 'melody';
  /** The thumb melody's settings (only used when thumbJob is 'melody'). */
  thumbMelody: ThumbMelodySettings;
};

// -----------------------------------------------------------------------------
//  What a note mode receives every frame
// -----------------------------------------------------------------------------

export type NoteModeInput = {
  /** The gesture vocabulary for this frame. */
  features: BySide<HandFeatures>;
  /** Knobs and pedals (sustain, sharp, flat ...) from the mapping module. */
  controls: Controls;
  /** The on-screen keyboard: turns a position into a note. */
  layout: Layout;
  /** Time of this frame in milliseconds. */
  timeMs: number;
  /** Which hand is the playing hand (the other one is the control hand). */
  playingHand: Side;
  /** Which hands play notes: one hand or both. */
  playingSides: Side[];
  /** Which fingers are allowed to play. */
  fingers: readonly FingerName[];
  /** What happens when a raised finger slides to another cell. */
  onMove: 'retrigger' | 'glide';
  /** Thresholds and loudness settings. */
  settings: NoteSettings;
  /** Only for the sequence mode (i1.09). */
  sequence?: {
    /** The chords and the place in them. */
    sequencer: ChordSequencer;
    shape: SequenceShapeSettings;
    /** Is it playing with the beat now? */
    playing: boolean;
    /** Does the hand change the chords, instead of the beat? */
    byHand: boolean;
    /** A chord falls due: when, on the sound card's clock in seconds. null = none in this frame. */
    struckAt: number | null;
  };
};

// -----------------------------------------------------------------------------
//  The contract
// -----------------------------------------------------------------------------

export type NoteModeId = 'free' | 'finger' | 'shape' | 'interval' | 'sequence';

export type NoteMode = {
  /** Short name used in settings files. */
  id: NoteModeId;
  /** false = placeholder that is not built yet (it produces no notes). */
  ready: boolean;
  /** Called once per frame. Returns the notes that should be sounding NOW. */
  update(input: NoteModeInput): VoiceCommand[];
  /** Forget everything (all notes off). Called when presets change. */
  reset(): void;
  /**
   * Optional: the cell each hand is "in" right now, for drawing (the finger =
   * note mode reports the chord zone under each palm). Modes that have no
   * such idea leave this out.
   */
  zones?(): BySide<CellPosition>;
  /** Optional: a few words on what is being played, for the screen (i1.09). */
  caption?(): string;
};

// -----------------------------------------------------------------------------
//  Helpers shared by the note modes
// -----------------------------------------------------------------------------

/**
 * Is this finger raised? Uses two thresholds so a finger hovering around one
 * value does not stutter: it must rise above `on` to count, and then fall
 * below `off` to stop counting. The thumb has its own, stricter pair.
 */
export function isFingerRaised(fingerName: FingerName, extension: number, wasRaised: boolean, settings: NoteSettings): boolean {
  const on = fingerName === 'thumb' ? settings.thumbRaiseOn : settings.raiseOn;
  const off = fingerName === 'thumb' ? settings.thumbRaiseOff : settings.raiseOff;
  return extension > (wasRaised ? off : on);
}

/**
 * How loud should a new note be, given how fast the finger opened?
 * Blends between "always the same" and "fully speed dependent".
 */
export function levelFromSpeed(extensionRate: number, settings: NoteSettings): number {
  // A slow raise maps to a soft note (0.35), a fast raise to a loud one (1.0).
  const fromSpeed = remap(extensionRate, settings.slowRate, settings.fastRate, 0.35, 1);
  // velocitySensitivity = 0 ignores the speed, 1 uses it fully.
  return settings.level + settings.velocitySensitivity * (fromSpeed - settings.level);
}
