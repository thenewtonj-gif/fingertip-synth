// =============================================================================
//  ui/charts.ts  -  DRAWING THE CHARTS OF A REPORT
// =============================================================================
//  WHAT THIS MODULE DOES
//    Turns a chart description (report/report.ts) into an SVG drawing with a
//    legend and a box with the exact numbers when you point at it. It knows
//    nothing about hands or tests, only about lines, bars and ranges.
//
//  THE LOOK
//    The left hand is always blue and the right hand always orange, in every
//    chart. The two were checked for colour-blind readers and for contrast.
//    Every number in a chart is also in one of the report's tables.
// =============================================================================

import type { BarChart, Chart, LineChart, LineSeries, RangeChart } from '../report/report';
import type { Side } from '../types';

const COLORS: Record<Side, string> = { left: '#2a78d6', right: '#eb6834' };
const INK = '#52514e'; //  text
const GRID = '#e4e3df';
const AXIS = '#b9b8b3';
const PAPER = '#ffffff';

// The drawing's own units; the page scales it to fit.
const WIDTH = 460;
const HEIGHT = 250;
const LEFT = 46;
const RIGHT = 14;
const TOP = 12;
const BOTTOM = 38;

type Attributes = Record<string, string | number>;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Attributes, text?: string): SVGElementTagNameMap[K] {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  if (text !== undefined) element.textContent = text;
  return element;
}

const label = (x: number, y: number, text: string, more: Attributes = {}) => svg('text', { x, y, fill: INK, 'font-size': 11, ...more }, text);
const colorOf = (side?: Side) => (side ? COLORS[side] : INK);

/** Round axis values: 0, 20, 40 ... never 0, 17.3, 34.6. */
export function niceTicks(low: number, high: number, about = 5): number[] {
  const rough = (high - low) / about;
  if (!(rough > 0) || !Number.isFinite(rough)) return [low];
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((k) => k * power).find((s) => s >= rough * 0.999)!;
  const ticks: number[] = [];
  for (let k = Math.ceil(low / step - 1e-9); k * step <= high + step * 1e-9; k++) ticks.push(Number((k * step).toPrecision(12)));
  return ticks;
}

// ----- One chart with its title and legend ----------------------------------------------

