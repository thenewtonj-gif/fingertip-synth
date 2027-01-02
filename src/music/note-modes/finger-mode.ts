// =============================================================================
//  music/note-modes/finger-mode.ts  -  MODULE 6 (MUSIC): FINGER = NOTE MODE
// =============================================================================
//  WHAT THIS MODE DOES
//    The PALM picks a chord, and each FINGER plays one note of that chord.
//
//      palm position   which chord zone the hand is in (C, Dm, Em, F, G, Am ...)
//      index finger    the chord's root          (C in a C chord)
//      middle finger   its third                 (E)
//      ring finger     its fifth                 (G)
//      pinky           the root an octave up     (C)
//      thumb           the root an octave down   (only if the thumb may play)
//                      OR, with the "Thumb: Melody" choice, a melody note
//                      picked by which way the thumb points (v0.3, see
//                      music/thumb-melody.ts)
//    (Which finger plays which chord tone is a setting: "fingerTones" in
//    settings/settings.ts. The pinky could play the seventh instead.)
//
//  WHY THIS INSTEAD OF A KEYBOARD
//    The first recording showed two problems with the keyboard grid:
//      - REACH: one hand could only cover part of a wide keyboard.
//      - OVERLAP: neighbouring fingertips are closer together than a cell is
//        wide, so two fingers often landed on the same note.
//    Here the fingertips' positions do not matter at all. Only WHICH fingers
//    are raised matters, plus where the palm is. The palm only needs to move
//    between a handful of big zones, and fingers can never collide.
//
//  THE RULES, IN ORDER
//    1. ZONE      The palm's position picks a cell of the chord layout. Zones
//                 are sticky, so a palm resting on a border does not flicker.
//    2. RAISED?   Same as free mode: extension above `raiseOn` starts a note,
//                 below `raiseOff` stops it. The thumb has stricter thresholds.
//    3. NEW NOTE  Raising a finger strikes its chord tone. How fast it opened
//                 sets how loud it is.
//    4. NEW ZONE  Moving the palm into another zone while fingers are raised
//                 changes the chord: the raised fingers re-strike their notes
//                 in the new chord ('retrigger') or slide to them ('glide').
//    5. SHARP / FLAT  As in free mode: one half step up or down while on.
//    5b. THUMB MELODY  With thumbJob 'melody' the thumb ignores rules 2-4:
//                 sticking it out plays a melody note, its angle picks
//                 which scale note, and a new angle plays a new note.
//    6. SUSTAIN   As in free mode: a note keeps ringing after its finger
//                 comes down while the sustain control is on. (Whether the
//                 pedal is ALLOWED on is decided before this, by the sustain
//                 gate in music/sustain-gate.ts.)
//
//  ONE VOICE PER FINGER
//    Same numbering as free mode: left thumb..pinky = voices 0..4,
//    right thumb..pinky = voices 5..9.
// =============================================================================

import type { BySide, FingerName, Side, VoiceCommand } from '../../types';
import { FINGER_NAMES, SIDES, isOn } from '../../types';
import type { CellPosition } from '../layout';
import { chordToneSteps, midiToFrequency, midiToNoteName } from '../theory';
import type { NoteMode, NoteModeInput } from './note-mode';
import { isFingerRaised, levelFromSpeed } from './note-mode';
import { isThumbOut, melodySlot } from '../thumb-melody';

/** What the mode remembers about one finger between frames. */
type FingerState = {
  raised: boolean; //   is the finger up right now?
  sounding: boolean; // is this finger's voice on?
  held: boolean; //     on only because of the sustain pedal?
  zone: CellPosition | null; // the chord zone its note came from
  midi: number; //      the pitch of this finger's note
  level: number; //     how loud the note was struck (0..1)
  slot: number | null; // thumb melody only: which melody note (0 = lowest)
};

function newFingerState(): FingerState {
  return { raised: false, sounding: false, held: false, zone: null, midi: 60, level: 0, slot: null };
}

function newHandState(): Record<FingerName, FingerState> {
  return {
    thumb: newFingerState(),
    index: newFingerState(),
    middle: newFingerState(),
    ring: newFingerState(),
    pinky: newFingerState(),
  };
}

/** Are two zones the same cell? */
function sameZone(a: CellPosition | null, b: CellPosition | null): boolean {
  return a !== null && b !== null && a.column === b.column && a.rank === b.rank;
}

