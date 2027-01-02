// =============================================================================
//  synth/engine.ts  -  MODULE 7: SYNTH ENGINE
// =============================================================================
//  WHAT THIS MODULE DOES
//    Makes the sound. It receives a plain list of notes ("voice 7 should play
//    392 Hz at level 0.8") and a few control values ("dynamics 0.6"), and
//    turns them into audio. It knows nothing about hands, cameras or scales.
//    Built on Tone.js, a library that wraps the browser's Web Audio system.
//
//  TAKES   VoiceCommand[] and Controls, once per camera frame
//  GIVES   sound
//
//  HOW THE SOUND IS BUILT (the "signal chain")
//    Ten identical voices, one per finger (built in synth/voices.ts). Since
//    v0.4 a voice is either a SYNTH voice (made from a wave) or a SAMPLE voice
//    (plays recordings of a real instrument). Inside a synth voice:
//
//      oscillator  ->  filter  ->  envelope  ->  loudness
//      (raw tone)      (bright-    (fades the     (a fader the note mode
//                       ness)       note in        can move while the note
//                                   and out)       sounds; v0.3, for the theremin)
//
//    Since v0.3 there is an ELEVENTH voice, the melody voice (number 10,
//    MELODY_VOICE in types.ts). It is built from its own sound preset
//    (settings/sounds/theremin.ts), so changing the chord sound in the menu
//    leaves the theremin's sound alone. Its brightness is fixed by that preset,
//    and it has its OWN vibrato, which the theremin hand controls.
//
//    Since v0.7 the melody voices come in three groups of four, all with the
//    theremin's sound: 10..13 the theremin (note + harmony), 14..17 the second
//    theremin of "Dual theremin", 18..21 the drone notes. Each group has its
//    own vibrato and tone.
//
//    All voices then share the rest of the chain:
//
//      voices -> preset level -> dynamics -> reverb -> volume -> limiter -> speakers
//                                (the         (room)    (the      (safety
//                                 pedal)                slider)    net)
//
//    Since v0.10 the drums and the looper (synth/band.ts) join in at "volume".
//    The looper records what comes out of "reverb": what you play, no drums.
//
//    One slow oscillator (the "LFO") wobbles the pitch of all voices for vibrato.
//
//  GOOD THINGS TO TWEAK
//    The sound itself lives in settings/sounds/. Change the numbers there.
//    Change this file only to change HOW sound is built (add an effect, a
//    second oscillator and so on).
// =============================================================================

import * as Tone from 'tone';
import type { Controls, VoiceCommand } from '../types';
import { DRONE_VOICE, DRONE_VOICE_COUNT, MELODY_VOICE, MELODY_VOICE_COUNT, SECOND_MELODY_VOICE } from '../types';
import type { SoundPreset } from './sound-preset';
import type { SampleSet, Voice } from './voices';
import { buildVoice, loadSamples } from './voices';

// -----------------------------------------------------------------------------
//  Settings this module understands
// -----------------------------------------------------------------------------

export type SynthSettings = {
  /** How many voices to build. Ten = one per finger. */
  voiceCount: number;
  /** How far the "bend" control moves the pitch at full deflection, in half steps. */
  bendRangeSemitones: number;
  /**
   * Seconds over which control changes (dynamics, brightness ...) are eased.
   * Controls arrive only about 30 times a second; easing hides the steps.
   */
  controlEaseSeconds: number;
  /**
   * How far ahead Tone.js schedules sound, in seconds. Smaller = less delay
   * between gesture and sound; too small can cause tiny crackles on slow machines.
   */
  lookAheadSeconds: number;
  /** Where the recorded instruments are, ending with "/" (new in v0.4). */
  samplesFolder: string;
  /** The theremin's full wah moves its tone this many octaves (v0.5; settings.theremin.wahOctaves). */
  wahOctaves: number;
  /** ...and adds this much filter ring (v0.5; settings.theremin.wahResonance). */
  wahResonance: number;
};

/**
 * The theremin's tone colour stage (v0.8, reworked in v0.9.2): how hard the
 * distortion drives, and its largest mix.
 *
 * WHY EVERY NOTE HAS ITS OWN DISTORTION (v0.9.2)
 *   Distortion adds overtones to a single note, which is what we want. But two
 *   notes sent through the SAME distortion also produce new tones between and
 *   above them that belong to neither note. That was the thin, tinny
 *   sound of a pinched fifth. With one distortion per voice the notes only
 *   meet afterwards, so nothing false can appear.
 */
