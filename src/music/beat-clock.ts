// =============================================================================
//  music/beat-clock.ts  -  COUNTS THE BEATS (v0.10)
// =============================================================================
//  WHAT THIS MODULE DOES
//    Works out exactly when every beat and every drum hit should sound. The
//    drums and the looper both follow this one clock, which is why a loop
//    never drifts away from the drums.
//
//  TIME IS COUNTED IN SAMPLES
//    A sound card plays a fixed number of tiny steps ("samples") per second,
//    usually 48,000. Every beat here lasts a WHOLE number of samples, so a loop of
//    8 beats is exactly 8 times one beat, with nothing left over to add up.
//
//  TAKES   a beat pattern, a tempo, and "work out everything up to here"
//  GIVES   a list of ticks: when, which drums, and whether a beat starts
//
//  It makes no sound (synth/band.ts does), so it can be tested on its own.
// =============================================================================

/** The drums in the kit (their sounds are made in synth/drum-kit.ts). */
export const DRUM_NAMES = ['kick', 'snare', 'hat', 'openHat', 'clap', 'rim', 'shaker', 'click', 'clickHigh'] as const;
export type DrumName = (typeof DRUM_NAMES)[number];

/** A drum beat, one bar long. The beats themselves are in settings/beats.ts. */
export type BeatPattern = {
  id: string;
  name: string;
  /** Beats in one bar: 4 for most music, 3 for a waltz. */
  beatsPerBar: number;
  /** How many steps each beat is cut into: 4 for most, 3 for a shuffle. */
  stepsPerBeat: number;
  /** 0 = straight. 1 = every second step comes as late as in a triplet. */
  swing?: number;
  /**
   * One line per drum, one character per step:
   *   X loud    x normal    o soft    . nothing      ( | is ignored )
   */
  rows: Partial<Record<DrumName, string>>;
};

/** How hard each character hits. */
const LEVELS: Record<string, number> = { X: 1, x: 0.75, o: 0.35 };

export type Hit = { drum: DrumName; level: number };

/** One moment on the clock at which something happens. */
export type Tick = {
  /** When, in samples on the sound card's clock. */
  frame: number;
  hits: Hit[];
  /** Set when this tick is the start of a beat: 0 = the first beat of the bar. */
  beat?: { inBar: number; beatsPerBar: number };
};

/** The hits on one step of a pattern. */
export function hitsAt(pattern: BeatPattern, step: number): Hit[] {
  const hits: Hit[] = [];
  for (const [drum, row] of Object.entries(pattern.rows) as [DrumName, string][]) {
    const level = LEVELS[row.replaceAll('|', '')[step]];
    if (level) hits.push({ drum, level });
  }
  return hits;
}

/** Length of one beat in whole samples. */
export function beatFrames(bpm: number, sampleRate: number): number {
  return Math.round((sampleRate * 60) / bpm);
}

export class BeatClock {
  /** The tempo. A change is heard from the next beat on. */
  bpm: number;
  private readonly sampleRate: number;
  private pattern: BeatPattern;
  /** A pattern with another bar length waits here for the next bar line. */
  private nextPattern: BeatPattern | null = null;
  private running = false;
  /** The next beat that has not been worked out yet. */
  private next = { frame: 0, inBar: 0 };
  /** Ticks worked out but not handed over yet. */
  private queue: Tick[] = [];

  constructor(sampleRate: number, pattern: BeatPattern, bpm: number) {
    this.sampleRate = sampleRate;
    this.pattern = pattern;
    this.bpm = bpm;
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** Beats in a bar, once any pattern change has come through. */
  get beatsPerBar(): number {
    return (this.nextPattern ?? this.pattern).beatsPerBar;
  }

  /** Begin counting: beat 1 falls on `frame`. */
  start(frame: number): void {
    this.running = true;
    this.next = { frame, inBar: 0 };
    this.queue = [];
    this.takeNextPattern();
  }

  stop(): void {
    this.running = false;
    this.queue = [];
    this.takeNextPattern();
  }

  /** Change the beat: at the next beat, or at the next bar if the bars differ in length. */
  setPattern(pattern: BeatPattern): void {
    if (!this.running || pattern.beatsPerBar === this.pattern.beatsPerBar) {
      this.pattern = pattern;
      this.nextPattern = null;
    } else {
      this.nextPattern = pattern;
    }
  }

  /** Every tick up to `untilFrame` that has not been handed over before. */
  advance(untilFrame: number): Tick[] {
    if (!this.running) return [];
    while (this.next.frame <= untilFrame) this.workOutBeat();
    const count = this.queue.findIndex((tick) => tick.frame > untilFrame);
    return this.queue.splice(0, count === -1 ? this.queue.length : count);
  }

  /** The first bar line at or after `earliest`, if tempo and beat stay as they are now. */
  nextBar(earliest: number): number {
    let { frame, inBar } = this.next;
    let perBar = this.pattern.beatsPerBar;
    const length = beatFrames(this.bpm, this.sampleRate);
    while (inBar !== 0 || frame < earliest) {
      if (inBar === 0) perBar = this.beatsPerBar; // a waiting pattern has come in here
      frame += length;
      inBar = (inBar + 1) % perBar;
    }
    return frame;
  }

  /** Length of one bar in samples, at the present tempo and beat. */
  barFrames(): number {
    return beatFrames(this.bpm, this.sampleRate) * this.beatsPerBar;
  }

  private takeNextPattern(): void {
    if (this.nextPattern) this.pattern = this.nextPattern;
    this.nextPattern = null;
  }

  private workOutBeat(): void {
    if (this.next.inBar === 0) this.takeNextPattern();
    const { frame, inBar } = this.next;
    const { beatsPerBar, stepsPerBeat, swing = 0 } = this.pattern;
    const length = beatFrames(this.bpm, this.sampleRate);
    const stepLength = length / stepsPerBeat;
    for (let step = 0; step < stepsPerBeat; step++) {
      const hits = hitsAt(this.pattern, inBar * stepsPerBeat + step);
      if (step > 0 && hits.length === 0) continue;
      const late = step % 2 === 1 ? (swing * stepLength) / 3 : 0;
      this.queue.push({
        frame: frame + Math.round(step * stepLength + late),
        hits,
        ...(step === 0 ? { beat: { inBar, beatsPerBar } } : {}),
      });
    }
    this.next = { frame: frame + length, inBar: (inBar + 1) % beatsPerBar };
  }
}
