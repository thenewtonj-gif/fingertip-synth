// =============================================================================
//  visuals/piano-strip.ts  -  MODULE 8 (VISUALS): THE PIANO KEYS
// =============================================================================
//  New in v0.7.
//
//  WHAT THIS MODULE DOES
//    Draws a piano keyboard in a strip under the camera picture and lights up
//    every note that is sounding right now, so you can see what you play in
//    the way a musician reads it.
//
//      finger notes   the finger's own colour (the same colours as the
//                     fingertips on screen); paler while only the sustain
//                     pedal holds them
//      theremin       orange, plus a small orange marker above the keys at
//                     its EXACT pitch, so you see it slide between keys
//      drones         pink, with a dot
//
//    Two sounds on one key share it in stripes. The C keys carry their names
//    (C3, C4 ...) so you always know which octave you are in.
//
//  TAKES   the frame's VoiceCommand list
//  GIVES   a picture in its own canvas (id "piano" in index.html)
//
//  The key positions are worked out by small functions (pianoKeys,
//  widenRange) that are checked in tests/piano-strip.test.ts.
// =============================================================================

import type { VoiceCommand } from '../types';
import { midiToNoteName, noteNameToMidi } from '../music/theory';
import type { KeyName } from '../music/theory';
import { FINGER_COLORS } from './overlay';

// -----------------------------------------------------------------------------
//  Settings  (values live in settings/settings.ts, "piano")
// -----------------------------------------------------------------------------

export type PianoSettings = {
  /** The leftmost key, e.g. 'C2'. */
  lowest: string;
  /** The rightmost key, e.g. 'C7'. A note outside the range widens it by whole octaves. */
  highest: string;
  /** Height of the strip on screen, in CSS pixels. */
  heightPx: number;
};

/** The colours for notes that do not come from a finger. */
export const PIANO_COLORS = {
  theremin: '#ff9f1c', // orange, as the theremin on screen
  drone: '#ff70a6', //    pink
};

// -----------------------------------------------------------------------------
//  Key geometry
// -----------------------------------------------------------------------------

/** One key of the drawn piano. Positions are in white-key widths from the left edge. */
export type PianoKey = { midi: number; isBlack: boolean; x: number; width: number };

/** Black keys within an octave (C = 0): C#, D#, F#, G#, A#. */
const BLACK = new Set([1, 3, 6, 8, 10]);

export function isBlackKey(midi: number): boolean {
  return BLACK.has(((midi % 12) + 12) % 12);
}

/** How wide a black key is, compared with a white key. */
const BLACK_WIDTH = 0.6;

/**
 * Every key from `low` to `high` (MIDI numbers, both included), white keys
 * first, then black keys (so black keys are drawn on top). Ends that fall on
 * a black key are moved outward to the next white key.
 */
export function pianoKeys(low: number, high: number): PianoKey[] {
  let first = Math.round(low);
  let last = Math.round(high);
  if (isBlackKey(first)) first -= 1;
  if (isBlackKey(last)) last += 1;
  const whites: PianoKey[] = [];
  const blacks: PianoKey[] = [];
  let whiteIndex = 0;
  for (let midi = first; midi <= last; midi++) {
    if (isBlackKey(midi)) {
      // A black key sits on the line between the white keys left and right of it.
      blacks.push({ midi, isBlack: true, x: whiteIndex - BLACK_WIDTH / 2, width: BLACK_WIDTH });
    } else {
      whites.push({ midi, isBlack: false, x: whiteIndex, width: 1 });
      whiteIndex += 1;
    }
  }
  return [...whites, ...blacks];
}

/** The number of white keys in a key list (the strip's width in white-key widths). */
export function whiteKeyCount(keys: PianoKey[]): number {
  return keys.filter((key) => !key.isBlack).length;
}

/**
 * Where an exact pitch (with decimals, e.g. a sliding theremin) lies along
 * the strip, in white-key widths: the middle of its key, moved part of the
 * way toward the next key's middle.
 */
export function pitchPosition(keys: PianoKey[], midi: number): number | null {
  const centre = (m: number) => {
    const key = keys.find((k) => k.midi === m);
    return key ? key.x + key.width / 2 : null;
  };
  const below = Math.floor(midi);
  const a = centre(below);
  const b = centre(below + 1);
  if (a === null) return null;
  if (b === null) return a;
  return a + (b - a) * (midi - below);
}

/**
 * Widen a range (MIDI numbers) by whole octaves until it holds every note.
 * The range never shrinks, so the keys do not jump about while you play.
 */
export function widenRange(range: [number, number], notes: number[]): [number, number] {
  let [low, high] = range;
  for (const note of notes) {
    while (note < low - 0.5) low -= 12;
    while (note > high + 0.5) high += 12;
  }
  return [Math.max(0, low), Math.min(127, high)];
}

/** The colour of a note on the piano. */
export function noteColour(voice: VoiceCommand): string {
  if (voice.source === 'theremin') return PIANO_COLORS.theremin;
  if (voice.source === 'drone') return PIANO_COLORS.drone;
  return FINGER_COLORS[voice.finger];
}

// -----------------------------------------------------------------------------
//  The strip
// -----------------------------------------------------------------------------

