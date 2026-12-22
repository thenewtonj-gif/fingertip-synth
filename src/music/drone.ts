// =============================================================================
//  music/drone.ts  -  MODULE 6 (MUSIC): DRONE NOTES
// =============================================================================
//  New in v0.7.
//
//  WHAT A DRONE IS
//    A note that keeps sounding underneath everything else, like the low hum
//    of bagpipes or a sitar's drone strings. Here you "catch" the note the
//    theremin is singing and it carries on by itself, so the theremin hand is
//    free to sing a melody over it.
//
//  HOW TO USE IT
//    Sing a note with the theremin, then press the "Add drone" button (or the
//    D key). The note keeps sounding until you press "Clear drones" (or X),
//    or the stop-all-notes key (Esc).
//      - Press again on another note to stack drones (a fifth makes a nice
//        open drone: C then G). Up to 4; a fifth press replaces the oldest.
//      - The same note twice is only kept once.
//      - In Dual theremin, a press catches BOTH theremins if both are singing.
//      - If the theremin is silent, the last note it sang is used.
//
//  IN TUNE
//    The theremin slides between notes, so the pitch at the moment of the
//    press is usually a little off a real note. A drone should sit still and
//    in tune, so by default it snaps to the nearest note of the scale
//    ("snap" setting: 'scale', 'semitone' = nearest half step, or 'off' =
//    exactly as sung).
//
//  SOUND
//    Drones use the theremin's sound (the "Theremin sound" menu), a little
//    quieter ("level"), with a slow fade in. They have their own voices
//    (DRONE_VOICE in types.ts), so they never steal a finger's or the
//    theremin's voice.
// =============================================================================

import type { KeyName, ScaleName } from './theory';
import { midiToFrequency, midiToNoteName } from './theory';
import { nearestScaleNote } from './theremin';
import type { VoiceCommand } from '../types';
import { DRONE_VOICE, DRONE_VOICE_COUNT } from '../types';

export type DroneSettings = {
  /** How a caught pitch is tuned: 'scale' = nearest scale note, 'semitone' = nearest half step, 'off' = as sung. */
  snap: 'scale' | 'semitone' | 'off';
  /** Loudness of a drone note, 0..1. */
  level: number;
  /** Vibrato depth of a drone note, 0..1 (0 = perfectly still). */
  vibrato: number;
  /** Tone brightness of a drone note, 0..1 (darker drones sit better under a melody). */
  brightness: number;
};

/** One held drone note. */
export type DroneNote = { midi: number; label: string };

/** Tune a caught pitch according to the snap setting. */
export function tuneDrone(midi: number, key: KeyName, scale: ScaleName, snap: DroneSettings['snap']): number {
  if (snap === 'scale') return nearestScaleNote(midi, key, scale);
  if (snap === 'semitone') return Math.round(midi);
  return midi;
}

export class Drones {
  /** The drone notes, oldest first. Their order is also their voice order. */
  private notes: (DroneNote & { voice: number; fresh: boolean })[] = [];

  /** The notes now held, oldest first. */
  list(): DroneNote[] {
    return this.notes.map(({ midi, label }) => ({ midi, label }));
  }

  get count(): number {
    return this.notes.length;
  }

  /**
   * Catch one or more pitches as drones. Returns the notes that were added
   * (a note already held is not added again).
   */
  add(pitches: number[], key: KeyName, scale: ScaleName, settings: DroneSettings): DroneNote[] {
    const added: DroneNote[] = [];
    for (const pitch of pitches) {
      const midi = tuneDrone(pitch, key, scale, settings.snap);
      if (this.notes.some((n) => Math.abs(n.midi - midi) < 0.01)) continue;
      // Full? The oldest drone makes room, and its voice is reused.
      let voice = this.freeVoice();
      if (voice === null) {
        voice = this.notes[0].voice;
        this.notes.shift();
      }
      const note = { midi, label: midiToNoteName(Math.round(midi), key), voice, fresh: true };
      this.notes.push(note);
      added.push({ midi: note.midi, label: note.label });
    }
    return added;
  }

  /** Stop every drone. */
  clear(): void {
    this.notes = [];
  }

  /** This frame's drone notes, for the synth. Call once per frame. */
  commands(settings: DroneSettings): VoiceCommand[] {
    return this.notes.map((note) => {
      const command: VoiceCommand = {
        voice: note.voice,
        attack: note.fresh, // a new drone starts its note once, then just holds
        midi: note.midi,
        frequency: midiToFrequency(note.midi),
        level: 1,
        loudness: settings.level,
        vibrato: settings.vibrato,
        tone: { brightness: settings.brightness, wah: 0, colour: 0 }, // colour 0: soft and round (v0.8)
        label: note.label,
        side: 'left', //   not a hand's note: the side and finger are only placeholders
        finger: 'index',
        column: -1,
        rank: -1,
        held: false,
        source: 'drone',
      };
      note.fresh = false;
      return command;
    });
  }

  /** The lowest drone voice number not in use, or null if all are taken. */
  private freeVoice(): number | null {
    for (let voice = DRONE_VOICE; voice < DRONE_VOICE + DRONE_VOICE_COUNT; voice++) {
      if (!this.notes.some((n) => n.voice === voice)) return voice;
    }
    return null;
  }
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] A gesture to catch a drone without touching the computer (for
//        example a quick pinky pinch on the theremin hand).
//    [ ] Drones that follow key changes (move with the K key).
//    [ ] Remove one drone at a time (the newest first).
//    [ ] Drone from a chord: catch every note the chord hand is holding.
// =============================================================================
