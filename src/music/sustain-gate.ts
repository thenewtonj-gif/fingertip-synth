// =============================================================================
//  music/sustain-gate.ts  -  MODULE 6 (MUSIC): THE SUSTAIN GATE
// =============================================================================
//  WHAT THIS FILE DOES
//    Decides whether the sustain pedal is ALLOWED to go down.
//
//    The mapping module turns a fist into "sustain on". This gate sits between
//    the mapping and the note mode and only lets that through when, at the
//    moment the fist closes, a proper chord is sounding that was played on
//    purpose. Otherwise the pedal stays up until the fist opens and closes again.
//
//  WHY "ON PURPOSE" AND NOT JUST "A CHORD"
//    In the first recording a resting hand played F-A-C for about 25
//    seconds by accident. F-A-C is a perfectly good F major chord, so checking
//    for a chord alone is not enough. "On purpose" here means:
//      - each note was struck no longer ago than `struckWithinMs`
//        (a chord that has been droning on for 25 seconds does not count), and
//      - each note has been held at least `minHeldMs`
//        (a flicker of a finger does not count).
//
//  THE RULE, IN ORDER (checked once, on the frame the pedal goes down)
//    1. Take the notes sounding right now (not ones only held by the pedal).
//    2. Keep those struck between `minHeldMs` and `struckWithinMs` ago.
//    3. 'anything': always allowed (the v0.1 behaviour).
//       'notes':    allowed with at least `minNotes` different notes.
//       'chord':    allowed with at least `minNotes` different notes that
//                   together form a chord theory.ts can name (C, Am, G7 ...).
//    4. If allowed, the pedal stays down until the fist opens. If not, it
//       stays up until the fist opens and closes again.
//
//  TAKES   "is the pedal gesture on?" and, after each frame, the notes that sounded
//  GIVES   "is the sustain pedal down?", plus a short verdict for the screen
// =============================================================================

import type { VoiceCommand } from '../types';
import type { KeyName } from './theory';
import { nameChord } from './theory';

// -----------------------------------------------------------------------------
//  Settings this module understands  (values live in settings/settings.ts)
// -----------------------------------------------------------------------------

export type SustainGateSettings = {
  /** What must be sounding when the fist closes: 'anything', 'notes' or 'chord'. */
  needs: 'anything' | 'notes' | 'chord';
  /** At least this many DIFFERENT notes (octaves count as the same note). */
  minNotes: number;
  /** Each note must have been held at least this long (ms) when the fist closes. */
  minHeldMs: number;
  /** ...and struck no longer ago than this (ms). Stops a forgotten resting chord from counting. */
  struckWithinMs: number;
};

/** What the gate says about the pedal, for the status line. */
export type GateVerdict = {
  /** Is the sustain pedal down now? */
  sustain: boolean;
  /** Short text: '' while the pedal is up, otherwise e.g. "held F" or "ignored: no chord". */
  message: string;
};

// -----------------------------------------------------------------------------
//  SustainGate
// -----------------------------------------------------------------------------

export class SustainGate {
  private settings: SustainGateSettings;

  /** The notes that sounded on the previous frame. */
  private lastVoices: VoiceCommand[] = [];
  /** When each voice's current note was struck (voice number -> ms). */
  private struckAt = new Map<number, number>();
  /** Was the pedal gesture on in the previous frame? */
  private gestureWasOn = false;
  /** Did the gate let the current press through? */
  private engaged = false;
  /** The verdict text for the current press. */
  private message = '';

  constructor(settings: SustainGateSettings) {
    this.settings = settings;
  }

  /** Forget everything (all notes off, pedal up). */
  reset(): void {
    this.lastVoices = [];
    this.struckAt.clear();
    this.gestureWasOn = false;
    this.engaged = false;
    this.message = '';
  }

  /**
   * Call once per frame, BEFORE the note mode.
   * @param gestureOn  true while the pedal gesture (a fist) is made
   * @param timeMs     frame time in milliseconds
   * @param key        the current key, only used to spell the chord's name
   */
  update(gestureOn: boolean, timeMs: number, key: KeyName = 'C'): GateVerdict {
    if (gestureOn && !this.gestureWasOn) {
      // The fist has JUST closed: decide once, for the whole press.
      const decision = this.judge(timeMs, key);
      this.engaged = decision.allowed;
      this.message = decision.message;
    } else if (!gestureOn) {
      this.engaged = false;
      this.message = '';
    }
    this.gestureWasOn = gestureOn;
    return { sustain: this.engaged, message: this.message };
  }

  /**
   * Call once per frame, AFTER the note mode, with the notes it produced.
   * The gate remembers when each note was struck.
   */
  noteVoices(voices: VoiceCommand[], timeMs: number): void {
    const present = new Set<number>();
    for (const voice of voices) {
      present.add(voice.voice);
      if (voice.attack || !this.struckAt.has(voice.voice)) this.struckAt.set(voice.voice, timeMs);
    }
    // A voice that went silent forgets its strike time.
    for (const voice of [...this.struckAt.keys()]) {
      if (!present.has(voice)) this.struckAt.delete(voice);
    }
    this.lastVoices = voices;
  }

  /** May the pedal go down now? */
  private judge(timeMs: number, key: KeyName): { allowed: boolean; message: string } {
    const s = this.settings;
    if (s.needs === 'anything') return { allowed: true, message: 'down' };

    // Rule 1 and 2: notes that are sounding now and were struck on purpose.
    const deliberate = this.lastVoices.filter((voice) => {
      if (voice.held) return false;
      const struck = this.struckAt.get(voice.voice);
      if (struck === undefined) return false;
      const age = timeMs - struck;
      return age >= s.minHeldMs && age <= s.struckWithinMs;
    });

    const midis = deliberate.map((voice) => voice.midi);
    const differentNotes = new Set(midis.map((m) => ((Math.round(m) % 12) + 12) % 12)).size;

    // Rule 3.
    if (differentNotes < s.minNotes) {
      const stale = this.lastVoices.some((v) => !v.held && timeMs - (this.struckAt.get(v.voice) ?? timeMs) > s.struckWithinMs);
      const why = stale ? 'notes are too old, strike again' : `needs ${s.minNotes} notes`;
      return { allowed: false, message: `ignored: ${why}` };
    }
    if (s.needs === 'chord') {
      const chord = nameChord(midis, key);
      if (!chord) return { allowed: false, message: 'ignored: no chord' };
      return { allowed: true, message: `held ${chord.name}` };
    }
    return { allowed: true, message: `held ${differentNotes} notes` };
  }
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Only allow chords of the current key.
//    [ ] Re-check while the fist stays closed (let a chord struck AFTER the
//        fist closes engage the pedal too).
//    [ ] A "sostenuto" pedal: hold only the notes sounding when it went down.
// =============================================================================