export function drawChart(chart: Chart): HTMLElement {
  const figure = document.createElement('figure');
  figure.className = 'chart';
  const title = document.createElement('figcaption');
  title.textContent = chart.title;
  figure.append(title);
  if (chart.kind === 'ranges') {
    figure.classList.add('wide');
    figure.append(...drawRanges(chart));
    return figure;
  }

  const shown = chart.kind === 'bars' ? chart.series.filter((s) => s.values.some(Number.isFinite)) : chart.series.filter((s) => s.points.some(([, y]) => Number.isFinite(y)));
  if (!shown.length) {
    const none = document.createElement('p');
    none.className = 'chart-empty';
    none.textContent = 'Nothing to draw.';
    figure.append(none);
    return figure;
  }
  const legend = document.createElement('div');
  legend.className = 'chart-legend';
  for (const s of shown) {
    const key = document.createElement('span');
    const swatch = document.createElement('i');
    swatch.style.background = colorOf(s.side);
    swatch.className = chart.kind;
    key.append(swatch, s.name);
    legend.append(key);
  }
  // Reference lines are named here and not beside the line, where data would cover the words.
  for (const limit of chart.limits ?? []) {
    const key = document.createElement('span');
    const dashes = document.createElement('i');
    dashes.className = 'limit';
    key.append(dashes, limit.label);
    legend.append(key);
  }
  figure.append(legend);

  const picture = svg('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: 'img', 'aria-label': chart.title });
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  if (chart.kind === 'bars') drawBars(picture, { ...chart, series: shown as BarChart['series'] }, tip);
  else drawLines(picture, { ...chart, series: shown as LineSeries[] }, tip);
  figure.append(picture, tip);
  return figure;
}

/** Fill the hover box and put it beside the pointer, inside the chart. */
function showTip(tip: HTMLElement, picture: SVGElement, atX: number, heading: string, lines: { value: string; name: string; side?: Side }[], width = WIDTH, atY = 0): void {
  const head = document.createElement('div');
  head.textContent = heading;
  tip.replaceChildren(
    head,
    ...lines.map(({ value, name, side }) => {
      const row = document.createElement('div');
      const key = document.createElement('i');
      key.style.background = colorOf(side);
      const strong = document.createElement('b');
      strong.textContent = value;
      row.append(key, strong, ` ${name}`);
      return row;
    }),
  );
  tip.hidden = false;
  const box = picture.getBoundingClientRect();
  const x = (atX / width) * box.width;
  tip.style.left = `${x > box.width / 2 ? x - tip.offsetWidth - 10 : x + 10}px`;
  tip.style.top = `${(picture as Element as HTMLElement).getBoundingClientRect().top - tip.parentElement!.getBoundingClientRect().top + 8 + (atY / width) * box.width}px`;
}

// ----- Shared parts ---------------------------------------------------------------------

function drawYAxis(picture: SVGElement, ticks: { at: number; text: string }[], name: string): void {
  for (const { at, text } of ticks) {
    picture.append(svg('line', { x1: LEFT, x2: WIDTH - RIGHT, y1: at, y2: at, stroke: GRID, 'stroke-width': 1 }));
    picture.append(label(LEFT - 6, at + 4, text, { 'text-anchor': 'end' }));
  }
  picture.append(label(11, (TOP + HEIGHT - BOTTOM) / 2, name, { 'text-anchor': 'middle', transform: `rotate(-90 11 ${(TOP + HEIGHT - BOTTOM) / 2})` }));
}

function drawLimits(picture: SVGElement, limits: { y: number; label: string }[], toY: (y: number) => number): void {
  for (const limit of limits) {
    const at = toY(limit.y);
    if (at < TOP - 0.5 || at > HEIGHT - BOTTOM + 0.5) continue;
    picture.append(svg('line', { x1: LEFT, x2: WIDTH - RIGHT, y1: at, y2: at, stroke: INK, 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }));
  }
}

// ----- Lines ----------------------------------------------------------------------------

function drawLines(picture: SVGElement, chart: LineChart, tip: HTMLElement): void {
  const points = chart.series.flatMap((s) => s.points.filter(([, y]) => Number.isFinite(y) && (!chart.logY || y > 0)));
  const hasUsual = chart.series.some((s) => s.usual);
  let x0 = Math.min(...points.map(([x]) => x), ...(chart.ticks ?? []));
  let x1 = Math.max(...points.map(([x]) => x));
  if (chart.xTicks) {
    // Dates: a little air on both sides, and room for the usual range.
    const air = Math.max(1, (x1 - x0) * 0.06);
    x0 -= air;
    x1 += air * (hasUsual ? 2.4 : 1);
  } else if (x1 <= x0) {
    x0 -= 1;
    x1 += 1;
  }

  const values = points.map(([, y]) => y).concat(chart.series.flatMap((s) => s.usual ?? []));
  if (chart.limits && !chart.logY) values.push(...chart.limits.map((l) => l.y));
  let y0 = Math.min(...values);
  let y1 = Math.max(...values);
  const scale = chart.logY ? Math.log10 : (v: number) => v;
  let yTicks: { value: number; text: string }[];
  if (chart.logY) {
    y0 = 10 ** Math.floor(Math.log10(y0));
    y1 = 10 ** Math.ceil(Math.log10(y1));
    if (y1 <= y0) y1 = y0 * 10;
    yTicks = []; //  the values are relative, so the grid lines carry no numbers
    for (let v = y0; v <= y1 * 1.0001; v *= 10) yTicks.push({ value: v, text: '' });
  } else {
    const neverBelowZero = y0 >= 0;
    if (chart.fromZero) y0 = Math.min(0, y0);
    const span = Math.max(y1 - y0, chart.leastSpan ?? 0, 1e-6);
    const middle = (y0 + y1) / 2;
    if (y1 - y0 < span) [y0, y1] = chart.fromZero ? [y0, y0 + span] : [middle - span / 2, middle + span / 2];
    if (!chart.fromZero) [y0, y1] = [y0 - span * 0.08, y1 + span * 0.08];
    else y1 += span * 0.06;
    if (neverBelowZero && y0 < 0) [y0, y1] = [0, y1 - y0];
    const ticks = niceTicks(y0, y1);
    const decimals = Math.max(0, ...ticks.map((v) => (String(v).split('.')[1] ?? '').length));
    yTicks = ticks.map((value) => ({ value, text: value.toFixed(decimals) }));
  }
  const toX = (x: number) => LEFT + ((x - x0) / (x1 - x0)) * (WIDTH - LEFT - RIGHT);
  const toY = (y: number) => HEIGHT - BOTTOM - ((scale(y) - scale(y0)) / (scale(y1) - scale(y0))) * (HEIGHT - BOTTOM - TOP);
  const xText = chart.xText ?? ((x: number) => String(x));

  for (const band of chart.bands ?? []) {
    const from = Math.max(LEFT, toX(band.from));
    const to = Math.min(WIDTH - RIGHT, toX(band.to));
    if (to <= from) continue;
    picture.append(svg('rect', { x: from, y: TOP, width: to - from, height: HEIGHT - BOTTOM - TOP, fill: '#f3f2ee' }));
    if (band.label) picture.append(label((from + to) / 2, TOP - 2, band.label, { 'text-anchor': 'middle', 'font-size': 10 }));
  }
  for (const tick of chart.ticks ?? []) picture.append(svg('line', { x1: toX(tick), x2: toX(tick), y1: TOP, y2: HEIGHT - BOTTOM, stroke: GRID }));
  drawYAxis(picture, yTicks.map(({ value, text }) => ({ at: toY(value), text })), chart.yLabel);
  picture.append(svg('line', { x1: LEFT, x2: WIDTH - RIGHT, y1: HEIGHT - BOTTOM, y2: HEIGHT - BOTTOM, stroke: AXIS }));

  // Labels along the bottom; dates that would run into each other are left out, newest first.
  let free = Infinity;
  for (const x of [...(chart.xTicks ?? niceTicks(x0, x1, 7))].reverse()) {
    if (toX(x) > free - (chart.xTicks ? 44 : 0)) continue;
    free = toX(x);
    picture.append(label(free, HEIGHT - BOTTOM + 15, xText(x), { 'text-anchor': 'middle' }));
  }
  picture.append(label((LEFT + WIDTH - RIGHT) / 2, HEIGHT - 6, chart.xLabel, { 'text-anchor': 'middle' }));
  drawLimits(picture, chart.limits ?? [], toY);

  chart.series.forEach((s, k) => {
    const color = colorOf(s.side);
    const good = ([, y]: [number, number]) => Number.isFinite(y) && (!chart.logY || y > 0);
    if (s.usual) {
      const at = toX(Math.max(...points.map(([x]) => x))) + 12 + k * 9;
      picture.append(svg('line', { x1: at, x2: at, y1: toY(s.usual[1]), y2: toY(s.usual[0]), stroke: color, 'stroke-width': 6, opacity: 0.35 }));
    }
    if (s.style !== 'dots') {
      // The pen lifts where the hand was not seen.
      let path = '';
      let down = false;
      for (const point of s.points) {
        if (!good(point)) down = false;
        else {
          path += `${down ? 'L' : 'M'}${toX(point[0]).toFixed(1)} ${toY(point[1]).toFixed(1)}`;
          down = true;
        }
      }
      picture.append(svg('path', { d: path, fill: 'none', stroke: color, 'stroke-width': s.points.length > 400 ? 1.2 : 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    }
    if (s.style === 'dots' || s.style === 'both') {
      const r = s.points.length > 40 ? 2.5 : 4;
      for (const point of s.points.filter(good)) picture.append(svg('circle', { cx: toX(point[0]), cy: toY(point[1]), r, fill: color, stroke: PAPER, 'stroke-width': r > 3 ? 2 : 1 }));
    }
  });

  // Pointing: a hairline snaps to the nearest point, and the box shows every series there.
  const hair = svg('line', { y1: TOP, y2: HEIGHT - BOTTOM, stroke: INK, 'stroke-width': 1, visibility: 'hidden' });
  picture.append(hair);
  const near = Math.max((x1 - x0) / 60, 1e-9);
  picture.addEventListener('pointermove', (event) => {
    const box = picture.getBoundingClientRect();
    const x = x0 + ((((event.clientX - box.left) / box.width) * WIDTH - LEFT) / (WIDTH - LEFT - RIGHT)) * (x1 - x0);
    const nearest = points.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a))[0];
    const lines = chart.series.flatMap((s) => {
      const own = s.points.filter(([, y]) => Number.isFinite(y));
      if (!own.length) return [];
      const p = own.reduce((a, b) => (Math.abs(b[0] - nearest) < Math.abs(a[0] - nearest) ? b : a));
      if (Math.abs(p[0] - nearest) > near) return [];
      return [{ value: chart.logY ? p[1].toPrecision(2) : p[1].toFixed(chart.decimals), name: s.name, side: s.side }];
    });
    hair.setAttribute('x1', String(toX(nearest)));
    hair.setAttribute('x2', String(toX(nearest)));
    hair.setAttribute('visibility', 'visible');
    showTip(tip, picture, toX(nearest), chart.xText ? chart.xText(nearest) : `${nearest.toFixed(1)} ${/\((.*)\)/.exec(chart.xLabel)?.[1] ?? ''}`, lines);
  });
  picture.addEventListener('pointerleave', () => {
    tip.hidden = true;
    hair.setAttribute('visibility', 'hidden');
  });
}

// ----- Bars -----------------------------------------------------------------------------

function drawBars(picture: SVGElement, chart: BarChart, tip: HTMLElement): void {
  const values = chart.series.flatMap((s) => s.values).filter(Number.isFinite);
  const top = chart.max ?? Math.max(...values, ...(chart.limits ?? []).map((l) => l.y)) * 1.12;
  const toY = (y: number) => HEIGHT - BOTTOM - (Math.max(0, y) / (top || 1)) * (HEIGHT - BOTTOM - TOP);
  const ticks = niceTicks(0, top || 1);
  const decimals = Math.max(0, ...ticks.map((v) => (String(v).split('.')[1] ?? '').length));
  drawYAxis(picture, ticks.map((v) => ({ at: toY(v), text: v.toFixed(decimals) })), chart.yLabel);

  const figures: SVGElement[] = []; // drawn last, with a white edge, so that no line runs through them
  const band = (WIDTH - LEFT - RIGHT) / chart.groups.length;
  const bar = Math.min(24, (band * 0.7) / chart.series.length);
  const base = HEIGHT - BOTTOM;
  chart.groups.forEach((group, g) => {
    const middle = LEFT + band * (g + 0.5);
    picture.append(label(middle, base + 15, group, { 'text-anchor': 'middle' }));
    chart.series.forEach((s, k) => {
      const value = s.values[g];
      if (!Number.isFinite(value)) return;
      const x = middle + (k - chart.series.length / 2) * (bar + 2) + 1;
      const y = toY(value);
      const r = Math.min(4, base - y);
      const mark = svg('path', { d: `M${x} ${base}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + bar - r}Q${x + bar} ${y} ${x + bar} ${y + r}V${base}Z`, fill: colorOf(s.side) });
      picture.append(mark);
      figures.push(label(x + bar / 2, y - 4, value.toFixed(chart.decimals), { 'text-anchor': 'middle', 'font-size': 10, stroke: PAPER, 'stroke-width': 3, 'paint-order': 'stroke' }));
      const target = svg('rect', { x: x - 1, y: TOP, width: bar + 2, height: base - TOP, fill: 'transparent' });
      target.addEventListener('pointermove', () => {
        mark.setAttribute('opacity', '0.8');
        showTip(tip, picture, x + bar / 2, group, chart.series.map((other) => ({ value: Number.isFinite(other.values[g]) ? other.values[g].toFixed(chart.decimals) : '-', name: other.name, side: other.side })));
      });
      target.addEventListener('pointerleave', () => {
        mark.removeAttribute('opacity');
        tip.hidden = true;
      });
      picture.append(target);
    });
  });
  picture.append(svg('line', { x1: LEFT, x2: WIDTH - RIGHT, y1: base, y2: base, stroke: AXIS }));
  drawLimits(picture, chart.limits ?? [], toY);
  picture.append(...figures);
}

// ----- Results beside normal ranges ---------------------------------------------------------

const R = { width: 940, top: 26, row: 42, from: 236, to: 690, normal: 795, left: 865, right: 935 };
const NORMAL = '#c9d3c4';
const UNSURE = '#eef1ec';

/** The normal range fills the middle third of every row; one range width of room on either side. */
function drawRanges(chart: RangeChart): Element[] {
  const legend = document.createElement('div');
  legend.className = 'chart-legend';
  const keys: [name: string, color: string, className: string][] = [
    ['left hand', COLORS.left, 'dot'],
    ['right hand', COLORS.right, 'dot'],
    ['normal range', NORMAL, 'bars'],
    ['camera error: unclear', UNSURE, 'bars outlined'],
  ];
  for (const [name, color, className] of keys) {
    const key = document.createElement('span');
    const swatch = document.createElement('i');
    swatch.style.background = color;
    swatch.className = className;
    key.append(swatch, name);
    legend.append(key);
  }

  const height = R.top + chart.rows.length * R.row + 4;
  const picture = svg('svg', { viewBox: `0 0 ${R.width} ${height}`, role: 'img', 'aria-label': chart.title });
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  const third = (R.to - R.from) / 3;
  const small = { 'font-size': 11 };
  picture.append(
    label(R.from, 14, '\u2190 less', small),
    label(R.from + 1.5 * third, 14, 'normal range', { ...small, 'text-anchor': 'middle' }),
    label(R.to, 14, 'more \u2192', { ...small, 'text-anchor': 'end' }),
    label(R.normal, 14, 'Normal', { ...small, 'text-anchor': 'end' }),
    label(R.left, 14, 'Left', { ...small, 'text-anchor': 'end' }),
    label(R.right, 14, 'Right', { ...small, 'text-anchor': 'end' }),
  );

  chart.rows.forEach((row, k) => {
    const y = R.top + k * R.row;
    const middle = y + R.row / 2;
    const write = (value: number) => `${value.toFixed(row.decimals)}${row.unit}`;
    const toX = (value: number) => R.from + third * (1 + (value - row.low) / (row.high - row.low));
    const inside = (x: number) => Math.max(R.from, Math.min(R.to, x));
    picture.append(svg('line', { x1: 0, x2: R.width, y1: y, y2: y, stroke: GRID }));
    picture.append(label(0, middle - 2, row.label, { fill: '#1c1c1a', 'font-size': 13.5 }), label(0, middle + 13, row.detail, small));

    // Nothing here can be below zero, so the pale band stops there.
    const pale = [inside(toX(Math.max(0, row.low - row.margin))), inside(toX(row.high + row.margin))];
    picture.append(svg('rect', { x: pale[0], y: middle - 13, width: pale[1] - pale[0], height: 26, fill: UNSURE, stroke: '#cfd6cb', 'stroke-width': 1 }));
    picture.append(svg('rect', { x: R.from + third, y: middle - 13, width: third, height: 26, fill: NORMAL }));
    picture.append(label(R.normal, middle + 4.5, `${row.low.toFixed(row.decimals)} to ${write(row.high)}`, { 'text-anchor': 'end', 'font-size': 12.5 }));

    // Left hand above the middle, right hand below it, so that equal values do not hide each other.
    for (const { side, value } of row.values) {
      const x = toX(value);
      const cy = middle + (side === 'left' ? -6.5 : 6.5);
      const look = { fill: COLORS[side], stroke: PAPER, 'stroke-width': 1.5 };
      if (x < R.from || x > R.to) {
        // Too far out to draw to scale: an arrow at the edge.
        const [edge, tipX] = x < R.from ? [R.from + 11, R.from] : [R.to - 11, R.to];
        picture.append(svg('path', { d: `M${edge} ${cy - 6}L${tipX} ${cy}L${edge} ${cy + 6}Z`, ...look }));
      } else picture.append(svg('circle', { cx: x, cy, r: 5.5, ...look }));
      picture.append(label(side === 'left' ? R.left : R.right, middle + 4.5, write(value), { 'text-anchor': 'end', fill: '#1c1c1a', 'font-size': 13.5 }));
    }
    for (const side of ['left', 'right'] as const) {
      if (!row.values.some((v) => v.side === side)) picture.append(label(side === 'left' ? R.left : R.right, middle + 4.5, '-', { 'text-anchor': 'end' }));
    }

    const target = svg('rect', { x: 0, y, width: R.width, height: R.row, fill: 'transparent' });
    target.addEventListener('pointermove', (event) => {
      const box = picture.getBoundingClientRect();
      const lines = row.values.map(({ side, value }) => ({ value: write(value), name: `${side} hand`, side }));
      showTip(tip, picture, ((event.clientX - box.left) / box.width) * R.width, `${row.label}: normal ${write(row.low)} to ${write(row.high)}`, lines, R.width, y + R.row);
    });
    target.addEventListener('pointerleave', () => (tip.hidden = true));
    picture.append(target);
  });
  return [legend, picture, tip];
}
