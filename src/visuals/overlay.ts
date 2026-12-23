// =============================================================================
//  visuals/overlay.ts  -  MODULE 8: VISUALS
// =============================================================================
//  WHAT THIS MODULE DOES
//    Draws everything you see on top of the camera picture: the on-screen
//    keyboard, the hand skeletons, the fingertip trails, and which notes are
//    sounding. It only LOOKS at the frame; it never changes it.
//
//  TAKES   a <canvas> element, and once per frame a "scene" (the frame, the
//          keyboard layout, and a few display choices)
//  GIVES   a picture
//
//  HOW POSITIONS BECOME PIXELS
//    Everything in the frame uses screen fractions (0..1). The canvas is the
//    same shape as the video and sits exactly on top of it, so
//        pixel x = fraction x  *  canvas width
//        pixel y = fraction y  *  canvas height
//    The VIDEO is flipped by CSS to act like a mirror. The canvas is NOT
//    flipped (text would come out backwards); instead the smoothed hands were
//    already mirrored by the signal module.
//
//  GOOD THINGS TO TWEAK
//    FINGER_COLORS below, and the "visuals" block in settings/settings.ts.
// =============================================================================

import type { BySide, FingerName, HandFrame, PlayHand, Side, VoiceCommand } from '../types';
import { FINGER_NAMES, SIDES } from '../types';
import type { CellPosition, Layout } from '../music/layout';
import type { ThereminView } from '../music/theremin';
import type { RomView } from '../measure/rom-test';
import { FINGERTIP, HAND_BONES, WRIST } from '../tracking/hand-model';

// -----------------------------------------------------------------------------
//  Settings this module understands
// -----------------------------------------------------------------------------

export type VisualSettings = {
  /**
   * How much to darken the camera picture, from 0 (not at all) to 1 (black).
   * A little darkening keeps the keyboard and the note names readable in a
   * bright room or in front of a white wall.
   */
  dimCamera: number;
  /** Draw the on-screen keyboard. */
  showGrid: boolean;
  /** Draw the lines and dots of the hand skeleton. */
  showSkeleton: boolean;
  /** Draw a fading tail behind each fingertip. */
  showTrails: boolean;
  /** How many past positions each tail keeps (30 is about one second at 30 fps). */
  trailLength: number;
  /** Show the live gesture numbers (drawn by the ui module, not here). */
  showNumbers: boolean;
  /** Draw the piano keys under the picture (v0.7; drawn by visuals/piano-strip.ts, not here). */
  showPiano: boolean;
};

/** Everything the overlay needs to draw one frame. */
export type Scene = {
  frame: HandFrame;
  layout: Layout;
  /** A short label to draw at each wrist, e.g. { right: 'PLAY', left: 'CONTROL' }. */
  roleLabels: BySide<string>;
  settings: VisualSettings;
  /** Optional: the cell each hand's palm is in (finger = note mode), outlined on screen. */
  zones?: BySide<CellPosition>;
  /** Optional: the hands that play notes. Their palms get a marker when the palm picks the row or chord. */
  playingSides?: Side[];
  /**
   * Optional (v0.3): each theremin hand's note lines and current note, drawn
   * over its half of the screen. Two in "Dual theremin" (v0.7).
   */
  theremins?: ThereminView[];
  /** Optional (v0.7): true = do not draw the keyboard (no hand plays it). */
  hideKeyboard?: boolean;
  /** Optional (i1.02): extra drawing by the open view, over the trails and under the hands. */
  underHands?: (ctx: CanvasRenderingContext2D) => void;
  /** Optional (v0.6): a guided test's instructions, countdown and live numbers. The keyboard is hidden meanwhile. */
  measurement?: RomView;
};

/** One colour per finger, the same on both hands. */
export const FINGER_COLORS: Record<FingerName, string> = {
  thumb: '#ff6b6b', //  red
  index: '#ffd166', //  yellow
  middle: '#06d6a0', // green
  ring: '#4cc9f0', //   blue
  pinky: '#c77dff', //  purple
};

