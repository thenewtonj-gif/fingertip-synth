// =============================================================================
//  views/musician.ts  -  THE MUSICIAN VIEW: "STAGE INSTRUMENT"
// =============================================================================
//  WHAT IT SHOWS
//    Left of the picture the chord you are playing, readable from a step back.
//    Right of it the key, the beat and the loop layers. Below it the piano
//    keys, and one row with the controls a player reaches for.
//    Tests, patient details and technical numbers stay out of the way.
// =============================================================================

import type { KeyName } from '../music/theory';
import { keyToPitchClass, midiToNoteName, nameChord, namesInKey, otherSpelling } from '../music/theory';
import type { BandView } from '../synth/band';
import type { VoiceCommand } from '../types';
import { MELODY_VOICE, SECOND_MELODY_VOICE } from '../types';
import type { Moment, ScreenView } from './view';

export type NowPlaying = {
  /** "Am", or the only note, or '' when nothing with a name sounds. */
  chord: string;
  /** The notes of the hand that plays, from low to high: "A3 C4 E4". */
  notes: string;
  /** What a theremin sings. */
  melody: string;
};

/** Put the sounding notes into words. */
export function nowPlaying(voices: readonly VoiceCommand[], key: KeyName): NowPlaying {
  const fingers = voices.filter((v) => (v.source ?? 'finger') === 'finger').sort((a, b) => a.midi - b.midi);
  const names = [...new Set(fingers.map((v) => midiToNoteName(Math.round(v.midi), key)))];
  const chord = nameChord(fingers.map((v) => v.midi), key)?.name ?? (names.length === 1 ? names[0].replace(/-?\d+$/, '') : '');
  const singing = voices.filter((v) => v.source === 'thumb' || v.voice === MELODY_VOICE || v.voice === SECOND_MELODY_VOICE);
  return { chord, notes: names.join(' '), melody: singing.map((v) => v.label).join('  ') };
}

const byId = (id: string) => document.getElementById(id) as HTMLElement;

function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

export class MusicianView implements ScreenView {
  readonly id = 'musician';
  readonly name = 'Musician';
  private chord = byId('now-chord');
  private notes = byId('now-notes');
  private melody = byId('now-melody');
  private key = byId('now-key');
  private scale = byId('now-scale');
  private other = byId('now-other');
  private layers = byId('loop-layers');

  visuals() {
    return { showNumbers: false, showPiano: true };
  }

  onFrame({ frame, key, scale, band, sequenceChord }: Moment): void {
    const now = nowPlaying(frame.voices, key);
    if (sequenceChord && now.notes) now.chord = sequenceChord; // its name is known, even with one finger up (i1.09)
    // The last chord stays, dimmed, so that you can still read what you just played.
    const sounding = now.notes !== '';
    this.chord.classList.toggle('resting', !sounding);
    if (sounding) {
      setText(this.chord, now.chord || '\u2026');
      // An "m" is wide: count it as 1.6 letters, or "Em" would run into the picture.
      const letters = [...now.chord].reduce((sum, letter) => sum + (letter === 'm' ? 1.6 : 1), 0);
      this.chord.style.setProperty('--letters', String(Math.max(2, letters)));
    }
    setText(this.notes, now.notes);
    setText(this.melody, now.melody ? `Melody ${now.melody}` : '');
    // The key as it is written with this scale ("Db minor" is C# minor), and its other name.
    const keyName = namesInKey(key, scale)[keyToPitchClass(key)];
    const otherKey = otherSpelling(keyName);
    setText(this.key, keyName);
    setText(this.scale, scale);
    // The other name of what sounds, or of the key: "C#m is also Dbm".
    const otherChord = now.chord.includes('(') ? null : otherSpelling(now.chord);
    setText(this.other, otherChord ? `${now.chord} is also ${otherChord}` : otherKey ? `${keyName} is also ${otherKey}` : '');
    if (band) this.showLayers(band);
  }

  /** One block per loop layer; the newest one blinks while it is being recorded. */
  private showLayers(band: BandView): void {
    const taking = band.phase === 'waiting' || band.phase === 'recording';
    this.layers.hidden = band.layers === 0 && !taking;
    if (this.layers.hidden) return;
    if (this.layers.childElementCount !== band.maxLayers) {
      this.layers.replaceChildren(...Array.from({ length: band.maxLayers }, () => document.createElement('i')));
    }
    [...this.layers.children].forEach((block, i) => {
      block.className = i < band.layers ? (band.phase === 'stopped' ? 'kept' : 'on') : i === band.layers && taking ? 'taking' : '';
    });
    this.layers.setAttribute('aria-label', `${band.layers} loop layers`);
  }
}
