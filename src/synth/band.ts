// =============================================================================
//  synth/band.ts  -  THE DRUMMER AND THE LOOPER (v0.10)
// =============================================================================
//  WHAT THIS MODULE DOES
//    Plays a drum beat to play along with, and records what you play so that
//    it repeats in time with that beat, layer upon layer.
//
//  THE PARTS IT PUTS TOGETHER
//    music/beat-clock.ts        decides WHEN every beat and drum hit falls
//    settings/beats.ts          the beats themselves
//    synth/drum-kit.ts          the drum sounds
//    synth/loop-processor.js    records and repeats the loops, sample by sample
//
//  HOW THE DRUMS STAY STEADY
//    Many times a second this module looks a short moment ahead and hands the sound
//    card every hit due in that time, with its exact moment. The sound
//    card then keeps the time, not the page.
//
//  WHAT IS IN A LOOP
//    What you play, with its sound, loudness and room, but NOT the drums. So you
//    can change the beat, or stop it, while the loops go on. The sound can
//    be changed too: each layer keeps the sound it was played with.
//
//  THE TEMPO IS FIXED WHILE THERE ARE LOOPS
//    A loop is a recording, and it would no longer fit another tempo.
// =============================================================================

import * as Tone from 'tone';
import type { BeatPattern, DrumName, Hit } from '../music/beat-clock';
import { BeatClock, DRUM_NAMES, beatFrames } from '../music/beat-clock';
import { makeDrum } from './drum-kit';
import type { Synth } from './engine';
import { audioTimeAt } from './engine';
import loopProcessorUrl from './loop-processor.js?url&no-inline';

export type BandSettings = {
  /** The beat the app starts with (an id from settings/beats.ts). */
  beat: string;
  /** Beats per minute at the start, and the slider's ends. */
  bpm: number;
  slowestBpm: number;
  fastestBpm: number;
  /** Loudness of drums and loops at the start, 0..1. */
  drumLevel: number;
  loopLevel: number;
  /** Bars in a loop at the start, and the menu's choices. */
  loopBars: number;
  loopBarChoices: number[];
  /** The most layers there can be. */
  maxLayers: number;
  /** A take starts at the first bar line at least this many beats away: time to lift your hands. */
  leadBeats: number;
  /** How far ahead hits are handed to the sound card, seconds. */
  lookAheadSeconds: number;
};

/** What the looper is doing. */
export type LoopPhase = 'empty' | 'waiting' | 'recording' | 'playing' | 'stopped';

/** Everything the screen needs to know. */
export type BandView = {
  drumsOn: boolean;
  /** The beat being HEARD right now: 0 = the first of the bar. -1 = nothing is running. */
  beat: number;
  beatsPerBar: number;
  phase: LoopPhase;
  layers: number;
  maxLayers: number;
  /** While waiting: beats until the take begins. */
  beatsToGo: number;
  /** While recording: which bar of the take, from 1. While playing: which bar of the loop. */
  bar: number;
  bars: number;
  /** Tempo and loop length cannot be changed now. */
  tempoLocked: boolean;
  /** False if this browser cannot run the looper. */
  canLoop: boolean;
};

/** News for the recording. `atPerfMs` is the moment it is heard, on the page's clock. */
export type BandNews = (type: 'drums' | 'loop', details: Record<string, unknown>, atPerfMs: number) => void;

/** A beat for the chord sequence: when it falls, on the sound card's clock (seconds) and the page's (ms). */
export type DueBeat = { at: number; atPerfMs: number; beatsPerBar: number };

type Take = { id: number; start: number; end: number; begun: boolean };

export class Band {
  private readonly settings: BandSettings;
  private readonly news: BandNews;
  private readonly rate: number;
  private readonly clock: BeatClock;
  private readonly kit = new Map<DrumName, Tone.ToneAudioBuffer>();
  private readonly drumGain: Tone.Gain;
  private readonly loopGain: Tone.Gain;
  private tape: AudioWorkletNode | null = null;

  private pattern: BeatPattern;
  private bars: number;
  private drumsOn = false;
  /** Drum hits before this frame are left out (the drummer waits for the bar). */
  private drumsFrom = 0;
  /** Count-in clicks sound before this frame. */
  private countInUntil = 0;
  /** Drum hits already handed to the sound card. */
  private booked = new Set<{ source: Tone.ToneBufferSource; frame: number }>();
  /** Beats handed out lately, so the screen can show the one being heard. */
  private beats: { frame: number; inBar: number; beatsPerBar: number }[] = [];