const COLOUR_DRIVE = 0.55;
const COLOUR_MAX_MIX = 0.6;
/** The distortion also makes a note quieter. This much gain at full mix puts the body back. */
const COLOUR_MAKEUP = 1.6;
/** A gentle ceiling after the distortion, Hz: keeps the buzz, takes off the fizz. */
const COLOUR_CEILING_HZ = 4500;

// -----------------------------------------------------------------------------
//  What you get back from createSynth()
// -----------------------------------------------------------------------------

/** The sound of this moment, for drawing (i1.02). */
export type Listening = {
  /** The wave: the latest samples, about -1..1. */
  wave: Float32Array;
  /** The spectrum in dB, from 0 Hz in even steps up to half the sample rate. */
  spectrum: Float32Array;
  sampleRate: number;
};

export type Synth = {
  /** Play this frame's notes and apply this frame's control values. */
  apply(voices: VoiceCommand[], controls: Controls): void;
  /** Stop every note at once (the "panic button"). */
  allNotesOff(): void;
  /**
   * Switch to another sound preset. Takes a moment (the reverb is rebuilt,
   * and a recorded instrument is loaded the first time). If it fails (sample
   * files missing), the old sound stays and the promise is rejected.
   */
  setSound(preset: SoundPreset): Promise<void>;
  /**
   * Change the CURRENT sound's numbers on the fly, without stopping notes
   * (the Sound maker's sliders). Only for numbers that need no rebuild:
   * envelope, filter, glide, vibrato, room amount, level. (v0.4)
   */
  tweakSound(preset: SoundPreset): void;
  /** Switch the theremin's sound (the "Theremin sound" menu). Synth sounds only. (v0.4) */
  setMelodySound(preset: SoundPreset): void;
  /** Set the volume slider, 0..1. */
  setVolume(volume: number): void;
  /** Play a short test note, to check that sound works at all. */
  testTone(): void;
  /**
   * A metronome click (v0.9), timed so that it is HEARD at `atPerfMs`
   * (the page's clock, performance.now()). Accented clicks are higher.
   */
  click(atPerfMs: number, accent: boolean): void;
  /** How loud the output is right now, 0..1, for a level meter on screen. */
  getLevel(): number;
  /** The wave and spectrum of what is heard right now. The two lists are reused by the next call. (i1.02) */
  listen(): Listening;
  /**
   * Where the drums and the looper plug in (v0.10, synth/band.ts):
   * `instrument` carries everything you play, with its room but before the
   * volume slider; `output` leads to the volume slider and the speakers.
   */
  plugs: { instrument: Tone.Gain; output: Tone.Gain };
  /** The preset currently in use. */
  getSound(): SoundPreset;
};

// -----------------------------------------------------------------------------
//  createSynth: switch the sound system on and build everything
// -----------------------------------------------------------------------------
//  Browsers only allow sound after the user has clicked something, so this must
//  be called from a click (the Start button does that).
// -----------------------------------------------------------------------------

/**
 * @param firstPreset    the chord sound to start with (the "Sound" menu)
 * @param settings       the synth block of settings/settings.ts
 * @param melodyPreset   the fixed sound of the melody voice (the theremin)
 */
