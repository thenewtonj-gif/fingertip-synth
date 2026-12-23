// =============================================================================
//  measure/rom-test.ts  -  THE GUIDED RANGE OF MOTION TEST
// =============================================================================
//  WHAT IT DOES
//    Walks the player through a fixed list of hand movements (the "protocol"),
//    one at a time, with a countdown for each. While it runs it:
//      - tells main.ts when each task starts and ends, so the recording gets
//        a "task" event at those moments (the analysis cuts the recording
//        into tasks with them)
//      - measures joint angles live from the RAW world landmarks, and keeps
//        the best values reached, for feedback on screen
//      - hands back a short summary at the end, saved into the info file
//
//    The careful numbers come later, from the saved files, in
//    analysis/python/range_of_motion.py (or the MATLAB twin). The live numbers
//    here are for encouragement and a first look.
//
//  WHY BOTH HANDS AT ONCE
//    It halves the time, and left versus right is the most useful comparison
//    a person can make without a clinic: most problems affect one side.
//
//  TO CHANGE THE TEST
//    Edit ROM_PROTOCOL below: add, remove or reorder tasks, change seconds or
//    wording. Keep the ids the analysis knows (rest, fist, spread, thumb), or
//    add a matching section to the analysis for a new one.
// =============================================================================

import type { BySide, HandFrame, Side } from '../types';
import { SIDES } from '../types';
import type { HandAngles, LongFinger } from './hand-angles';
import { LONG_FINGERS, fingerTotalFlexion, measureHandAngles } from './hand-angles';
import type { GuidedTest, TestView } from './guided-test';
import { REPORT_HINT } from './guided-test';

// ----- The protocol ----------------------------------------------------------------

/** What the live feedback watches during a task. */
export type LiveMeasure = 'none' | 'fist' | 'spread' | 'thumb';

export type RomTask = {
  /** Short id saved into the recording's events. The analysis looks for these. */
  id: string;
  /** Big text on screen. */
  title: string;
  /** What to do, in one or two sentences. */
  instruction: string;
  /** How long the task runs. */
  seconds: number;
  live: LiveMeasure;
};

export type RomProtocol = {
  id: string;
  version: string;
  /** Said once before the first task. */
  setup: string;
  /** Seconds of "get ready" before each task (with its instruction showing). */
  prepareSeconds: number;
  tasks: RomTask[];
};

export const ROM_PROTOCOL: RomProtocol = {
  id: 'hand-range-of-motion',
  version: '1.0',
  setup:
    'Rest your elbows on the table. Hold both hands up, palms towards the camera, fingers pointing up, ' +
    'about 50 cm from the screen. Both whole hands must stay in the picture.',
  prepareSeconds: 4,
  tasks: [
    {
      id: 'rest',
      title: 'Relax',
      instruction: 'Let your fingers relax, loosely open. Keep still.',
      seconds: 5,
      live: 'none',
    },
    {
      id: 'fist',
      title: 'Fist, then open wide',
      instruction: 'Slowly make a tight fist, then open your hand as straight and wide as you can. Keep repeating.',
      seconds: 12,
      live: 'fist',
    },
    {
      id: 'spread',
      title: 'Spread, then close',
      instruction: 'Keep your fingers straight. Spread them as far apart as you can, then squeeze them together. Keep repeating.',
      seconds: 10,
      live: 'spread',
    },
    {
      id: 'thumb',
      title: 'Thumb to each fingertip',
      instruction: 'Touch your thumb tip to your index, middle, ring and pinky tips in turn, then back again. Keep going.',
      seconds: 12,
      live: 'thumb',
    },
  ],
};

/** Thumb tip closer than this to a fingertip (in palm lengths) counts as touching it. */
export const TOUCH_REACH = 0.25;

/** How long the results stay on screen after the test ends. */
const SHOW_RESULTS_MS = 12000;

// ----- What the screen shows ----------------------------------------------------------

/** What the screen shows. The same for every guided test (see guided-test.ts). */
export type RomView = TestView;

// ----- Live bests, per hand ---------------------------------------------------------

type HandBests = {
  frames: number;
  /** Fist task: most and least total bend, averaged over the four fingers. */
  mostBend: number | null;
  leastBend: number | null;
  /** Spread task: widest index-to-pinky angle; widest thumb swing. */
  widestSpread: number | null;
  widestThumb: number | null;
  /** Thumb task: closest reach to each fingertip. */
  closest: Record<LongFinger, number | null>;
};

function emptyBests(): HandBests {
  return {
    frames: 0,
    mostBend: null,
    leastBend: null,
    widestSpread: null,
    widestThumb: null,
    closest: { index: null, middle: null, ring: null, pinky: null },
  };
}

