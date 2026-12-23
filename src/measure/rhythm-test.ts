// =============================================================================
//  measure/rhythm-test.ts  -  THE RHYTHM TEST (v0.9)
// =============================================================================
//  WHAT IT IS
//    "Synchronise, then continue", a standard timing test:
//      1. SYNC      A metronome clicks. Tap your index finger on your thumb in
//                   time with it. It keeps going until you press Ready (the
//                   Ready button or the Space bar), so you can take as long as
//                   you need to lock on. (At least 8 s, at most 40 s.)
//      2. CONTINUE  The metronome stops. Keep tapping at the same tempo, by
//                   yourself, for about 12 seconds.
//    It measures how close to the beat the taps were (synchronising), and how
//    well the tempo was held without help: speed drift, and how even the gaps
//    between taps were. Timing problems show up in Parkinson's disease,
//    cerebellar conditions and after a stroke, and also improve with practice.
//
//  TIMING
//    The clicks are scheduled ahead on the sound card's clock, matched to the
//    page's clock, so each click is heard at a known moment. Each click is
//    saved as a "beat" event at the moment it should be heard. Taps are found
//    in the camera frames (thumb-to-index gap, see taps.ts), so at 30 frames
//    a second each tap time is only known to within about 17 ms. Averages
//    over many taps are much better than that.
//
//    The careful numbers come from analysis/python/rhythm.py (or rhythm.m).
// =============================================================================

import type { HandFrame, Side } from '../types';
import { SIDES } from '../types';
import type { StepProtocol, StepTask, TaskEventSink } from './guided-test';
import { StepTest, mean, roundTo, standardDeviation } from './guided-test';
import { TapDetector, tapGap } from './taps';

export const RHYTHM_PROTOCOL: StepProtocol = {
  id: 'rhythm-sync-continue',
  version: '1.2', // raised in i1.04: a task starts with a button, not after a countdown
  setup:
    'Hold one hand up, palm towards the camera, thumb and index finger in the picture. ' +
    'You will tap your index finger on your thumb.',
  settleSeconds: 1,
  tasks: [
    {
      id: 'sync',
      title: 'Tap with the click',
      instruction: 'Tap your index finger on your thumb exactly with each click. When you feel locked on, press Ready (Space). Keep tapping after that!',
      seconds: 40,
      untilReady: true,
      minSeconds: 8,
    },
    {
      id: 'continue',
      title: 'Keep the beat',
      instruction: 'The click has stopped. Keep tapping at the same speed, all by yourself.',
      seconds: 12,
      noPrepare: true,
    },
  ],
};

/** Tempo choices for the menu (beats per minute). */
export const RHYTHM_TEMPOS = [60, 80, 100, 120] as const;

/** Sounds and beat marks go through these, so the test itself needs no sound system. */
export type Metronome = {
  /** Play a click so that it is HEARD at this moment (performance clock, ms). */
  scheduleClick(atPerfMs: number, accent: boolean): void;
  /** Note the beat in the recording, at the moment it is heard. */
  markBeat(atPerfMs: number, beat: number, accent: boolean): void;
};

export type RhythmTapSink = (details: { side: Side; task: string }) => void;

/** How far ahead clicks are booked on the sound card's clock. */
const SCHEDULE_AHEAD_MS = 250;
/** The first click comes this long after the sync task starts. */
const FIRST_BEAT_DELAY_MS = 600;
/** The beat lamp stays lit this long after each beat. */
const FLASH_MS = 110;

type TapRecord = { timeMs: number; perfMs: number; side: Side; task: string };

export class RhythmTest extends StepTest {
  readonly id = 'rhythm';
  protected readonly hasBeatLamp = true;
  private bpm = 100;
  private detectors: Record<Side, TapDetector> = { left: new TapDetector(), right: new TapDetector() };
  private taps: TapRecord[] = [];
  private beats: number[] = []; //            perf ms of each beat booked
  private nextBeatMs: number | null = null; // perf ms of the next beat to book (null = metronome off)
  private beatNumber = 0;
  private syncSeconds = 0;
  private metronome: Metronome;
  private onTap: RhythmTapSink;
  /** The page's clock, ms (replaced in the tests). */
  private now: () => number;

  constructor(
    onEvent: TaskEventSink,
    metronome: Metronome,
    onTap: RhythmTapSink = () => {},
    now: () => number = () => performance.now(),
    protocol: StepProtocol = RHYTHM_PROTOCOL,
  ) {
    super(protocol, onEvent);
    this.metronome = metronome;
    this.onTap = onTap;
    this.now = now;
  }

  /** The metronome speed, beats per minute. Takes effect at the next start. */
  setTempo(bpm: number): void {
    this.bpm = Math.max(30, Math.min(240, bpm));
  }

  get tempo(): number {
    return this.bpm;
  }

  get periodMs(): number {
    return 60000 / this.bpm;
  }

  protected reset(): void {
    this.detectors = { left: new TapDetector(), right: new TapDetector() };
    this.taps = [];
    this.beats = [];
    this.nextBeatMs = null;
    this.beatNumber = 0;
    this.syncSeconds = 0;
  }

  protected onTaskStart(task: StepTask): void {
    if (task.id === 'sync') {
      this.nextBeatMs = this.now() + FIRST_BEAT_DELAY_MS;
      this.bookBeats();
    }
  }

