// =============================================================================
//  music/note-modes/sequence-mode.ts  -  THE HAND SHAPES A CHORD SEQUENCE (i1.09)
// =============================================================================
//  WHAT THIS MODE DOES
//    The chords are written down beforehand (music/chord-sequence.ts) and come
//    by themselves. The playing hand decides HOW each one sounds:
//
//      palm height       low or high, and which chord note is at the bottom
//      fingers fanned    the notes spread apart ("open"); together = "close"
//      each finger       one note, index = lowest ... pinky = highest.
//                        A fist is silence, one finger after another a broken chord
//      thumb             adds the bass note (Thumb menu: Bass or Melody)
//
//  WHO CHANGES THE CHORD
//    "With the beat"  the clock in synth/band.ts. `struckAt` is then set on the
//                     frame that carries a new chord, a moment before it is due,
//                     and the synth starts it exactly on the beat.
//    "By hand"        this file: close the hand, open it, and the next chord comes.
//
//  NO HAND IN THE PICTURE
//    While the sequence plays with the beat, the whole chord sounds, so you can
//    listen to what you wrote. Otherwise silence.
//
//  VOICES ARE SHARED OUT BY PITCH, not by finger: a note that belongs to the old
//  shape and the new one keeps sounding, and only the new notes are struck.
// =============================================================================

import type { FingerName, HandFeatures, VoiceCommand } from '../../types';
import { FINGER_NAMES } from '../../types';
import { remap } from '../../features/geometry';
import { midiToFrequency, midiToNoteName } from '../theory';
import { bassNote, lowestNote, voiceChord } from '../voicing';
import type { NoteMode, NoteModeInput } from './note-mode';
import { isFingerRaised, levelFromSpeed } from './note-mode';

/** Values live in settings/settings.ts, "sequence". */
export type SequenceShapeSettings = {
  /** Palm this low / high on screen (0 = top, 1 = bottom) ... */
  bottomY: number;
  topY: number;
  /** ... puts the chord's lowest note about here (MIDI numbers, 60 = middle C). */
  lowest: number;
  highest: number;
  /** Where the chord lies while no hand shapes it. */
  restingLowest: number;
  /** How many half steps past the halfway point the hand must go before the lowest note changes. */
  stickiness: number;
  /** Fan the fingers above this spread (Show numbers) for the open shape, below the second for close. */
  openAt: number;
  closeAt: number;
  /** The thumb's bass note is in the octave from here up. */
  bassFrom: number;
  /** By hand: the fist must last this long before opening it brings the next chord. */
  fistMs: number;
  /** With the beat: chords are handed to the synth this long before they are due. Longer than one camera frame. */
  leadSeconds: number;
};

const CHORD_FINGERS = ['index', 'middle', 'ring', 'pinky'] as const;
const VOICES = 10;

type Sounding = { voice: number; level: number };

