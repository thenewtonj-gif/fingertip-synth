// =============================================================================
//  ui/report-window.ts  -  THE REPORTS WINDOW
// =============================================================================
//  WHAT THIS MODULE DOES
//    Shows, in a window on top of the instrument:
//      - the list of recordings kept in this browser, person by person
//      - the report of one recording
//      - one person's tests over time (the history)
//      - one person's big picture: all tests on one page (the overview)
//    and lets you print them, save the numbers, save the recording's files,
//    add recordings from files, and delete recordings.
//
//  WHERE THINGS COME FROM
//    recorder/library.ts   keeps the recordings
//    report/               does all the measuring and writes the words
//    ui/charts.ts          draws the charts
//    This file only puts them on the page. Text goes in as text, never as
//    HTML, because names and notes come from files that anybody could make.
// =============================================================================

import type { Person, RecordingLibrary, StoredRecording } from '../recorder/library';
import { pairFiles, peopleIn } from '../recorder/library';
import { fileSafeName, saveFilesToDownloads } from '../recorder/recorder';
import { reportFor, resultsCsv, stoppedEarly, testName, testOf } from '../report/index';
import type { LeftOut } from '../report/history';
import { historyCsv, makeHistory } from '../report/history';
import type { OverviewEntry } from '../report/overview';
import { headlineOf, makeOverview, overviewCsv } from '../report/overview';
import type { Block, Card, Report } from '../report/report';
import { NOT_A_DIAGNOSIS } from '../report/report';
import { Session, longDate, whoText, whoWhen } from '../report/session';
import { drawChart } from './charts';

type Child = Node | string;

/** Make an element: el('p', 'hint', 'some text'). */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...children);
  return element;
}