export async function createSynth(firstPreset: SoundPreset, settings: SynthSettings, melodyPreset: SoundPreset): Promise<Synth> {
  await Tone.start(); // wakes up the browser's audio system
  Tone.getContext().lookAhead = settings.lookAheadSeconds;

  let preset = firstPreset;
  let samples: SampleSet | null = firstPreset.samples ? await loadSamples(firstPreset, settings.samplesFolder) : null;
  const ease = settings.controlEaseSeconds;

  // ----- The shared part of the chain, built from the speakers backwards ------
  const limiter = new Tone.Limiter(-2).toDestination(); // safety net against harsh overload
  const meter = new Tone.Meter({ normalRange: true, smoothing: 0.7 }); // only measures, for the on-screen meter
  limiter.connect(meter);

  // For drawing the sound (i1.02). Made on first use, so nobody pays for it who does not look.
  let ear: { analyser: AnalyserNode; wave: Float32Array<ArrayBuffer>; spectrum: Float32Array<ArrayBuffer> } | null = null;

  const volume = new Tone.Gain(1).connect(limiter); //    the volume slider
  const instrument = new Tone.Gain(1).connect(volume); // all you play meets here; the looper listens in (v0.10)
  let reverb = await buildReverb(preset, instrument); //  the room
  const dynamics = new Tone.Gain(0.5).connect(reverb); // the loudness pedal
  const presetLevel = new Tone.Gain(Tone.dbToGain(preset.volumeDb)).connect(dynamics); // per-preset trim

  // ----- Vibrato: one slow oscillator that nudges every voice's pitch ---------
  // Its "amplitude" (0..1) is the vibrato control; at 0 it does nothing.
  const vibrato = new Tone.LFO({ frequency: preset.vibrato.rateHz, min: -preset.vibrato.maxCents, max: preset.vibrato.maxCents, amplitude: 0 });
  vibrato.start();

  // ----- The voices -----------------------------------------------------------
  let voices: Voice[] = [];

  function buildVoices(): void {
    voices = [];
    for (let i = 0; i < settings.voiceCount; i++) {
      const voice = buildVoice(preset, samples, presetLevel);
      if (voice.detune) vibrato.connect(voice.detune); // let the LFO wobble this voice's pitch
      voices.push(voice);
    }
  }
  buildVoices();

  // ----- The melody voices (the theremins and drones), with their own sound ---
  // Three GROUPS of four voices, all built from the theremin's sound:
  //   voices 10..13  the theremin: its note, then three harmony notes (v0.5)
  //   voices 14..17  the second theremin in "Dual theremin" (v0.7)
  //   voices 18..21  the drone notes (v0.7)
  // Each group has its own vibrato and its own tone (brightness and wah), so
  // the two theremins and the drones can each be shaped separately. They
  // share one level (the theremin preset's own) and skip the chord sound's
  // level. Always synth voices: they must slide.
  let melodyPresetNow = melodyPreset;
  const melodyLevel = new Tone.Gain(Tone.dbToGain(melodyPreset.volumeDb)).connect(dynamics);

  type MelodyGroup = {
    /** The group's first voice number. */
    first: number;
    voices: Voice[];
    /** Its own vibrato, steered by the commands' `vibrato` (0..1). */
    vibrato: Tone.LFO;
    vibratoDepth: number;
    /** The tone as last applied, to skip work when unchanged. */
    tone: { brightness: number; wah: number; colour: number };
    /**
     * The tone colour stage (v0.8): a gentle distortion whose mix follows the
     * thumb's curve. Mixed out = soft and round, mixed in = bright and buzzy.
     * One per voice since v0.9.2 (see COLOUR_DRIVE above for why).
     */
    shapers: Tone.Distortion[];
    /** Where the group's voices meet, after their distortions: makeup gain, then the ceiling. */
    mix: Tone.Gain;
  };

  const melodyGroups: MelodyGroup[] = [MELODY_VOICE, SECOND_MELODY_VOICE, DRONE_VOICE].map((first) => {
    const lfo = new Tone.LFO({
      frequency: melodyPreset.vibrato.rateHz,
      min: -melodyPreset.vibrato.maxCents,
      max: melodyPreset.vibrato.maxCents,
      amplitude: 0,
    });
    lfo.start();
    const ceiling = new Tone.Filter({ type: 'lowpass', frequency: COLOUR_CEILING_HZ, Q: 0.5 }).connect(melodyLevel);
    const mix = new Tone.Gain(1).connect(ceiling);
    return { first, voices: [], vibrato: lfo, vibratoDepth: 0, tone: { brightness: -1, wah: 99, colour: -1 }, shapers: [], mix };
  });
  const GROUP_SIZE = Math.max(MELODY_VOICE_COUNT, DRONE_VOICE_COUNT);

  function buildMelodyVoices(): void {
    for (const group of melodyGroups) {
      for (const voice of group.voices) {
        voice.stop();
        voice.dispose();
      }
      for (const shaper of group.shapers) shaper.dispose();
      group.voices = [];
      group.shapers = [];
      for (let i = 0; i < GROUP_SIZE; i++) {
        const shaper = new Tone.Distortion({ distortion: COLOUR_DRIVE, oversample: '2x', wet: 0 }).connect(group.mix);
        group.shapers.push(shaper);
        // A recorded sound has no wave to slide, so its synth numbers are used.
        const voice = buildVoice({ ...melodyPresetNow, samples: undefined }, null, shaper);
        if (voice.detune) group.vibrato.connect(voice.detune);
        group.voices.push(voice);
      }
      group.tone = { brightness: -1, wah: 99, colour: -1 }; // send the tone again to the new voices
    }
  }
  buildMelodyVoices();

  /** The melody group a voice number belongs to, if any. */
  function groupOf(number: number): MelodyGroup | undefined {
    return melodyGroups.find((group) => number >= group.first && number < group.first + GROUP_SIZE);
  }

  /**
   * A group's tone (v0.5): brightness picks a filter opening between the
   * sound's darkest and brightest, and the wah moves it up or down by up to
   * `wahOctaves` and adds ring. Applied to all voices of the group together.
   */
  function applyMelodyTone(group: MelodyGroup, tone: { brightness: number; wah: number; colour?: number }, wahOctaves: number, wahResonance: number): void {
    const colour = tone.colour ?? 0;
    if (!changed(group.tone.brightness, tone.brightness) && !changed(group.tone.wah, tone.wah) && !changed(group.tone.colour, colour)) return;
    group.tone = { brightness: tone.brightness, wah: tone.wah, colour };
    // Colour (v0.8): the distortion mix, plus up to half an octave of filter
    // either way, so "round" is also a little darker and "buzzy" brighter.
    for (const shaper of group.shapers) shaper.wet.rampTo(COLOUR_MAX_MIX * colour * colour, ease);
    group.mix.gain.rampTo(1 + (COLOUR_MAKEUP - 1) * colour * colour, ease);
    const { darkHz, brightHz } = melodyPresetNow.filter;
    const base = darkHz * Math.pow(brightHz / darkHz, tone.brightness) * Math.pow(2, colour - 0.5);
    const cutoff = Math.min(18000, Math.max(40, base * Math.pow(2, tone.wah * wahOctaves)));
    const resonance = melodyPresetNow.filter.resonance + Math.abs(tone.wah) * wahResonance;
    for (const voice of group.voices) {
      voice.filter.frequency.rampTo(cutoff, ease);
      voice.filter.Q.rampTo(resonance, ease);
    }
  }

  /** Voice number -> voice. 0..9 are the fingers, 10 and up the theremins' and drones'. */
  function voiceNumbered(number: number): Voice | undefined {
    const group = groupOf(number);
    if (group) return group.voices[number - group.first];
    return voices[number];
  }

  // ----- A spare voice for the "Test tone" button ------------------------------
  // It skips the pedal and the room and goes straight to the volume slider, so
  // the test can be heard whatever the hands and controls are doing.
  const testLevel = new Tone.Gain(0.3).connect(volume);
  let testVoice = buildVoice(preset, samples, testLevel);

  // ----- Remember the last control values, to skip work when nothing changed --
  const applied = { dynamics: -1, brightness: -1, reverb: -1, vibrato: -1, bend: 0 };

  /** Has a control moved enough to be worth sending to the audio system? */
  const changed = (before: number, now: number) => Math.abs(before - now) > 0.002;

  function applyControls(controls: Controls): void {
    // DYNAMICS -> loudness. Squaring makes the pedal feel even: our ears hear
    // loudness in ratios, so equal steps of gain do not sound like equal steps.
    if (changed(applied.dynamics, controls.dynamics)) {
      applied.dynamics = controls.dynamics;
      dynamics.gain.rampTo(controls.dynamics * controls.dynamics, ease);
    }

    // BRIGHTNESS -> filter cutoff, sliding between the preset's dark and bright
    // ends. The slide is in ratios (Math.pow) because pitch is heard in ratios.
    if (changed(applied.brightness, controls.brightness)) {
      applied.brightness = controls.brightness;
      for (const voice of voices) voice.filter.frequency.rampTo(cutoffFor(controls.brightness), ease);
    }

    // REVERB -> how much room sound is mixed in.
    if (changed(applied.reverb, controls.reverb)) {
      applied.reverb = controls.reverb;
      reverb.wet.rampTo(controls.reverb * preset.reverb.maxMix, ease);
    }

    // VIBRATO -> depth of the pitch wobble.
    if (changed(applied.vibrato, controls.vibrato)) {
      applied.vibrato = controls.vibrato;
      vibrato.amplitude.rampTo(controls.vibrato, ease);
    }
  }

  /** Filter opening for a brightness 0..1, between the preset's dark and bright ends. */
  function cutoffFor(brightness: number): number {
    const { darkHz, brightHz } = preset.filter;
    return darkHz * Math.pow(brightHz / darkHz, brightness);
  }

  function allNotesOff(): void {
    for (const voice of voices) {
      if (voice.isOn) voice.stop();
    }
    for (const group of melodyGroups) for (const voice of group.voices) if (voice.isOn) voice.stop();
  }

  // ----- The metronome click (v0.9) ---------------------------------------------
  // A tiny, very short beep, straight to the volume slider (no room, no filter),
  // so its start is sharp and easy to tap along to.
  const clickSynth = new Tone.Synth({
    oscillator: { type: 'square' },
    envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.01 },
    volume: -10,
  }).connect(volume);

  return {
    // -------------------------------------------------------------------------
    //  apply: called once per camera frame
    // -------------------------------------------------------------------------
    apply(commands, controls) {
      applyControls(controls);

      // BEND multiplies every pitch by the same ratio. +1 bend = up by the
      // full bend range; each half step is a factor of 2^(1/12).
      const bendRatio = Math.pow(2, (controls.bend * settings.bendRangeSemitones) / 12);

      // 1. Start, restart or re-pitch every voice that is on the list.
      const wanted = new Set<number>(); // voice numbers that should be sounding
      for (const command of commands) {
        const voice = voiceNumbered(command.voice);
        if (!voice) continue; // a voice number we do not have: ignore it
        wanted.add(command.voice);

        // The voice's own fader (the theremin's distance). 1 for ordinary notes.
        const loudness = command.loudness ?? 1;
        if (Math.abs(loudness - voice.lastLoudness) > 0.002) {
          voice.loudness.gain.rampTo(loudness * loudness, ease); // squared, as for dynamics
          voice.lastLoudness = loudness;
        }

        // A melody group's own vibrato depth and tone (its first voice leads;
        // the harmony notes carry the same values).
        const group = groupOf(command.voice);
        if (group) {
          const depth = command.vibrato ?? 0;
          if (changed(group.vibratoDepth, depth)) {
            group.vibrato.amplitude.rampTo(depth, ease);
            group.vibratoDepth = depth;
          }
          if (command.tone) applyMelodyTone(group, command.tone, settings.wahOctaves, settings.wahResonance);
        }

        const frequency = command.frequency * bendRatio;
        if (command.attack || !voice.isOn) {
          voice.start(frequency, command.level, command.startAt); // a new note
        } else if (Math.abs(frequency - voice.frequency) > voice.frequency * 0.0001) {
          // Same note, new pitch: slide there. A command may ask for its own slide time.
          voice.glide(frequency, command.glideSeconds ?? preset.glideSeconds);
        }
      }

      // 2. Stop every voice that is sounding but no longer on the list.
      // (Notes that make room for a chord booked on the beat end on that beat.)
      const changeAt = Math.max(0, ...commands.map((command) => (command.attack && command.startAt) || 0));
      voices.forEach((voice, number) => {
        if (voice.isOn && !wanted.has(number)) voice.stop(changeAt);
      });
      for (const group of melodyGroups) {
        group.voices.forEach((voice, i) => {
          if (voice.isOn && !wanted.has(group.first + i)) voice.stop();
        });
      }
    },

    allNotesOff,

    async setSound(newPreset) {
      // A recorded instrument is loaded first (the old sound keeps playing
      // meanwhile). If that fails, nothing changes and the error is passed on.
      const newSamples = newPreset.samples ? await loadSamples(newPreset, settings.samplesFolder) : null;

      allNotesOff();
      preset = newPreset;
      samples = newSamples;

      // Throw the old voices and reverb away and build new ones from the preset.
      for (const voice of voices) voice.dispose();
      testVoice.dispose();
      const oldReverb = reverb;
      reverb = await buildReverb(preset, instrument);
      dynamics.disconnect(oldReverb);
      dynamics.connect(reverb);
      oldReverb.dispose();

      presetLevel.gain.value = Tone.dbToGain(preset.volumeDb);
      vibrato.frequency.value = preset.vibrato.rateHz;
      vibrato.min = -preset.vibrato.maxCents;
      vibrato.max = preset.vibrato.maxCents;
      buildVoices();
      testVoice = buildVoice(preset, samples, testLevel);

      // Force every control to be sent again to the new voices.
      applied.dynamics = applied.brightness = applied.reverb = applied.vibrato = -1;
    },

    tweakSound(newPreset) {
      preset = newPreset;
      for (const voice of [...voices, testVoice]) {
        voice.setEnvelope(preset.envelope);
        voice.filter.Q.rampTo(preset.filter.resonance, ease);
      }
      if (applied.brightness >= 0) {
        for (const voice of voices) voice.filter.frequency.rampTo(cutoffFor(applied.brightness), ease);
      }
      presetLevel.gain.rampTo(Tone.dbToGain(preset.volumeDb), ease);
      vibrato.frequency.value = preset.vibrato.rateHz;
      vibrato.min = -preset.vibrato.maxCents;
      vibrato.max = preset.vibrato.maxCents;
      if (applied.reverb >= 0) reverb.wet.rampTo(applied.reverb * preset.reverb.maxMix, ease);
    },

    setMelodySound(newPreset) {
      melodyPresetNow = newPreset;
      buildMelodyVoices();
      melodyLevel.gain.value = Tone.dbToGain(newPreset.volumeDb);
      for (const group of melodyGroups) {
        group.vibrato.frequency.value = newPreset.vibrato.rateHz;
        group.vibrato.min = -newPreset.vibrato.maxCents;
        group.vibrato.max = newPreset.vibrato.maxCents;
      }
      // If the theremin is singing, the next frame starts the new voice.
    },

    setVolume(newVolume) {
      volume.gain.rampTo(newVolume * newVolume, 0.05); // squared, as for dynamics
    },

    testTone() {
      const voice = testVoice; // remember which voice, in case the sound changes meanwhile
      voice.start(440, 0.8); // the note A4
      window.setTimeout(() => voice.stop(), 500); // let go after half a second
    },

    click(atPerfMs, accent) {
      const raw = Tone.getContext().rawContext as AudioContext;
      const at = Math.max(raw.currentTime + 0.005, audioTimeAt(atPerfMs));
      clickSynth.triggerAttackRelease(accent ? 1760 : 1320, 0.03, at, accent ? 1 : 0.7);
    },

    getLevel() {
      const value = meter.getValue();
      return Array.isArray(value) ? value[0] : value;
    },

    listen() {
      if (!ear) {
        const analyser = Tone.getContext().createAnalyser();
        analyser.fftSize = 4096;
        analyser.smoothingTimeConstant = 0.6;
        limiter.connect(analyser);
        ear = { analyser, wave: new Float32Array(analyser.fftSize), spectrum: new Float32Array(analyser.frequencyBinCount) };
      }
      ear.analyser.getFloatTimeDomainData(ear.wave);
      ear.analyser.getFloatFrequencyData(ear.spectrum);
      return { wave: ear.wave, spectrum: ear.spectrum, sampleRate: Tone.getContext().sampleRate };
    },

    getSound() {
      return preset;
    },

    plugs: { instrument, output: volume },
  };
}

