// =============================================================================
//  synth/voices.ts  -  MODULE 7 (SYNTH): ONE VOICE = ONE NOTE AT A TIME
// =============================================================================
//  New in v0.4 (moved out of engine.ts, which now only wires voices together).
//
//  A voice plays one note at a time. The engine keeps one voice per finger,
//  plus one for the theremin. Since v0.4 there are two kinds:
//
//    SYNTH VOICE    made from a wave, as in 0.1 to 0.3
//                     oscillator -> filter -> envelope -> loudness
//                   The pitch can slide smoothly (glide, the theremin).
//
//    SAMPLE VOICE   plays recordings of a real instrument (piano, violin ...)
//                     sampler -> filter -> loudness
//                   A sampler holds a few recorded notes and plays the
//                   nearest one, sped up or slowed down to the right pitch.
//                   A recording cannot slide, so a change of pitch strikes
//                   the new note instead. The recording also decides how long
//                   the note rings: a piano note dies away by itself, a
//                   violin note lasts a few seconds.
//
//  Both kinds look the same from outside (the `Voice` type below), so the
//  engine does not care which one it is talking to.
// =============================================================================

import * as Tone from 'tone';
import type { SoundPreset } from './sound-preset';

// -----------------------------------------------------------------------------
//  What every voice can do
// -----------------------------------------------------------------------------

export type Voice = {
  /** Start a new note at this pitch (Hz) and strength (0..1), now or at a moment soon (sound card seconds). */
  start(frequency: number, level: number, at?: number): void;
  /** Move a sounding note to a new pitch: a slide (synth) or a new strike (samples). */
  glide(frequency: number, seconds: number): void;
  /** Let the note fade out, now or at a moment soon. A note that has not begun yet is called off. */
  stop(at?: number): void;
  /** Change the shape of notes (attack, release ...) without rebuilding. */
  setEnvelope(envelope: SoundPreset['envelope']): void;
  /** Throw the voice away. */
  dispose(): void;

  /** Brightness filter. */
  filter: Tone.Filter;
  /** A fader after everything else (the theremin's distance). */
  loudness: Tone.Gain;
  /** Pitch wobble input, in cents. Sample voices have none (no vibrato). */
  detune?: Tone.InputNode;

  lastLoudness: number; //  last fader setting, to skip work when unchanged
  isOn: boolean; //         is a note held right now?
  frequency: number; //     the pitch last asked for, in Hz
  isDisposed: boolean; //   true once thrown away
};

// -----------------------------------------------------------------------------
//  Synth voice
// -----------------------------------------------------------------------------

export function buildSynthVoice(preset: SoundPreset, output: Tone.ToneAudioNode): Voice {
  // The oscillator. With unison > 1 Tone.js stacks several detuned copies
  // (its "fat" oscillator types: 'fatsawtooth', 'fattriangle' ...).
  const oscillator =
    preset.unison > 1
      ? new Tone.OmniOscillator({ type: `fat${preset.wave}`, count: preset.unison, spread: preset.unisonSpreadCents, frequency: 440 })
      : new Tone.OmniOscillator({ type: preset.wave, frequency: 440 });

  // A low-pass filter lets low frequencies through and removes highs above its
  // cutoff. Moving the cutoff up and down is what "brightness" does.
  const filter = new Tone.Filter({ type: 'lowpass', frequency: preset.filter.brightHz, Q: preset.filter.resonance });

  // The envelope is a volume fader that moves by itself: up when a note
  // starts (attack), down a bit (decay) to a held level (sustain), and to
  // zero when the note ends (release).
  const envelope = new Tone.AmplitudeEnvelope(preset.envelope);

  // A plain fader after the envelope. Normally left at 1; the theremin moves it
  // with the hand's distance from the camera.
  const loudness = new Tone.Gain(1);

  // Wire them together: oscillator -> filter -> envelope -> loudness -> shared output.
  oscillator.chain(filter, envelope, loudness, output);
  oscillator.start(); // runs forever; the closed envelope keeps it silent

  let startsAt = 0; // when the latest note begins

  const voice: Voice = {
    filter,
    loudness,
    detune: oscillator.detune,
    lastLoudness: 1,
    isOn: false,
    frequency: 440,
    isDisposed: false,

    start(frequency, level, at = 0) {
      const now = Math.max(Tone.now(), at);
      startsAt = now;
      // Jump straight to the new pitch (no slide), then open the envelope.
      oscillator.frequency.cancelScheduledValues(now);
      oscillator.frequency.setValueAtTime(frequency, now);
      envelope.triggerAttack(now, level);
      voice.isOn = true;
      voice.frequency = frequency;
    },
    glide(frequency, seconds) {
      oscillator.frequency.rampTo(frequency, seconds); // slide to the new pitch
      voice.frequency = frequency;
    },
    stop(at = 0) {
      if (voice.isDisposed) return; // already thrown away (the sound was changed)
      const now = Math.max(Tone.now(), at);
      if (now < startsAt) envelope.cancel(startsAt); // it was booked but has not begun: call it off (i1.09)
      envelope.triggerRelease(now); // let the note fade out
      voice.isOn = false;
    },
    setEnvelope(shape) {
      envelope.attack = shape.attack;
      envelope.decay = shape.decay;
      envelope.sustain = shape.sustain;
      envelope.release = shape.release;
    },
    dispose() {
      voice.isDisposed = true;
      oscillator.dispose();
      filter.dispose();
      envelope.dispose();
      loudness.dispose();
    },
  };
  return voice;
}

