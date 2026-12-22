// =============================================================================
//  ui/band-panel.ts  -  THE "BEAT AND LOOPS" SECTION AND THE BEAT LIGHTS (v0.10)
// =============================================================================
//  WHAT THIS MODULE DOES
//    Connects the "Beat and loops" part of index.html to main.ts, like
//    ui/controls.ts does for the rest of the panel, and shows the beat lights
//    and the looper's messages on the camera picture, where you look
//    while playing. It decides nothing about music.
//
//    The keyboard shortcuts B, L, S and U are in ui/controls.ts with the others.
// =============================================================================

import type { BeatPattern } from '../music/beat-clock';
import type { BandSettings, BandView } from '../synth/band';

export type BandHandlers = {
  onBeat(id: string): void;
  onTempo(bpm: number): void;
  onDrumLevel(level: number): void;
  onLoopLevel(level: number): void;
  onBars(bars: number): void;
  onDrums(): void;
  onRecord(): void;
  onPlay(): void;
  onUndo(): void;
  onClear(): void;
};

function find<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`index.html has no element with id="${id}".`);
  return element as T;
}

/** Set a text only when it changed (this runs for every camera picture). */
function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** The looper's message on the picture. '' = nothing to say. */
export function loopMessage(view: BandView): string {
  const layer = `layer ${view.layers + 1}`;
  if (view.phase === 'waiting') return `Loop: ${layer} starts in ${view.beatsToGo}`;
  if (view.phase === 'recording') return `Recording ${layer}: bar ${view.bar} of ${view.bars}`;
  if (view.phase === 'playing') return `Loop: ${view.layers} ${view.layers === 1 ? 'layer' : 'layers'}, bar ${view.bar} of ${view.bars}`;
  return '';
}

/** The line under the loop buttons: what to do next. */
export function loopHint(view: BandView): string {
  if (!view.canLoop) return 'The looper cannot run in this browser. The drums still work.';
  if (view.phase === 'waiting') return 'Get your hands ready. Press L again to cancel.';
  if (view.phase === 'recording') return 'Play! It ends and repeats by itself. Press L again to cancel.';
  if (view.phase === 'stopped') return 'Stopped, but kept. Press S to play again.';
  if (view.phase === 'playing') {
    return view.layers >= view.maxLayers ? `That is the most layers (${view.maxLayers}). Undo one to add another.` : 'Press L to play another layer on top.';
  }
  return 'Press L, wait for the count, and play. What you play then repeats.';
}

export class BandPanel {
  private beatSelect = find<HTMLSelectElement>('beat-select');
  private bpmInput = find<HTMLInputElement>('bpm-input');
  private bpmValue = find<HTMLOutputElement>('bpm-value');
  private drumsButton = find<HTMLButtonElement>('drums-button');
  private drumLevel = find<HTMLInputElement>('drum-level');
  private barsSelect = find<HTMLSelectElement>('bars-select');
  private recordButton = find<HTMLButtonElement>('loop-record-button');
  private playButton = find<HTMLButtonElement>('loop-play-button');
  private undoButton = find<HTMLButtonElement>('loop-undo-button');
  private clearButton = find<HTMLButtonElement>('loop-clear-button');
  private loopLevel = find<HTMLInputElement>('loop-level');
  private hint = find<HTMLParagraphElement>('loop-hint');
  private hud = find<HTMLDivElement>('beat-hud');
  private lights = find<HTMLDivElement>('beat-lights');
  private message = find<HTMLSpanElement>('loop-message');
  private readonly beats: BeatPattern[];

  constructor(beats: BeatPattern[], settings: BandSettings, handlers: BandHandlers) {
    this.beats = beats;
    this.beatSelect.replaceChildren(...beats.map((beat) => new Option(beat.name, beat.id)));
    this.beatSelect.value = settings.beat;
    this.barsSelect.replaceChildren(...settings.loopBarChoices.map((n) => new Option(n === 1 ? '1 bar' : `${n} bars`, String(n))));
    this.barsSelect.value = String(settings.loopBars);
    this.bpmInput.min = String(settings.slowestBpm);
    this.bpmInput.max = String(settings.fastestBpm);
    this.bpmInput.value = String(settings.bpm);
    this.bpmValue.textContent = String(settings.bpm);
    this.drumLevel.value = String(Math.round(settings.drumLevel * 100));
    this.loopLevel.value = String(Math.round(settings.loopLevel * 100));

    this.beatSelect.addEventListener('change', () => {
      handlers.onBeat(this.beatSelect.value);
      this.beatSelect.blur(); // so that the shortcut keys work again straight away
    });
    this.barsSelect.addEventListener('change', () => {
      handlers.onBars(Number(this.barsSelect.value));
      this.barsSelect.blur();
    });
    this.bpmInput.addEventListener('input', () => {
      this.bpmValue.textContent = this.bpmInput.value;
      handlers.onTempo(Number(this.bpmInput.value));
    });
    this.drumLevel.addEventListener('input', () => handlers.onDrumLevel(Number(this.drumLevel.value) / 100));
    this.loopLevel.addEventListener('input', () => handlers.onLoopLevel(Number(this.loopLevel.value) / 100));
    this.drumsButton.addEventListener('click', () => handlers.onDrums());
    this.recordButton.addEventListener('click', () => handlers.onRecord());
    this.playButton.addEventListener('click', () => handlers.onPlay());
    this.undoButton.addEventListener('click', () => handlers.onUndo());
    this.clearButton.addEventListener('click', () => handlers.onClear());
  }

  /**
   * Show the present state. Called for every camera picture.
   * @param blocked  a silent test is running: nothing may be started
   */
  show(view: BandView, blocked: boolean): void {
    const busy = view.phase === 'waiting' || view.phase === 'recording';

    // ----- the panel -----
    this.drumsButton.disabled = blocked;
    setText(this.drumsButton, view.drumsOn ? 'Stop beat' : 'Start beat');
    this.recordButton.disabled = blocked || !view.canLoop || (!busy && view.layers >= view.maxLayers);
    setText(this.recordButton, busy ? 'Cancel' : view.layers > 0 ? 'Add layer' : 'Record loop');
    this.recordButton.classList.toggle('recording', busy);
    this.playButton.disabled = blocked || view.layers === 0;
    setText(this.playButton, view.phase === 'stopped' ? 'Play loop' : 'Stop loop');
    this.undoButton.disabled = view.layers === 0 && !busy;
    this.clearButton.disabled = view.layers === 0 && !busy;
    this.bpmInput.disabled = view.tempoLocked;
    this.barsSelect.disabled = view.tempoLocked;
    // With loops, only beats with the same bar length fit.
    this.beats.forEach((beat, i) => {
      this.beatSelect.options[i].disabled = view.tempoLocked && beat.beatsPerBar !== view.beatsPerBar;
    });
    setText(this.hint, loopHint(view) + (view.tempoLocked ? ' Tempo and length are fixed until you clear the loop.' : ''));

    // ----- on the picture -----
    this.hud.hidden = view.beat < 0;
    this.hud.classList.toggle('recording', view.phase === 'recording');
    if (this.lights.childElementCount !== view.beatsPerBar) {
      this.lights.replaceChildren(...Array.from({ length: view.beatsPerBar }, () => document.createElement('i')));
    }
    [...this.lights.children].forEach((light, i) => light.classList.toggle('on', i === view.beat));
    setText(this.message, loopMessage(view));
  }
}
