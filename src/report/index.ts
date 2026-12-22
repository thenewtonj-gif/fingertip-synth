// =============================================================================
//  report/index.ts  -  THE LIST OF REPORTS
// =============================================================================
//  To add a report: write a ReportModule in report/tests/ and add it to REPORTS.
//  Everything else (the report window, saving, the history) finds it here.
// =============================================================================

import type { Report, ReportModule, ResultRow } from './report';
import type { Session, SessionMeta } from './session';
import { whoWhen } from './session';
import { romReport } from './tests/rom';
import { tappingReport } from './tests/tapping';
import { rhythmReport } from './tests/rhythm';
import { independenceReport } from './tests/independence';
import { tremorReport } from './tests/tremor';

export const REPORTS: readonly ReportModule[] = [romReport, tappingReport, rhythmReport, independenceReport, tremorReport];

/** Which test made this recording: an id from REPORTS, or 'play' for free playing. */
export function testOf(meta: SessionMeta): string {
  const test = meta.measurement?.test;
  if (REPORTS.some((r) => r.id === test)) return test!;
  if (meta.measurement?.protocol?.id === 'hand-range-of-motion') return 'rom'; // recordings from before 0.9
  return 'play';
}

/** Any recording can be checked for steadiness, so free playing gets that report. */
export function reportFor(meta: SessionMeta): ReportModule {
  const test = testOf(meta);
  return REPORTS.find((r) => r.id === test) ?? tremorReport;
}

export function testName(test: string): string {
  return REPORTS.find((r) => r.id === test)?.name ?? 'Free playing';
}

/** Was the test stopped before its end? */
export const stoppedEarly = (meta: SessionMeta): boolean => meta.measurement?.result?.completed === false;

/** One CSV cell. Quotes are needed when the text itself holds a comma or a quote. */
export function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * The results file: one number per row, with the person and the date on every
 * row. The same columns as the files the Python reports write, so both kinds
 * can be pasted into one table.
 */
export function resultsCsv(session: Session, report: Report): string {
  const { patient, person, date, time, startedAt } = whoWhen(session.meta);
  const withStatistic = report.rows.some((row) => row.statistic !== undefined);
  const decimals = withStatistic ? 3 : 4;
  const number = (row: ResultRow) => (!Number.isFinite(row.value) ? '' : row.unit === 'count' || row.unit === 'yes=1' ? row.value.toFixed(0) : row.value.toFixed(decimals));
  const header = ['session', 'name', 'date', 'time', 'started_at', 'hand', 'task', 'measure', ...(withStatistic ? ['statistic'] : []), 'value', 'unit', ...(withStatistic ? ['frames'] : []), 'patient'];
  const lines = report.rows.map((row) => [
    session.name, person, date, time, startedAt, row.hand, row.task, row.measure,
    ...(withStatistic ? [row.statistic ?? ''] : []), number(row), row.unit, ...(withStatistic ? [row.frames ?? ''] : []), patient,
  ]);
  return [header, ...lines].map((cells) => cells.map(csvCell).join(',')).join('\n') + '\n';
}
