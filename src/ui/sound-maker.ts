// =============================================================================
//  ui/sound-maker.ts  -  THE SOUND MAKER (new in v0.4)
// =============================================================================
//  WHAT THIS FILE DOES
//    Builds the "Sound maker" part of the panel: one slider per number of the
//    current sound, a wave menu, a name box and the save / load / download
//    buttons. Moving a slider changes the sound you hear straight away.
//
//    It only deals with the page. What the buttons DO (save in the browser,
//    make a file, switch the synth) is decided in main.ts. The list of
//    sliders comes from SOUND_FIELDS in synth/sound-library.ts: add an entry
//    there and a slider appears here.
//
//  HOW TO USE IT (also in docs/MANUAL.md)
//    1. Pick a sound to start from in the Sound menu.
//    2. Open "Sound maker" and move the sliders while you play.
//    3. Type a name and press "Save as new sound". It appears in the Sound
//       menu under "My sounds" and is kept in this browser.
//    4. "Download sound file" saves it as a small file you can keep, share,
//       or load again with "Load sound file". "Download preset file" saves it
//       as code, to make it a built-in sound (docs/MANUAL.md, section 6).
// =============================================================================

import type { SoundField } from '../synth/sound-library';
import { SOUND_FIELDS, WAVES, getField, setField, sliderPosition, valueAtPosition } from '../synth/sound-library';
import type { SoundPreset } from '../synth/sound-preset';

/** Fields that only mean something for synth (wave) sounds, not for recorded instruments. */
const SYNTH_ONLY = new Set<string>(['unison', 'unisonSpreadCents', 'envelope.decay', 'envelope.sustain', 'glideSeconds', 'vibrato.rateHz', 'vibrato.maxCents']);

/** What main.ts does when the user acts in the Sound maker. */
export type SoundMakerHandlers = {
  /**
   * A slider or the wave menu changed the sound. `rebuild` = the change needs
   * the voices rebuilt (wave, copies, room size), which briefly stops notes.
   */
  onChange(sound: SoundPreset, rebuild: boolean): void;
  /** "Save as new sound" with this name. */
  onSaveNew(name: string): void;
  /** "Save" (only for your own sounds): overwrite the saved version. */
  onSave(name: string): void;
  /** "Undo changes": back to the sound as it was picked. */
  onRevert(): void;
  /** "Delete" (only for your own sounds). */
  onDelete(): void;
  /** "Download sound file" (.json) or "Download preset file" (.ts). */
  onDownload(kind: 'json' | 'preset'): void;
  /** A sound file was chosen with "Load sound file": its text. */
  onLoadFile(fileText: string, fileName: string): void;
};

/** What the Sound maker shows. */
export type SoundMakerState = {
  sound: SoundPreset;
  /** Is it one of your own saved sounds (so Save and Delete make sense)? */
  isOwn: boolean;
  /** Has it been changed since it was picked? */
  edited: boolean;
};

type SliderParts = { field: SoundField; input: HTMLInputElement; output: HTMLOutputElement; row: HTMLElement };

export class SoundMaker {
  private body: HTMLElement;
  private handlers: SoundMakerHandlers;
  private current: SoundPreset | null = null;
  private sliders: SliderParts[] = [];
  private waveSelect: HTMLSelectElement;
  private waveRow: HTMLElement;
  private nameInput: HTMLInputElement;
  private status: HTMLParagraphElement;
  private saveButton: HTMLButtonElement;
  private deleteButton: HTMLButtonElement;
  private revertButton: HTMLButtonElement;

