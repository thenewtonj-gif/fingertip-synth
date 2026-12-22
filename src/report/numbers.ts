// =============================================================================
//  report/numbers.ts  -  SMALL MATHS HELPERS FOR THE REPORTS
// =============================================================================
//  WHAT THIS FILE IS
//    The handful of numpy functions that the Python analysis uses, written so
//    that they give the SAME numbers. "Missing" is NaN ("not a number"),
//    exactly as in Python. tests/reports.test.ts compares the results of the
//    reports with what Python gives for the same recordings.
// =============================================================================

/** A list of numbers: one per camera frame, or the results of a calculation. */
export type Numbers = Float64Array | number[];

export const finite = (values: Iterable<number>): number[] => [...values].filter((v) => Number.isFinite(v));

export function sum(values: Numbers): number {
  let total = 0;
  for (let i = 0; i < values.length; i++) total += values[i];
  return total;
}

/** Average, NaN for an empty list. */
export const mean = (values: Numbers): number => (values.length ? sum(values) / values.length : NaN);

/** Sample standard deviation (divides by n - 1), NaN below 2 values. */
export function deviation(values: Numbers): number {
  if (values.length < 2) return NaN;
  const m = mean(values);
  let total = 0;
  for (let i = 0; i < values.length; i++) total += (values[i] - m) ** 2;
  return Math.sqrt(total / (values.length - 1));
}

/** The value that p percent of the values stay below, with straight-line interpolation (numpy.percentile). */
export function percentile(values: Numbers, p: number): number {
  if (!values.length) return NaN;
  const sorted = Float64Array.from(values).sort();
  const at = ((sorted.length - 1) * p) / 100;
  const below = Math.floor(at);
  const above = Math.min(below + 1, sorted.length - 1);
  return sorted[below] + (sorted[above] - sorted[below]) * (at - below);
}

export const median = (values: Numbers): number => percentile(values, 50);

/** Standard deviation divided by the average, NaN below 3 values. */
export function variation(values: Numbers): number {
  const m = mean(values);
  return values.length < 3 || m === 0 ? NaN : deviation(values) / m;
}

/** Slope of the best straight line through the points, NaN below 3 points. */
export function linearSlope(x: Numbers, y: Numbers): number {
  if (x.length < 3) return NaN;
  const mx = mean(x);
  const my = mean(y);
  let up = 0;
  let down = 0;
  for (let i = 0; i < x.length; i++) {
    up += (x[i] - mx) * (y[i] - my);
    down += (x[i] - mx) ** 2;
  }
  return down > 0 ? up / down : NaN;
}

/** The gaps between neighbours. */
export function differences(values: Numbers): number[] {
  const out: number[] = [];
  for (let i = 1; i < values.length; i++) out.push(values[i] - values[i - 1]);
  return out;
}

/** Speed of change of y over x, allowing for uneven steps (numpy.gradient). */
export function gradient(y: Numbers, x: Numbers): Float64Array {
  const n = y.length;
  const out = new Float64Array(n).fill(NaN);
  if (n < 2) return out;
  out[0] = (y[1] - y[0]) / (x[1] - x[0]);
  out[n - 1] = (y[n - 1] - y[n - 2]) / (x[n - 1] - x[n - 2]);
  for (let i = 1; i < n - 1; i++) {
    const before = x[i] - x[i - 1];
    const after = x[i + 1] - x[i];
    out[i] = (before * before * y[i + 1] + (after * after - before * before) * y[i] - after * after * y[i - 1]) / (before * after * (before + after));
  }
  return out;
}

/** How many entries are true. */
export const count = (flags: boolean[]): number => flags.reduce((n, flag) => n + (flag ? 1 : 0), 0);

/** A number for a table, or "-" when it is missing. Never "-0". */
export function show(value: number, decimals = 1, unit = ''): string {
  if (!Number.isFinite(value)) return '-';
  const text = value.toFixed(decimals);
  return (Number(text) === 0 ? text.replace('-', '') : text) + unit;
}
