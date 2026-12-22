// =============================================================================
//  music/note-modes/free-mode.ts  -  MODULE 6 (MUSIC), PART C: FREE MODE
// =============================================================================
//  WHAT THIS MODE DOES
//    Each raised finger is its own note, at the cell of the on-screen keyboard
//    its fingertip is over. Curl the finger and its note stops. Spread fingers
//    for wide chords, bunch them for clusters.
//
//  THE RULES, IN ORDER
//    1. RAISED?   A finger counts as raised when its extension passes
//                 `raiseOn`, and stays raised until it drops below `raiseOff`.
//                 (The thumb, if it may play at all, has stricter thresholds.)
//    2. WHERE?    The keyboard layout says which cell the fingertip is over.
//                 Left/right always follows the fingertip. The row follows
//                 the PALM when the layout says `rankBy: 'palm'` (the default),
//                 otherwise the fingertip. Cells are slightly sticky so notes
//                 do not flicker at borders.
//    3. NEW NOTE  When a finger goes from down to up, a note starts. How fast
//                 the finger opened sets how loud it is.
//    4. MOVING    When a raised finger slides to another cell, the note either
//                 restarts at the new pitch ('retrigger', like running a finger
//                 over harp strings) or slides there ('glide').
//    5. SHARP / FLAT  While the sharp or flat control is on, raised fingers
//                 sound one half step higher or lower.
//    6. SUSTAIN   While the sustain control is on, a note keeps ringing after
//                 its finger comes down, until the pedal is released or the
//                 same finger plays a new note.
//    7. ONE NOTE PER KEY  Two fingers over the same note play it once, like two
//                 fingers resting on one piano key. The second finger waits
//                 silently and takes over if the first one leaves.
//
//  ONE VOICE PER FINGER
//    Voice numbers are fixed: left thumb..pinky = 0..4, right thumb..pinky = 5..9.
//    That is simple and predictable. The cost: a finger can only ring ONE
//    sustained note at a time (a piano could ring many). See the space for
//    later modules at the bottom.
//
//  THE ORDER FINGERS ARE LOOKED AT
//    Left hand first, then right; thumb to pinky. When two fingers arrive over
//    the same note on the same frame, the one looked at first gets it.
// =============================================================================

import type { FingerName, Side, VoiceCommand } from '../../types';
import { FINGER_NAMES, SIDES, isOn } from '../../types';
import type { CellPosition } from '../layout';
import { midiToFrequency, midiToNoteName } from '../theory';
import type { NoteMode, NoteModeInput } from './note-mode';
import { isFingerRaised, levelFromSpeed } from './note-mode';

/** What the mode remembers about one finger between frames. */
type FingerState = {
  raised: boolean; //             is the finger up right now?
  sounding: boolean; //           is this finger's voice on?
  held: boolean; //               on only because of the sustain pedal?
  waiting: boolean; //            up, but silent because another finger already plays this note?
  cell: CellPosition | null; //   which keyboard cell the finger is over (or its held note came from)
  midi: number; //                the pitch of this finger's note
  level: number; //               how loud the note was struck (0..1)
};

function newFingerState(): FingerState {
  return { raised: false, sounding: false, held: false, waiting: false, cell: null, midi: 60, level: 0 };
}

/** Switch a finger's note off. */
function stopNote(state: FingerState): void {
  state.sounding = false;
  state.held = false;
  state.cell = null;
}

/** One fresh FingerState for each of the five fingers. */
function newHandState(): Record<FingerName, FingerState> {
  return {
    thumb: newFingerState(),
    index: newFingerState(),
    middle: newFingerState(),
    ring: newFingerState(),
    pinky: newFingerState(),
  };
}

