// =============================================================================
//  measure/guided-test.ts  -  WHAT EVERY GUIDED TEST LOOKS LIKE (v0.9)
// =============================================================================
//  WHAT THIS FILE IS
//    Two things that the tests share:
//
//    1. GuidedTest: the few things main.ts needs from any test (start, stop,
//       one frame at a time, what to draw, what to save). The range of motion
//       test (v0.6) and the four v0.9 tests all have this shape, so main.ts
//       runs them all the same way.
//
//    2. StepTest: a ready-made runner for tests that are a list of tasks,
//       each with a "get ready" countdown in front of it. A new test only
//       fills in what is special about it (what to measure, what to show).
//       A task can also run "until ready": it lasts until the player presses
//       Ready (used by the rhythm test, whose metronome plays until then).
//
//  THE TESTS (v0.9)
//      rom-test.ts           range of motion (v0.6)
//      tapping-test.ts       finger tapping, speed and size
//      rhythm-test.ts        metronome, then keep the beat alone
//      independence-test.ts  move one finger, keep the others still
//      tremor-session.ts     tremor and steadiness while playing (not a
//                            StepTest: it is a timed recording with music on)
// =============================================================================

import type { HandFrame, Side } from '../types';
import { SIDES } from '../types';

// ----- What the screen shows --------------------------------------------------------

export type TestView = {
  /** 'prepare' = get ready for the task; 'task' = doing it; 'done' = results. */
  phase: 'prepare' | 'task' | 'done';
  title: string;
  instruction: string;
  /** Whole seconds left in this step (0 when done, or when the step waits for Ready). */
  secondsLeft: number;
  /** 1-based task number, and how many tasks there are. */
  taskNumber: number;
  taskCount: number;
  /** Lines of live feedback, or of results when done. */
  lines: string[];
  /** Hands that are not in the picture right now (only while a task runs). */
  missing: Side[];
  /** Which hands this step is about ([] = whichever you like). Left out when it has no say. (i1.02) */
  hands?: readonly Side[];
  /** A small box in the corner instead of the big banner (the tremor recording). */
  compact?: boolean;
  /** Light up the beat lamp this frame (the rhythm test's visual metronome). */
  flash?: boolean;
  /** Show "press Ready" instead of a countdown. */
  waitingForReady?: boolean;
};

/** Called when a task starts or ends; main.ts turns these into recording events. */
export type TaskEventSink = (details: { phase: 'start' | 'end'; task: string }) => void;

// ----- What main.ts needs from any test ------------------------------------------------

export interface GuidedTest {
  /** Short id: 'rom', 'tapping', 'rhythm', 'independence'. */
  readonly id: string;
  /** The task list and its wording, saved into the info file as "measurement.protocol". */
  readonly protocol: { id: string; version: string };
  /** True from start() until the test ends (or cancel()). */
  readonly isRunning: boolean;
  /** True if the instrument should be quiet while the test runs. */
  readonly silencesMusic: boolean;
  start(timeMs: number): void;
  /** Stop early. The results so far are kept. */
  cancel(timeMs: number): void;
  /** Feed one frame. Returns true on the frame where the test finishes. */
  update(frame: HandFrame): boolean;
  /** What to draw right now, or null when there is nothing to show. */
  view(timeMs: number): TestView | null;
  /** The live results, saved into the info file as "measurement.result". */
  summary(): Record<string, unknown>;
  /** Extra facts for "measurement" (for example how angles are measured). */
  measurementInfo?(): Record<string, unknown>;
  /** The Ready button (or Space). Only some tests listen. */
  ready?(timeMs: number): boolean;
}

// ----- A test made of tasks ------------------------------------------------------------

export type StepTask = {
  /** Short id saved into the recording's events. The analysis looks for these. */
  id: string;
  /** Big text on screen. */
  title: string;
  /** What to do, in one or two sentences. */
  instruction: string;
  /** How long the task runs (for an untilReady task: the longest it may run). */
  seconds: number;
  /** Runs until the player presses Ready (but at least minSeconds). */
  untilReady?: boolean;
  /** For an untilReady task: Ready is ignored before this many seconds. */
  minSeconds?: number;
  /** Start straight after the previous task, with no "get ready" step. */
  noPrepare?: boolean;
};