function button(text: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', '', text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** A button that asks once more before it does something that cannot be undone. */
function carefulButton(text: string, question: string, action: () => void): HTMLButtonElement {
  let sure = false;
  const b = button(text, () => {
    if (sure) return action();
    sure = true;
    b.textContent = question;
    b.classList.add('danger');
    setTimeout(() => {
      sure = false;
      b.textContent = text;
      b.classList.remove('danger');
    }, 4000);
  });
  return b;
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const personName = (person: Person): string => person.label || 'No ID or name';

export class ReportWindow {
  private dialog = document.getElementById('report-window') as HTMLDialogElement;
  private library: RecordingLibrary;
  private downloadGapMs: number;
  /** Counts the pages shown, so that a slow history does not replace a page opened after it. */
  private page = 0;

  constructor(library: RecordingLibrary, downloadGapMs: number) {
    this.library = library;
    this.downloadGapMs = downloadGapMs;
  }

  /** Call this whenever the window closes. (i1.02) */
  onClose(action: () => void): void {
    this.dialog.addEventListener('close', action);
  }

  get isOpen(): boolean {
    return this.dialog.open;
  }

  // ---------------------------------------------------------------------------
  //  The list of recordings
  // ---------------------------------------------------------------------------

  async openList(message = ''): Promise<void> {
    const page = this.show([], el('p', 'hint', 'Loading ...'));
    const recordings = await this.library.list();
    if (page !== this.page) return;

    const picker = el('input');
    picker.type = 'file';
    picker.multiple = true;
    picker.accept = '.csv,.json';
    picker.hidden = true;
    picker.addEventListener('change', () => void this.addFiles([...(picker.files ?? [])]));

    const body: Child[] = [el('h1', '', 'Reports')];
    if (message) body.push(el('p', 'notice', message));
    if (!recordings.length) {
      body.push(el('p', '', 'No recordings yet. Do a test under Measure, or press Start recording, and it appears here.'));
    }
    for (const person of peopleIn(recordings)) body.push(this.personBlock(person));
    body.push(
      el('h2', '', 'Recordings from another computer'),
      el('p', '', 'Choose the files of one or more recordings. Each recording is two files, ending in _frames.csv and _meta.json: choose both. They are read on this computer and not uploaded.'),
      button('Add recordings from files', () => picker.click()),
      picker,
    );
    if (recordings.length) {
      body.push(
        el('h2', '', 'Clean up'),
        el('p', '', 'Deletes the recordings in this browser. Files in Downloads are not touched.'),
        carefulButton('Delete all recordings', `Really delete all ${recordings.length}?`, () => void this.remove(recordings)),
      );
    }
    this.show([], ...body);
  }

  private personBlock(person: Person): HTMLElement {
    const section = el('section', 'person');
    const tests = person.recordings.filter((r) => testOf(r.meta) !== 'play');
    const head = el('div', 'person-head', el('h2', '', personName(person)));
    if (tests.length) head.append(button('Big picture', () => void this.openOverview(person)));
    if (tests.length > 1) head.append(button('Tests over time', () => void this.openHistory(person)));
    section.append(head);
    const table = el('table', 'recordings');
    for (const recording of person.recordings) {
      const { person: name, date, time } = whoWhen(recording.meta);
      const seconds = recording.meta.session?.durationSeconds ?? 0;
      const title = testName(testOf(recording.meta)) + (stoppedEarly(recording.meta) ? ' (stopped early)' : '');
      table.append(
        el('tr', '',
          el('td', '', el('b', '', title), person.kind === 'id' && name ? ` ${name}` : ''),
          el('td', '', `${longDate(date)}, ${time.slice(0, 5)}`),
          el('td', 'number', `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`),
          el('td', 'actions',
            button('Report', () => void this.openReport(recording.id)),
            button('Save files', () => void this.saveFiles(recording)),
            carefulButton('Delete', 'Really delete?', () => void this.remove([recording])),
          ),
        ),
      );
    }
    section.append(table);
    return section;
  }

  private async remove(recordings: StoredRecording[]): Promise<void> {
    await this.library.remove(recordings.map((r) => r.id));
    await this.openList(recordings.length === 1 ? 'Deleted.' : `Deleted ${recordings.length} recordings.`);
  }

  private async saveFiles(recording: StoredRecording): Promise<void> {
    try {
      const frames = await this.library.frames(recording.id);
      saveFilesToDownloads(
        [
          { contents: new Blob([frames], { type: 'text/csv' }), fileName: `${recording.name}_frames.csv` },
          { contents: new Blob([recording.metaText], { type: 'application/json' }), fileName: `${recording.name}_meta.json` },
        ],
        this.downloadGapMs,
      );
    } catch (error) {
      await this.openList(messageOf(error));
    }
  }

  private async addFiles(files: File[]): Promise<void> {
    const { pairs, alone } = pairFiles(files);
    const problems = alone.map((name) => `${name} was left out: its partner file is missing, or it is not a recording.`);
    let added = 0;
    let lost = false;
    for (const pair of pairs) {
      try {
        const metaText = await pair.meta.text();
        const { recording, kept } = await this.library.add(pair.name, metaText, pair.frames);
        try {
          new Session(await this.library.frames(recording.id), recording.meta, recording.name); // is the data file whole?
        } catch (error) {
          await this.library.remove([recording.id]);
          throw error;
        }
        added += 1;
        lost ||= !kept;
      } catch (error) {
        problems.push(`${pair.name}: ${messageOf(error)}`);
      }
    }
    const parts = [`Added ${added} recording${added === 1 ? '' : 's'}.`, ...problems];
    if (lost) parts.push('This browser cannot keep them after the page closes.');
    await this.openList(parts.join(' '));
  }

  // ---------------------------------------------------------------------------
  //  One report
  // ---------------------------------------------------------------------------

  async openReport(id: string): Promise<void> {
    const page = this.show([], el('p', 'hint', 'Measuring ...'));
    try {
      const recording = (await this.library.list()).find((r) => r.id === id);
      if (!recording) throw new Error('This recording has been deleted.');
      const session = await this.load(recording);
      if (page !== this.page) return;
      const module = reportFor(recording.meta);
      const report = module.make(session);
      const who = whoWhen(recording.meta);
      const heading = [whoText(who), [longDate(who.date), who.time.slice(0, 5)].filter(Boolean).join(', ')].filter(Boolean).join('  ·  ');
      const details = [`${session.duration.toFixed(0)} seconds, ${Number.isFinite(session.frameRate) ? session.frameRate.toFixed(0) : '?'} pictures a second`];
      if (stoppedEarly(recording.meta)) details.push('The test was stopped early, so parts may be missing.');
      if (recording.meta.session?.notes) details.push(`Notes: ${recording.meta.session.notes}`);
      const tools = [
        button('Save the numbers', () => this.saveText(resultsCsv(session, report), `${recording.name}_${module.fileTag}_results.csv`)),
        button('Save the recording', () => void this.saveFiles(recording)),
      ];
      const person = peopleIn(await this.library.list()).find((p) => p.recordings.some((r) => r.id === id));
      if (page !== this.page) return;
      if (!report.rows.length) tools.shift();
      if (person && testOf(recording.meta) !== 'play') tools.unshift(button('Big picture', () => void this.openOverview(person)));
      this.showReport(report, heading, details, tools);
    } catch (error) {
      if (page === this.page) this.show([this.backButton()], el('h1', '', 'This report could not be made'), el('p', '', messageOf(error)));
    }
  }

  private async load(recording: StoredRecording): Promise<Session> {
    return new Session(await this.library.frames(recording.id), recording.meta, recording.name);
  }

  // ---------------------------------------------------------------------------
  //  One person's tests over time
  // ---------------------------------------------------------------------------

  async openHistory(person: Person): Promise<void> {
    const measured = await this.measureAll(person);
    if (!measured) return;
    const { entries, leftOut } = measured;
    const report = makeHistory(entries, leftOut);
    const tools = [button('Save the numbers', () => this.saveText(historyCsv(person.label, entries), `fingertip_${fileSafeName(person.label) || 'history'}_history_days.csv`))];
    this.showReport(report, personName(person), ['Tests on the same day are averaged.'], entries.length ? tools : []);
  }

  // ---------------------------------------------------------------------------
  //  The big picture: all of one person's tests on one page
  // ---------------------------------------------------------------------------

  async openOverview(person: Person): Promise<void> {
    const measured = await this.measureAll(person);
    if (!measured) return;
    const { entries, leftOut } = measured;
    const report = makeOverview(entries, leftOut);
    const tools = [button('Save the numbers', () => this.saveText(overviewCsv(person.label, entries), `fingertip_${fileSafeName(person.label) || 'person'}_big_picture.csv`))];
    this.showReport(report, personName(person), ['The newest finished test of each kind.'], entries.length ? tools : []);
  }

  /** Measure every test of a person, oldest first, showing the progress. Null if another page was opened meanwhile. */
  private async measureAll(person: Person): Promise<{ entries: OverviewEntry[]; leftOut: LeftOut[] } | null> {
    const status = el('p', 'hint', 'Measuring ...');
    const page = this.show([this.backButton()], status);
    const tests = person.recordings.filter((r) => testOf(r.meta) !== 'play').reverse(); // oldest first
    const entries: OverviewEntry[] = [];
    const leftOut: LeftOut[] = [];
    for (const [i, recording] of tests.entries()) {
      status.textContent = `Measuring ${i + 1} of ${tests.length} ...`;
      const test = testOf(recording.meta);
      const { date, time, person: name } = whoWhen(recording.meta);
      const skip = (reason: string) => leftOut.push({ test, date, time, reason });
      if (!date) skip('no date in the file');
      else if (stoppedEarly(recording.meta)) skip('stopped before the end');
      else {
        try {
          const session = await this.load(recording);
          const report = reportFor(recording.meta).make(session);
          if (report.rows.length) entries.push({ test, condition: report.condition ?? '', date, time, person: name, rate: session.frameRate, rows: report.rows, problem: report.problem, chart: headlineOf(report) });
          else skip('nothing could be measured');
        } catch {
          skip('could not be read'); // one damaged file must not hide the rest
        }
      }
      await new Promise((resolve) => setTimeout(resolve)); // let the page show the progress
      if (page !== this.page) return null;
    }
    return { entries, leftOut };
  }

  // ---------------------------------------------------------------------------
  //  Putting a report on the page
  // ---------------------------------------------------------------------------

  private showReport(report: Report, heading: string, details: string[], tools: HTMLElement[]): void {
    const print = button('Print or save as PDF', () => {
      for (const fold of this.dialog.querySelectorAll('details')) fold.open = true;
      window.print();
    });
    this.show(
      [this.backButton(), ...tools, print],
      el('h1', '', report.title),
      el('p', 'who', heading),
      el('p', 'hint', ...details.flatMap((d, i) => (i ? [el('br'), d] : [d]))),
      ...(report.summary.length ? [el('div', 'summary', ...report.summary.map((line) => el('p', '', line)))] : []),
      ...report.blocks.map(drawBlock),
      el('p', 'small-print', NOT_A_DIAGNOSIS),
    );
  }

  private backButton(): HTMLButtonElement {
    return button('All recordings', () => void this.openList());
  }

  private saveText(text: string, fileName: string): void {
    saveFilesToDownloads([{ contents: new Blob([text], { type: 'text/csv' }), fileName }], 0);
  }

  /** Replace what the window shows (and open it). Returns the new page's number. */
  private show(tools: HTMLElement[], ...body: Child[]): number {
    const close = button('Close', () => this.dialog.close());
    close.className = 'close';
    this.dialog.replaceChildren(el('div', 'window-bar', ...tools, close), el('div', 'paper', ...body));
    if (!this.dialog.open) this.dialog.showModal();
    this.dialog.scrollTop = 0;
    this.page += 1;
    return this.page;
  }
}

function drawCard(card: Card): HTMLElement {
  const parts: HTMLElement[] = [el('h2', '', card.title, ...(card.note ? [el('span', 'hint', card.note)] : []))];
  if (card.lines) parts.push(...card.lines.map((line) => el('p', '', line)));
  if (card.rows) {
    const table = el('table', 'results');
    table.append(el('tr', '', ...(card.columns ?? []).map((name) => el('th', '', name))));
    for (const row of card.rows) table.append(el('tr', '', ...row.map((text, i) => el(i === 0 ? 'th' : 'td', '', text))));
    parts.push(table);
  }
  if (card.chart) parts.push(drawChart(card.chart));
  return el('section', 'card', ...parts);
}

/** A link to another website; only https addresses written in this app's own code get here. */
function link(text: string, url: string): HTMLAnchorElement {
  const a = el('a', '', text);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noreferrer';
  return a;
}

function drawBlock(block: Block): HTMLElement {
  if (block.kind === 'cards') return el('div', 'cards', ...block.cards.map(drawCard));
  if (block.kind === 'links') return el('section', 'small-print', el('h2', '', block.title), ...block.items.map(({ text, url, linkText }) => el('p', '', `${text} `, link(linkText, url))));
  if (block.kind === 'charts') return el('div', 'charts', ...block.charts.map(drawChart));
  if (block.kind === 'text') {
    return el('section', block.tone === 'warning' ? 'warning' : '', ...(block.title ? [el('h2', '', block.title)] : []), ...block.lines.map((line) => el('p', '', line)));
  }

  const largest = Math.max(0, ...block.rows.flatMap((row) => row.slice(1).map(Number).filter(Number.isFinite)));
  const table = el('table', 'results');
  table.append(el('thead', '', el('tr', '', ...block.columns.map((name) => el('th', '', name)))));
  table.append(
    el('tbody', '', ...block.rows.map((row) =>
      el('tr', '', ...row.map((text, i) => {
        const cell = el(i === 0 ? 'th' : 'td', '', text);
        // One hue, light to dark; never so dark that the number cannot be read.
        if (block.shaded && i > 0 && largest > 0 && Number.isFinite(Number(text))) cell.style.background = `rgba(42, 120, 214, ${((Number(text) / largest) * 0.45).toFixed(2)})`;
        return cell;
      })),
    )),
  );
  const parts: HTMLElement[] = [el('div', 'table-scroll', table), ...(block.note ? [el('p', 'hint', block.note)] : [])];
  if (block.folded) return el('details', '', el('summary', '', block.title ?? 'Details'), ...parts);
  return el('section', '', ...(block.title ? [el('h2', '', block.title)] : []), ...parts);
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Give a recording an ID afterwards, or move it to another person.
//    [ ] Two recordings side by side.
//    [ ] Save all recordings of a person as one zip file.
// =============================================================================