// -----------------------------------------------------------------------------
//  Sample voice
// -----------------------------------------------------------------------------

/** Recorded notes of one instrument, loaded and ready: note name -> sound. */
export type SampleSet = Record<string, Tone.ToneAudioBuffer>;

/** "Cs4" (file name) -> "C#4" (note name). */
export function fileNoteToNoteName(fileNote: string): string {
  return fileNote.replace(/^([A-G])s/, '$1#');
}

/**
 * The address of one sample file.
 *   sampleAddress('samples/', 'piano', 'Cs4') -> 'samples/piano/Cs4.mp3'
 */
export function sampleAddress(samplesFolder: string, instrument: string, fileNote: string): string {
  return `${samplesFolder}${instrument}/${fileNote}.mp3`;
}

/** Loaded instruments, so switching back to the piano does not load it again. */
const loadedSamples = new Map<string, Promise<SampleSet>>();

/**
 * Load the recorded notes of a sample sound (once; later calls reuse them).
 * Fails with a readable message if the files are not there.
 */
export function loadSamples(preset: SoundPreset, samplesFolder: string): Promise<SampleSet> {
  const samples = preset.samples;
  if (!samples) return Promise.resolve({});
  const cacheKey = `${samplesFolder}|${samples.instrument}|${samples.notes.join(',')}`;
  const cached = loadedSamples.get(cacheKey);
  if (cached) return cached;

  const loading = Promise.all(
    samples.notes.map(async (fileNote) => {
      const address = sampleAddress(samplesFolder, samples.instrument, fileNote);
      try {
        const buffer = await new Tone.ToneAudioBuffer().load(address);
        return [fileNoteToNoteName(fileNote), buffer] as const;
      } catch {
        throw new Error(
          `The recorded notes for "${preset.name}" could not be loaded (${address} is missing or damaged). ` +
            'Check that the public/samples folder came with this version.',
        );
      }
    }),
  ).then((entries) => Object.fromEntries(entries) as SampleSet);

  loadedSamples.set(cacheKey, loading);
  loading.catch(() => loadedSamples.delete(cacheKey)); // allow a retry after a failure
  return loading;
}

export function buildSampleVoice(preset: SoundPreset, samples: SampleSet, output: Tone.ToneAudioNode): Voice {
  // The sampler: given a pitch, it plays the nearest recording, re-pitched.
  const sampler = new Tone.Sampler({ urls: samples, attack: preset.envelope.attack, release: preset.envelope.release });
  const filter = new Tone.Filter({ type: 'lowpass', frequency: preset.filter.brightHz, Q: preset.filter.resonance });
  const loudness = new Tone.Gain(1);
  sampler.chain(filter, loudness, output);

  let level = 0.8; // strength of the last strike, reused when a "glide" strikes again

  const voice: Voice = {
    filter,
    loudness,
    lastLoudness: 1,
    isOn: false,
    frequency: 440,
    isDisposed: false,

    start(frequency, strength, at = 0) {
      const now = Math.max(Tone.now(), at);
      sampler.releaseAll(now); // one note per voice
      sampler.triggerAttack(frequency, now, strength);
      level = strength;
      voice.isOn = true;
      voice.frequency = frequency;
    },
    glide(frequency) {
      // A recording cannot slide: strike the new pitch instead.
      voice.start(frequency, level);
    },
    stop(at = 0) {
      if (voice.isDisposed) return;
      sampler.releaseAll(Math.max(Tone.now(), at));
      voice.isOn = false;
    },
    setEnvelope(shape) {
      sampler.attack = shape.attack;
      sampler.release = shape.release;
    },
    dispose() {
      voice.isDisposed = true;
      sampler.dispose();
      filter.dispose();
      loudness.dispose();
    },
  };
  return voice;
}

// -----------------------------------------------------------------------------
//  Either kind
// -----------------------------------------------------------------------------

/** Build the right kind of voice for a sound (samples must be loaded first for a sample sound). */
export function buildVoice(preset: SoundPreset, samples: SampleSet | null, output: Tone.ToneAudioNode): Voice {
  return preset.samples && samples ? buildSampleVoice(preset, samples, output) : buildSynthVoice(preset, output);
}
