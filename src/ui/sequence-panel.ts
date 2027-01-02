// =============================================================================
//  ui/sequence-panel.ts  -  THE "CHORD SEQUENCE" SECTION AND THE ROW OF CHORDS (i1.09)
// =============================================================================
//  Connects the "Chord sequence" part of index.html to main.ts, and shows the
//  chords on the camera picture with the present one lit, where you look while
//  playing. It decides nothing about music. The A key is in ui/controls.ts.
// =============================================================================

import type { ChordLength, SequenceChord } from '../music/chord-sequence';
import { CHORD_LENGTHS } from '../music/chord-sequence';
import type { Progression } from '../settings/progressions';

/** Who changes the chord: the beat, or the playing hand closing and opening. */
export type ChordChange = 'beat' | 'hand';

export type SequenceHandlers = {
  /** The text was changed: typed, picked or added to. */
  onText(text: string): void;
  onLength(length: ChordLength): void;
  onChange(change: ChordChange): void;
  /** Play or stop (with the beat), or back to chord 1 (by hand). */
  onPlay(): void;
};

export type SequenceView = {
  /** Is Chord sequence the way of playing now? */
  inUse: boolean;
  playing: boolean;
  change: ChordChange;
  chords: readonly SequenceChord[];
  index: number;
  /** "Open, E3 at the bottom". '' = nothing sounds. */
  caption: string;
  /** Nothing may be started (a silent test is running). */
  blocked: boolean;
};

function find<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`index.html has no element with id="${id}".`);
  return element as T;
}

function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

export class SequencePanel {
  private presets = find<HTMLSelectElement>('sequence-preset');
  private text = find<HTMLTextAreaElement>('sequence-text');
  private palette = find<HTMLDivElement>('sequence-palette');
  private removeButton = find<HTMLButtonElement>('sequence-remove');
  private message = find<HTMLParagraphElement>('sequence-message');
  private length = find<HTMLSelectElement>('sequence-length');
  private change = find<HTMLSelectElement>('sequence-change');
  private playButton = find<HTMLButtonElement>('sequence-play');
  private strip = find<HTMLDivElement>('sequence-strip');
  private stripChords = find<HTMLOListElement>('sequence-chords');
  private stripCaption = find<HTMLParagraphElement>('sequence-caption');
  /** The chords now on the strip, so that it is rebuilt only when they change. */
  private shown: readonly SequenceChord[] | null = null;
  private handlers: SequenceHandlers;

  constructor(progressions: readonly Progression[], start: { text: string; length: ChordLength; change: ChordChange }, handlers: SequenceHandlers) {
    this.handlers = handlers;
    this.presets.replaceChildren(new Option('My own', ''), ...progressions.map((p) => new Option(p.name, p.chords)));
    this.length.replaceChildren(...CHORD_LENGTHS.map((l) => new Option(l.name, l.id)));
    this.setText(start.text);
    this.length.value = start.length;
    this.change.value = start.change;

    this.presets.addEventListener('change', () => {
      if (this.presets.value) this.edit(this.presets.value);
      this.presets.blur(); // so that the shortcut keys work again straight away
    });
    this.text.addEventListener('change', () => this.edit(this.text.value));
    this.text.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      this.text.blur(); // (this also reports the change)
    });
    this.removeButton.addEventListener('click', () => this.edit(this.text.value.trim().replace(/(^|[\s,|]+)[^\s,|]+(\s*[x×*]\s*\d+)?$/, '')));
    this.length.addEventListener('change', () => {
      handlers.onLength(this.length.value as ChordLength);
      this.length.blur();
    });
    this.change.addEventListener('change', () => {
      handlers.onChange(this.change.value as ChordChange);
      this.change.blur();
    });
    this.playButton.addEventListener('click', () => handlers.onPlay());
  }

  private setText(text: string): void {
    this.text.value = text;
    this.presets.value = [...this.presets.options].some((o) => o.value === text) ? text : '';
  }

  private edit(text: string): void {
    this.setText(text);
    this.handlers.onText(text);
  }

  /** The chords of the key, each a button that adds it to the end. */
  setPalette(chords: string[]): void {
    this.palette.replaceChildren(
      ...chords.map((chord) => {
        const button = document.createElement('button');
        button.textContent = chord;
        button.title = `Add ${chord} to the end`;
        button.addEventListener('click', () => this.edit(`${this.text.value.trim()} ${chord}`.trim()));
        return button;
      }),
    );
  }

  /** What could not be read in the text. */
  setUnknown(unknown: string[], empty: boolean): void {
    const pieces = unknown.map((piece) => `"${piece}"`).join(', ');
    this.message.textContent = unknown.length ? `Left out, not a chord I know: ${pieces}.` : empty ? 'Add some chords first.' : '';
    this.message.hidden = this.message.textContent === '';
  }

  /** Show the present state. Called for every camera picture. */
  show(view: SequenceView): void {
    const byHand = view.change === 'hand';
    this.playButton.disabled = view.blocked || view.chords.length === 0;
    setText(this.playButton, view.inUse && byHand ? 'Back to the first chord' : view.playing ? 'Stop sequence' : 'Play sequence');
    this.length.disabled = byHand;

    this.strip.hidden = !view.inUse || view.blocked;
    if (this.strip.hidden) return;
    if (this.shown !== view.chords) {
      this.shown = view.chords;
      this.stripChords.replaceChildren(
        ...view.chords.map((chord) => {
          const item = document.createElement('li');
          item.textContent = chord.name;
          const small = [chord.numeral, chord.times > 1 ? `x${chord.times}` : ''].filter(Boolean).join(' ');
          if (small) item.append(Object.assign(document.createElement('small'), { textContent: small }));
          return item;
        }),
      );
    }
    [...this.stripChords.children].forEach((item, i) => item.classList.toggle('on', i === view.index));
    const waiting = view.chords.length === 0 ? 'No chords yet' : byHand ? 'Open your playing hand. Close and open it for the next chord' : 'Press A to play';
    setText(this.stripCaption, view.caption || (view.playing ? 'Silent: raise fingers to play' : waiting));
  }
}