export class PianoStrip {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private settings: PianoSettings;
  private range: [number, number];
  private keys: PianoKey[];

  constructor(canvas: HTMLCanvasElement, settings: PianoSettings) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser cannot draw on a canvas.');
    this.ctx = ctx;
    this.settings = settings;
    this.range = [noteNameToMidi(settings.lowest), noteNameToMidi(settings.highest)];
    this.keys = pianoKeys(...this.range);
  }

  /** Match the canvas's pixel count to its size on the page. */
  resize(): void {
    const sharpness = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.canvas.clientWidth * sharpness);
    this.canvas.height = Math.round(this.canvas.clientHeight * sharpness);
  }

  /** Back to the range in the settings (after it was widened). */
  resetRange(): void {
    this.range = [noteNameToMidi(this.settings.lowest), noteNameToMidi(this.settings.highest)];
    this.keys = pianoKeys(...this.range);
  }

  /** Draw the keys, with this frame's notes lit. */
  draw(voices: VoiceCommand[], key: KeyName): void {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    if (W === 0 || H === 0) return;

    // Widen the range if a note falls outside it.
    const widened = widenRange(this.range, voices.map((v) => v.midi));
    if (widened[0] !== this.range[0] || widened[1] !== this.range[1]) {
      this.range = widened;
      this.keys = pianoKeys(...widened);
    }

    // Which colours light which key. A sliding theremin lights its nearest key.
    const lit = new Map<number, { colour: string; pale: boolean }[]>();
    for (const voice of voices) {
      const midi = Math.round(voice.midi);
      const list = lit.get(midi) ?? [];
      const colour = noteColour(voice);
      if (!list.some((entry) => entry.colour === colour)) list.push({ colour, pale: voice.held });
      lit.set(midi, list);
    }

    const markerSpace = H * 0.16; // a band above the keys for the theremin's exact-pitch marker
    const keyTop = markerSpace;
    const keyHeight = H - keyTop;
    const unit = W / whiteKeyCount(this.keys); // one white key's width in pixels
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0b0c0f';
    ctx.fillRect(0, 0, W, H);

    const fontSize = Math.max(9, Math.min(unit * 0.42, keyHeight * 0.2));
    for (const pianoKey of this.keys) {
      const x = pianoKey.x * unit;
      const w = pianoKey.width * unit;
      const h = pianoKey.isBlack ? keyHeight * 0.62 : keyHeight;
      const colours = lit.get(pianoKey.midi);

      // The key itself.
      ctx.fillStyle = pianoKey.isBlack ? '#1d1f24' : '#e9e9ec';
      ctx.fillRect(x + 1, keyTop, w - 2, h - 1);

      // Lit: one stripe per sound on this key.
      if (colours) {
        const stripe = (w - 2) / colours.length;
        colours.forEach((entry, i) => {
          ctx.globalAlpha = entry.pale ? 0.45 : 1;
          ctx.fillStyle = entry.colour;
          ctx.fillRect(x + 1 + i * stripe, keyTop, stripe, h - 1);
        });
        ctx.globalAlpha = 1;
        // Drones get a dot, so they can be told apart even in stripes.
        if (colours.some((entry) => entry.colour === PIANO_COLORS.drone)) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(x + w / 2, keyTop + h * 0.18, Math.max(2, w * 0.14), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Names: every lit key, and every C key (C4 = middle C).
      const isC = pianoKey.midi % 12 === 0;
      if (colours || (isC && !pianoKey.isBlack)) {
        const label = colours ? midiToNoteName(pianoKey.midi, key) : midiToNoteName(pianoKey.midi, 'C');
        ctx.font = `${colours ? 700 : 500} ${fontSize}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = colours ? (pianoKey.isBlack ? '#ffffff' : '#111111') : 'rgba(0, 0, 0, 0.55)';
        const labelY = keyTop + h - fontSize * 0.35;
        // A label wider than a black key would spill over; let it stand above the key instead.
        if (pianoKey.isBlack && colours) {
          ctx.fillStyle = colours[0].colour;
          ctx.textBaseline = 'bottom';
          ctx.fillText(label, x + w / 2, keyTop + h + fontSize * 1.15);
        } else {
          ctx.fillText(label, x + w / 2, labelY);
        }
      }
    }

    // The theremin's exact pitch: a small downward triangle above the keys.
    for (const voice of voices) {
      if (voice.source !== 'theremin') continue;
      const position = pitchPosition(this.keys, voice.midi);
      if (position === null) continue;
      const px = position * unit;
      const size = Math.max(4, markerSpace * 0.8);
      ctx.fillStyle = PIANO_COLORS.theremin;
      ctx.beginPath();
      ctx.moveTo(px - size * 0.6, keyTop - size);
      ctx.lineTo(px + size * 0.6, keyTop - size);
      ctx.lineTo(px, keyTop - 1);
      ctx.closePath();
      ctx.fill();
    }
  }

  /** An empty strip (nothing sounding). */
  clear(key: KeyName): void {
    this.draw([], key);
  }
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Show the scale: dim the keys that are not in the current key.
//    [ ] Click a key to hear it (handy for checking a sound).
//    [ ] A short "piano roll" history above the keys: the last few seconds
//        of notes as bars scrolling up.
// =============================================================================
