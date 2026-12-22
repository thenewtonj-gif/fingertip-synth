// =============================================================================
//  recorder/recorder.ts  -  MODULE 9: RECORDER
// =============================================================================
//  WHAT THIS MODULE DOES
//    While recording, keeps one line of text per camera frame with the RAW,
//    untouched hand positions and their timestamps. When you stop, it gives
//    you two files:
//
//      fingertip_<date>_<time>_frames.csv   the data: one row per frame
//      fingertip_<date>_<time>_meta.json    the session info: camera, frame
//                                           rate, settings, your notes, markers
//
//    The browser and the analysis tools never talk to each other. They only
//    share these files, which follow docs/DATA_FORMAT.md. That is the hook
//    for every measurement and biomedical module to come.
//
//  TAKES   every HandFrame while recording, plus facts about the session
//  GIVES   two files (as "Blobs", the browser's word for file contents)
//
//  WHAT IS DELIBERATELY NOT SAVED
//    Smoothed positions, features, controls and notes. Those all depend on
//    tunable settings. Analysis should start from raw measurements and apply
//    its own, documented processing.
// =============================================================================

import type { HandFrame, TimeSource } from '../types';
import { LANDMARK_NAMES } from '../tracking/hand-model';
import type { TimeOrigin } from './csv-format';
import { CSV_COLUMNS, FORMAT_NAME, FORMAT_VERSION, HAND_STATUS_COLUMNS, IMAGE_AXES, TIMING_COLUMNS, WORLD_AXES, csvHeader, csvRow } from './csv-format';

// -----------------------------------------------------------------------------
//  Settings this module understands
// -----------------------------------------------------------------------------

export type RecorderSettings = {
  /** Digits after the decimal point for coordinates. 5 is finer than the tracker's noise. */
  decimals: number;
  /**
   * Recording stops by itself after this many minutes. The data is held in
   * memory until you stop, so very long takes would eventually fill it up.
   */
  maxMinutes: number;
  /**
   * Pause in milliseconds between saving the data file and the info file.
   * Safari cancels a download when a second one starts straight away, which
   * is why v0.1 only saved the info file there. A short pause fixes that.
   */
  downloadGapMs: number;
};

// -----------------------------------------------------------------------------
//  Facts about the session, supplied by main.ts when recording starts
// -----------------------------------------------------------------------------

export type SessionFacts = {
  /**
   * The name typed into the Name box (v0.7, format 1.2): whose hands these
   * are, or any label for the take. '' = none. It goes into the info file and
   * into the file names, so recordings sort by person.
   */
  name?: string;
  /**
   * The patient ID (v0.11, format 1.6): the same text on every recording of
   * one person, so their tests can be followed over time. '' = none. When
   * there is one it goes into the file names INSTEAD of the name.
   */
  patientId?: string;
  /** The latest setup check (v0.8, format 1.3): light, frame rate, hands. Leave out if none ran. */
  setupCheck?: Record<string, unknown> | null;
  /** Name and version of this app. */
  app: { name: string; version: string };
  /** The camera as it really runs, and what was asked for. */
  camera: { label: string; width: number; height: number; frameRate: number | null; requested: unknown };
  /** How the tracker is set up. */
  tracking: Record<string, unknown>;
  /** How the instrument is set up: mapping, layout, key, scale, sound, smoothing ... */
  instrument: Record<string, unknown>;
};

/** Something worth remembering that happened during the recording. */
export type SessionEvent = {
  /** When, in ms since the first recorded frame (same clock as the t_ms column). */
  t_ms: number;
  /** What kind of event: 'marker', 'setting' ... */
  type: string;
  /** Any further details. */
  [detail: string]: unknown;
};

/** What stop() hands back. */
export type RecordedSession = {
  /** File names, ready to use. */
  framesFileName: string;
  metaFileName: string;
  /** File contents. */
  frames: Blob;
  meta: Blob;
  /** A few numbers for the screen. */
  frameCount: number;
  durationSeconds: number;
  meanFrameRate: number;
};

