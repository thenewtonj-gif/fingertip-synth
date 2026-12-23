// =============================================================================
//  views/engineering.ts  -  THE ENGINEERING VIEW: ALL THE DATA AT ONCE
// =============================================================================
//  WHAT IT SHOWS
//    The camera picture almost dark, with glowing hands. On them the joint
//    angles and the distances between the fingertips. Around them finger
//    speeds, all fingertip pairs, a slowly turning 3D hand, the sound's wave
//    and spectrum, and the tracker's raw numbers streaming by.
//
//    A click on a section opens it under the picture (i1.03): a bigger chart,
//    a table of live numbers and what it means. The hands keep playing. The
//    texts and tables are in views/engineering-details.ts.
//    (In i1.02 this view was called Larp.)
//
//  THE RULE OF THIS VIEW
//    Every number is real. Nothing here is random or made up to look busy, so
//    each one can be explained if somebody asks. Angles come from
//    measure/hand-angles.ts, speeds from features/. Distances in centimetres
//    are the tracker's estimate for a typical hand.
//
//  KEEPING IT FAST
//    The hand tracking has to finish before the next camera picture. So: glow
//    is drawn as a few wide pale lines (the browser's own blur is slow), and
//    if the drawing takes longer than BUDGET_MS the side panels are refreshed
//    every second picture.
// =============================================================================

import { LONG_FINGERS, measureHandAngles } from '../measure/hand-angles';
import { FINGERTIP, FINGER_JOINTS, HAND_BONES, LANDMARK_NAMES, MIDDLE_MCP, WRIST } from '../tracking/hand-model';
import type { Listening } from '../synth/engine';
import type { FingerName, HandFrame, ImageInfo, Point3, RawHand, Side } from '../types';
import { FINGER_NAMES, SIDES } from '../types';
import { midiToNoteName } from '../music/theory';
import { FINGER_COLORS } from '../visuals/overlay';
import {
  bendNumbers, DETAIL_IDS, DETAILS, pairNumbers, pointNumbers, shapeNumbers, spectrumNumbers, speedNumbers, statusNumbers, topBetween, waveNumbers,
  type DetailId, type NumberTable, type SpeedMoment,
} from './engineering-details';
import type { Moment, ScreenView } from './view';

const ICE = '191, 226, 255'; // the colour of everything that is not a finger
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const BUDGET_MS = 6;
/** Seconds of finger speed on the scrolling graphs. */
const HISTORY_S = 5;
/** Top of the speed graphs, in picture heights per second. */
const SPEED_TOP = 3;
/** How much of the sound wave is drawn: 1024 samples, about 2 hundredths of a second. */
const WAVE_SAMPLES = 1024;
const LOWEST_HZ = 50;
const HIGHEST_HZ = 8000;
const FEED_LINES = 14;
/** One turn of the 3D hand, in seconds. */
const TURN_S = 14;
/** The smallest letters on the picture, in screen pixels. A number that doesn't fit is left out. */
const MIN_TAG_PX = 10;
/** The numbers in an open section change this often, in ms: slowly enough to read. */
const NUMBERS_MS = 200;

// ----- Measuring --------------------------------------------------------------------

const gap3 = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Centimetres per picture height at this hand, from its palm length in both worlds. */
function cmPerHeight(hand: RawHand, aspect: number): number {
  const [a, b] = [hand.landmarks[WRIST], hand.landmarks[MIDDLE_MCP]];
  const inPicture = Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  return (gap3(hand.worldLandmarks[WRIST], hand.worldLandmarks[MIDDLE_MCP]) * 100) / (inPicture || 1);
}

/**
 * The distance between every pair of the ten fingertips, in centimetres
 * (0..4 = left thumb..pinky, 5..9 = right). null where a hand is missing.
 * Within one hand it is measured in 3D. Between the hands it is measured in
 * the picture, so it is right when both are about equally far from the camera.
 */
