// =============================================================================
//  views/medical.ts  -  THE MEDICAL VIEW: "CLINIC SCREEN"
// =============================================================================
//  WHAT IT SHOWS
//    Top      who is being tested, which hand, and whether the camera sees
//             well enough (judged all the time, by the setup check's rules)
//    Left     the five tests as a checklist, then results and notes
//    Middle   the instructions in large type, and the picture
//    Right    joint angles, live
//    Bottom   "Not a diagnosis"
//
//  The hands make no music here, except while the steadiness test runs, which
//  measures you while you play. The rhythm test still clicks.
//
//  It measures nothing itself: tests are in measure/, reports in report/.
// =============================================================================

import type { CheckResult, SetupCheckSettings, SetupSample } from '../measure/setup-check';
import { judgeSetup, sampleSetup } from '../measure/setup-check';
import { LONG_FINGERS, fingerTotalFlexion, measureHandAngles } from '../measure/hand-angles';
import type { StoredRecording } from '../recorder/library';
import { personWith } from '../recorder/library';
import { stoppedEarly, testOf } from '../report/index';
import { longDate, whoWhen } from '../report/session';
import type { Side } from '../types';
import { SIDES } from '../types';
import type { TestChoice } from '../ui/controls';
import type { Moment, ScreenView } from './view';

export type MedicalTest = TestChoice | 'tremor';

/** What the view asks of the rest of the app. */
export type MedicalLinks = {
  recordings(): Promise<StoredRecording[]>;
  who(): { id: string; name: string };
  /** Start this test, or stop it if it is the one running. */
  toggleTest(test: MedicalTest): void;
  /** Stop the test that is running. */
  stopTest(): void;
  openReport(recordingId: string): void;
  openBigPicture(): void;
  openHistory(): void;
  openAll(): void;
};

/** The hands a test is about, in words. */
export function handsText(hands: readonly Side[] | undefined): string {
  if (!hands) return '\u2013';
  if (hands.length === 1) return hands[0] === 'left' ? 'Left hand' : 'Right hand';
  return hands.length ? 'Both hands' : 'Either hand';
}

/** For one person: the newest finished recording of each test. */
export function newestTests(recordings: readonly StoredRecording[]): Partial<Record<string, StoredRecording>> {
  const newest: Partial<Record<string, StoredRecording>> = {};
  for (const recording of recordings) if (!stoppedEarly(recording.meta)) newest[testOf(recording.meta)] ??= recording; // (they come newest first)
  return newest;
}

/** The date here and now, written like the dates in the recordings: 2026-12-22. */
function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const byId = (id: string) => document.getElementById(id) as HTMLElement;