const maxOf = (a: number | null, b: number) => (a === null ? b : Math.max(a, b));
const minOf = (a: number | null, b: number) => (a === null ? b : Math.min(a, b));
const round1 = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);
const round3 = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 1000);

/** Average total bend of the four long fingers (0 = flat hand, about 260 = tight fist). */
function averageBend(angles: HandAngles): number {
  return LONG_FINGERS.reduce((sum, f) => sum + fingerTotalFlexion(angles, f), 0) / LONG_FINGERS.length;
}

// ----- The runner ------------------------------------------------------------------------

/** Called when a task starts or ends; main.ts turns these into recording events. */
export type RomEventSink = (details: { phase: 'start' | 'end'; task: string }) => void;

type Step = { kind: 'prepare' | 'task'; task: RomTask; index: number };

export class RomTest implements GuidedTest {
  readonly id = 'rom';
  readonly silencesMusic = true;
  readonly protocol: RomProtocol;
  private steps: Step[];
  private stepIndex = -1; //            -1 = not running
  private stepStartMs = 0;
  private finishedAtMs: number | null = null;
  private cancelled = false;
  private bests: Record<string, BySide<HandBests>> = {}; // task id -> hand -> bests
  private missing: Side[] = [];
  private currentAngles: BySide<HandAngles> = {};
  private onEvent: RomEventSink;

  constructor(onEvent: RomEventSink, protocol: RomProtocol = ROM_PROTOCOL) {
    this.protocol = protocol;
    this.onEvent = onEvent;
    this.steps = protocol.tasks.flatMap((task, index) => [
      { kind: 'prepare' as const, task, index },
      { kind: 'task' as const, task, index },
    ]);
  }

  /** True from start() until the last task ends (or cancel()). */
  get isRunning(): boolean {
    return this.stepIndex >= 0 && this.finishedAtMs === null;
  }

  /** True while there is anything to show (running, or results still on screen). */
  isVisible(timeMs: number): boolean {
    if (this.isRunning) return true;
    return this.finishedAtMs !== null && timeMs - this.finishedAtMs < SHOW_RESULTS_MS;
  }

  start(timeMs: number): void {
    this.stepIndex = 0;
    this.stepStartMs = timeMs;
    this.finishedAtMs = null;
    this.cancelled = false;
    this.bests = {};
    for (const task of this.protocol.tasks) this.bests[task.id] = {};
  }

  /** Stop early. The results so far are kept. */
  cancel(timeMs: number): void {
    if (!this.isRunning) return;
    const step = this.steps[this.stepIndex];
    if (step.kind === 'task') this.onEvent({ phase: 'end', task: step.task.id });
    this.cancelled = true;
    this.finishedAtMs = timeMs;
  }

  /**
   * Feed one frame. Returns true on the frame where the test finishes, so
   * main.ts knows to stop the recording.
   */
  update(frame: HandFrame): boolean {
    if (!this.isRunning) return false;
    const now = frame.clock.timeMs;

    // Measure each hand that is in view, from the RAW world landmarks.
    this.currentAngles = {};
    for (const side of SIDES) {
      const hand = frame.raw[side];
      if (hand) this.currentAngles[side] = measureHandAngles(hand.worldLandmarks, side);
    }
    this.missing = SIDES.filter((side) => !this.currentAngles[side]);

    // Move on to the next step when this one's time is up.
    let step = this.steps[this.stepIndex];
    const stepSeconds = step.kind === 'prepare' ? this.protocol.prepareSeconds : step.task.seconds;
    if (now - this.stepStartMs >= stepSeconds * 1000) {
      if (step.kind === 'task') this.onEvent({ phase: 'end', task: step.task.id });
      this.stepIndex += 1;
      this.stepStartMs = now;
      if (this.stepIndex >= this.steps.length) {
        this.finishedAtMs = now;
        return true;
      }
      step = this.steps[this.stepIndex];
      if (step.kind === 'task') this.onEvent({ phase: 'start', task: step.task.id });
    }

    if (step.kind === 'task') this.collect(step.task);
    return false;
  }

  /** Keep the best values of this frame for the running task. */
  private collect(task: RomTask): void {
    for (const side of SIDES) {
      const angles = this.currentAngles[side];
      if (!angles) continue;
      const b = (this.bests[task.id][side] ??= emptyBests());
      b.frames += 1;
      const bend = averageBend(angles);
      b.mostBend = maxOf(b.mostBend, bend);
      b.leastBend = minOf(b.leastBend, bend);
      b.widestSpread = maxOf(b.widestSpread, angles.spread.indexPinky);
      b.widestThumb = maxOf(b.widestThumb, angles.thumbAbduction);
      for (const finger of LONG_FINGERS) b.closest[finger] = minOf(b.closest[finger], angles.thumbReach[finger]);
    }
  }