/** A past fingertip position, kept for the trails. */
type TrailPoint = { x: number; y: number };

// -----------------------------------------------------------------------------
//  Overlay
// -----------------------------------------------------------------------------

export class Overlay {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D; // the "pen" used for all drawing

  /** Trails: for each hand and finger, the list of recent positions. */
  private trails: Record<Side, Record<FingerName, TrailPoint[]>> = { left: emptyTrails(), right: emptyTrails() };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser cannot draw on a canvas.');
    this.ctx = ctx;
  }

  /**
   * Match the canvas's pixel count to its size on the page. Call this when the
   * window changes size. (Sharp screens have more than one pixel per CSS pixel.)
   */
  resize(): void {
    const sharpness = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.canvas.clientWidth * sharpness);
    this.canvas.height = Math.round(this.canvas.clientHeight * sharpness);
  }

  /** Wipe the canvas and forget the trails. */
  clear(): void {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.trails = { left: emptyTrails(), right: emptyTrails() };
  }

  // ---------------------------------------------------------------------------
  //  draw: one whole picture, back to front
  // ---------------------------------------------------------------------------
  draw(scene: Scene): void {
    const { ctx, canvas } = this;
    const { frame, settings } = scene;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // A see-through black sheet over the camera picture, so that everything
    // drawn after it stands out whatever is behind the player.
    if (settings.dimCamera > 0) {
      ctx.fillStyle = `rgba(0, 0, 0, ${settings.dimCamera})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // A guided test takes over the picture; the tremor recording (compact) does not.
    const testBanner = scene.measurement && !scene.measurement.compact;
    if (settings.showGrid && !testBanner) {
      if (!scene.hideKeyboard) {
        this.drawKeyboard(scene.layout, frame.voices);
        this.drawZones(scene.layout, scene.zones ?? {});
      }
      for (const view of scene.theremins ?? []) this.drawThereminLines(view);
    }

    this.updateTrails(frame.hands, settings.trailLength);
    if (settings.showTrails) this.drawTrails();
    scene.underHands?.(ctx);

    for (const side of SIDES) {
      const hand = frame.hands[side];
      if (!hand) continue;
      if (settings.showSkeleton) this.drawSkeleton(hand);
      this.drawFingertips(hand, frame.voices);
      this.drawRoleLabel(hand, scene.roleLabels[side]);
    }

    // A marker on the palm of each playing hand, when the palm is what picks
    // the row (or the chord), so you can see exactly where it is.
    const palmMatters = scene.layout.settings.rankBy === 'palm' || scene.layout.settings.labels === 'chords';
    if (palmMatters) {
      for (const side of scene.playingSides ?? []) {
        const hand = frame.features[side];
        if (hand) this.drawPalmMarker(hand.x, hand.y);
      }
    }

    // The theremin hand's current note, at its palm.
    if (!testBanner) for (const view of scene.theremins ?? []) this.drawThereminHand(view);

    // A guided test's instructions, on top of everything.
    if (scene.measurement?.compact) this.drawCompactMeasurement(scene.measurement);
    else if (scene.measurement) this.drawMeasurement(scene.measurement);
  }

  // ---------------------------------------------------------------------------
  //  The tremor recording (v0.9): a small timer box in the top right corner
  // ---------------------------------------------------------------------------
  private drawCompactMeasurement(view: RomView): void {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const textSize = Math.round(H * 0.028);
    const titleSize = Math.round(H * 0.04);
    const pad = Math.round(H * 0.015);
    const lines = [view.instruction, ...view.lines.filter((l) => l)];
    ctx.font = `bold ${titleSize}px system-ui, sans-serif`;
    let width = ctx.measureText(view.title).width;
    ctx.font = `${textSize}px system-ui, sans-serif`;
    for (const line of lines) width = Math.max(width, ctx.measureText(line).width);
    const boxW = width + pad * 2;
    const boxH = pad * 2 + titleSize + lines.length * textSize * 1.3;
    const x = W - boxW - pad;
    const y = Math.round(H * 0.07);
    ctx.fillStyle = view.phase === 'task' ? 'rgba(120, 20, 40, 0.8)' : 'rgba(20, 20, 30, 0.85)';
    ctx.fillRect(x, y, boxW, boxH);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${titleSize}px system-ui, sans-serif`;
    ctx.fillText(view.title, x + pad, y + pad);
    ctx.font = `${textSize}px system-ui, sans-serif`;
    ctx.fillStyle = '#dddddd';
    lines.forEach((line, i) => ctx.fillText(line, x + pad, y + pad + titleSize + pad * 0.5 + i * textSize * 1.3));
  }

  // ---------------------------------------------------------------------------
  //  A guided test (v0.6): instruction banner at the top, live numbers below
  // ---------------------------------------------------------------------------
  private drawMeasurement(view: RomView): void {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const pad = Math.round(H * 0.025);
    const titleSize = Math.round(H * 0.06);
    const textSize = Math.round(H * 0.032);
    const lineGap = Math.round(textSize * 1.35);
    const top = Math.round(H * 0.07); // leave room for the status line at the top left

    // Break the instruction into lines that fit across the picture.
    ctx.font = `${textSize}px system-ui, sans-serif`;
    const instructionLines = wrapText(ctx, view.instruction, W - pad * 4 - titleSize * 2);

    // The banner.
    const bannerH = pad * 3 + titleSize + instructionLines.length * lineGap;
    ctx.fillStyle = view.phase === 'task' ? 'rgba(6, 80, 60, 0.85)' : 'rgba(20, 20, 30, 0.85)';
    ctx.fillRect(0, top, W, bannerH);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${titleSize}px system-ui, sans-serif`;
    ctx.fillText(view.title, pad * 2, top + pad);
    ctx.font = `${textSize}px system-ui, sans-serif`;
    instructionLines.forEach((line, i) => ctx.fillText(line, pad * 2, top + pad * 2 + titleSize + i * lineGap));

    // Countdown and step number at the right ("Ready?" while a task waits for the Ready button).
    ctx.textAlign = 'right';
    if (view.waitingForReady) {
      ctx.font = `bold ${titleSize}px system-ui, sans-serif`;
      ctx.fillStyle = '#ffd166';
      ctx.fillText('Ready? (Space)', W - pad * 2, top + pad);
    } else if (view.phase !== 'done') {
      ctx.font = `bold ${Math.round(titleSize * 1.3)}px system-ui, sans-serif`;
      ctx.fillStyle = view.phase === 'task' ? '#06d6a0' : '#ffd166';
      ctx.fillText(String(view.secondsLeft), W - pad * 2, top + pad);
      ctx.font = `${textSize}px system-ui, sans-serif`;
      ctx.fillStyle = '#cccccc';
      ctx.fillText(`task ${view.taskNumber} of ${view.taskCount}`, W - pad * 2, top + pad * 1.5 + titleSize * 1.3);
    }

    // The beat lamp (rhythm test): a circle that lights up on every click.
    if (view.flash !== undefined && view.phase === 'task') {
      const r = Math.round(H * 0.05);
      ctx.beginPath();
      ctx.arc(W / 2, top + bannerH + r * 1.6, r, 0, Math.PI * 2);
      ctx.fillStyle = view.flash ? '#ffd166' : 'rgba(255, 255, 255, 0.12)';
      ctx.fill();
    }

    // Live numbers (or results) at the bottom.
    const bottomLines = [...view.lines];
    for (const side of view.missing) bottomLines.push(`${side === 'left' ? 'Left' : 'Right'} hand not in the picture`);
    if (bottomLines.length) {
      const boxH = pad * 2 + bottomLines.length * lineGap;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.fillRect(0, H - boxH, W, boxH);
      ctx.textAlign = 'left';
      ctx.font = `${textSize}px ui-monospace, monospace`;
      bottomLines.forEach((line, i) => {
        ctx.fillStyle = line.includes('not in the picture') ? '#ff6b6b' : '#ffffff';
        ctx.fillText(line, pad * 2, H - boxH + pad + i * lineGap);
      });
    }
  }

  // ---------------------------------------------------------------------------
  //  The theremin (v0.3): note lines, and the note at the palm
  // ---------------------------------------------------------------------------
  /** Left and right edges (0..1) of the theremin hand's half of the picture. */
  private thereminSpan(view: ThereminView): [number, number] {
    // The picture is mirrored, so the left hand is on the left half.
    return view.side === 'left' ? [0.02, 0.48] : [0.52, 0.98];
  }

  /** One faint line per scale note, at the palm height that plays it. Key notes are stronger. */
  private drawThereminLines(view: ThereminView): void {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const [x0, x1] = this.thereminSpan(view);
    const fontSize = Math.max(10, H * 0.022);
    ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = view.side === 'left' ? 'left' : 'right';
    const labelX = view.side === 'left' ? x0 * W : x1 * W;

    for (const line of view.lines) {
      const y = line.y * H;
      ctx.strokeStyle = line.isTonic ? 'rgba(255, 255, 255, 0.55)' : 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = line.isTonic ? Math.max(2, H * 0.004) : Math.max(1, H * 0.002);
      // The line leaves room for its label at the outer edge of the picture.
      const gap = fontSize * 2.6;
      ctx.beginPath();
      ctx.moveTo(view.side === 'left' ? x0 * W + gap : x0 * W, y);
      ctx.lineTo(view.side === 'left' ? x1 * W : x1 * W - gap, y);
      ctx.stroke();
      ctx.fillStyle = line.isTonic ? 'rgba(255, 255, 255, 0.9)' : 'rgba(255, 255, 255, 0.55)';
      ctx.fillText(line.label, labelX, y);
    }
  }

  /** A glowing line at the palm's height, a circle that grows with loudness, and the note name. */
  private drawThereminHand(view: ThereminView): void {
    const hand = view.hand;
    if (!hand) return;
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const [x0, x1] = this.thereminSpan(view);
    const px = hand.x * W;
    const py = hand.y * H;
    const colour = hand.sounding ? '#ff9f1c' : 'rgba(255, 255, 255, 0.5)'; // orange while singing

    // The pitch line across the theremin's half: one at the palm, or (every-finger
    // style, v0.8) one at each singing fingertip.
    const pitchHeights = hand.fingerNotes ? hand.fingerNotes.map((n) => n.y * H) : [py];
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(2, H * (hand.sounding ? 0.006 : 0.003));
    for (const lineY of pitchHeights) {
      ctx.beginPath();
      ctx.moveTo(x0 * W, lineY);
      ctx.lineTo(x1 * W, lineY);
      ctx.stroke();
    }

    // A circle at the palm: bigger = louder. While singing, a wavy ring shows the vibrato.
    const radius = Math.max(8, H * (0.02 + 0.03 * hand.loudness));
    ctx.beginPath();
    if (hand.sounding && hand.vibrato > 0.01) {
      const waves = 10;
      const depth = radius * 0.25 * hand.vibrato;
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const r = radius + depth * Math.sin(a * waves);
        if (i === 0) ctx.moveTo(px + r * Math.cos(a), py + r * Math.sin(a));
        else ctx.lineTo(px + r * Math.cos(a), py + r * Math.sin(a));
      }
    } else {
      ctx.arc(px, py, radius, 0, Math.PI * 2);
    }
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(2, H * 0.004);
    ctx.stroke();

    // Every-finger style (v0.8): a note name at each singing fingertip.
    for (const fingerNote of hand.fingerNotes ?? []) {
      const fx = fingerNote.x * W;
      const fy = fingerNote.y * H;
      const size = Math.max(11, H * 0.026);
      ctx.beginPath();
      ctx.arc(fx, fy, size * 0.55, 0, Math.PI * 2);
      ctx.fillStyle = '#ff9f1c';
      ctx.fill();
      ctx.font = `700 ${size}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = size * 0.25;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.strokeText(fingerNote.label, fx, fy - size * 0.8);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(fingerNote.label, fx, fy - size * 0.8);
    }

    // The note name above the circle (only while singing), with any harmony
    // notes after a "+": "C5 + E5". (Every-finger style: the names are at the fingertips.)
    if (hand.sounding) {
      const fontSize = Math.max(12, H * 0.034);
      const text = hand.fingerNotes ? '' : hand.harmony.length ? `${hand.label} + ${hand.harmony.join(' ')}` : hand.label;
      ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = fontSize * 0.25;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.strokeText(text, px, py - radius - fontSize * 0.4);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(text, px, py - radius - fontSize * 0.4);

      // Two small bars under the circle (v0.5): brightness (fills to the
      // right) and wah (swings left or right from the middle).
      const barWidth = radius * 2.4;
      const barHeight = Math.max(3, H * 0.006);
      const left = px - barWidth / 2;
      const top = py + radius + barHeight * 2;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.fillRect(left, top, barWidth, barHeight);
      ctx.fillRect(left, top + barHeight * 2, barWidth, barHeight);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(left, top, barWidth * hand.brightness, barHeight);
      ctx.fillStyle = '#4cc9f0';
      const half = barWidth / 2;
      ctx.fillRect(px + Math.min(0, hand.wah * half), top + barHeight * 2, Math.abs(hand.wah * half), barHeight);
      // A third bar (v0.8): tone colour from the thumb, round (empty) to buzzy (full).
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.fillRect(left, top + barHeight * 4, barWidth, barHeight);
      ctx.fillStyle = '#ff70a6';
      ctx.fillRect(left, top + barHeight * 4, barWidth * hand.colour, barHeight);
    }
  }

  // ---------------------------------------------------------------------------
  //  The on-screen keyboard
  // ---------------------------------------------------------------------------
  private drawKeyboard(layout: Layout, voices: VoiceCommand[]): void {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;

    for (const row of layout.cells) {
      for (const cell of row) {
        const x = cell.x0 * W;
        const y = cell.y0 * H;
        const w = (cell.x1 - cell.x0) * W;
        const h = (cell.y1 - cell.y0) * H;

        // Background tint: key notes stand out, out-of-scale notes are dimmed.
        if (cell.isTonic) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.fillRect(x, y, w, h);
        } else if (!cell.inScale) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
          ctx.fillRect(x, y, w, h);
        }

        // Light up the cell in the colour of every finger that is playing it.
        // (A chord cell is played by several fingers at once: light it once.)
        const playing = voices.filter((voice) => voice.column === cell.column && voice.rank === cell.rank);
        const toLight = layout.settings.labels === 'chords' ? playing.slice(0, 1) : playing;
        for (const voice of toLight) {
          ctx.globalAlpha = voice.held ? 0.22 : 0.45; // held by the pedal = fainter
          ctx.fillStyle = layout.settings.labels === 'chords' ? '#ffffff' : FINGER_COLORS[voice.finger];
          if (layout.settings.labels === 'chords') ctx.globalAlpha *= 0.5;
          ctx.fillRect(x, y, w, h);
          ctx.globalAlpha = 1;
        }

        // Outline.
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, w, h);

        // Note name, near the bottom of the cell. (Chord names are bigger and
        // sit in the middle of their zone, so each clearly belongs to its row.)
        const isChordCell = layout.settings.labels === 'chords';
        let fontSize = isChordCell ? Math.max(12, Math.min(w * 0.3, H * 0.05)) : Math.max(9, Math.min(w * 0.36, H * 0.03));
        const font = () => `${cell.isTonic ? '700' : '400'} ${fontSize}px system-ui, sans-serif`;
        ctx.font = font();
        // Both spellings, "C#m (Dbm)", go on two lines. A name too long for its cell is made smaller. (i1.02)
        const [name, second] = isChordCell ? cell.label.split(' (') : [cell.label];
        const tooWide = ctx.measureText(name).width / (w * 0.94);
        if (tooWide > 1) {
          fontSize /= tooWide;
          ctx.font = font();
        }
        ctx.textAlign = 'center';
        ctx.textBaseline = isChordCell ? 'middle' : 'alphabetic';
        ctx.fillStyle = cell.inScale ? 'rgba(255, 255, 255, 0.85)' : 'rgba(255, 255, 255, 0.4)';
        ctx.fillText(name, x + w / 2, isChordCell ? y + h / 2 : y + h - fontSize * 0.5);
        if (second) {
          ctx.font = `400 ${fontSize * 0.7}px system-ui, sans-serif`;
          ctx.fillText(second.replace(')', ''), x + w / 2, y + h / 2 + fontSize);
        }

        // Small caption near the top (the Roman numeral of a chord cell).
        if (cell.caption) {
          const captionSize = Math.max(8, fontSize * 0.6);
          ctx.font = `400 ${captionSize}px system-ui, sans-serif`;
          ctx.textBaseline = 'top';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
          ctx.fillText(cell.caption, x + w / 2, y + captionSize * 0.6);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  //  The zone each palm is in (finger = note mode): a thick outline
  // ---------------------------------------------------------------------------
  private drawZones(layout: Layout, zones: BySide<CellPosition>): void {
    const { ctx, canvas } = this;
    for (const side of SIDES) {
      const zone = zones[side];
      const cell = zone ? layout.cells[zone.rank]?.[zone.column] : undefined;
      if (!cell) continue;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = Math.max(3, canvas.height * 0.006);
      const inset = ctx.lineWidth / 2;
      ctx.strokeRect(
        cell.x0 * canvas.width + inset,
        cell.y0 * canvas.height + inset,
        (cell.x1 - cell.x0) * canvas.width - 2 * inset,
        (cell.y1 - cell.y0) * canvas.height - 2 * inset,
      );
    }
  }

  // ---------------------------------------------------------------------------
  //  Palm marker: a white diamond at the centre of the palm
  // ---------------------------------------------------------------------------
  private drawPalmMarker(x: number, y: number): void {
    const { ctx, canvas } = this;
    const px = x * canvas.width;
    const py = y * canvas.height;
    const r = Math.max(6, canvas.height * 0.018);
    ctx.beginPath();
    ctx.moveTo(px, py - r);
    ctx.lineTo(px + r, py);
    ctx.lineTo(px, py + r);
    ctx.lineTo(px - r, py);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.lineWidth = Math.max(1.5, canvas.height * 0.003);
    ctx.stroke();
  }

  // ---------------------------------------------------------------------------
  //  Fingertip trails
  // ---------------------------------------------------------------------------
  private updateTrails(hands: BySide<PlayHand>, trailLength: number): void {
    for (const side of SIDES) {
      const hand = hands[side];
      for (const finger of FINGER_NAMES) {
        const trail = this.trails[side][finger];
        if (!hand) {
          trail.length = 0; // hand gone: drop its tails
          continue;
        }
        const tip = hand.landmarks[FINGERTIP[finger]];
        trail.push({ x: tip.x, y: tip.y });
        while (trail.length > trailLength) trail.shift(); // forget the oldest points
      }
    }
  }

  private drawTrails(): void {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    ctx.lineCap = 'round';

    for (const side of SIDES) {
      for (const finger of FINGER_NAMES) {
        const trail = this.trails[side][finger];
        ctx.strokeStyle = FINGER_COLORS[finger];
        // Draw the tail piece by piece, older pieces thinner and fainter.
        for (let i = 1; i < trail.length; i++) {
          const age = i / trail.length; // 0 = oldest, 1 = newest
          ctx.globalAlpha = age * 0.6;
          ctx.lineWidth = Math.max(1, age * H * 0.008);
          ctx.beginPath();
          ctx.moveTo(trail[i - 1].x * W, trail[i - 1].y * H);
          ctx.lineTo(trail[i].x * W, trail[i].y * H);
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------------------
  //  The hand skeleton
  // ---------------------------------------------------------------------------
  private drawSkeleton(hand: PlayHand): void {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const points = hand.landmarks;

    // Bones: a line between each pair of joints.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = Math.max(1.5, H * 0.003);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [from, to] of HAND_BONES) {
      ctx.moveTo(points[from].x * W, points[from].y * H);
      ctx.lineTo(points[to].x * W, points[to].y * H);
    }
    ctx.stroke();

    // Joints: a small dot on every landmark.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    for (const point of points) {
      ctx.beginPath();
      ctx.arc(point.x * W, point.y * H, Math.max(1.5, H * 0.004), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---------------------------------------------------------------------------
  //  Fingertips: a coloured circle per finger, filled while its note sounds
  // ---------------------------------------------------------------------------
  private drawFingertips(hand: PlayHand, voices: VoiceCommand[]): void {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const radius = Math.max(4, H * 0.014);

    for (const finger of FINGER_NAMES) {
      const tip = hand.landmarks[FINGERTIP[finger]];
      const x = tip.x * W;
      const y = tip.y * H;

      // Is this finger actively playing a note right now? (Not merely held by the pedal.)
      // (The theremin's note belongs to the whole hand, not a finger: it is drawn at the palm.
      // Drones belong to no hand at all: they show on the piano keys.)
      const voice = voices.find((v) => v.side === hand.side && v.finger === finger && !v.held && v.source !== 'theremin' && v.source !== 'drone');

      ctx.beginPath();
      ctx.arc(x, y, voice ? radius * 1.35 : radius, 0, Math.PI * 2);
      if (voice) {
        ctx.fillStyle = FINGER_COLORS[finger];
        ctx.fill();
      }
      ctx.strokeStyle = FINGER_COLORS[finger];
      ctx.lineWidth = Math.max(2, H * 0.004);
      ctx.stroke();

      // The note name above a playing fingertip.
      if (voice) {
        const fontSize = Math.max(11, H * 0.028);
        ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.lineWidth = fontSize * 0.25;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)'; // dark outline keeps the text readable
        ctx.strokeText(voice.label, x, y - radius * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(voice.label, x, y - radius * 2);
      }
    }
  }

  // ---------------------------------------------------------------------------
  //  A small label under the wrist: which job this hand has
  // ---------------------------------------------------------------------------
  private drawRoleLabel(hand: PlayHand, label: string | undefined): void {
    if (!label) return;
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const wrist = hand.landmarks[WRIST];

    const fontSize = Math.max(11, H * 0.026);
    ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineWidth = fontSize * 0.25;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    // Keep the label inside the picture even when the wrist is at the bottom edge.
    const y = Math.min(wrist.y * H + fontSize * 0.6, H - fontSize * 1.3);
    ctx.strokeText(label, wrist.x * W, y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, wrist.x * W, y);
  }
}

function emptyTrails(): Record<FingerName, TrailPoint[]> {
  return { thumb: [], index: [], middle: [], ring: [], pinky: [] };
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Targets to reach for (rehabilitation exercises, guided practice).
//    [ ] A falling-notes or "follow the dots" display for learning songs.
//    [ ] Live graphs: fingertip speed, tremor spectrum, tap rhythm.
//    [ ] Visual metronome and beat grid.
//    [ ] Sound-reactive visuals (particles, colour washes) for performance.
//    [ ] Full-screen stage mode with the control panel hidden.
// =============================================================================

/** Split text into lines no wider than maxWidth (in canvas pixels, with the current font). */
function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const tryLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(tryLine).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = tryLine;
    }
  }
  if (line) lines.push(line);
  return lines;
}