export type StepProtocol = {
  id: string;
  version: string;
  /** Said once before the first task. */
  setup: string;
  /** Seconds of "get ready" before each task (with its instruction showing). */
  prepareSeconds: number;
  tasks: StepTask[];
};

/** How to get the full report, shown when a test ends (web version: the app makes it itself). */
export const REPORT_HINT = 'The recording is saved. Its report is under Reports in the panel.';

/** How long the results stay on screen after a test ends. */
export const SHOW_RESULTS_MS = 12000;

type Step = { kind: 'prepare' | 'task'; task: StepTask; index: number };

/**
 * The runner. A test extends it and fills in the "hooks" further down
 * (onTaskStart, onFrame, liveLines, resultLines, result). The runner does the
 * clock, the steps, the task events and the screen text.
 */
export abstract class StepTest implements GuidedTest {
  abstract readonly id: string;
  readonly silencesMusic: boolean = true;
  /** Show the beat lamp (the rhythm test). */
  protected readonly hasBeatLamp: boolean = false;
  readonly protocol: StepProtocol;
  protected readonly onEvent: TaskEventSink;
  private steps: Step[];
  private stepIndex = -1; //  -1 = not running
  private stepStartMs = 0;
  private readyPressed = false;
  private finishedAtMs: number | null = null;
  protected cancelled = false;
  /** Hands missing from the picture in the latest frame. */
  protected missing: Side[] = [];

  constructor(protocol: StepProtocol, onEvent: TaskEventSink) {
    this.protocol = protocol;
    this.onEvent = onEvent;
    this.steps = protocol.tasks.flatMap((task, index) => [
      ...(task.noPrepare && index > 0 ? [] : [{ kind: 'prepare' as const, task, index }]),
      { kind: 'task' as const, task, index },
    ]);
  }

  get isRunning(): boolean {
    return this.stepIndex >= 0 && this.finishedAtMs === null;
  }

  isVisible(timeMs: number): boolean {
    if (this.isRunning) return true;
    return this.finishedAtMs !== null && timeMs - this.finishedAtMs < SHOW_RESULTS_MS;
  }

  /** The task that is running now (not during "get ready"), or null. */
  protected get currentTask(): StepTask | null {
    if (!this.isRunning) return null;
    const step = this.steps[this.stepIndex];
    return step.kind === 'task' ? step.task : null;
  }

  /** Milliseconds since the current step began. */
  protected stepElapsedMs(timeMs: number): number {
    return timeMs - this.stepStartMs;
  }

  start(timeMs: number): void {
    this.stepIndex = 0;
    this.stepStartMs = timeMs;
    this.finishedAtMs = null;
    this.cancelled = false;
    this.readyPressed = false;
    this.missing = [];
    this.reset();
  }

  cancel(timeMs: number): void {
    if (!this.isRunning) return;
    const step = this.steps[this.stepIndex];
    if (step.kind === 'task') this.endTask(step.task, timeMs);
    this.cancelled = true;
    this.finishedAtMs = timeMs;
  }

  /** The Ready button: ends an untilReady task once its minimum time has passed. Returns false if too early. */
  ready(timeMs: number): boolean {
    const task = this.currentTask;
    if (!task?.untilReady) return false;
    if (timeMs - this.stepStartMs < (task.minSeconds ?? 0) * 1000) return false; // too early
    this.readyPressed = true;
    return true;
  }

  /** True while the running task waits for the Ready button. */
  get waitingForReady(): boolean {
    return !!this.currentTask?.untilReady;
  }