  /** What to draw right now, or null when there is nothing to show. */
  view(timeMs: number): RomView | null {
    if (!this.isVisible(timeMs)) return null;
    const taskCount = this.protocol.tasks.length;

    if (!this.isRunning) {
      return {
        phase: 'done',
        title: this.cancelled ? 'Test stopped' : 'Test finished',
        instruction: REPORT_HINT,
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

    return {
      phase: step.kind,
      title: step.kind === 'prepare' ? `Next: ${step.task.title}` : step.task.title,
      instruction,
      secondsLeft,
      taskNumber: step.index + 1,
      taskCount,
      lines: step.kind === 'task' ? this.liveLines(step.task) : [],
      missing: this.missing,
      hands: SIDES,
    };
  }

  /** Live feedback for the running task: now, and best so far. */
  private liveLines(task: RomTask): string[] {
    const lines: string[] = [];
    for (const side of SIDES) {
      const now = this.currentAngles[side];
      const best = this.bests[task.id][side];
      const name = side === 'left' ? 'Left ' : 'Right';
      if (!now || !best) continue;
      if (task.live === 'fist') {
        lines.push(`${name}  bend now ${averageBend(now).toFixed(0)}°   best fist ${best.mostBend?.toFixed(0)}°   flattest ${best.leastBend?.toFixed(0)}°`);
      } else if (task.live === 'spread') {
        lines.push(`${name}  spread now ${now.spread.indexPinky.toFixed(0)}°   widest ${best.widestSpread?.toFixed(0)}°   thumb ${best.widestThumb?.toFixed(0)}°`);
      } else if (task.live === 'thumb') {
        const ticks = LONG_FINGERS.map((f) => `${f} ${(best.closest[f] ?? 9) < TOUCH_REACH ? '✓' : '·'}`).join('  ');
        lines.push(`${name}  ${ticks}`);
      }
    }
    return lines;
  }

  /** Short results for the screen at the end. */
  private resultLines(): string[] {
    const lines: string[] = [];
    for (const side of SIDES) {
      const fist = this.bests.fist?.[side];
      const spread = this.bests.spread?.[side];
      const thumb = this.bests.thumb?.[side];
      const parts: string[] = [];
      if (fist?.mostBend != null && fist.leastBend != null) parts.push(`fist ${fist.mostBend.toFixed(0)}°, open ${fist.leastBend.toFixed(0)}°`);
      if (spread?.widestSpread != null) parts.push(`spread ${spread.widestSpread.toFixed(0)}°`);
      if (thumb) parts.push(`thumb touched ${LONG_FINGERS.filter((f) => (thumb.closest[f] ?? 9) < TOUCH_REACH).length} of 4`);
      if (parts.length) lines.push(`${side === 'left' ? 'Left ' : 'Right'}  ${parts.join('   ')}`);
    }
    return lines.length ? lines : ['No hands were seen during the tasks.'];
  }

  /** How the angles are measured, saved next to the results. */
  measurementInfo(): Record<string, unknown> {
    return {
      angles: {
        source: 'world landmarks',
        convention: 'degrees; 0 = straight, positive = bent towards the palm, negative = bent backwards',
      },
    };
  }

  /** The live bests, saved into the info file under "measurement.result". */
  summary(): Record<string, unknown> {
    const perTask: Record<string, unknown> = {};
    for (const task of this.protocol.tasks) {
      const hands: Record<string, unknown> = {};
      for (const side of SIDES) {
        const b = this.bests[task.id]?.[side];
        if (!b) continue;
        hands[side] = {
          frames: b.frames,
          mostAverageBendDeg: round1(b.mostBend),
          leastAverageBendDeg: round1(b.leastBend),
          widestIndexPinkySpreadDeg: round1(b.widestSpread),
          widestThumbAbductionDeg: round1(b.widestThumb),
          closestThumbReach: Object.fromEntries(LONG_FINGERS.map((f) => [f, round3(b.closest[f])])),
        };
      }
      perTask[task.id] = hands;
    }
    return { completed: !this.cancelled && this.finishedAtMs !== null, live: perTask };
  }
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] One hand at a time (for a camera that cannot fit both hands).
//    [ ] Spoken or sounded cues, so the player need not watch the screen.
//    [x] Other protocols in the same shape (v0.9: tapping, rhythm, finger
//        independence; see guided-test.ts). Still to do: reaction time.
//    [ ] Compare with the previous session on screen ("5° more than Monday").
// =============================================================================