export function createFingerMode(): NoteMode {
  // ----- memory ---------------------------------------------------------------
  let fingers: Record<Side, Record<FingerName, FingerState>> = { left: newHandState(), right: newHandState() };
  /** The chord zone each palm is in (null = hand not seen yet). */
  let zones: Record<Side, CellPosition | null> = { left: null, right: null };
  /** When each hand was last seen (ms), for the dropout grace period. */
  let lastSeenMs: Record<Side, number> = { left: -Infinity, right: -Infinity };

  return {
    id: 'finger',
    ready: true,

    reset() {
      fingers = { left: newHandState(), right: newHandState() };
      zones = { left: null, right: null };
      lastSeenMs = { left: -Infinity, right: -Infinity };
    },

    zones() {
      const result: BySide<CellPosition> = {};
      for (const side of SIDES) {
        const zone = zones[side];
        if (zone) result[side] = zone;
      }
      return result;
    },

    update(input: NoteModeInput): VoiceCommand[] {
      const { features, controls, layout, timeMs, settings } = input;
      const commands: VoiceCommand[] = [];

      const sustain = isOn(controls.sustain);
      const accidental = (isOn(controls.sharp) ? 1 : 0) - (isOn(controls.flat) ? 1 : 0);

      for (const side of SIDES) {
        const hand = input.playingSides.includes(side) ? features[side] : undefined;

        // Dropout grace: if the tracker lost this hand only for a moment,
        // leave its notes exactly as they are.
        if (hand) lastSeenMs[side] = timeMs;
        const lostForAMoment = !hand && timeMs - lastSeenMs[side] < settings.dropoutGraceMs;

        // ----- RULE 1: which chord zone is the palm in? ------------------------
        let zoneChanged = false;
        if (hand) {
          const cell = layout.cellAt(hand.x, hand.y, zones[side]);
          const zone = { column: cell.column, rank: cell.rank };
          zoneChanged = zones[side] !== null && !sameZone(zones[side], zone);
          zones[side] = zone;
        } else if (!lostForAMoment) {
          zones[side] = null; // the hand has really gone
        }
        const zone = zones[side];
        const zoneCell = zone ? layout.cells[zone.rank][zone.column] : undefined;

        FINGER_NAMES.forEach((fingerName, fingerIndex) => {
          const state = fingers[side][fingerName];
          let attack = false;

          if (!lostForAMoment) {
            const finger = hand && input.fingers.includes(fingerName) ? hand.fingers[fingerName] : undefined;

            // Does this finger play the thumb melody (rule 5b) instead of a chord tone?
            const isMelody = fingerName === 'thumb' && settings.thumbJob === 'melody';
            const melody = settings.thumbMelody;

            // ----- RULE 2: is the finger raised? ---------------------------------
            const wasRaised = state.raised;
            state.raised =
              finger !== undefined &&
              (isMelody ? isThumbOut(finger.extension, wasRaised, melody) : isFingerRaised(fingerName, finger.extension, wasRaised, settings));

            if (state.raised && finger && hand && zoneCell && zone) {
              let midi: number;
              let melodyMoved = false;
              if (isMelody) {
                // ----- RULE 5b: the thumb's angle picks a melody note -------------
                const slot = melodySlot(hand.thumbAngle, wasRaised ? state.slot : null, melody);
                melodyMoved = wasRaised && state.slot !== null && slot !== state.slot;
                state.slot = slot;
                // The row of the chord zone, in scale steps (0 for the bottom row).
                const rowSteps = melody.followRow ? zoneCell.step - zoneCell.column : 0;
                midi = layout.noteAtStep(melody.lowestStep + rowSteps + slot) + accidental;
              } else {
                // The chord tone this finger plays, in the chord of this zone.
                const steps = chordToneSteps(settings.fingerTones[fingerName], layout.settings.forceScale ?? layout.scale);
                midi = layout.noteAtStep(zoneCell.step + steps) + accidental;
              }

              if (melodyMoved) {
                // A new melody note: struck afresh, as loud as the last one.
                attack = input.onMove === 'retrigger';
              } else if (!wasRaised || !state.sounding) {
                // ----- RULE 3: a new note -----------------------------------------
                state.level = levelFromSpeed(finger.extensionRate, settings);
                attack = true;
              } else if (!isMelody && (zoneChanged || midi !== state.midi) && input.onMove === 'retrigger') {
                // ----- RULE 4: the chord changed under a raised finger -----------
                attack = true; // (with 'glide' the pitch just slides instead)
              }
              state.sounding = true;
              state.held = false;
              state.midi = midi;
              state.zone = zone;
            } else if (state.sounding) {
              if (isMelody) state.slot = null; // next time the thumb comes out, no stickiness
              // ----- RULE 6: finger is down; does the pedal keep the note? ------
              if (sustain) {
                state.held = true;
              } else {
                state.sounding = false;
                state.held = false;
              }
            }
          }

          if (state.sounding && state.zone) {
            commands.push({
              voice: (side === 'left' ? 0 : 5) + fingerIndex,
              attack,
              midi: state.midi,
              frequency: midiToFrequency(state.midi),
              level: state.level,
              label: midiToNoteName(state.midi, layout.key),
              side,
              finger: fingerName,
              column: state.zone.column,
              rank: state.zone.rank,
              held: state.held,
              source: fingerName === 'thumb' && settings.thumbJob === 'melody' ? 'thumb' : 'finger',
            });
          }
        });
      }

      return commands;
    },
  };
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Spread the fingers to add the seventh (or another colour note).
//    [ ] Hand tilt picks the inversion (which chord tone is at the bottom).
//    [ ] Strum: raising all fingers at once plays them one after another.
//    [ ] Arpeggiator: hold fingers up and the notes repeat in a rhythm.
//    [x] A chord progression shaped by the hand (built in i1.09, sequence-mode.ts).
// =============================================================================
