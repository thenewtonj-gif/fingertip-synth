// =============================================================================
//  measure/tremor-session.ts  -  TREMOR AND STEADINESS WHILE PLAYING (v0.9)
// =============================================================================
//  WHAT IT IS
//    "The big test". No exercises: you just PLAY the instrument as usual for
//    1 to 5 minutes, with the sound on, and the recording is analysed
//    afterwards for tremor (small, fast, rhythmic shaking) and steadiness.
//
//    Playing music is a much nicer way to collect a few minutes of hand
//    movement than holding still, and it captures the hands while they are
//    busy (action tremor) and while they hover (posture tremor).
//
//  HOW THE ANALYSIS SEPARATES TREMOR FROM PLAYING
//    Playing movements are slow (mostly below 3 Hz, about 3 times a second).
//    Tremor is faster: about 4 to 6 Hz in Parkinson's disease, 4 to 12 Hz in
//    essential tremor, 8 to 12 Hz for the normal "physiological" tremor
//    everybody has. The analysis (analysis/python/tremor.py, tremor.m) keeps
//    only the movement faster than 3.5 Hz and measures its strength (in mm)
//    and its main frequency, minute by minute and for each hand.
//
//    The camera limits this. At 30 frames a second nothing faster than 15 Hz
//    can be seen at all, and 10 to 12 Hz is unreliable. Tracker jitter also
//    looks like a tiny tremor, so very small values (well under 1 mm) mean
//    "nothing measurable", not "exactly this much". A 60 or 120 fps camera
//    makes this test much better.
//
//  THIS FILE
//    Only runs the clock: starts, counts down, ends the recording, and shows
//    a small timer in the corner. Nothing is measured live.
// =============================================================================

import type { HandFrame, Side } from '../types';
import { SIDES } from '../types';
import type { GuidedTest, TestView } from './guided-test';
import { roundTo } from './guided-test';

export const TREMOR_MINUTES = [1, 2, 3, 5] as const;

export const TREMOR_PROTOCOL = {
  id: 'tremor-while-playing',
  version: '1.0',
  setup: 'Play the instrument as you normally would, with your hands in the picture. Any sound or mode is fine.',
  minutes: 2,
};

const SHOW_DONE_MS = 6000;

export class TremorSession implements GuidedTest {
  readonly id = 'tremor';
  readonly silencesMusic = false;
  protocol = { ...TREMOR_PROTOCOL };
  private startMs: number | null = null;
  private finishedAtMs: number | null = null;
  private cancelled = false;
  private frames = 0;
  private seen: Record<Side, number> = { left: 0, right: 0 };
  private lastMs = 0;

  /** How long the recording lasts. Takes effect at the next start. */
  setMinutes(minutes: number): void {
    this.protocol = { ...this.protocol, minutes: Math.max(0.25, Math.min(10, minutes)) };
  }

  get minutes(): number {
    return this.protocol.minutes;
  }

  get isRunning(): boolean {
    return this.startMs !== null && this.finishedAtMs === null;
  }

  start(timeMs: number): void {
    this.startMs = timeMs;
    this.lastMs = timeMs;
    this.finishedAtMs = null;
    this.cancelled = false;
    this.frames = 0;
    this.seen = { left: 0, right: 0 };
  }

  cancel(timeMs: number): void {
    if (!this.isRunning) return;
    this.cancelled = true;
    this.finishedAtMs = timeMs;
  }

  update(frame: HandFrame): boolean {
    if (!this.isRunning || this.startMs === null) return false;
    this.lastMs = frame.clock.timeMs;
    this.frames += 1;
    for (const side of SIDES) if (frame.raw[side]) this.seen[side] += 1;
    if (frame.clock.timeMs - this.startMs >= this.protocol.minutes * 60000) {
      this.finishedAtMs = frame.clock.timeMs;
      return true;
    }
    return false;
  }

  private seenText(): string {
    if (!this.frames) return '';
    return SIDES.map((s) => `${s} hand seen ${Math.round((this.seen[s] / this.frames) * 100)}%`).join('   ');
  }

  view(timeMs: number): TestView | null {
    if (this.startMs === null) return null;
    if (!this.isRunning) {
      if (this.finishedAtMs === null || timeMs - this.finishedAtMs > SHOW_DONE_MS) return null;
      return {
        phase: 'done',
        title: this.cancelled ? 'Tremor recording stopped' : 'Tremor recording saved',
        instruction: 'Its report is under Reports in the panel.',
        secondsLeft: 0,
        taskNumber: 1,
        taskCount: 1,
        lines: [this.seenText()],
        missing: [],
        compact: true,
      };
    }
    const left = Math.max(0, Math.ceil(this.protocol.minutes * 60 - (timeMs - this.startMs) / 1000));
    return {
      phase: 'task',
      title: `Tremor recording  ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`,
      instruction: 'Keep playing, hands in the picture.',
      secondsLeft: left,
      taskNumber: 1,
      taskCount: 1,
      lines: [this.seenText()],
      missing: [],
      compact: true,
    };
  }

  summary(): Record<string, unknown> {
    const seconds = this.startMs === null ? 0 : ((this.finishedAtMs ?? this.lastMs) - this.startMs) / 1000;
    return {
      completed: !this.cancelled && this.finishedAtMs !== null,
      seconds: roundTo(seconds, 1),
      handSeenFraction: Object.fromEntries(SIDES.map((s) => [s, this.frames ? roundTo(this.seen[s] / this.frames, 3) : null])),
    };
  }

  measurementInfo(): Record<string, unknown> {
    return {
      tremor: {
        signal: 'landmark positions in the picture, converted to mm with the world/picture palm length ratio',
        band: 'movement faster than 3.5 Hz (playing is mostly slower than 3 Hz), up to just under half the frame rate',
        caveat: 'at 30 fps only tremor below about 12 Hz can be measured; tracker jitter sets a floor near a few tenths of a mm',
      },
    };
  }
}
