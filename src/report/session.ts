// =============================================================================
//  report/session.ts  -  READING A RECORDING
// =============================================================================
//  WHAT THIS FILE DOES
//    Turns the two files of a recording (the ..._frames.csv data file and the
//    ..._meta.json info file) into one Session object that the reports use.
//    It is the twin of analysis/python/load_session.py and, like it, follows
//    docs/DATA_FORMAT.md and nothing else. A recording made a minute ago and
//    a file from last year come in the same way.
// =============================================================================

import { APP_NAME } from '../version';
import type { Point3, Side } from '../types';
import { LANDMARK_NAMES } from '../tracking/hand-model';
import { FORMAT_NAME } from '../recorder/csv-format';
import { measureHandAngles } from '../measure/hand-angles';
import type { HandAngles } from '../measure/hand-angles';

/** The parts of the info file that the reports read. Everything may be missing in an old or damaged file. */
export type SessionMeta = {
  format?: string;
  formatVersion?: string;
  app?: { name?: string; version?: string };
  session?: {
    patientId?: string;
    name?: string;
    startedAt?: string;
    startedLocal?: string;
    utcOffsetMinutes?: number;
    timeZone?: string;
    durationSeconds?: number;
    frameCount?: number;
    notes?: string;
  };
  files?: { frames?: string; meta?: string };
  camera?: { label?: string; width?: number; height?: number };
  columns?: { count?: number };
  events?: SessionEventRecord[];
  measurement?: { test?: string; protocol?: { id?: string; version?: string }; result?: Record<string, unknown> };
};

export type SessionEventRecord = { t_ms: number; type: string; [detail: string]: unknown };

/** Read and check an info file. Throws an Error with a readable message if it is not one of ours. */
export function parseMeta(text: string): SessionMeta {
  let meta: SessionMeta;
  try {
    meta = JSON.parse(text) as SessionMeta;
  } catch {
    throw new Error('The info file (..._meta.json) could not be read.');
  }
  if (meta?.format !== FORMAT_NAME) throw new Error(`This is not a ${APP_NAME} recording.`);
  const major = String(meta.formatVersion ?? '0').split('.')[0];
  if (major !== '1') throw new Error(`This recording uses format ${meta.formatVersion}, which this version of the app cannot read.`);
  return meta;
}

export class Session {
  readonly meta: SessionMeta;
  /** The beginning both file names share. */
  readonly name: string;
  /** Time of every frame, in seconds, starting at 0. */
  readonly t: Float64Array;
  private columns: Map<string, number>;
  private table: Float64Array; // all cells, row after row; NaN = empty
  private angleCache: Partial<Record<Side, (HandAngles | null)[]>> = {};

  constructor(framesCsv: string, meta: SessionMeta, name: string) {
    this.meta = meta;
    this.name = name;
    const lines = framesCsv.split('\n');
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    const header = (lines[0] ?? '').trim().split(',');
    this.columns = new Map(header.map((column, i) => [column, i]));
    const promised = meta.columns?.count;
    if (promised !== undefined && header.length !== promised) {
      throw new Error(`The data file has ${header.length} columns, but its info file says ${promised}.`);
    }
    const width = header.length;
    const rows = Math.max(0, lines.length - 1);
    this.table = new Float64Array(rows * width);
    for (let r = 0; r < rows; r++) {
      const cells = lines[r + 1].split(',');
      for (let c = 0; c < width; c++) {
        const cell = cells[c]?.trim();
        this.table[r * width + c] = cell ? Number(cell) : NaN;
      }
    }
    this.t = this.column('t_ms').map((ms) => ms / 1000);
  }

  /** One column of the data file. */
  column(name: string): Float64Array {
    const c = this.columns.get(name);
    if (c === undefined) throw new Error(`The data file has no column called "${name}".`);
    const width = this.columns.size;
    return Float64Array.from({ length: this.table.length / width }, (_, r) => this.table[r * width + c]);
  }

  get duration(): number {
    return this.t.length > 1 ? this.t[this.t.length - 1] - this.t[0] : 0;
  }

  /** Frames per second actually achieved. */
  get frameRate(): number {
    return this.duration > 0 ? (this.t.length - 1) / this.duration : NaN;
  }

  /** True for every frame in which this hand was found. */
  present(hand: Side): boolean[] {
    return Array.from(this.column(`${hand}_present`), (v) => v === 1);
  }

  /** A point in the picture, in picture heights (so sideways and up-down steps are equal). */
  position(hand: Side, landmark: string): { x: Float64Array; y: Float64Array } {
    const aspect = (this.meta.camera?.width ?? NaN) / (this.meta.camera?.height ?? NaN);
    return { x: this.column(`${hand}_${landmark}_x`).map((x) => x * aspect), y: this.column(`${hand}_${landmark}_y`) };
  }

  /** Distance between two points in the picture, in picture heights. */
  pictureDistance(hand: Side, a: string, b: string): Float64Array {
    const p = this.position(hand, a);
    const q = this.position(hand, b);
    return p.x.map((x, i) => Math.hypot(x - q.x[i], p.y[i] - q.y[i]));
  }

  /** Wrist to middle knuckle in millimetres (the tracker's 3D estimate), frame by frame. */
  palmLengthMm(hand: Side): Float64Array {
    const [ax, ay, az, bx, by, bz] = ['middle_mcp', 'wrist'].flatMap((p) => ['wx', 'wy', 'wz'].map((axis) => this.column(`${hand}_${p}_${axis}`)));
    return ax.map((x, i) => Math.hypot(x - bx[i], ay[i] - by[i], az[i] - bz[i]) * 1000);
  }