// -----------------------------------------------------------------------------
//  Recorder
// -----------------------------------------------------------------------------

export class Recorder {
  private settings: RecorderSettings;

  private recording = false;
  private rows: string[] = []; //                  one finished line of text per frame
  private events: SessionEvent[] = [];
  private facts: SessionFacts | null = null;
  private startedAt: Date | null = null; //        wall-clock time when recording began
  private origin: TimeOrigin | null = null; //     times of the first recorded frame
  private lastTimeMs = 0; //                       frame time of the newest row
  private smallestDelayMs = Infinity; //            smallest (arrival - frame time) seen, for addEventAt
  private timeSource: TimeSource | null = null;
  private firstFrameDelayMs: number | null = null;

  constructor(settings: RecorderSettings) {
    this.settings = settings;
  }

  /** Is a recording running right now? */
  get isRecording(): boolean {
    return this.recording;
  }

  /** How many frames have been recorded so far. */
  get frameCount(): number {
    return this.rows.length;
  }

  /** Seconds of data recorded so far. */
  get elapsedSeconds(): number {
    return this.origin ? (this.lastTimeMs - this.origin.timeMs) / 1000 : 0;
  }

  /** How many markers have been set in this recording so far. */
  get markerCount(): number {
    return this.events.filter((event) => event.type === 'marker').length;
  }

  /** Begin a new recording. */
  start(facts: SessionFacts): void {
    this.recording = true;
    this.rows = [];
    this.events = [];
    this.facts = facts;
    this.startedAt = new Date();
    this.origin = null; // set by the first frame that arrives
    this.lastTimeMs = 0;
    this.smallestDelayMs = Infinity;
    this.timeSource = null;
    this.firstFrameDelayMs = null;
  }

  /**
   * Add one frame. Call this for every frame; it does nothing unless recording.
   * Returns false when the time limit has been reached and it is time to stop.
   */
  addFrame(frame: HandFrame): boolean {
    if (!this.recording) return true;

    // The first recorded frame defines time zero for the whole file.
    if (this.origin === null) {
      this.origin = { timeMs: frame.clock.timeMs, arrivalMs: frame.clock.arrivalMs };
      this.timeSource = frame.clock.timeSource;
      // With a true capture timestamp we can tell how old the picture already
      // was when it reached our code (camera and browser delay).
      this.firstFrameDelayMs = frame.clock.timeSource === 'capture' ? frame.clock.arrivalMs - frame.clock.timeMs : null;
    }

    this.rows.push(csvRow(frame, this.rows.length, this.origin, this.settings.decimals));
    this.lastTimeMs = frame.clock.timeMs;
    this.smallestDelayMs = Math.min(this.smallestDelayMs, frame.clock.arrivalMs - frame.clock.timeMs);

    return this.elapsedSeconds < this.settings.maxMinutes * 60;
  }

  /**
   * Note down something that happened (a marker you set, a setting you changed),
   * stamped with the current recording time. Does nothing unless recording.
   */
  addEvent(type: string, details: Record<string, unknown> = {}): void {
    if (!this.recording || !this.origin) return;
    this.events.push({ t_ms: round(this.lastTimeMs - this.origin.timeMs, 3), type, ...details });
  }

  /**
   * Note down something that happens at a known moment on the PAGE'S clock
   * (performance.now()), such as a metronome click (v0.9). It is stamped on
   * the frame clock (t_ms) so it lines up with the frames, and the page-clock
   * time is kept too (t_arrival_ms, the same clock as that column).
   *
   * With 'capture' or 'arrival' timing the frame clock IS the page's clock,
   * so t_ms is exact. With 'media' timing the two clocks are matched using the
   * smallest delay seen between a picture's video time and its arrival, which
   * can leave the event a few tens of ms late compared with the frames.
   */
  addEventAt(type: string, atPerfMs: number, details: Record<string, unknown> = {}): void {
    if (!this.recording || !this.origin) return;
    const sameClock = this.timeSource === 'capture' || this.timeSource === 'arrival';
    const frameClockMs = sameClock ? atPerfMs : atPerfMs - (Number.isFinite(this.smallestDelayMs) ? this.smallestDelayMs : 0);
    this.events.push({
      t_ms: round(frameClockMs - this.origin.timeMs, 3),
      type,
      t_arrival_ms: round(atPerfMs - this.origin.arrivalMs, 3),
      ...details,
    });
  }