  protected onTaskEnd(task: StepTask, timeMs: number): void {
    if (task.id === 'sync') {
      this.nextBeatMs = null; // the metronome stops (clicks already booked still play)
      this.syncSeconds = this.stepElapsedMs(timeMs) / 1000;
    }
  }

  /** Book every click due in the next SCHEDULE_AHEAD_MS. */
  private bookBeats(): void {
    if (this.nextBeatMs === null) return;
    const horizon = this.now() + SCHEDULE_AHEAD_MS;
    while (this.nextBeatMs <= horizon) {
      const accent = this.beatNumber % 4 === 0;
      this.metronome.scheduleClick(this.nextBeatMs, accent);
      this.metronome.markBeat(this.nextBeatMs, this.beatNumber + 1, accent);
      this.beats.push(this.nextBeatMs);
      this.beatNumber += 1;
      this.nextBeatMs += this.periodMs;
    }
  }

  protected onFrame(frame: HandFrame, task: StepTask | null): void {
    this.bookBeats();
    if (!task) return;
    for (const side of SIDES) {
      const hand = frame.raw[side];
      if (!hand) {
        this.detectors[side].lost();
        continue;
      }
      const tap = this.detectors[side].update(frame.clock.timeMs, tapGap(hand, frame.image.aspect));
      if (tap) {
        this.taps.push({ timeMs: tap.timeMs, perfMs: frame.clock.arrivalMs, side, task: task.id });
        this.onTap({ side, task: task.id });
      }
    }
  }

  /** The hand that tapped more (the one the player is using). */
  private get tappingSide(): Side {
    const count = (side: Side) => this.taps.filter((t) => t.side === side).length;
    return count('left') > count('right') ? 'left' : 'right';
  }

  private tapsIn(taskId: string): TapRecord[] {
    const side = this.tappingSide;
    return this.taps.filter((t) => t.task === taskId && t.side === side);
  }

  /** Tempo (BPM) and evenness of a list of taps. */
  private tempoOf(taps: TapRecord[]): { bpm: number | null; cv: number | null } {
    const gaps = taps.slice(1).map((t, i) => t.timeMs - taps[i].timeMs);
    const m = mean(gaps);
    return { bpm: m ? 60000 / m : null, cv: m && gaps.length > 2 ? (standardDeviation(gaps) ?? 0) / m : null };
  }

  protected watchedSides(): readonly Side[] {
    return [];
  }

  protected flash(): boolean {
    if (this.currentTask?.id !== 'sync') return false;
    const t = this.now();
    return this.beats.some((b) => t >= b && t - b < FLASH_MS);
  }

  protected liveLines(task: StepTask, timeMs: number): string[] {
    const taps = this.tapsIn(task.id);
    const { bpm } = this.tempoOf(taps.slice(-8));
    const tempo = bpm === null ? '-' : bpm.toFixed(0);
    if (task.id === 'sync') {
      const lines = [`metronome ${this.bpm} BPM   your taps ${taps.length}   your tempo ${tempo} BPM`];
      const wait = Math.ceil((task.minSeconds ?? 0) - this.stepElapsedMs(timeMs) / 1000);
      if (wait > 0) lines.push(`Ready works in ${wait} s`);
      return lines;
    }
    return [`target ${this.bpm} BPM   your taps ${taps.length}   your tempo ${tempo} BPM`];
  }

  protected resultLines(): string[] {
    const sync = this.tempoOf(this.tapsIn('sync'));
    const cont = this.tempoOf(this.tapsIn('continue'));
    if (!this.tapsIn('continue').length && !this.tapsIn('sync').length) return ['No taps were seen.'];
    const lines = [`Metronome ${this.bpm} BPM, ${this.tappingSide} hand`];
    if (sync.bpm !== null) lines.push(`With the click   ${sync.bpm.toFixed(1)} BPM`);
    if (cont.bpm !== null) {
      const off = ((cont.bpm / this.bpm - 1) * 100).toFixed(1);
      lines.push(`On your own      ${cont.bpm.toFixed(1)} BPM (${Number(off) >= 0 ? '+' : ''}${off}%)   evenness ${cont.cv !== null ? (cont.cv * 100).toFixed(1) + '% variation' : '-'}`);
    }
    return lines;
  }

  protected result(): Record<string, unknown> {
    const sync = this.tempoOf(this.tapsIn('sync'));
    const cont = this.tempoOf(this.tapsIn('continue'));
    return {
      tempoBpm: this.bpm,
      periodMs: roundTo(this.periodMs, 3),
      beats: this.beats.length,
      syncSeconds: roundTo(this.syncSeconds, 2),
      live: {
        side: this.tappingSide,
        syncTaps: this.tapsIn('sync').length,
        continueTaps: this.tapsIn('continue').length,
        syncTempoBpm: roundTo(sync.bpm, 2),
        continueTempoBpm: roundTo(cont.bpm, 2),
        continueIntervalCv: roundTo(cont.cv, 4),
      },
    };
  }

  measurementInfo(): Record<string, unknown> {
    return {
      beats: 'each "beat" event is stamped at the moment the click should be heard (sound card output time, mapped to the frame clock)',
      taps: 'thumb tip to index tip gap, same rule as the tapping test (see taps in the tapping protocol)',
    };
  }
}