export function createSequenceMode(): NoteMode {
  let raised = new Set<FingerName>();
  let open = false;
  let lowest: number | null = null;
  let lastSeenMs = -Infinity;
  /** When the hand was first seen closed (ms). null = it is open, or not there. */
  let closedSince: number | null = null;
  let sounding = new Map<number, Sounding>(); // pitch -> voice
  /** The voices, the longest unused first, so that a fading note is not cut short. */
  let order = Array.from({ length: VOICES }, (_, i) => i);
  let caption = '';

  function forget(): void {
    raised = new Set();
    lowest = null;
    closedSince = null;
    sounding = new Map();
    caption = '';
  }

  /** Read the hand: which fingers are up, fanned or not, and is it a new opening after a fist? */
  function readHand(hand: HandFeatures, input: NoteModeInput, shape: SequenceShapeSettings): boolean {
    const before = raised;
    raised = new Set(input.fingers.filter((name) => isFingerRaised(name, hand.fingers[name].extension, before.has(name), input.settings)));
    const up = CHORD_FINGERS.filter((name) => raised.has(name)).length;
    // A curled finger upsets the spread, so it only counts with all four up.
    if (up === 4) open = hand.spread > (open ? shape.closeAt : shape.openAt);

    if (up === 0) {
      closedSince ??= input.timeMs;
      return false;
    }
    const reopened = closedSince !== null && input.timeMs - closedSince >= shape.fistMs;
    closedSince = null;
    return reopened;
  }

  return {
    id: 'sequence',
    ready: true,

    reset() {
      forget();
      open = false;
      lastSeenMs = -Infinity;
    },

    caption: () => caption,

    update(input: NoteModeInput): VoiceCommand[] {
      const { settings, timeMs, sequence } = input;
      if (!sequence) return [];
      const { sequencer, shape, playing, byHand } = sequence;
      let struckAt = sequence.struckAt;
      const side = input.playingHand;
      const hand = input.features[side];

      let wanted = shape.restingLowest;
      let fingersUp: FingerName[];
      if (hand) {
        lastSeenMs = timeMs;
        const reopened = readHand(hand, input, shape);
        if (byHand && reopened) {
          sequencer.next();
          struckAt = 0; // at once
        }
        if (byHand && raised.size > 0) sequencer.begin();
        wanted = remap(hand.y, shape.bottomY, shape.topY, shape.lowest, shape.highest);
        fingersUp = [...raised];
      } else if (timeMs - lastSeenMs < settings.dropoutGraceMs) {
        wanted = lowest ?? wanted; // lost for a moment: everything stays as it is
        fingersUp = [...raised];
      } else {
        raised = new Set();
        closedSince = null;
        open = false;
        if (sounding.size === 0) lowest = null;
        fingersUp = playing ? [...CHORD_FINGERS] : [];
      }

      const chord = sequencer.chord;
      if (!chord || fingersUp.length === 0) {
        sounding = new Map();
        lowest = null;
        caption = '';
        return [];
      }

      // ----- the shape: four notes, and the thumb's bass -------------------------
      // A new chord picks its lowest note afresh; the same chord holds on to it.
      lowest = lowestNote(chord, wanted, struckAt === null ? lowest : null, shape.stickiness);
      const notes = voiceChord(chord, lowest, open);
      caption = `${open ? 'Open' : 'Close'}, ${midiToNoteName(lowest, input.layout.key)} at the bottom`;
      const pitchOf = (name: FingerName) =>
        name === 'thumb' ? bassNote(chord, shape.bassFrom) : notes[CHORD_FINGERS.indexOf(name)];

      // ----- share out the voices -----------------------------------------------
      const before = sounding;
      sounding = new Map();
      const commands: VoiceCommand[] = [];
      const play = FINGER_NAMES.filter((name) => fingersUp.includes(name));
      const keep = new Set(play.map(pitchOf));
      const busy = new Set([...before].filter(([midi]) => keep.has(midi)).map(([, { voice }]) => voice));
      for (const finger of play) {
        const midi = pitchOf(finger);
        if (sounding.has(midi)) continue; // the thumb and a finger on one note
        const old = before.get(midi);
        const attack = struckAt !== null || !old;
        let level = old?.level ?? settings.level;
        if (struckAt !== null) level = settings.level; // on the beat: always the same; the other hand sets the loudness
        else if (!old && hand) level = levelFromSpeed(hand.fingers[finger].extensionRate, settings);
        const voice = old?.voice ?? (order.find((v) => !busy.has(v)) as number);
        busy.add(voice);
        order = [...order.filter((v) => v !== voice), voice];
        sounding.set(midi, { voice, level });
        commands.push({
          voice,
          attack,
          ...(attack && struckAt ? { startAt: struckAt } : {}),
          midi,
          frequency: midiToFrequency(midi),
          level,
          label: midiToNoteName(midi, input.layout.key),
          side,
          finger,
          column: -1, // no keyboard cell
          rank: -1,
          held: false,
          source: 'finger',
        });
      }
      return commands;
    },
  };
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Strum: on each beat the fingers' notes come one shortly after another.
//    [ ] A rhythm for the chords (on the off-beat, arpeggios) instead of one strike each.
//    [ ] The other hand picks colours: add a seventh or a ninth, suspend the third.
// =============================================================================