  update(frame: HandFrame): boolean {
    if (!this.isRunning) return false;
    const now = frame.clock.timeMs;
    this.missing = SIDES.filter((side) => !frame.raw[side]);

    let step = this.steps[this.stepIndex];
    const stepSeconds = step.kind === 'prepare' ? this.protocol.prepareSeconds : step.task.seconds;
    const timeUp = now - this.stepStartMs >= stepSeconds * 1000;
    const readyNow = step.kind === 'task' && step.task.untilReady && this.readyPressed;
    if (timeUp || readyNow) {
      if (step.kind === 'task') this.endTask(step.task, now);
      this.readyPressed = false;
      this.stepIndex += 1;
      this.stepStartMs = now;
      if (this.stepIndex >= this.steps.length) {
        this.finishedAtMs = now;
        return true;
      }
      step = this.steps[this.stepIndex];
      if (step.kind === 'task') {
        this.onEvent({ phase: 'start', task: step.task.id });
        this.onTaskStart(step.task, frame);
      }
    }

    this.onFrame(frame, step.kind === 'task' ? step.task : null, step.kind === 'prepare' ? step.task : null);
    return false;
  }

  private endTask(task: StepTask, timeMs: number): void {
    this.onEvent({ phase: 'end', task: task.id });
    this.onTaskEnd(task, timeMs);
  }

  view(timeMs: number): TestView | null {
    if (!this.isVisible(timeMs)) return null;
    const taskCount = this.protocol.tasks.length;

    if (!this.isRunning) {
      return {
        phase: 'done',
        title: this.cancelled ? 'Test stopped' : 'Test finished',
        instruction: this.doneText(),
        secondsLeft: 0,
        taskNumber: taskCount,
        taskCount,
        lines: this.resultLines(),
        missing: [],
      };
    }

    const step = this.steps[this.stepIndex];
    const stepSeconds = step.kind === 'prepare' ? this.protocol.prepareSeconds : step.task.seconds;
    const secondsLeft = Math.max(0, Math.ceil(stepSeconds - (timeMs - this.stepStartMs) / 1000));
    const instruction =
      step.kind === 'prepare' && step.index === 0 ? `${this.protocol.setup}  Then: ${step.task.instruction}` : step.task.instruction;
    const waiting = step.kind === 'task' && !!step.task.untilReady;

    return {
      phase: step.kind,
      title: step.kind === 'prepare' ? `Next: ${step.task.title}` : step.task.title,
      instruction,
      secondsLeft: waiting ? 0 : secondsLeft,
      taskNumber: step.index + 1,
      taskCount,
      lines: step.kind === 'task' ? this.liveLines(step.task, timeMs) : [],
      missing: this.missing.filter((side) => this.watchedSides(step.task).includes(side)),
      hands: this.watchedSides(step.task),
      flash: this.hasBeatLamp ? this.flash(timeMs) : undefined,
      waitingForReady: waiting,
    };
  }

  summary(): Record<string, unknown> {
    return { completed: !this.cancelled && this.finishedAtMs !== null, ...this.result() };
  }

  // ----- Hooks for the test to fill in ------------------------------------------------

  /** Clear the live results (called by start()). */
  protected abstract reset(): void;
  /** A task has just begun. */
  protected onTaskStart(_task: StepTask, _frame: HandFrame): void {}
  /** A task has just ended (time up, Ready, or stopped). */
  protected onTaskEnd(_task: StepTask, _timeMs: number): void {}
  /** One frame. `task` is the running task (null while getting ready). */
  protected abstract onFrame(frame: HandFrame, task: StepTask | null, preparing: StepTask | null): void;
  /** Live feedback lines while a task runs. */
  protected abstract liveLines(task: StepTask, timeMs: number): string[];
  /** Results at the end. */
  protected abstract resultLines(): string[];
  /** The live results for the info file. */
  protected abstract result(): Record<string, unknown>;
  /** Text under "Test finished". */
  protected doneText(): string {
    return REPORT_HINT;
  }
  /** Which hands a task needs (only those are reported missing). */
  protected watchedSides(_task: StepTask): readonly Side[] {
    return SIDES;
  }
  /** The beat lamp (rhythm test). */
  protected flash(_timeMs: number): boolean {
    return false;
  }
}

// ----- Small number helpers the tests share -------------------------------------------

export const mean = (values: readonly number[]): number | null =>
  values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;

export function standardDeviation(values: readonly number[]): number | null {
  const m = mean(values);
  if (m === null || values.length < 2) return null;
  return Math.sqrt(values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1));
}

export const roundTo = (value: number | null, places: number): number | null =>
  value === null || !Number.isFinite(value) ? null : Math.round(value * 10 ** places) / 10 ** places;