export function fingertipDistances(raw: HandFrame['raw'], image: ImageInfo): (number | null)[][] {
  const tips = SIDES.flatMap((side) => FINGER_NAMES.map((finger) => ({ side, point: FINGERTIP[finger] })));
  const scale = raw.left && raw.right ? (cmPerHeight(raw.left, image.aspect) + cmPerHeight(raw.right, image.aspect)) / 2 : 0;
  return tips.map((a) =>
    tips.map((b) => {
      const [handA, handB] = [raw[a.side], raw[b.side]];
      if (!handA || !handB) return null;
      if (a.side === b.side) return gap3(handA.worldLandmarks[a.point], handA.worldLandmarks[b.point]) * 100;
      const [p, q] = [handA.landmarks[a.point], handB.landmarks[b.point]];
      return Math.hypot((p.x - q.x) * image.aspect, p.y - q.y) * scale;
    }),
  );
}

/** The strongest frequency in a spectrum (values in dB), or null if all is quiet. */
export function strongestHz(spectrum: ArrayLike<number>, sampleRate: number, quietDb = -75): number | null {
  const step = sampleRate / 2 / spectrum.length;
  let best = Math.ceil(LOWEST_HZ / step);
  for (let i = best; i < spectrum.length - 1 && i * step < HIGHEST_HZ; i++) if (spectrum[i] > spectrum[best]) best = i;
  if (!(spectrum[best] > quietDb)) return null;
  return (best + topBetween(spectrum[best - 1], spectrum[best], spectrum[best + 1])) * step;
}

// ----- Drawing ------------------------------------------------------------------------

/** A glowing line: the same path three times, wide and pale to thin and bright. */
function glow(ctx: CanvasRenderingContext2D, path: Path2D, rgb: string, width: number): void {
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [times, alpha] of [[7, 0.1], [3, 0.25], [1, 0.95]]) {
    ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
    ctx.lineWidth = width * times;
    ctx.stroke(path);
  }
}

/** A canvas in a side panel, kept as sharp as the screen. */
class Panel {
  private canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  width = 0;
  height = 0;

  constructor(id: string) {
    this.canvas = document.getElementById(id) as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    new ResizeObserver(() => {
      const sharpness = Math.min(2, window.devicePixelRatio || 1);
      this.width = this.canvas.clientWidth;
      this.height = this.canvas.clientHeight;
      this.canvas.width = Math.round(this.width * sharpness);
      this.canvas.height = Math.round(this.height * sharpness);
      this.ctx.scale(sharpness, sharpness);
    }).observe(this.canvas);
  }

  /** Wipe it. Returns false while it is not on screen. */
  clear(): boolean {
    this.ctx.clearRect(0, 0, this.width, this.height);
    return this.width > 0 && this.height > 0;
  }

  line(x0: number, y0: number, x1: number, y1: number, alpha = 0.16): void {
    this.ctx.strokeStyle = `rgba(${ICE}, ${alpha})`;
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.ctx.moveTo(x0, y0);
    this.ctx.lineTo(x1, y1);
    this.ctx.stroke();
  }

  text(text: string, x: number, y: number, align: CanvasTextAlign = 'left', alpha = 0.75, size = 11): void {
    this.ctx.font = `${size}px ${MONO}`;
    this.ctx.textAlign = align;
    this.ctx.textBaseline = 'middle';
    this.ctx.fillStyle = `rgba(${ICE}, ${alpha})`;
    this.ctx.fillText(text, x, y);
  }
}

const signed = (value: number, width: number, decimals = 3) => value.toFixed(decimals).replace(/^-(0\.?0*)$/, '$1').padStart(width); // (no "-0")
const setText = (id: string, text: string) => {
  const element = document.getElementById(id)!;
  if (element.textContent !== text) element.textContent = text;
};

