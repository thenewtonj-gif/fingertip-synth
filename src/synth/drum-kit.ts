// =============================================================================
//  synth/drum-kit.ts  -  THE DRUM SOUNDS (v0.10)
// =============================================================================
//  Every drum is calculated here once, at the start, as a short list of
//  numbers (a "sample"), and then played back whenever it is hit. No sound
//  files are needed.
//
//  THE TWO INGREDIENTS OF A DRUM
//    a tone    a sine wave, often falling in pitch (the body of a kick)
//    a noise   random numbers, thinned out so only the highs are left (hats)
//  each fading out quickly. Change the numbers to change the kit.
// =============================================================================

import type { DrumName } from '../music/beat-clock';

/** Random numbers -1..1 that are the same on every run, so the kit always sounds alike. */
function noiseMaker(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2147483648 - 1;
  };
}

/** Fading out: 1 at the start, about a third after `seconds`. */
const fade = (t: number, seconds: number) => Math.exp(-t / seconds);
const sine = (cycles: number) => Math.sin(2 * Math.PI * cycles);

/** A filter that keeps what is above `hz` (one step of a simple high-pass). */
function highPass(hz: number, sampleRate: number): (x: number) => number {
  const keep = 1 / (1 + (2 * Math.PI * hz) / sampleRate);
  let lastIn = 0;
  let lastOut = 0;
  return (x) => {
    lastOut = keep * (lastOut + x - lastIn);
    lastIn = x;
    return lastOut;
  };
}

type Recipe = {
  /** Length in seconds. */
  seconds: number;
  /** Loudest point, 0..1: the balance of the kit. */
  peak: number;
  /** Returns the function that gives the sound at time t. */
  make(sampleRate: number): (t: number) => number;
};

/** Thinned-out noise that fades: hats and shaker. */
function hiss(seed: number, hz: number, attack: number, decay: number) {
  return (rate: number) => {
    const noise = noiseMaker(seed);
    const first = highPass(hz, rate);
    const second = highPass(hz, rate); // twice = a steeper cut
    return (t: number) => second(first(noise())) * Math.min(1, t / attack) * fade(t, decay);
  };
}

/** A short beep: the count-in and the metronome. */
const beep = (hz: number) => () => (t: number) => (sine(hz * t) + 0.3 * sine(3 * hz * t)) * fade(t, 0.012);

const RECIPES: Record<DrumName, Recipe> = {
  kick: {
    seconds: 0.45,
    peak: 0.95,
    make: () => (t) => {
      // The pitch falls from 160 Hz to 48 Hz. This is the number of cycles so far.
      const cycles = 48 * t + (160 - 48) * 0.03 * (1 - fade(t, 0.03));
      return sine(cycles) * fade(t, 0.13) + 0.25 * sine(1100 * t) * fade(t, 0.003); // body + the beater's tick
    },
  },
  snare: {
    seconds: 0.3,
    peak: 0.7,
    make: (rate) => {
      const noise = noiseMaker(2);
      const thin = highPass(1200, rate);
      return (t) => 0.6 * (sine(185 * t) + 0.6 * sine(330 * t)) * fade(t, 0.045) + 0.8 * thin(noise()) * fade(t, 0.075);
    },
  },
  hat: { seconds: 0.09, peak: 0.3, make: hiss(3, 7000, 0.0005, 0.018) },
  openHat: { seconds: 0.35, peak: 0.3, make: hiss(4, 6500, 0.0005, 0.09) },
  shaker: { seconds: 0.12, peak: 0.2, make: hiss(5, 4500, 0.018, 0.028) },
  clap: {
    seconds: 0.28,
    peak: 0.6,
    make: (rate) => {
      const noise = noiseMaker(6);
      const thin = highPass(900, rate);
      return (t) => {
        // Three quick claps, then the tail: many hands never land together.
        const burst = t < 0.027 ? fade(t % 0.009, 0.004) : fade(t - 0.027, 0.055);
        return thin(noise()) * burst;
      };
    },
  },
  rim: {
    seconds: 0.08,
    peak: 0.45,
    make: () => (t) => (sine(1700 * t) + 0.6 * sine(820 * t)) * fade(t, 0.01),
  },
  click: { seconds: 0.07, peak: 0.4, make: beep(1320) },
  clickHigh: { seconds: 0.07, peak: 0.5, make: beep(1760) },
};

/** Calculate one drum. */
export function makeDrum(drum: DrumName, sampleRate: number): Float32Array<ArrayBuffer> {
  const { seconds, peak, make } = RECIPES[drum];
  const samples = new Float32Array(Math.round(seconds * sampleRate));
  const soundAt = make(sampleRate);
  let loudest = 0;
  for (let i = 0; i < samples.length; i++) {
    samples[i] = soundAt(i / sampleRate);
    loudest = Math.max(loudest, Math.abs(samples[i]));
  }
  // Bring to the wanted loudness, and end in true silence so there is no tick.
  const ending = Math.round(0.01 * sampleRate);
  for (let i = 0; i < samples.length; i++) {
    samples[i] *= (peak / loudest) * Math.min(1, (samples.length - 1 - i) / ending);
  }
  return samples;
}