  /** @param body  the element the Sound maker is built into (index.html: id="sound-maker-body") */
  constructor(body: HTMLElement, handlers: SoundMakerHandlers) {
    this.body = body;
    this.handlers = handlers;

    // ----- Status line and name ------------------------------------------------
    this.status = element('p', 'hint');
    this.nameInput = document.createElement('input');
    this.nameInput.type = 'text';
    this.nameInput.maxLength = 40;
    this.nameInput.placeholder = 'Name for your sound';
    const nameLabel = element('label');
    nameLabel.append('Name ', this.nameInput);

    // ----- Wave menu --------------------------------------------------------------
    this.waveSelect = document.createElement('select');
    for (const wave of WAVES) {
      const option = document.createElement('option');
      option.value = wave;
      option.textContent = { sine: 'Sine (pure, flute-like)', triangle: 'Triangle (soft, mellow)', square: 'Square (hollow)', sawtooth: 'Sawtooth (bright, buzzy)' }[wave];
      this.waveSelect.append(option);
    }
    this.waveRow = element('label');
    this.waveRow.append('Wave ', this.waveSelect);
    this.waveSelect.addEventListener('change', () => {
      if (!this.current) return;
      this.change({ ...this.current, wave: this.waveSelect.value as SoundPreset['wave'] }, true);
    });

    this.body.append(this.status, nameLabel, this.waveRow);

    // ----- One slider per field, under group headings -----------------------------
    let group = '';
    for (const field of SOUND_FIELDS) {
      if (field.group !== group) {
        group = field.group;
        this.body.append(element('h3', 'maker-group', group));
      }
      this.sliders.push(this.buildSlider(field));
    }

    // ----- Buttons ------------------------------------------------------------------
    const saveNew = button('Save as new sound');
    this.saveButton = button('Save');
    this.revertButton = button('Undo changes');
    this.deleteButton = button('Delete');
    const downloadJson = button('Download sound file');
    const downloadPreset = button('Download preset file (.ts)');
    const loadInput = document.createElement('input');
    loadInput.type = 'file';
    loadInput.accept = '.json,application/json';
    loadInput.hidden = true;
    const load = button('Load sound file');

    saveNew.addEventListener('click', () => handlers.onSaveNew(this.nameInput.value));
    this.saveButton.addEventListener('click', () => handlers.onSave(this.nameInput.value));
    this.revertButton.addEventListener('click', () => handlers.onRevert());
    this.deleteButton.addEventListener('click', () => handlers.onDelete());
    downloadJson.addEventListener('click', () => handlers.onDownload('json'));
    downloadPreset.addEventListener('click', () => handlers.onDownload('preset'));
    load.addEventListener('click', () => loadInput.click());
    loadInput.addEventListener('change', async () => {
      const file = loadInput.files?.[0];
      loadInput.value = ''; // so the same file can be chosen again
      if (file) handlers.onLoadFile(await file.text(), file.name);
    });

    const row1 = element('div', 'row');
    row1.append(saveNew, this.saveButton);
    const row2 = element('div', 'row');
    row2.append(this.revertButton, this.deleteButton);
    const row3 = element('div', 'row');
    row3.append(downloadJson, downloadPreset);
    const row4 = element('div', 'row');
    row4.append(load, loadInput);
    this.body.append(row1, row2, row3, row4);
  }

  /** Show a sound (called whenever the sound or its state changes). */
  show(state: SoundMakerState): void {
    const { sound } = state;
    this.current = sound;
    const recorded = sound.samples !== undefined;

    if (document.activeElement !== this.nameInput) this.nameInput.value = state.isOwn ? sound.name : '';
    this.waveSelect.value = sound.wave;
    this.waveRow.hidden = recorded;

    for (const parts of this.sliders) {
      const value = getField(sound, parts.field.path);
      parts.input.value = String(Math.round(sliderPosition(parts.field, value) * 1000));
      parts.output.textContent = formatValue(parts.field, value);
      // Recorded instruments ignore the synth-only numbers: hide those sliders.
      parts.row.hidden = recorded && SYNTH_ONLY.has(parts.field.path);
    }

    this.saveButton.disabled = !state.isOwn || !state.edited;
    this.deleteButton.disabled = !state.isOwn;
    this.revertButton.disabled = !state.edited;

    this.status.textContent =
      `Shaping "${sound.name}"${state.edited ? ' (changed, not saved yet)' : ''}.` +
      (recorded ? ' A recorded instrument: only some sliders apply.' : '');
  }

  /** Put a message under the buttons area (e.g. "Saved." or an error). */
  say(message: string): void {
    this.status.textContent = message;
  }

  // ---------------------------------------------------------------------------

  private buildSlider(field: SoundField): SliderParts {
    const row = element('div', 'maker-slider');
    const label = element('label');
    const output = document.createElement('output');
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '1000'; // positions; the field's own scale is applied in valueAtPosition
    input.step = '1';
    label.append(`${field.label} `, output, input);
    row.append(label, element('p', 'hint', field.help));
    this.body.append(row);

    const valueNow = () => valueAtPosition(field, Number(input.value) / 1000);
    // While dragging: cheap changes are heard at once; rebuilding ones wait.
    input.addEventListener('input', () => {
      output.textContent = formatValue(field, valueNow());
      if (!field.rebuilds && this.current) this.change(setField(this.current, field.path, valueNow()), false);
    });
    // On letting go: rebuilding changes happen now.
    input.addEventListener('change', () => {
      if (field.rebuilds && this.current) this.change(setField(this.current, field.path, valueNow()), true);
    });
    return { field, input, output, row };
  }

  private change(sound: SoundPreset, rebuild: boolean): void {
    // Keep the darkest filter setting below the brightest.
    let next = sound;
    if (next.filter.darkHz >= next.filter.brightHz) next = setField(next, 'filter.darkHz', Math.max(60, Math.round(next.filter.brightHz * 0.8)));
    this.current = next;
    this.handlers.onChange(next, rebuild);
  }
}

/** A value for the screen: "0.35 s", "7000 Hz", "3". */
function formatValue(field: SoundField, value: number): string {
  const digits = field.step >= 1 ? 0 : field.step >= 0.1 ? 1 : field.step >= 0.01 ? 2 : 3;
  return `${value.toFixed(digits)}${field.unit ? ' ' + field.unit : ''}`;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

function button(text: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  return b;
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] A "surprise me" button that rolls random but sensible numbers.
//    [ ] A small picture of the envelope (attack, decay, sustain, release).
//    [ ] Play a short phrase with the current sound while sliders move.
// =============================================================================