export class EngineeringView implements ScreenView {
  readonly id = 'engineering';
  readonly name = 'Engineering';
  private speed = { left: new Panel('engineering-speed-left'), right: new Panel('engineering-speed-right') };
  private hand = new Panel('engineering-hand');
  private wave = new Panel('engineering-wave');
  private spectrum = new Panel('engineering-spectrum');
  private pairs = new Panel('engineering-pairs');
  private feed = document.getElementById('engineering-feed') as HTMLElement;
  private feedLines: string[] = [];
  private nextPoint = 0;
  private history: SpeedMoment[] = [];
  private still = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** How long this view's drawing takes per camera picture, in ms (a running average). */
  drawingMs = 0;
  private pictureMs = 0;
  private odd = false;

  // The section that is open under the picture, if any (i1.03).
  private open: DetailId | null = null;
  private big = new Panel('engineering-detail-canvas');
  private table = document.getElementById('engineering-detail-numbers') as HTMLTableElement;
  private numbersAt = 0;
  private aboutPicture = document.querySelector<HTMLElement>('.picture-detail')!;
  private openers = [...document.querySelectorAll<HTMLButtonElement>('[data-detail]')];

  constructor() {
    for (const button of this.openers) {
      button.disabled = true; // until there is something to see: the first camera picture
      button.addEventListener('click', () => {
        const id = button.dataset.detail as DetailId;
        this.showDetail(id === this.open ? null : id);
      });
    }
    document.getElementById('engineering-detail-close')!.addEventListener('click', () => this.showDetail(null));
    const step = (by: number) => () => this.showDetail(DETAIL_IDS[(DETAIL_IDS.indexOf(this.open!) + by + DETAIL_IDS.length) % DETAIL_IDS.length]);
    document.getElementById('engineering-detail-back')!.addEventListener('click', step(-1));
    document.getElementById('engineering-detail-next')!.addEventListener('click', step(1));
    // Esc closes the section first. Pressed again it stops all sound, as everywhere.
    // ("true" = hear the key before the shortcuts in ui/controls.ts do.)
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Escape' || !this.open || document.body.dataset.view !== this.id || document.querySelector('dialog[open]')) return;
        event.stopPropagation();
        this.showDetail(null);
      },
      true,
    );
  }

  /** Open a section under the picture, or close it with null. */
  private showDetail(id: DetailId | null): void {
    this.open = id;
    document.body.classList.toggle('engineering-open', id !== null);
    for (const button of this.openers) button.setAttribute('aria-expanded', String(button.dataset.detail === id));
    if (!id) return;
    const detail = DETAILS[id];
    setText('engineering-detail-title', detail.title);
    setText('engineering-detail-shows', detail.shows);
    setText('engineering-detail-measured', detail.measured);
    setText('engineering-detail-limits', detail.limits);
    const section = document.getElementById('engineering-detail')!;
    section.dataset.section = id;
    section.scrollIntoView({ block: 'nearest' }); // (only moves in a narrow window)
    section.querySelector('.detail-text')!.scrollTop = 0;
    this.table.replaceChildren();
    this.numbersAt = 0;
  }

  visuals() {
    return { showSkeleton: false, showTrails: true, showNumbers: false, showPiano: false, dimCamera: 0.8 };
  }

  // ---------------------------------------------------------------------------
  //  On the picture
  // ---------------------------------------------------------------------------
  drawOnPicture(ctx: CanvasRenderingContext2D, { frame }: Moment): void {
    const started = performance.now();
    const { width: W, height: H } = ctx.canvas;
    // Readable on the screen too when the picture is small, as with a section open (i1.04).
    const small = Math.max(10, H * 0.021, (MIN_TAG_PX * H) / (ctx.canvas.clientHeight || H));
    const distances = fingertipDistances(frame.raw, frame.image);

    // A number that would land on another one is left out. The first one drawn wins.
    const placed: { x: number; y: number; half: number }[] = [];
    const tag = (text: string, x: number, y: number, colour: string) => {
      ctx.font = `600 ${small}px ${MONO}`;
      const half = ctx.measureText(text).width / 2;
      if (placed.some((other) => Math.abs(other.x - x) < other.half + half && Math.abs(other.y - y) < small)) return;
      placed.push({ x, y, half });
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = small * 0.3;
      ctx.strokeStyle = 'rgba(3, 8, 16, 0.85)';
      ctx.strokeText(text, x, y);
      ctx.fillStyle = colour;
      ctx.fillText(text, x, y);
    };

    // From index finger to index finger.
    const [left, right] = [frame.hands.left, frame.hands.right];
    if (left && right) {
      const [a, b] = [left.landmarks[FINGERTIP.index], right.landmarks[FINGERTIP.index]];
      this.distanceLine(ctx, a, b, 0.5);
      tag(`${distances[1][6]!.toFixed(1)} cm`, ((a.x + b.x) / 2) * W, ((a.y + b.y) / 2) * H - small, `rgba(${ICE}, 1)`);
    }

    for (const side of SIDES) {
      const hand = frame.hands[side];
      const raw = frame.raw[side];
      if (!hand || !raw) continue;
      const points = hand.landmarks;

      const bones = new Path2D();
      for (const [from, to] of HAND_BONES) {
        bones.moveTo(points[from].x * W, points[from].y * H);
        bones.lineTo(points[to].x * W, points[to].y * H);
      }
      glow(ctx, bones, ICE, Math.max(1.5, H * 0.0035));

      // The bend of each finger's middle joint, beside the joint.
      // On a small, far-away hand the numbers would cover it.
      const palm = Math.hypot((points[WRIST].x - points[MIDDLE_MCP].x) * W, (points[WRIST].y - points[MIDDLE_MCP].y) * H);
      const angles = palm < small * 5 ? null : measureHandAngles(raw.worldLandmarks, side);
      if (angles) {
        for (const finger of LONG_FINGERS) {
          const joint = points[FINGER_JOINTS[finger][1]];
          tag(`${Math.round(angles.flexion[finger].pip)}\u00b0`, joint.x * W, joint.y * H, FINGER_COLORS[finger]);
        }
        const thumb = points[FINGER_JOINTS.thumb[2]];
        tag(`${Math.round(angles.thumbFlexion.ip)}\u00b0`, thumb.x * W, thumb.y * H, FINGER_COLORS.thumb);
      }

      // The distance from each fingertip to the next.
      const offset = side === 'left' ? 0 : 5;
      for (let i = 0; i < 4; i++) {
        const [a, b] = [points[FINGERTIP[FINGER_NAMES[i]]], points[FINGERTIP[FINGER_NAMES[i + 1]]]];
        this.distanceLine(ctx, a, b, 0.7);
        // Only where there is room for it.
        if (Math.hypot((a.x - b.x) * W, (a.y - b.y) * H) > small * 3.2) {
          // A little towards the wrist: the notes' names are above the fingertips.
          const [x, y] = [((a.x + b.x) / 2) * W, ((a.y + b.y) / 2) * H];
          const [dx, dy] = [points[WRIST].x * W - x, points[WRIST].y * H - y];
          const shift = small / (Math.hypot(dx, dy) || 1);
          tag(distances[offset + i][offset + i + 1]!.toFixed(1), x + dx * shift, y + dy * shift, `rgba(${ICE}, 0.95)`);
        }
      }
    }
    this.pictureMs = performance.now() - started;
  }

  private distanceLine(ctx: CanvasRenderingContext2D, a: Point3, b: Point3, alpha: number): void {
    const { width: W, height: H } = ctx.canvas;
    ctx.strokeStyle = `rgba(${ICE}, ${alpha})`;
    ctx.lineWidth = Math.max(1, H * 0.0018);
    ctx.setLineDash([H * 0.008, H * 0.008]);
    ctx.beginPath();
    ctx.moveTo(a.x * W, a.y * H);
    ctx.lineTo(b.x * W, b.y * H);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // ---------------------------------------------------------------------------
  //  Around the picture
  // ---------------------------------------------------------------------------
  onFrame(moment: Moment): void {
    const started = performance.now();
    this.remember(moment);
    if (this.openers[0].disabled) for (const button of this.openers) button.disabled = false;
    this.aboutPicture.hidden = moment.banner !== null; // its text is in the same corner
    this.odd = !this.odd;
    if (this.drawingMs < BUDGET_MS || this.odd) {
      const sound = moment.listen();
      for (const side of SIDES) this.drawSpeed(this.speed[side], side);
      this.drawHand(this.hand, moment.frame);
      this.drawWave(this.wave, sound);
      this.drawSpectrum(this.spectrum, sound);
      this.drawPairs(this.pairs, moment.frame);
      this.showNotes(moment, sound);
      if (this.open) this.drawDetail(this.open, moment, sound);
      this.feed.textContent = this.feedLines.join('\n');
      this.showStatus(moment);
    }
    this.drawingMs += (performance.now() - started + this.pictureMs - this.drawingMs) * 0.1;
  }

  /** Add this frame to the scrolling graphs and to the feed. */
  private remember({ frame }: Moment): void {
    const { clock } = frame;
    const speeds = (side: Side) => {
      const hand = frame.features[side];
      return hand ? FINGER_NAMES.map((finger) => hand.fingers[finger].speed) : null;
    };
    this.history.push({ at: clock.timeMs, speeds: { left: speeds('left'), right: speeds('right') } });
    while (this.history[0].at < clock.timeMs - HISTORY_S * 1000) this.history.shift();

    // The feed: each frame the next few of the 42 tracked points, as the tracker gave them.
    const seen = SIDES.filter((side) => frame.raw[side]);
    const stamp = `${String(clock.index).padStart(6, '0')} ${(clock.timeMs / 1000).toFixed(2).padStart(8)}`;
    for (const voice of frame.voices) {
      if (voice.attack) this.feedLines.push(`${stamp}  NOTE  ${voice.label.padEnd(4)} ${voice.frequency.toFixed(1).padStart(7)} Hz  level ${voice.level.toFixed(2)}  ${voice.side} ${voice.finger}`);
    }
    if (!seen.length) this.feedLines.push(`${stamp}  no hand in the picture`);
    for (let i = 0; i < 2 && seen.length; i++) {
      this.nextPoint = (this.nextPoint + 1) % (seen.length * LANDMARK_NAMES.length);
      const side = seen[Math.floor(this.nextPoint / LANDMARK_NAMES.length)];
      const index = this.nextPoint % LANDMARK_NAMES.length;
      const p = frame.raw[side]!.landmarks[index];
      const w = frame.raw[side]!.worldLandmarks[index];
      this.feedLines.push(
        `${stamp}  ${side === 'left' ? 'L' : 'R'} ${LANDMARK_NAMES[index].padEnd(10)} ${signed(p.x, 6)} ${signed(p.y, 6)} ${signed(p.z, 6)}  ${signed(w.x * 1000, 4, 0)} ${signed(w.y * 1000, 4, 0)} ${signed(w.z * 1000, 4, 0)}`,
      );
    }
    this.feedLines.splice(0, Math.max(0, this.feedLines.length - FEED_LINES));
  }

  // ---------------------------------------------------------------------------
  //  The open section
  // ---------------------------------------------------------------------------
  private drawDetail(id: DetailId, moment: Moment, sound: Listening | null): void {
    this.drawBig(id, moment, sound);
    if (performance.now() - this.numbersAt < NUMBERS_MS) return;
    this.numbersAt = performance.now();
    this.fillTable(this.numbers(id, moment, sound));
  }

  /** The bigger chart. The sections without one are all numbers. */
  private drawBig(id: DetailId, { frame }: Moment, sound: Listening | null): void {
    if (id === 'speed-left') this.drawSpeed(this.big, 'left');
    else if (id === 'speed-right') this.drawSpeed(this.big, 'right');
    else if (id === 'pairs') this.drawPairs(this.big, frame);
    else if (id === 'hand') this.drawHand(this.big, frame);
    else if (id === 'wave') this.drawWave(this.big, sound);
    else if (id === 'spectrum') this.drawSpectrum(this.big, sound);
  }

  private numbers(id: DetailId, { frame, key, framesPerSecond, trackingMs }: Moment, sound: Listening | null): NumberTable {
    const speed = (side: Side) => {
      const hand = frame.raw[side];
      return speedNumbers(this.history, side, hand ? cmPerHeight(hand, frame.image.aspect) : null);
    };
    switch (id) {
      case 'picture': return bendNumbers(frame.raw);
      case 'speed-left': return speed('left');
      case 'speed-right': return speed('right');
      case 'pairs': return pairNumbers(fingertipDistances(frame.raw, frame.image));
      case 'hand': return shapeNumbers(frame.raw);
      case 'wave': return waveNumbers(sound);
      case 'spectrum': return spectrumNumbers(sound, key);
      case 'feed': return pointNumbers(frame.raw);
      case 'status': return statusNumbers(frame, framesPerSecond, trackingMs, this.drawingMs);
    }
  }

  /** Put the numbers on the page. The table is built once and then only its text changes. */
  private fillTable({ heads, rows }: NumberTable): void {
    if (!this.table.rows.length) {
      const row = (cells: string[], finger?: FingerName) => {
        const tr = document.createElement('tr');
        cells.forEach((_, i) => tr.append(document.createElement(i === 0 || cells === heads ? 'th' : 'td')));
        if (finger) tr.style.setProperty('--finger', FINGER_COLORS[finger]);
        return tr;
      };
      this.table.append(row(heads), ...rows.map(({ cells, finger }) => row(cells, finger)));
    }
    [heads, ...rows.map(({ cells }) => cells)].forEach((cells, r) =>
      cells.forEach((text, c) => {
        const cell = this.table.rows[r].cells[c];
        if (cell.textContent !== text) cell.textContent = text;
      }),
    );
  }

  /** The small numbers beside the section titles. */
  private showNotes({ key }: Moment, sound: Listening | null): void {
    for (const side of SIDES) {
      const now = this.history.at(-1)!.speeds[side];
      setText(`engineering-top-${side}`, now ? `max ${Math.max(...now).toFixed(2)}` : 'no hand');
    }
    if (!sound) return;
    setText('engineering-wave-note', `${((WAVE_SAMPLES / sound.sampleRate) * 1000).toFixed(0)} ms`);
    const top = strongestHz(sound.spectrum, sound.sampleRate);
    setText('engineering-spectrum-note', top ? `peak ${top.toFixed(0)} Hz, ${midiToNoteName(Math.round(69 + 12 * Math.log2(top / 440)), key)}` : 'quiet');
  }

  // ---------------------------------------------------------------------------
  //  The charts. Each can be drawn small in its section, or big.
  // ---------------------------------------------------------------------------
  private drawSpeed(panel: Panel, side: Side): void {
    if (!panel.clear()) return;
    const { ctx, width: W, height: H } = panel;
    const y = (speed: number) => H - 2 - Math.min(1, speed / SPEED_TOP) * (H - 6);
    for (const mark of [1, 2]) {
      panel.line(0, y(mark), W, y(mark));
      panel.text(String(mark), 2, y(mark) - 7, 'left', 0.5, 10);
    }
    const end = this.history.at(-1)!.at;
    FINGER_NAMES.forEach((finger, f) => {
      ctx.strokeStyle = FINGER_COLORS[finger];
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let drawing = false;
      for (const { at, speeds } of this.history) {
        const now = speeds[side];
        if (!now) {
          drawing = false; // a gap where the hand was not seen
          continue;
        }
        const x = W - ((end - at) / (HISTORY_S * 1000)) * W;
        if (drawing) ctx.lineTo(x, y(now[f]));
        else ctx.moveTo(x, y(now[f]));
        drawing = true;
      }
      ctx.stroke();
    });
    if (panel === this.big) {
      panel.text(`${HISTORY_S} s ago`, 24, 8, 'left', 0.6);
      panel.text('now', W - 2, 8, 'right', 0.6);
    }
  }

  /** The hands in 3D, slowly turning. */
  private drawHand(panel: Panel, frame: HandFrame): void {
    if (!panel.clear()) return;
    const { ctx, width: W, height: H } = panel;
    const seen = SIDES.filter((side) => frame.raw[side]);
    const angle = this.still.matches ? 0.5 : (frame.clock.arrivalMs / 1000 / TURN_S) * Math.PI * 2;
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const size = Math.min(H, W / Math.max(1, seen.length)) * 6; // pixels per metre
    // The floor: a ring that turns with the hand, one mark every 30 degrees.
    seen.forEach((side, i) => {
      const middle = (W * (i + 0.5)) / seen.length;
      for (let k = 0; k < 12; k++) {
        const a = angle + (k * Math.PI) / 6;
        const [x, z] = [Math.cos(a), Math.sin(a)];
        const r = size * 0.07;
        panel.line(middle + x * r, H * 0.9 + z * r * 0.22, middle + x * r * 0.88, H * 0.9 + z * r * 0.22 * 0.88, k === 0 ? 0.9 : 0.35);
      }
      const points = frame.raw[side]!.worldLandmarks.map((p) => {
        const depth = p.x * sin + p.z * cos;
        const near = 1 / (1 + depth * 2.2); // things further away look smaller
        // The camera sees you from the front, so x is flipped, as in the mirrored picture.
        return { x: middle - (p.x * cos - p.z * sin) * size * near, y: H * 0.45 + p.y * size * near, near };
      });
      for (const [from, to] of HAND_BONES) {
        const [a, b] = [points[from], points[to]];
        const near = (a.near + b.near) / 2;
        ctx.strokeStyle = `rgba(${ICE}, ${Math.max(0.2, Math.min(1, 0.7 + (near - 1) * 3))})`;
        ctx.lineWidth = 1.6 * near;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      for (const finger of FINGER_NAMES) {
        const tip = points[FINGERTIP[finger]];
        ctx.fillStyle = FINGER_COLORS[finger];
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 3 * tip.near, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    if (!seen.length) panel.text('no hand in the picture', W / 2, H / 2, 'center', 0.6);
  }

  private drawWave(panel: Panel, sound: Listening | null): void {
    if (!panel.clear()) return;
    const { width: W, height: H } = panel;
    panel.line(0, H / 2, W, H / 2);
    if (!sound) return;
    // Start where the wave crosses zero upward, so that a steady note stands still.
    const { wave } = sound;
    let start = 0;
    while (start < wave.length - WAVE_SAMPLES - 1 && !(wave[start] <= 0 && wave[start + 1] > 0)) start++;
    const path = new Path2D();
    for (let i = 0; i < WAVE_SAMPLES; i += 3) {
      const y = H / 2 - Math.max(-1, Math.min(1, wave[start + i] * 1.6)) * (H / 2 - 3);
      if (i === 0) path.moveTo(0, y);
      else path.lineTo((i / WAVE_SAMPLES) * W, y);
    }
    glow(panel.ctx, path, ICE, 1.2);
  }

  /** The spectrum, from low to high. */
  private drawSpectrum(panel: Panel, sound: Listening | null): void {
    if (!panel.clear()) return;
    const { ctx, width: W, height: H } = panel;
    const x = (hz: number) => (Math.log(hz / LOWEST_HZ) / Math.log(HIGHEST_HZ / LOWEST_HZ)) * W;
    const floor = H - 14;
    for (const hz of panel === this.big ? [100, 200, 500, 1000, 2000, 5000] : [100, 1000]) {
      panel.line(x(hz), 0, x(hz), floor);
      panel.text(hz < 1000 ? `${hz} Hz` : `${hz / 1000} kHz`, x(hz), H - 6, 'center', 0.55, 10);
    }
    if (!sound) return;
    const bars = panel === this.big ? 128 : 64;
    const step = sound.sampleRate / 2 / sound.spectrum.length;
    for (let i = 0; i < bars; i++) {
      const from = LOWEST_HZ * (HIGHEST_HZ / LOWEST_HZ) ** (i / bars);
      const to = LOWEST_HZ * (HIGHEST_HZ / LOWEST_HZ) ** ((i + 1) / bars);
      let db = -Infinity;
      for (let bin = Math.floor(from / step); bin <= Math.floor(to / step); bin++) db = Math.max(db, sound.spectrum[bin]);
      const tall = Math.max(0, Math.min(1, (db + 90) / 70)) * floor; // -90 dB = nothing, -20 dB = the top
      ctx.fillStyle = `rgba(${ICE}, ${0.35 + (0.6 * tall) / floor})`;
      ctx.fillRect((i / bars) * W, floor - tall, W / bars - 1.5, tall);
    }
  }

  /** All 45 pairs of fingertips: the closer, the brighter. The big one has the fingers' names. */
  private drawPairs(panel: Panel, frame: HandFrame): void {
    if (!panel.clear()) return;
    const { ctx, width: W, height: H } = panel;
    const named = panel === this.big;
    const distances = fingertipDistances(frame.raw, frame.image);
    const [left, top] = named ? [62, 34] : [12, 12];
    const cw = (W - left) / 9;
    const ch = (H - top) / 9;
    const colour = (i: number) => FINGER_COLORS[FINGER_NAMES[i % 5]];
    if (named) {
      panel.text('left', left, 5, 'left', 0.6, 10);
      panel.text('right', left + 5 * cw, 5, 'left', 0.6, 10);
    }
    for (let row = 1; row < 10; row++) {
      ctx.fillStyle = colour(row);
      ctx.fillRect(left - 12, top + (row - 1) * ch + 1, 4, ch - 2);
      ctx.fillStyle = colour(row - 1);
      ctx.fillRect(left + (row - 1) * cw + 1, top - 12, cw - 2, 4);
      if (named) {
        panel.text(`${row < 5 ? 'L' : 'R'} ${FINGER_NAMES[row % 5]}`, 0, top + (row - 0.5) * ch, 'left', 0.75, 10);
        panel.text(FINGER_NAMES[(row - 1) % 5], left + (row - 1) * cw, 16, 'left', 0.75, Math.min(10, cw / 3.8));
      }
      for (let column = 0; column < row; column++) {
        const cm = distances[row][column];
        const [x, y] = [left + column * cw, top + (row - 1) * ch];
        ctx.fillStyle = cm === null ? `rgba(${ICE}, 0.04)` : `rgba(${ICE}, ${0.06 + 0.5 * Math.max(0, 1 - cm / 15)})`;
        ctx.fillRect(x, y, cw - 1.5, ch - 1.5);
        if (cm !== null) panel.text(cm.toFixed(cm < 9.95 ? 1 : 0), x + cw / 2, y + ch / 2, 'center', 0.95, Math.min(named ? 13 : 11, ch * 0.8));
      }
    }
  }

  private showStatus({ frame, framesPerSecond, trackingMs, key, scale }: Moment): void {
    const sure = SIDES.map((side) => (frame.raw[side] ? `${Math.round(frame.raw[side]!.score * 100)}%` : '--'));
    setText(
      'engineering-status',
      [
        `CAMERA    ${framesPerSecond.toFixed(1)} fps, ${frame.image.width} x ${frame.image.height}`,
        `TRACKER   ${trackingMs.toFixed(1)} ms per picture`,
        `DRAWING   ${this.drawingMs.toFixed(1)} ms per picture`,
        `SURE OF   left ${sure[0]}, right ${sure[1]}`,
        `POINTS    ${SIDES.filter((side) => frame.raw[side]).length * LANDMARK_NAMES.length} in 3D`,
        `KEY       ${key} ${scale}`,
        `SOUNDING  ${frame.voices.map((v) => v.label).join(' ') || 'nothing'}`,
      ].join('\n'),
    );
  }
}