  /**
   * Finish the recording and build the two files.
   * @param notes   free text typed by the user, saved into the info file
   * @param addOns  results that add-ons want saved into the info file
   * @param measurement  since format 1.1: the guided test that was run (its
   *                     protocol and live results), or nothing for free playing
   */
  stop(notes: string, addOns: Record<string, unknown> = {}, measurement?: Record<string, unknown>): RecordedSession | null {
    if (!this.recording) return null;
    this.recording = false;

    const startedAt = this.startedAt ?? new Date();
    const frameCount = this.rows.length;
    const durationSeconds = this.elapsedSeconds;
    // Frames per second actually achieved: (frames - 1) gaps over the duration.
    const meanFrameRate = durationSeconds > 0 ? (frameCount - 1) / durationSeconds : 0;

    const name = (this.facts?.name ?? '').trim();
    const patientId = (this.facts?.patientId ?? '').trim();
    const nameTag = fileSafeName(patientId || name); // with an ID, the name stays out of the file names
    const baseName = nameTag ? `fingertip_${nameTag}_${fileStamp(startedAt)}` : `fingertip_${fileStamp(startedAt)}`;
    const framesFileName = `${baseName}_frames.csv`;
    const metaFileName = `${baseName}_meta.json`;

    // ----- the data file: header line, then every row ---------------------------
    const lines = [csvHeader(), ...this.rows];
    const frames = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' });

    // ----- the info file ---------------------------------------------------------
    const info = {
      format: FORMAT_NAME,
      formatVersion: FORMAT_VERSION,
      app: this.facts?.app,
      session: {
        id: fileStamp(startedAt),
        patientId, // since format 1.6: the Patient ID box ('' = none)
        name, // since format 1.2: the Name box ('' = none)
        startedAt: startedAt.toISOString(), // universal time (UTC)
        startedLocal: localStamp(startedAt), // since 1.2: the same moment on the computer's clock
        utcOffsetMinutes: -startedAt.getTimezoneOffset(), // since 1.2: local time minus UTC, e.g. 60 in Paris in winter
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        durationSeconds: round(durationSeconds, 3),
        frameCount,
        meanFrameRate: round(meanFrameRate, 3),
        notes,
      },
      files: { frames: framesFileName, meta: metaFileName },
      timing: {
        unit: 'milliseconds since the first recorded frame',
        source: this.timeSource, // which clock t_ms uses: 'capture', 'media' or 'arrival'
        firstFrameDelayMs: this.firstFrameDelayMs === null ? null : round(this.firstFrameDelayMs, 3),
      },
      camera: this.facts?.camera,
      setupCheck: this.facts?.setupCheck ?? null, // since format 1.3: the latest setup check, or null
      tracking: this.facts?.tracking,
      coordinates: {
        image: 'x and y are fractions of the camera picture (0..1), x from its left edge, y from its top edge, NOT mirrored. z is depth relative to the wrist on the same scale as x; negative is closer to the camera.',
        world: 'wx, wy, wz are metres measured from the centre of the hand, as estimated by the tracker.',
        hands: "left and right are the player's own left and right hands.",
      },
      columns: {
        count: CSV_COLUMNS.length,
        timing: TIMING_COLUMNS,
        perHandStatus: HAND_STATUS_COLUMNS,
        landmarks: LANDMARK_NAMES,
        imageAxes: IMAGE_AXES,
        worldAxes: WORLD_AXES,
        pattern: '{hand}_{landmark}_{axis}, for example left_index_tip_x',
      },
      instrument: this.facts?.instrument,
      events: [...this.events].sort((a, b) => a.t_ms - b.t_ms), // in time order (beats are booked ahead)
      addOns,
      ...(measurement ? { measurement } : {}),
      browser: typeof navigator === 'undefined' ? 'unknown' : navigator.userAgent,
    };
    // JSON.stringify(..., null, 2) writes the info as indented, readable text.
    const meta = new Blob([JSON.stringify(info, null, 2) + '\n'], { type: 'application/json' });

    this.rows = []; // free the memory

    return { framesFileName, metaFileName, frames, meta, frameCount, durationSeconds, meanFrameRate };
  }
}