  /** The chord sequence (i1.09) follows the clock too, from a first bar line on. */
  private sequenceOn = false;
  private sequenceFrom = 0;
  private sequenceBegun = false;
  private sequenceBeats: { frame: number; beatsPerBar: number }[] = [];

  private layers: number[] = [];
  private take: Take | null = null;
  private loopsOn = false;
  private loopOrigin = 0;
  private loopFrames = 0;
  private nextId = 1;

  constructor(synth: Synth, pattern: BeatPattern, bpm: number, bars: number, settings: BandSettings, news: BandNews) {
    this.settings = settings;
    this.news = news;
    this.pattern = pattern;
    this.bars = bars;
    this.rate = Tone.getContext().sampleRate;
    this.clock = new BeatClock(this.rate, pattern, bpm);
    for (const drum of DRUM_NAMES) this.kit.set(drum, Tone.ToneAudioBuffer.fromArray(makeDrum(drum, this.rate)));
    this.drumGain = new Tone.Gain(1).connect(synth.plugs.output);
    this.loopGain = new Tone.Gain(1).connect(synth.plugs.output);
    window.setInterval(() => this.lookAhead(), 25);
  }

  /** Load the looper's tape machine. The drums work without it. */
  async loadLooper(synth: Synth): Promise<void> {
    const context = Tone.getContext();
    await context.addAudioWorkletModule(new URL(loopProcessorUrl, document.baseURI).href);
    const tape = context.createAudioWorkletNode('loop-processor', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
    tape.port.onmessage = (event: MessageEvent<{ type: string; id: number }>) => this.layerDone(event.data.id);
    Tone.connect(synth.plugs.instrument, tape);
    Tone.connect(tape, this.loopGain);
    this.tape = tape;
  }

  // ---------------------------------------------------------------------------
  //  The drums
  // ---------------------------------------------------------------------------

  toggleDrums(): void {
    if (this.drumsOn) this.stopDrums();
    else this.startDrums();
  }

  private startDrums(): void {
    this.drumsOn = true;
    // Loops are running already: come in at the next bar. Otherwise begin at once.
    const from = this.clock.isRunning ? this.clock.nextBar(this.now()) : this.startClock();
    this.drumsFrom = from;
    this.tell('drums', { action: 'start', beat: this.pattern.id, bpm: this.clock.bpm }, from);
  }

  private stopDrums(): void {
    if (!this.drumsOn) return;
    this.drumsOn = false;
    this.unbook();
    this.tell('drums', { action: 'stop' }, this.now());
    this.stopClockIfIdle();
  }

  // ---------------------------------------------------------------------------
  //  The chord sequence (i1.09): only its beats. The notes are made elsewhere.
  // ---------------------------------------------------------------------------

  get sequenceRunning(): boolean {
    return this.sequenceOn;
  }

  /** Count beats for the sequence: from the next bar if drums or loops are playing, else at once. */
  startSequence(): void {
    if (this.sequenceOn) return;
    this.sequenceOn = true;
    this.sequenceBegun = false;
    this.sequenceBeats = [];
    this.sequenceFrom = this.clock.isRunning ? this.clock.nextBar(this.now()) : this.startClock();
  }

  stopSequence(): void {
    if (!this.sequenceOn) return;
    this.sequenceOn = false;
    this.sequenceBeats = [];
    this.stopClockIfIdle();
  }

  /** The sequence's beats that fall before `leadSeconds` from now. Each is handed over once. */
  takeSequenceBeats(leadSeconds: number): DueBeat[] {
    const until = this.now() + leadSeconds * this.rate;
    const count = this.sequenceBeats.filter((beat) => beat.frame <= until).length;
    return this.sequenceBeats
      .splice(0, count)
      .map(({ frame, beatsPerBar }) => ({ at: frame / this.rate, atPerfMs: this.perfMsAt(frame), beatsPerBar }));
  }

  setPattern(pattern: BeatPattern): void {
    if (this.tempoLocked && pattern.beatsPerBar !== this.pattern.beatsPerBar) return; // would not fit the loops
    this.pattern = pattern;
    this.clock.setPattern(pattern);
  }

  setTempo(bpm: number): void {
    if (!this.tempoLocked) this.clock.bpm = bpm;
  }

  setDrumLevel(level: number): void {
    this.drumGain.gain.rampTo(level * level, 0.05); // squared, as for the volume slider
  }

  setLoopLevel(level: number): void {
    this.loopGain.gain.rampTo(level * level, 0.05);
  }

  // ---------------------------------------------------------------------------
  //  The looper
  // ---------------------------------------------------------------------------

  get tempoLocked(): boolean {
    return this.take !== null || this.layers.length > 0;
  }

  setBars(bars: number): void {
    if (!this.tempoLocked) this.bars = bars;
  }

  /** The Record loop button: book a new layer, or drop the one under way. */
  pressRecord(): void {
    if (this.take) {
      this.cancelTake();
      return;
    }
    if (!this.tape || this.layers.length >= this.settings.maxLayers) return;

    let start: number;
    if (this.clock.isRunning) {
      start = this.clock.nextBar(this.now() + this.settings.leadBeats * beatFrames(this.clock.bpm, this.rate));
    } else {
      // Nothing is running: count in with one bar of clicks.
      const first = this.startClock();
      start = first + this.clock.barFrames();
      this.countInUntil = start;
    }

    if (this.layers.length === 0) {
      this.loopFrames = this.bars * this.clock.barFrames();
      this.loopOrigin = start;
    } else if (!this.loopsOn) {
      this.playLoopsFrom(start); // you want to hear the other layers while adding one
    }
    this.loopsOn = true;

    this.take = { id: this.nextId++, start, end: start + this.loopFrames, begun: false };
    const buffers = [new Float32Array(this.loopFrames), new Float32Array(this.loopFrames)];
    this.tape.port.postMessage({ type: 'record', id: this.take.id, start, length: this.loopFrames, buffers }, buffers.map((b) => b.buffer));
  }

  private cancelTake(): void {
    if (!this.take) return;
    this.tape?.port.postMessage({ type: 'cancel' });
    if (this.take.begun) this.tell('loop', { action: 'cancel' }, this.now());
    this.take = null;
    this.countInUntil = 0;
    if (this.layers.length === 0) this.loopsOn = false;
    this.stopClockIfIdle();
  }

  /** The tape machine has finished a layer; it is playing already. */
  private layerDone(id: number): void {
    if (this.take?.id !== id) {
      // Cancelled at the very last moment: the layer slipped through, so take it out.
      this.tape?.port.postMessage({ type: 'remove', id });
      return;
    }
    this.layers.push(id);
    this.tell('loop', { action: 'layer', layers: this.layers.length }, this.take.end);
    this.take = null;
  }

  /** Stop the loops (they are kept), or play them again from their beginning. */
  toggleLoops(): void {
    if (this.take) this.cancelTake();
    if (this.layers.length === 0) return;
    if (this.loopsOn) {
      this.stopLoops();
      return;
    }
    const at = this.clock.isRunning ? this.clock.nextBar(this.now()) : this.startClock();
    this.playLoopsFrom(at);
  }

  private playLoopsFrom(at: number): void {
    this.loopOrigin = at;
    this.loopsOn = true;
    this.tape?.port.postMessage({ type: 'play', at });
    this.tell('loop', { action: 'play', layers: this.layers.length }, at);
  }

  private stopLoops(): void {
    if (!this.loopsOn) return;
    this.loopsOn = false;
    this.tape?.port.postMessage({ type: 'stop' });
    this.tell('loop', { action: 'stop' }, this.now());
    this.stopClockIfIdle();
  }

  /** Take away the newest layer (or the take under way). */
  undoLayer(): void {
    if (this.take) {
      this.cancelTake();
      return;
    }
    const id = this.layers.pop();
    if (id === undefined) return;
    this.tape?.port.postMessage({ type: 'remove', id });
    this.tell('loop', { action: 'undo', layers: this.layers.length }, this.now());
    if (this.layers.length === 0) this.loopsOn = false;
    this.stopClockIfIdle();
  }

  /** Throw all layers away. */
  clearLoops(): void {
    this.cancelTake();
    if (this.layers.length === 0) return;
    this.layers = [];
    this.loopsOn = false;
    this.tape?.port.postMessage({ type: 'clear' });
    this.tell('loop', { action: 'clear' }, this.now());
    this.stopClockIfIdle();
  }

  /** Silence: drums, loops and the chord sequence stop. The layers are kept. */
  stop(): void {
    this.stopSequence();
    this.cancelTake();
    this.stopLoops();
    this.stopDrums();
  }

  // ---------------------------------------------------------------------------
  //  The clock
  // ---------------------------------------------------------------------------

  /** The sound card's clock right now, in samples. */
  private now(): number {
    return Math.round(Tone.getContext().rawContext.currentTime * this.rate);
  }

  /** Start counting a moment from now. Returns the frame of beat 1. */
  private startClock(): number {
    const first = this.now() + Math.round(0.1 * this.rate);
    this.beats = [];
    this.clock.start(first);
    return first;
  }

  private stopClockIfIdle(): void {
    if (this.drumsOn || this.loopsOn || this.sequenceOn || this.take || !this.clock.isRunning) return;
    this.clock.stop();
    this.unbook();
    this.beats = [];
  }

  /** Hand the sound card everything due in the next moment. Runs 40 times a second. */
  private lookAhead(): void {
    const now = this.now();
    if (this.take && !this.take.begun && now >= this.take.start) {
      this.take.begun = true;
      this.tell('loop', { action: 'record', bars: this.bars, bpm: this.clock.bpm, layer: this.layers.length + 1 }, this.take.start);
    }
    for (const tick of this.clock.advance(now + this.settings.lookAheadSeconds * this.rate)) {
      if (tick.beat) this.beats.push({ frame: tick.frame, ...tick.beat });
      if (tick.beat && this.sequenceOn && tick.frame >= this.sequenceFrom && (this.sequenceBegun || tick.beat.inBar === 0)) {
        this.sequenceBegun = true;
        this.sequenceBeats.push({ frame: tick.frame, beatsPerBar: tick.beat.beatsPerBar });
      }
      if (tick.frame < now - 0.02 * this.rate) continue; // the page was held up: better no hit than a late one
      if (tick.frame < this.countInUntil && tick.beat) this.book({ drum: tick.beat.inBar === 0 ? 'clickHigh' : 'click', level: 1 }, tick.frame);
      if (this.drumsOn && tick.frame >= this.drumsFrom) for (const hit of tick.hits) this.book(hit, tick.frame);
    }
    while (this.beats.length > 12) this.beats.shift();
  }

  private book(hit: Hit, frame: number): void {
    const source = new Tone.ToneBufferSource({ url: this.kit.get(hit.drum), fadeOut: 0.005 }).connect(this.drumGain);
    const entry = { source, frame };
    this.booked.add(entry);
    source.onended = () => {
      this.booked.delete(entry);
      source.dispose();
    };
    source.start(Math.max(frame / this.rate, Tone.getContext().rawContext.currentTime), 0, undefined, hit.level);
  }

  /** Take back the hits that have not sounded yet. */
  private unbook(): void {
    const now = this.now();
    for (const entry of this.booked) {
      if (entry.frame <= now) continue; // sounding already: let it ring out
      this.booked.delete(entry);
      entry.source.dispose();
    }
  }

  private tell(type: 'drums' | 'loop', details: Record<string, unknown>, frame: number): void {
    this.news(type, details, this.perfMsAt(frame));
  }

  /** When the sound of this frame is heard, on the page's clock. */
  private perfMsAt(frame: number): number {
    const now = performance.now();
    return now + (frame / this.rate - audioTimeAt(now)) * 1000;
  }

  // ---------------------------------------------------------------------------
  //  For the screen
  // ---------------------------------------------------------------------------

  view(): BandView {
    // What reaches the ears now left the sound card a little earlier.
    const heard = audioTimeAt(performance.now()) * this.rate;
    let beat = -1;
    for (const b of this.beats) if (b.frame <= heard) beat = b.inBar;

    const barLength = this.clock.barFrames();
    const beatLength = beatFrames(this.clock.bpm, this.rate);
    let phase: LoopPhase = 'empty';
    let bar = 1;
    if (this.take) {
      phase = heard < this.take.start ? 'waiting' : 'recording';
      bar = Math.floor((heard - this.take.start) / barLength) + 1;
    } else if (this.layers.length > 0) {
      phase = this.loopsOn ? 'playing' : 'stopped';
      bar = Math.floor(Math.max(0, (heard - this.loopOrigin) % this.loopFrames) / barLength) + 1;
    }
    return {
      drumsOn: this.drumsOn,
      beat,
      beatsPerBar: this.clock.beatsPerBar,
      phase,
      layers: this.layers.length,
      maxLayers: this.settings.maxLayers,
      beatsToGo: this.take ? Math.max(0, Math.ceil((this.take.start - heard) / beatLength)) : 0,
      bar: Math.max(1, Math.min(this.bars, bar)),
      bars: this.bars,
      tempoLocked: this.tempoLocked,
      canLoop: this.tape !== null,
    };
  }
}
