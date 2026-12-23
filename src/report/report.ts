// =============================================================================
//  report/report.ts  -  WHAT A REPORT IS MADE OF
// =============================================================================
//  WHAT THIS FILE IS
//    The shapes that every report shares. A report module (report/tests/*.ts)
//    reads a Session and gives back a Report: a list of BLOCKS (text, tables,
//    charts) plus the plain result rows for the CSV file. It never touches the
//    page. ui/report-view.ts and ui/charts.ts turn blocks into something to
//    look at, so a new report needs no drawing code at all.
//
//  TO ADD A REPORT
//    Write report/tests/my-report.ts that exports a ReportModule, and add it to
//    the list in report/index.ts.
// =============================================================================

import type { Side } from '../types';
import type { Session } from './session';

// ----- Charts, described in numbers --------------------------------------------------

/** One line (or row of dots, or set of bars). `side` gives it that hand's colour. */
export type LineSeries = {
  name: string;
  side?: Side;
  points: [x: number, y: number][];
  /** 'line' (default), 'dots', or 'both'. */
  style?: 'line' | 'dots' | 'both';
  /** The usual range (history charts): a bar beside the newest value. */
  usual?: [low: number, high: number] | null;
};

export type LineChart = {
  kind: 'lines';
  title: string;
  xLabel: string;
  yLabel: string;
  series: LineSeries[];
  /** Shaded stretches along the x axis, each with a name. */
  bands?: { from: number; to: number; label?: string }[];
  /** Thin vertical lines (metronome clicks). */
  ticks?: number[];
  /** Horizontal reference lines with a name. */
  limits?: { y: number; label: string }[];
  /** Start the y axis at zero. */
  fromZero?: boolean;
  /** The y axis never zooms in further than this, so small wobbles look small. */
  leastSpan?: number;
  /** Powers of ten on the y axis. */
  logY?: boolean;
  /** Decimals in the hover box. */
  decimals: number;
  /** How to write an x value (default: a number). Used for dates. */
  xText?: (x: number) => string;
  /** Exact places for the x axis labels (default: chosen automatically). */
  xTicks?: number[];
};

export type BarChart = {
  kind: 'bars';
  title: string;
  yLabel: string;
  groups: string[];
  series: { name: string; side?: Side; values: number[] }[];
  limits?: { y: number; label: string }[];
  /** Top of the y axis (default: chosen automatically). */
  max?: number;
  decimals: number;
};

/**
 * Results beside a published normal range. Every row has its own scale, drawn
 * so that all the normal ranges line up: one look shows what is inside.
 */
export type RangeChart = {
  kind: 'ranges';
  title: string;
  rows: {
    label: string;
    /** A second, smaller line: which test. */
    detail: string;
    unit: string;
    decimals: number;
    low: number;
    high: number;
    /** How far outside the range the camera's own error could put a normal hand. */
    margin: number;
    values: { side: Side; value: number }[];
  }[];
};

export type Chart = (LineChart | BarChart | RangeChart) & {
  /** The one chart of this report that the big picture page shows. */
  headline?: boolean;
};

// ----- Blocks ------------------------------------------------------------------------

export type Table = {
  kind: 'table';
  title?: string;
  /** Column headings. The first column holds the row names. */
  columns: string[];
  rows: string[][];
  /** Shade number cells by their size, from 0 to the largest (the finger independence table). */
  shaded?: boolean;
  /** A line under the table. */
  note?: string;
  /** Shut until clicked (long detail tables). */
  folded?: boolean;
};

export type Text = { kind: 'text'; title?: string; lines: string[]; /** 'warning' stands out. */ tone?: 'warning' };

/** A small panel of the big picture page: one test, its main numbers and one chart, or some sentences. */
export type Card = { title: string; note?: string; lines?: string[]; columns?: string[]; rows?: string[][]; chart?: Chart };

export type Links = { kind: 'links'; title: string; items: { text: string; url: string; linkText: string }[] };

export type Block = Text | Table | Links | { kind: 'charts'; charts: Chart[] } | { kind: 'cards'; cards: Card[] };

/** One number of the results file. `statistic` and `frames` are only used by the range of motion report. */
export type ResultRow = { hand: string; task: string; measure: string; value: number; unit: string; statistic?: string; frames?: number };

export type Report = {
  title: string;
  /** The main results in plain sentences. */
  summary: string[];
  blocks: Block[];
  rows: ResultRow[];
  /** Something is wrong with the recording (also shown in the history). */
  problem?: string;
  /** Recordings are only compared in a history within the same condition ("100 BPM"). */
  condition?: string;
};

export type ReportModule = {
  /** The same ids as measurement.test in the info file. */
  id: string;
  /** Name in lists. */
  name: string;
  /** Beginning of the results file name: ..._<fileTag>_results.csv */
  fileTag: string;
  make(session: Session): Report;
};

// ----- Helpers the reports share --------------------------------------------------------

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Ends every report. */
export const NOT_A_DIAGNOSIS =
  'These are estimates from one camera, for fun and for comparing over time. They are not a diagnosis. If something about your hands worries you, ask a doctor, whatever this page says.';

/** A line chart gets sluggish with tens of thousands of points: keep at most `most` of them, evenly picked. */
export function thinned(points: [number, number][], most = 3000): [number, number][] {
  if (points.length <= most) return points;
  const step = Math.ceil(points.length / most);
  return points.filter((_, i) => i % step === 0);
}