function setText(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** How much of the recent past the camera check looks at, and how often it is refreshed. */
const WATCH_MS = 2500;
const REFRESH_MS = 400;
const SHOWN_CHECKS = ['light', 'hands', 'distance', 'frameRate'];
const MARKS = { good: '\u2713', 'so-so': '!', poor: '\u2715' };

export class MedicalView implements ScreenView {
  readonly id = 'medical';
  readonly name = 'Medical';
  readonly showsInstructions = true;
  private readonly links: MedicalLinks;
  private readonly checks: SetupCheckSettings;
  private readonly rows = [...document.querySelectorAll<HTMLElement>('[data-test]')];
  private readonly resultButtons = ['medical-big-picture', 'medical-history'].map((id) => byId(id) as HTMLButtonElement);
  private readonly card = byId('medical-card');
  private readonly quality = byId('medical-quality');
  private readonly advice = byId('medical-advice');
  private samples: { at: number; sample: SetupSample }[] = [];
  private brightness: number | null = null;
  private lastRefresh = 0;
  private running: Moment['running'] | undefined; // undefined = no frame yet: the camera is off
  private newest: Partial<Record<string, StoredRecording>> = {};

  constructor(links: MedicalLinks, checks: SetupCheckSettings) {
    this.links = links;
    this.checks = checks;
    for (const row of this.rows) {
      const test = row.dataset.test as MedicalTest;
      row.querySelector('.start-test')!.addEventListener('click', (event) => {
        (event.currentTarget as HTMLElement).blur(); // so that Space never presses it again
        links.toggleTest(test);
      });
      row.querySelector('.see-report')!.addEventListener('click', () => this.newest[test] && links.openReport(this.newest[test].id));
    }
    this.resultButtons[0].addEventListener('click', () => links.openBigPicture());
    this.resultButtons[1].addEventListener('click', () => links.openHistory());
    byId('medical-stop').addEventListener('click', () => links.stopTest());
    byId('medical-all').addEventListener('click', () => links.openAll());
    this.showButtons();
  }

  visuals(running: Moment['running']) {
    // The steadiness test is played, so then the keyboard is needed.
    if (running === 'tremor') return { showNumbers: false };
    return { showGrid: false, showTrails: false, showNumbers: false, showPiano: false, dimCamera: 0 };
  }

  playsMusic(running: Moment['running']): boolean {
    return running === 'tremor';
  }

  /** Which tests has this person done? */
  refresh(): void {
    void this.links.recordings().then((all) => {
      const { id, name } = this.links.who();
      const mine = personWith(all, id, name)?.recordings ?? [];
      this.newest = newestTests(mine);
      const days = new Set(mine.filter((r) => testOf(r.meta) !== 'play').map((r) => whoWhen(r.meta).date));
      this.resultButtons[0].disabled = days.size === 0;
      this.resultButtons[1].disabled = days.size < 2;
      byId('medical-who-hint').hidden = id !== '' || name !== '';
      setText(byId('medical-date'), longDate(today()));
      for (const row of this.rows) {
        const recording = this.newest[row.dataset.test!];
        const date = recording ? whoWhen(recording.meta).date : '';
        const isToday = date === today();
        row.classList.toggle('done', isToday);
        setText(row.querySelector('.mark')!, isToday ? '\u2713' : '');
        setText(row.querySelector('.when')!, isToday ? 'Done today' : date ? `Last done ${longDate(date)}` : 'Not done yet');
        (row.querySelector('.see-report') as HTMLElement).hidden = !recording;
      }
    });
  }

  onFrame(moment: Moment): void {
    if (this.running !== moment.running) {
      this.running = moment.running;
      this.showButtons();
    }
    this.showInstructions(moment);

    const now = moment.frame.clock.arrivalMs;
    this.samples.push({ at: now, sample: sampleSetup(moment.frame, this.brightness, moment.trackingMs, this.checks.edgeMargin) });
    while (this.samples[0].at < now - WATCH_MS) this.samples.shift();
    if (now - this.lastRefresh < REFRESH_MS) return;
    this.lastRefresh = now;
    this.brightness = moment.brightness();
    this.showQuality(judgeSetup(this.samples.map((s) => s.sample), this.checks, moment.banner?.view.hands));
    this.showAngles(moment);
  }

  /** The buttons in the list: only one test at a time, and none before the camera runs. */
  private showButtons(): void {
    for (const row of this.rows) {
      const button = row.querySelector<HTMLButtonElement>('.start-test')!;
      const isRunning = this.running === row.dataset.test;
      button.disabled = this.running === undefined || (!!this.running && !isRunning);
      setText(button, isRunning ? 'Stop' : row.dataset.test === 'tremor' ? 'Start' : 'Open');
      row.classList.toggle('running', isRunning);
    }
  }

  private showInstructions({ banner, frame, running }: Moment): void {
    const view = banner?.view;
    const done = view?.phase === 'done';
    this.card.dataset.phase = view?.phase ?? 'idle';
    // (The steadiness test has its clock in the title; here the countdown shows it.)
    setText(byId('medical-title'), view?.title.replace(/\s+\d+:\d\d$/, '') ?? 'Ready when you are');
    this.card.classList.toggle('long', (view?.instruction.length ?? 0) > 110);
    setText(
      byId('medical-instruction'),
      !view
        ? 'Choose a test on the left. Hold both hands up, palms to the camera.'
        : done
          ? banner?.of === 'test' ? 'The recording is saved. "Report" beside the test opens its report.' : ''
          : view.instruction,
    );
    const lines = [...(view?.lines ?? []), ...(view?.missing ?? []).map((side) => `${side === 'left' ? 'Left' : 'Right'} hand not in the picture`)];
    setText(byId('medical-lines'), lines.filter(Boolean).join('\n'));
    const minutes = view && view.secondsLeft >= 100 ? `${Math.floor(view.secondsLeft / 60)}:${String(view.secondsLeft % 60).padStart(2, '0')}` : '';
    setText(byId('medical-countdown'), !view || done || view.waitingFor ? '' : minutes || String(view.secondsLeft));
    setText(byId('medical-step'), view && !done && view.taskCount > 1 ? `Part ${view.taskNumber} of ${view.taskCount}` : '');
    // One place on the card starts and stops: Start while a task waits for it, Stop once it is pressed.
    const pressable = !done && (view?.waitingFor === 'start' || view?.waitingFor === 'ready');
    byId('medical-ready').hidden = !pressable;
    byId('medical-stop').hidden = !view || done || pressable || banner?.of !== 'test';
    const lamp = byId('medical-lamp');
    lamp.hidden = view?.flash === undefined || view.phase !== 'task';
    lamp.classList.toggle('on', view?.flash === true);

    const hands = !view || done ? undefined : (view.hands ?? (running === 'tremor' ? SIDES : undefined));
    const seen = SIDES.filter((side) => frame.raw[side]);
    setText(byId('medical-hand'), hands ? handsText(hands) : seen.length ? `${handsText(seen)} in view` : 'No hand in view');
  }

  private showQuality(results: CheckResult[]): void {
    const shown = SHOWN_CHECKS.map((id) => results.find((r) => r.id === id)!);
    if (this.quality.childElementCount !== shown.length) this.quality.replaceChildren(...shown.map(() => document.createElement('li')));
    shown.forEach((result, i) => {
      const chip = this.quality.children[i];
      chip.className = `check-${result.status}`;
      setText(chip, `${MARKS[result.status]} ${result.label}`);
      chip.setAttribute('title', `${result.value}. ${result.advice}`);
    });
    const worst = shown.find((r) => r.status === 'poor') ?? shown.find((r) => r.status === 'so-so');
    setText(this.advice, worst ? worst.advice : 'The camera sees well.');
  }

  /** Bend of every finger joint, from the raw 3D points (the same measure as the range of motion test). */
  private showAngles({ frame }: Moment): void {
    for (const side of SIDES) {
      const world = frame.raw[side]?.worldLandmarks;
      const angles = world ? measureHandAngles(world, side) : null;
      const table = byId(`angles-${side}`);
      table.classList.toggle('absent', !angles);
      const cells = table.querySelectorAll('td');
      const values = angles
        ? [
            ...LONG_FINGERS.flatMap((f) => [angles.flexion[f].mcp, angles.flexion[f].pip, angles.flexion[f].dip, fingerTotalFlexion(angles, f)]),
            angles.thumbFlexion.mcp, angles.thumbFlexion.ip,
            angles.spread.indexPinky,
          ]
        : [];
      cells.forEach((cell, i) => setText(cell, values[i] === undefined ? '\u2013' : `${Math.round(values[i])}\u00b0`));
    }
  }
}