/** The sound card's clock time at which a sound is heard at page time `perfMs`. */
export function audioTimeAt(perfMs: number): number {
  const raw = Tone.getContext().rawContext as AudioContext;
  const stamp = typeof raw.getOutputTimestamp === 'function' ? raw.getOutputTimestamp() : null;
  if (stamp && stamp.contextTime !== undefined && stamp.performanceTime !== undefined && stamp.performanceTime > 0) {
    // getOutputTimestamp pairs "this sound card time" with "the moment it
    // reaches the speakers", so this includes the output delay.
    return stamp.contextTime + (perfMs - stamp.performanceTime) / 1000;
  }
  const outputDelay = (raw.outputLatency || 0) + (raw.baseLatency || 0);
  return raw.currentTime + (perfMs - performance.now()) / 1000 - outputDelay;
}

/** Build the room effect for a preset and wait until it is ready. */
async function buildReverb(preset: SoundPreset, output: Tone.ToneAudioNode): Promise<Tone.Reverb> {
  const reverb = new Tone.Reverb({ decay: preset.reverb.seconds, preDelay: 0.01, wet: 0 });
  reverb.connect(output);
  await reverb.ready; // Tone.js computes the room's echo pattern in the background
  return reverb;
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] More effects in the shared chain: delay/echo, chorus, distortion.
//    [ ] Per-voice controls: let each finger shape its own brightness or
//        loudness (the VoiceCommand would carry extra numbers).
//    [ ] A second oscillator or a noise source per voice for richer sounds.
//    [x] Sampled instruments (piano, strings) with Tone.Sampler (v0.4, voices.ts).
//    [ ] MIDI out: send the same VoiceCommand list to a DAW or hardware synth
//        through the Web MIDI API instead of (or as well as) making sound here.
//    [x] A looper (v0.10, band.ts).  [ ] Tap tempo.
//    [ ] Stereo: place each voice left to right by where its finger is.
// =============================================================================