/** A date as text that is safe in file names: 2026-12-19 17:51:06 -> "20261219_175106". */
function fileStamp(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}` +
    `_${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`
  );
}

/**
 * The local date and time as ISO 8601 text without a time zone:
 * "2026-12-20T14:05:03". This is what the computer's clock showed.
 */
export function localStamp(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}` +
    `T${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`
  );
}

/**
 * A name made safe for file names: letters and digits kept (accents
 * dropped), everything else becomes "-", at most 30 characters.
 * "Alex N." -> "Alex-N", "  " -> "".
 */
export function fileSafeName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // accents: é -> e
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/g, '');
}

/** Round to a number of decimals, staying a number (not text). */
function round(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/**
 * Save file contents to the user's Downloads folder, as if they had clicked a
 * download link. Returns the temporary address of the contents, so the page
 * can also show a link for saving it again.
 */
export function saveToDownloads(contents: Blob, fileName: string): string {
  const address = URL.createObjectURL(contents); // a temporary address for the contents
  clickDownloadLink(address, fileName);
  return address;
}

/** "Click" an invisible download link for an address made by URL.createObjectURL. */
export function clickDownloadLink(address: string, fileName: string): void {
  const link = document.createElement('a');
  link.href = address;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  // Remove the link a moment later, not at once: some browsers (Safari) are
  // still starting the download when click() returns.
  setTimeout(() => link.remove(), 1000);
}

/** One file to save: its contents and its name. */
export type FileToSave = { contents: Blob; fileName: string };

/**
 * Save SEVERAL files to the Downloads folder, one after another with a pause
 * of `gapMs` between them.
 *
 * WHY THE PAUSE
 *   Chrome saves two downloads started at the same moment (after asking once
 *   whether the page may download several files). Safari does not: the
 *   second download cancels the first. In v0.1 that is why only the info
 *   file (the second one) arrived in Safari. Spacing them out fixes it.
 *
 * Returns the temporary addresses straight away (in the same order as the
 * files), so the page can show "save again" links while the downloads run.
 *
 * @param click  the function that starts one download. Tests pass a fake one.
 */
export function saveFilesToDownloads(
  files: FileToSave[],
  gapMs: number,
  click: (address: string, fileName: string) => void = clickDownloadLink,
): string[] {
  const addresses = files.map((file) => URL.createObjectURL(file.contents));
  files.forEach((file, i) => {
    if (i === 0) click(addresses[0], file.fileName); // the first one at once, while the click still counts
    else setTimeout(() => click(addresses[i], file.fileName), i * gapMs);
  });
  return addresses;
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Write to disk while recording (File System Access API or IndexedDB),
//        so sessions can be hours long and survive a closed tab.
//    [ ] A session library inside the app: list, rename, export, delete.
//    [ ] A third file with note and gesture events, to line up what was
//        PLAYED with how the hand MOVED.
//    [ ] Record the camera video alongside the data, for checking by eye.
//    [ ] Standard test routines (e.g. "tap index and thumb for 15 seconds")
//        that start and stop the recording and label it by themselves.
//    [ ] Live streaming of the same rows to Python over a local WebSocket,
//        for real-time biofeedback. Same format, sent live instead of saved.
// =============================================================================