export function createFreeMode(): NoteMode {
  // ----- memory ---------------------------------------------------------------
  let fingers: Record<Side, Record<FingerName, FingerState>> = { left: newHandState(), right: newHandState() };
  /** When each hand was last seen (ms), for the dropout grace period. */
  let lastSeenMs: Record<Side, number> = { left: -Infinity, right: -Infinity };

  /** All OTHER fingers (of both hands) whose note is `midi` at this moment. */
  function othersPlaying(midi: number, self: FingerState): FingerState[] {
    const found: FingerState[] = [];
    for (const side of SIDES) {
      for (const name of FINGER_NAMES) {
        const other = fingers[side][name];
        if (other !== self && other.sounding && other.midi === midi) found.push(other);
      }
    }
    return found;
  }

  return {
    id: 'free',
    ready: true,

    reset() {
      fingers = { left: newHandState(), right: newHandState() };
      lastSeenMs = { left: -Infinity, right: -Infinity };
    },

    update(input: NoteModeInput): VoiceCommand[] {
      const { features, controls, layout, timeMs, settings } = input;
      const commands: VoiceCommand[] = [];

      // Read the pedal-like controls once.
      const sustain = isOn(controls.sustain);
      // +1 for sharp, -1 for flat, 0 for neither (or for both at once).
      const accidental = (isOn(controls.sharp) ? 1 : 0) - (isOn(controls.flat) ? 1 : 0);

      for (const side of SIDES) {
        // Only hands that are allowed to play are looked at. (In performance
        // mode the control hand is ignored here, however its fingers move.)
        const hand = input.playingSides.includes(side) ? features[side] : undefined;

        // Dropout grace: if the tracker has lost this hand only for a moment,
        // leave its notes exactly as they are.
        if (hand) lastSeenMs[side] = timeMs;
        const lostForAMoment = !hand && timeMs - lastSeenMs[side] < settings.dropoutGraceMs;

        FINGER_NAMES.forEach((fingerName, fingerIndex) => {
          const state = fingers[side][fingerName];
          let attack = false; // becomes true if a NEW note starts on this frame

          if (!lostForAMoment) {
            // The finger's measurements, if this finger is in view and allowed to play.
            const finger = hand && input.fingers.includes(fingerName) ? hand.fingers[fingerName] : undefined;

            // ----- RULE 1: is the finger raised? ----------------------------
            const wasRaised = state.raised;
            state.raised = finger !== undefined && isFingerRaised(fingerName, finger.extension, wasRaised, settings);

            if (state.raised && finger && hand) {
              // ----- RULE 2: which cell is the fingertip over? ---------------
              // Left/right from the fingertip; the row from the palm or the
              // fingertip, as the layout says. (Stickiness only applies while
              // the finger stays up.)
              const rowY = layout.settings.rankBy === 'palm' ? hand.y : finger.y;
              const cell = layout.cellAt(finger.x, rowY, wasRaised ? state.cell : null);
              const changedCell = !state.cell || cell.column !== state.cell.column || cell.rank !== state.cell.rank;

              // ----- RULE 5: sharp / flat ------------------------------------
              const midi = cell.midi + accidental;

              // How hard was the finger raised? Measured at the moment it comes
              // up, and remembered for as long as it stays up.
              if (!wasRaised) state.level = levelFromSpeed(finger.extensionRate, settings);

              // ----- RULE 7: one note per key --------------------------------
              const others = othersPlaying(midi, state);
              const anotherFingerIsOnIt = others.some((other) => !other.held);

              if (anotherFingerIsOnIt) {
                // Stay silent and wait. (If this finger was playing something
                // else a moment ago, that note ends here.)
                state.sounding = false;
                state.waiting = true;
              } else {
                // The note is free. If only the pedal was keeping it alive
                // (from another finger), this new strike replaces that one.
                others.forEach(stopNote);

                if (!wasRaised || state.waiting) {
                  // ----- RULE 3: a new note starts -------------------------
                  attack = true;
                } else if (changedCell && input.onMove === 'retrigger') {
                  // ----- RULE 4: slid to another cell ----------------------
                  attack = true; // (with 'glide' the pitch just slides instead)
                }
                state.sounding = true;
                state.waiting = false;
              }

              state.cell = { column: cell.column, rank: cell.rank };
              state.midi = midi;
              state.held = false;
            } else {
              state.waiting = false;
              if (state.sounding) {
                // ----- RULE 6: finger is down; does the pedal keep the note? -
                if (sustain) state.held = true;
                else stopNote(state);
              }
            }
          }

          // Put this finger's note on the list if it is sounding.
          if (state.sounding && state.cell) {
            commands.push({
              voice: (side === 'left' ? 0 : 5) + fingerIndex,
              attack,
              midi: state.midi,
              frequency: midiToFrequency(state.midi),
              level: state.level,
              label: midiToNoteName(state.midi, layout.key),
              side,
              finger: fingerName,
              column: state.cell.column,
              rank: state.cell.rank,
              held: state.held,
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
//    [ ] Voice pool: let the sustain pedal keep MANY notes per finger ringing,
//        by handing out voices from a shared pool instead of one per finger.
//    [ ] Other triggers: play by pinching, by tapping toward the camera (z),
//        or by crossing a line, instead of by raising a finger.
//    [ ] Per-finger pitch bend from wiggling inside a cell (finger vibrato).
//    [ ] Aftertouch: let a raised finger's height or speed keep shaping its
//        note after it has started.
//    [ ] Strum mode: notes sound when a finger CROSSES into a cell.
// =============================================================================