  /** All joint angles of one hand, frame by frame (null where the hand was not seen). */
  angles(hand: Side): (HandAngles | null)[] {
    return (this.angleCache[hand] ??= this.measureAngles(hand));
  }

  private measureAngles(hand: Side): (HandAngles | null)[] {
    const world = LANDMARK_NAMES.map((name) => ['wx', 'wy', 'wz'].map((axis) => this.column(`${hand}_${name}_${axis}`)));
    return this.present(hand).map((seen, i) => {
      if (!seen) return null;
      const points: Point3[] = world.map(([x, y, z]) => ({ x: x[i], y: y[i], z: z[i] }));
      return measureHandAngles(points, hand);
    });
  }

  get events(): SessionEventRecord[] {
    return this.meta.events ?? [];
  }

  /** {task: [[start, end], ...]} in seconds, from the guided test's task events. */
  get taskWindows(): Map<string, Span[]> {
    const windows = new Map<string, Span[]>();
    const open = new Map<string, number>();
    const add = (task: string, span: Span) => windows.set(task, [...(windows.get(task) ?? []), span]);
    for (const event of this.events) {
      if (event.type !== 'task') continue;
      const task = String(event.task);
      const time = event.t_ms / 1000;
      if (event.phase === 'start') open.set(task, time);
      else if (event.phase === 'end' && open.has(task)) {
        add(task, [open.get(task)!, time]);
        open.delete(task);
      }
    }
    // A task that never ended (the test was stopped) runs up to the last frame.
    for (const [task, start] of open) add(task, [start, this.t.length ? this.t[this.t.length - 1] : 0]);
    return windows;
  }

  /** Which frames fall inside these stretches of time. */
  framesIn(spans: Span[]): boolean[] {
    return Array.from(this.t, (t) => spans.some(([start, end]) => t >= start && t < end));
  }

  /** Put a signal on an evenly spaced time grid. Gaps longer than maxGap seconds stay missing. */
  resample(values: Float64Array, rate: number, maxGap = 0.25): Float64Array {
    const known: number[] = [];
    values.forEach((v, i) => {
      if (Number.isFinite(v)) known.push(i);
    });
    const grid = this.evenTimes(rate);
    const out = new Float64Array(grid.length).fill(NaN);
    if (known.length < 2) return out;
    let next = 0; // the first known sample after the grid time
    for (let i = 0; i < grid.length; i++) {
      const time = grid[i];
      while (next < known.length && this.t[known[next]] <= time) next += 1;
      if (next === 0) continue; //                   before the first known sample
      const a = known[next - 1];
      if (next === known.length) {
        if (time === this.t[a]) out[i] = values[a];
        continue; //                                 after the last one
      }
      const b = known[next];
      const gap = this.t[b] - this.t[a];
      if (gap <= maxGap) out[i] = values[a] + ((values[b] - values[a]) / gap) * (time - this.t[a]);
    }
    return out;
  }

  /** The times of the even grid used by resample(). */
  evenTimes(rate: number): Float64Array {
    const first = this.t[0];
    const length = Math.ceil((this.t[this.t.length - 1] - first) / (1 / rate));
    return Float64Array.from({ length }, (_, i) => first + i * (1 / rate));
  }
}

/** A stretch of time, [start, end], in seconds. */
export type Span = [start: number, end: number];



// ----- Who and when -----------------------------------------------------------------

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type WhoWhen = {
  patient: string;
  person: string;
  /** Local date "2026-12-20" and time "14:05:03", '' if the file does not say. */
  date: string;
  time: string;
  startedAt: string;
};

const tidy = (text: unknown): string => String(text ?? '').split(/\s+/).filter(Boolean).join(' ');

/** Who a recording belongs to and when it started, as the recording computer's clock showed it. */
export function whoWhen(meta: SessionMeta): WhoWhen {
  const s = meta.session ?? {};
  const local = localStart(s);
  return { patient: tidy(s.patientId), person: tidy(s.name), date: local.slice(0, 10), time: local.slice(11, 19), startedAt: s.startedAt ?? '' };
}

function localStart(s: NonNullable<SessionMeta['session']>): string {
  if (s.startedLocal && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s.startedLocal)) return s.startedLocal;
  const utc = new Date(s.startedAt ?? NaN);
  if (Number.isNaN(utc.getTime())) return '';
  if (typeof s.utcOffsetMinutes === 'number') return new Date(utc.getTime() + s.utcOffsetMinutes * 60000).toISOString().slice(0, 19);
  try {
    // Files from before format 1.2 only name the time zone. (Swedish writes dates as 2026-12-20 14:05:03.)
    return new Intl.DateTimeFormat('sv-SE', { timeZone: s.timeZone ?? 'UTC', dateStyle: 'short', timeStyle: 'medium' }).format(utc).replace(' ', 'T');
  } catch {
    return utc.toISOString().slice(0, 19);
  }
}

/** "2026-12-20" -> "Sun 20 Dec 2026" */
export function longDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  if (!year) return '';
  return `${DAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]} ${day} ${MONTHS[month - 1]} ${year}`;
}

/** "2026-12-20" -> "20 Dec" */
export function shortDate(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]}`;
}

/** "P001 (Alex)", "P001", "Alex" or "". */
export function whoText({ patient, person }: WhoWhen): string {
  return patient && person ? `${patient} (${person})` : patient || person;
}
