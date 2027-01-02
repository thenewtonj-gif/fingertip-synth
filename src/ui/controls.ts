// =============================================================================
//  ui/controls.ts  -  THE CONTROL PANEL
// =============================================================================
//  WHAT THIS MODULE DOES
//    Connects the page (index.html) to the instrument (main.ts), in both
//    directions:
//
//      page -> instrument   when you pick from a menu, tick a box or press a
//                           key, this module calls the matching "handler"
//                           function that main.ts supplied
//      instrument -> page   main.ts calls the functions of the Panel to show
//                           the current choices, meters, messages and files
//
//    It contains no instrument logic of its own. It never decides what a
//    choice MEANS; it only reports that you made it.
//
//  HOW ELEMENTS ARE FOUND
//    Every element the code needs has an id in index.html, and `find('...')`
//    below looks it up. If you rename an id in index.html, rename it here too.
// =============================================================================

import type { TestView } from '../measure/guided-test';
import type { Controls, Side } from '../types';
import { isOn } from '../types';
import type { KeyName, ScaleName, Spelling } from '../music/theory';
import { SPELLINGS, otherSpelling } from '../music/theory';
import type { CheckResult } from '../measure/setup-check';

// -----------------------------------------------------------------------------
//  The menus' contents, supplied once by main.ts
// -----------------------------------------------------------------------------

/** One menu entry: `id` is what the code uses, `name` is what the user sees. */
export type Choice = { id: string; name: string; /** Optional heading the entry is listed under. */ group?: string };

export type PanelChoices = {
  mappings: Choice[];
  layouts: Choice[];
  sounds: Choice[];
  keys: readonly string[];
  scales: readonly string[];
};

// -----------------------------------------------------------------------------
//  Everything the panel displays, pushed in by main.ts whenever it changes
// -----------------------------------------------------------------------------

export type PanelState = {
  mappingId: string;
  howToPlay: string[];
  playingHand: Side;
  key: KeyName;
  scale: ScaleName;
  /** How notes with two names are written (i1.02). */
  spelling: Spelling;
  layoutId: string;
  columns: number;
  soundId: string;
  soundDescription: string;
  volume: number; // 0..1
  showGrid: boolean;
  showSkeleton: boolean;
  showTrails: boolean;
  showNumbers: boolean;
  /** The piano keys under the picture (v0.7). */
  showPiano: boolean;
  smoothing: boolean;
  swapHandedness: boolean;
  /** What the thumb does (the "Thumb" menu). */
  thumb: ThumbChoice;
  /** The theremin's sound (v0.4), and whether the theremin is in use. */
  melodySoundId: string;
  melodyInUse: boolean;
  /** The theremin's style (v0.8): 'one-note' or 'every-finger'. */
  thereminStyle: string;
  /** The Brightness and Room sliders, 0..1. */
  brightness: number;
  room: number;
  /**
   * Do the sliders set the sound right now? false when a gesture in the
   * current way of playing steers that control instead (the slider is greyed).
   */
  brightnessBySlider: boolean;
  roomBySlider: boolean;
};

/** The choices of the "Thumb" menu (see settings.ts, hands.thumb). */
export type ThumbChoice = 'off' | 'bass' | 'melody';

/** The names of the checkboxes. */
export type ToggleName = 'showGrid' | 'showSkeleton' | 'showTrails' | 'showNumbers' | 'showPiano' | 'smoothing' | 'swapHandedness';

// -----------------------------------------------------------------------------
//  The functions main.ts supplies; the panel calls them when the user acts
// -----------------------------------------------------------------------------

export type PanelHandlers = {
  onStart(): void;
  onMapping(id: string): void;
  onPlayingHand(side: Side): void;
  onKey(key: KeyName): void;
  onScale(scale: ScaleName): void;
  /** The "Note names" menu changed (i1.02). */
  onSpelling(spelling: Spelling): void;
  onLayout(id: string): void;
  onColumns(columns: number): void;
  onSound(id: string): void;
  onVolume(volume: number): void;
  onTestTone(): void;
  onToggle(name: ToggleName, on: boolean): void;
  /** The "Theremin sound" menu changed. (v0.4) */
  onMelodySound(id: string): void;
  /** The "Theremin style" menu changed (v0.8). */
  onThereminStyle(style: 'one-note' | 'every-finger'): void;
  /** The "Thumb" menu changed. */
  onThumb(choice: ThumbChoice): void;
  /** The Brightness slider moved (0..1). */
  onBrightness(value: number): void;
  /** The Room slider moved (0..1). */
  onRoom(value: number): void;
  onRecordToggle(): void;
  onMarker(): void;
  /** The "Open test" button (or the T key): start the chosen test, or stop a running one. (v0.6, v0.9) */
  onStartTest(): void;
  /** The Test menu changed (v0.9). */
  onTestChoice(id: TestChoice): void;
  /** The Metronome menu changed, beats per minute (v0.9). */
  onTempo(bpm: number): void;
  /** The Start or Ready button (or Space): a task can start, or the metronome can stop (v0.9, i1.04). */
  onReady(): void;
  /** "Record while playing" (or the W key): start or stop a tremor recording (v0.9). */
  onTremorRecording(): void;
  /** The tremor minutes menu changed (v0.9). */
  onTremorMinutes(minutes: number): void;
  /** "Add drone" (or the D key): keep the theremin's note sounding. (v0.7) */
  onAddDrone(): void;
  /** "Check setup" (or the C key): start or stop the setup check. (v0.8) */
  onSetupCheck(): void;
  /** "Clear drones" (or the X key). (v0.7) */
  onClearDrones(): void;
  /** The Name box changed (v0.7). */
  onName(name: string): void;
  /** The Patient ID box was filled in or changed (v0.11). */
  onPatientId(id: string): void;
  /** "Forget the list of IDs" (v0.11). */
  onForgetPatients(): void;
  /** Step through the keys: +1 = next, -1 = previous. */
  onStepKey(step: number): void;
  /** Stop all sound. */
  onPanic(): void;
  /** The B, L, S and U keys: the drums and the looper (v0.10, ui/band-panel.ts). */
  onDrums(): void;
  onLoopRecord(): void;
  onLoopPlay(): void;
  onLoopUndo(): void;
  /** The A key: play or stop the chord sequence (i1.09, ui/sequence-panel.ts). */
  onSequence(): void;
  /** "Open reports" (or the O key): the window with all recordings and their reports (i1.00). */
  onReports(): void;
  /** The V, F and H keys: next view, full screen, hide the menus (i1.02, views/view-switch.ts). */
  onStepView(step: 1 | -1): void;
  onFullScreen(): void;
  onHideMenus(): void;
};

/** The guided tests in the Test menu (v0.9). */
export type TestChoice = 'rom' | 'tapping' | 'rhythm' | 'independence';
export const TEST_CHOICES: readonly TestChoice[] = ['rom', 'tapping', 'rhythm', 'independence'];

/** Look up an element by its id, and complain clearly if index.html lacks it. */
function find<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`index.html has no element with id="${id}".`);
  return element as T;
}

/** Fill a <select> menu with entries (under headings, for entries that have a group). */
function fillMenu(menu: HTMLSelectElement, choices: Choice[]): void {
  const kept = menu.value;
  const items: HTMLElement[] = [];
  let heading: HTMLOptGroupElement | null = null;
  for (const choice of choices) {
    const option = document.createElement('option');
    option.value = choice.id;
    option.textContent = choice.name;
    if (choice.group) {
      if (!heading || heading.label !== choice.group) {
        heading = document.createElement('optgroup');
        heading.label = choice.group;
        items.push(heading);
      }
      heading.append(option);
    } else {
      heading = null;
      items.push(option);
    }
  }
  menu.replaceChildren(...items);
  if (kept) menu.value = kept;
}

// -----------------------------------------------------------------------------
//  Panel
// -----------------------------------------------------------------------------

export class Panel {
  // ----- the stage ------------------------------------------------------------
  private startScreen = find<HTMLDivElement>('start-screen');
  private startButton = find<HTMLButtonElement>('start-button');
  private startStatus = find<HTMLParagraphElement>('start-status');
  private errorBox = find<HTMLDivElement>('error-box');
  private hud = find<HTMLDivElement>('hud');
  private hudStatus = find<HTMLSpanElement>('hud-status');
  private hudRecording = find<HTMLSpanElement>('hud-recording');
  private numbers = find<HTMLPreElement>('numbers');

  // ----- menus and sliders ----------------------------------------------------
  private mappingSelect = find<HTMLSelectElement>('mapping-select');
  private howToPlay = find<HTMLUListElement>('how-to-play');
  private playingHandSelect = find<HTMLSelectElement>('playing-hand-select');
  private keySelect = find<HTMLSelectElement>('key-select');
  private scaleSelect = find<HTMLSelectElement>('scale-select');
  private spellingSelect = find<HTMLSelectElement>('spelling-select');
  private layoutSelect = find<HTMLSelectElement>('layout-select');
  private columnsInput = find<HTMLInputElement>('columns-input');
  private columnsValue = find<HTMLOutputElement>('columns-value');
  private soundSelect = find<HTMLSelectElement>('sound-select');
  private soundDescription = find<HTMLParagraphElement>('sound-description');
  private volumeInput = find<HTMLInputElement>('volume-input');
  private testToneButton = find<HTMLButtonElement>('test-tone-button');
  private thumbSelect = find<HTMLSelectElement>('thumb-select');
  private melodySoundSelect = find<HTMLSelectElement>('theremin-sound-select');
  private thereminStyleSelect = find<HTMLSelectElement>('theremin-style-select');
  private soundStatus = find<HTMLParagraphElement>('sound-status');
  private brightnessInput = find<HTMLInputElement>('brightness-input');
  private roomInput = find<HTMLInputElement>('room-input');
  private fixedSoundHint = find<HTMLParagraphElement>('fixed-sound-hint');

  // ----- live readouts --------------------------------------------------------
  private levelMeter = find<HTMLDivElement>('level-meter');
  private meterDynamics = find<HTMLDivElement>('meter-dynamics');
  private meterBrightness = find<HTMLDivElement>('meter-brightness');
  private meterReverb = find<HTMLDivElement>('meter-reverb');
  private badgeSustain = find<HTMLSpanElement>('badge-sustain');
  private badgeSharp = find<HTMLSpanElement>('badge-sharp');
  private badgeFlat = find<HTMLSpanElement>('badge-flat');

  // ----- checkboxes -----------------------------------------------------------
  private toggles: Record<ToggleName, HTMLInputElement> = {
    showGrid: find<HTMLInputElement>('toggle-grid'),
    showSkeleton: find<HTMLInputElement>('toggle-skeleton'),
    showTrails: find<HTMLInputElement>('toggle-trails'),
    showNumbers: find<HTMLInputElement>('toggle-numbers'),
    showPiano: find<HTMLInputElement>('toggle-piano'),
    smoothing: find<HTMLInputElement>('toggle-smoothing'),
    swapHandedness: find<HTMLInputElement>('toggle-swap'),
  };

  // ----- recording ------------------------------------------------------------
  private recordButton = find<HTMLButtonElement>('record-button');
  private markerButton = find<HTMLButtonElement>('marker-button');
  // ----- guided tests (v0.6, v0.9) ----------------------------------------------
  private testSelect = find<HTMLSelectElement>('test-select');
  private tempoSelect = find<HTMLSelectElement>('tempo-select');
  private tempoRow = find<HTMLLabelElement>('tempo-row');
  private testButton = find<HTMLButtonElement>('test-button');
  private testRunning = false;
  private readyButton = find<HTMLButtonElement>('ready-button');
  private tremorMinutes = find<HTMLSelectElement>('tremor-minutes');
  private tremorButton = find<HTMLButtonElement>('tremor-button');
  private sessionNotes = find<HTMLTextAreaElement>('session-notes');
  private sessionName = find<HTMLInputElement>('session-name');
  private patientId = find<HTMLInputElement>('patient-id');
  private patientList = find<HTMLDataListElement>('patient-list');
  private forgetButton = find<HTMLButtonElement>('forget-patients');
  private whoLine = find<HTMLElement>('who-line');

  // ----- drones (v0.7) --------------------------------------------------------
  private droneButton = find<HTMLButtonElement>('drone-button');
  private clearDronesButton = find<HTMLButtonElement>('clear-drones-button');
  private droneStatus = find<HTMLParagraphElement>('drone-status');

  // ----- setup check (v0.8) ---------------------------------------------------
  private setupButton = find<HTMLButtonElement>('setup-button');
  private setupResults = find<HTMLUListElement>('setup-results');
  private savedFiles = find<HTMLDivElement>('saved-files');

  // ----- reports (i1.00) ------------------------------------------------------
  private reportsButton = find<HTMLButtonElement>('reports-button');
  private startReportsButton = find<HTMLButtonElement>('start-reports-button');
  private downloadToggle = find<HTMLInputElement>('toggle-download');

  constructor(choices: PanelChoices, handlers: PanelHandlers) {
    // ----- fill the menus -----------------------------------------------------
    fillMenu(this.mappingSelect, choices.mappings);
    fillMenu(this.layoutSelect, choices.layouts);
    fillMenu(this.soundSelect, choices.sounds);
    fillMenu(this.keySelect, choices.keys.map((key) => ({ id: key, name: [key, otherSpelling(key)].filter(Boolean).join(' / ') })));
    fillMenu(this.scaleSelect, choices.scales.map((scale) => ({ id: scale, name: scale })));

    fillMenu(this.spellingSelect, [...SPELLINGS]);

    // ----- page -> instrument: report what the user does ------------------------
    // "addEventListener('change', ...)" means: run this function whenever the
    // user changes this control.
    this.startButton.addEventListener('click', () => handlers.onStart());
    this.mappingSelect.addEventListener('change', () => handlers.onMapping(this.mappingSelect.value));
    this.playingHandSelect.addEventListener('change', () => handlers.onPlayingHand(this.playingHandSelect.value as Side));
    this.keySelect.addEventListener('change', () => handlers.onKey(this.keySelect.value as KeyName));
    this.scaleSelect.addEventListener('change', () => handlers.onScale(this.scaleSelect.value as ScaleName));
    this.spellingSelect.addEventListener('change', () => handlers.onSpelling(this.spellingSelect.value as Spelling));
    this.layoutSelect.addEventListener('change', () => handlers.onLayout(this.layoutSelect.value));
    this.columnsInput.addEventListener('input', () => handlers.onColumns(Number(this.columnsInput.value)));
    this.soundSelect.addEventListener('change', () => handlers.onSound(this.soundSelect.value));
    this.volumeInput.addEventListener('input', () => handlers.onVolume(Number(this.volumeInput.value) / 100));
    this.testToneButton.addEventListener('click', () => handlers.onTestTone());
    this.thumbSelect.addEventListener('change', () => handlers.onThumb(this.thumbSelect.value as ThumbChoice));
    this.melodySoundSelect.addEventListener('change', () => handlers.onMelodySound(this.melodySoundSelect.value));
    this.thereminStyleSelect.addEventListener('change', () => handlers.onThereminStyle(this.thereminStyleSelect.value as 'one-note' | 'every-finger'));
    this.brightnessInput.addEventListener('input', () => handlers.onBrightness(Number(this.brightnessInput.value) / 100));
    this.roomInput.addEventListener('input', () => handlers.onRoom(Number(this.roomInput.value) / 100));
    this.recordButton.addEventListener('click', () => handlers.onRecordToggle());
    this.markerButton.addEventListener('click', () => handlers.onMarker());
    this.testButton.addEventListener('click', () => handlers.onStartTest());
    this.testSelect.addEventListener('change', () => {
      this.showTempo();
      handlers.onTestChoice(this.testSelect.value as TestChoice);
    });
    this.tempoSelect.addEventListener('change', () => handlers.onTempo(Number(this.tempoSelect.value)));
    this.readyButton.addEventListener('click', () => handlers.onReady());
    this.tremorButton.addEventListener('click', () => handlers.onTremorRecording());
    this.tremorMinutes.addEventListener('change', () => handlers.onTremorMinutes(Number(this.tremorMinutes.value)));
    this.showTempo();
    this.droneButton.addEventListener('click', () => handlers.onAddDrone());
    this.setupButton.addEventListener('click', () => handlers.onSetupCheck());
    this.clearDronesButton.addEventListener('click', () => handlers.onClearDrones());
    this.sessionName.addEventListener('input', () => {
      handlers.onName(this.sessionName.value);
      this.showWho();
    });
    // 'change' comes when the box is left or Return is pressed, so a half-typed ID does nothing yet.
    this.patientId.addEventListener('change', () => handlers.onPatientId(this.patientId.value));
    this.patientId.addEventListener('input', () => this.showWho());
    this.forgetButton.addEventListener('click', () => handlers.onForgetPatients());
    this.reportsButton.addEventListener('click', () => handlers.onReports());
    this.startReportsButton.addEventListener('click', () => handlers.onReports());

    for (const name of Object.keys(this.toggles) as ToggleName[]) {
      const box = this.toggles[name];
      box.addEventListener('change', () => handlers.onToggle(name, box.checked));
    }

    // ----- keyboard shortcuts ---------------------------------------------------
    window.addEventListener('keydown', (event) => {
      // Do not steal keys while the user is typing notes or choosing from a menu.
      // (Checkboxes and sliders have no use for letter keys, so the shortcuts
      // keep working right after one of those was clicked.)
      const target = event.target;
      const isTyping =
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLInputElement && !['checkbox', 'range', 'button'].includes(target.type));
      if (isTyping) return;
      if (document.querySelector('dialog[open]')) return; // reading a report or the help
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const key = event.key.toLowerCase();
      if (key === ' ') {
        if (this.testRunning) event.preventDefault(); // Space would otherwise scroll the page or press a button
        if (!this.readyButton.disabled && !event.repeat) handlers.onReady();
        return;
      }
      if (key === 'r') handlers.onRecordToggle();
      else if (key === 'm') handlers.onMarker();
      else if (key === 't') handlers.onStartTest();
      else if (key === 'w') handlers.onTremorRecording();
      else if (key === 'k') handlers.onStepKey(event.shiftKey ? -1 : 1);
      else if (key === 'g') this.flipToggle('showGrid', handlers);
      else if (key === 'n') this.flipToggle('showNumbers', handlers);
      else if (key === 'p') this.flipToggle('showPiano', handlers);
      else if (key === 'd') handlers.onAddDrone();
      else if (key === 'c') handlers.onSetupCheck();
      else if (key === 'x') handlers.onClearDrones();
      else if (key === 'b' && !event.repeat) handlers.onDrums(); // (repeat = the key is being held down)
      else if (key === 'l' && !event.repeat) handlers.onLoopRecord();
      else if (key === 's' && !event.repeat) handlers.onLoopPlay();
      else if (key === 'u' && !event.repeat) handlers.onLoopUndo();
      else if (key === 'a' && !event.repeat) handlers.onSequence();
      else if (key === 'o') handlers.onReports();
      else if (key === 'v' && !event.repeat) handlers.onStepView(event.shiftKey ? -1 : 1);
      else if (key === 'f' && !event.repeat) handlers.onFullScreen();
      else if (key === 'h' && !event.repeat) handlers.onHideMenus();
      else if (key === 'escape') handlers.onPanic();
      else if (['1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(key)) {
        // Number keys pick a way of playing: 1 = first in the menu, and so on.
        const choice = choices.mappings[Number(key) - 1];
        if (choice) handlers.onMapping(choice.id);
      }
    });
  }

  /** Flip a checkbox from the keyboard and report it like a click would. */
  private flipToggle(name: ToggleName, handlers: PanelHandlers): void {
    const box = this.toggles[name];
    if (box.disabled) return; // the open view decides this one
    box.checked = !box.checked;
    handlers.onToggle(name, box.checked);
  }

  // ---------------------------------------------------------------------------
  //  instrument -> page: show the current choices
  // ---------------------------------------------------------------------------
  show(state: PanelState): void {
    this.mappingSelect.value = state.mappingId;
    this.howToPlay.replaceChildren(
      ...state.howToPlay.map((line) => {
        const item = document.createElement('li');
        item.textContent = line;
        return item;
      }),
    );
    this.playingHandSelect.value = state.playingHand;
    this.keySelect.value = state.key;
    this.scaleSelect.value = state.scale;
    this.spellingSelect.value = state.spelling;
    this.layoutSelect.value = state.layoutId;
    this.columnsInput.value = String(state.columns);
    this.columnsValue.textContent = String(state.columns);
    this.soundSelect.value = state.soundId;
    this.soundDescription.textContent = state.soundDescription;
    this.volumeInput.value = String(Math.round(state.volume * 100));

    this.toggles.showGrid.checked = state.showGrid;
    this.toggles.showSkeleton.checked = state.showSkeleton;
    this.toggles.showTrails.checked = state.showTrails;
    this.toggles.showNumbers.checked = state.showNumbers;
    this.toggles.showPiano.checked = state.showPiano;
    this.toggles.smoothing.checked = state.smoothing;
    this.toggles.swapHandedness.checked = state.swapHandedness;
    this.thumbSelect.value = state.thumb;
    this.melodySoundSelect.value = state.melodySoundId;
    this.melodySoundSelect.disabled = !state.melodyInUse;
    this.thereminStyleSelect.value = state.thereminStyle;
    this.thereminStyleSelect.disabled = !state.melodyInUse;

    // The sliders work only where no gesture steers the same control.
    this.brightnessInput.value = String(Math.round(state.brightness * 100));
    this.roomInput.value = String(Math.round(state.room * 100));
    this.brightnessInput.disabled = !state.brightnessBySlider;
    this.roomInput.disabled = !state.roomBySlider;
    this.fixedSoundHint.textContent =
      state.brightnessBySlider && state.roomBySlider
        ? 'Fixed while you play: set them here.'
        : !state.brightnessBySlider && !state.roomBySlider
          ? 'Greyed out: your control hand steers these in this way of playing.'
          : 'A greyed slider is steered by your control hand in this way of playing.';

    this.numbers.hidden = !state.showNumbers || this.toggles.showNumbers.disabled;
  }

  /** Grey out the check boxes that the open view decides itself. (i1.02) */
  setFixedToggles(names: readonly string[]): void {
    for (const name of Object.keys(this.toggles) as ToggleName[]) {
      const fixed = names.includes(name);
      this.toggles[name].disabled = fixed;
      this.toggles[name].closest('label')!.title = fixed ? 'This view decides it. Change it in the Standard view.' : '';
    }
  }

  /**
   * Refill the two sound menus (after a sound was saved, loaded or deleted).
   * @param sounds        every sound, for the Sound menu
   * @param melodySounds  the sounds the theremin can use (synth sounds only)
   */
  setSoundChoices(sounds: Choice[], melodySounds: Choice[]): void {
    fillMenu(this.soundSelect, sounds);
    fillMenu(this.melodySoundSelect, melodySounds);
  }

  /** A line under the Sound menu: "Loading Piano ...", or '' to clear it. */
  setSoundStatus(text: string): void {
    this.soundStatus.textContent = text;
    this.soundStatus.hidden = text === '';
  }

  // ---------------------------------------------------------------------------
  //  Starting up
  // ---------------------------------------------------------------------------

  /** Text under the Start button ("Loading the hand tracker ..."). */
  setStartStatus(text: string): void {
    this.startStatus.textContent = text;
  }

  /** Grey out the Start button while things are loading. */
  setStartBusy(busy: boolean): void {
    this.startButton.disabled = busy;
  }

  /** The instrument is running: remove the start screen, switch the buttons on. */
  setStarted(): void {
    this.startScreen.hidden = true;
    this.hud.hidden = false;
    this.testToneButton.disabled = false;
    this.recordButton.disabled = false;
    this.testButton.disabled = false;
    this.tremorButton.disabled = false;
    this.setupButton.disabled = false;
    this.clearError();
  }

  // ---------------------------------------------------------------------------
  //  Messages
  // ---------------------------------------------------------------------------

  showError(message: string): void {
    this.errorBox.textContent = message;
    this.errorBox.hidden = false;
  }

  clearError(): void {
    this.errorBox.hidden = true;
  }

  /** The status line in the corner of the picture. */
  setHud(text: string): void {
    this.hudStatus.textContent = text;
  }

  // ---------------------------------------------------------------------------
  //  Live readouts (called several times a second)
  // ---------------------------------------------------------------------------

  setReadouts(controls: Controls, soundLevel: number): void {
    // A meter is a bar whose width is set as a percentage.
    this.meterDynamics.style.width = `${controls.dynamics * 100}%`;
    this.meterBrightness.style.width = `${controls.brightness * 100}%`;
    this.meterReverb.style.width = `${controls.reverb * 100}%`;
    this.levelMeter.style.width = `${Math.min(1, soundLevel * 1.5) * 100}%`;

    // A badge lights up by getting the CSS class "on".
    this.badgeSustain.classList.toggle('on', isOn(controls.sustain));
    this.badgeSharp.classList.toggle('on', isOn(controls.sharp));
    this.badgeFlat.classList.toggle('on', isOn(controls.flat));
  }

  /** The "Show numbers" text. */
  setNumbers(text: string): void {
    this.numbers.textContent = text;
  }

  // ---------------------------------------------------------------------------
  //  Recording
  // ---------------------------------------------------------------------------

  /** The metronome menu only matters for the rhythm test. */
  private showTempo(): void {
    this.tempoRow.hidden = this.testSelect.value !== 'rhythm';
  }

  /**
   * Which test is running: a menu test, the tremor recording, or none.
   * Relabels the buttons and locks the record button meanwhile. (v0.6, v0.9)
   */
  setTestRunning(running: TestChoice | 'tremor' | null): void {
    const menuTest = running !== null && running !== 'tremor';
    this.testRunning = running !== null;
    this.testButton.textContent = menuTest ? 'Stop the test' : 'Open test';
    this.testButton.classList.toggle('recording', menuTest);
    this.testButton.disabled = running === 'tremor';
    this.tremorButton.textContent = running === 'tremor' ? 'Stop tremor recording' : 'Record while playing';
    this.tremorButton.classList.toggle('recording', running === 'tremor');
    this.tremorButton.disabled = menuTest;
    this.testSelect.disabled = running !== null;
    this.tempoSelect.disabled = running !== null;
    this.tremorMinutes.disabled = running !== null;
    this.recordButton.disabled = running !== null;
    this.reportsButton.disabled = running !== null;
  }

  /** Pick a test in the Test menu from elsewhere (the Medical view starts tests itself). (i1.02) */
  setChosenTest(test: TestChoice): void {
    this.testSelect.value = test;
    this.showTempo();
  }

  /** The button that a test waits for: Start before a task, Ready in the rhythm test. Off when it waits for neither. */
  setWaitingFor(what: TestView['waitingFor']): void {
    const wanted = what === 'start' || what === 'ready';
    this.readyButton.disabled = !wanted;
    this.readyButton.classList.toggle('recording', wanted);
    if (wanted) this.readyButton.textContent = what === 'ready' ? 'Ready' : 'Start';
  }

  setRecording(isRecording: boolean, seconds: number, markers = 0): void {
    this.recordButton.textContent = isRecording ? 'Stop recording' : 'Start recording';
    this.recordButton.classList.toggle('recording', isRecording);
    this.markerButton.disabled = !isRecording;
    // Who it is for is fixed when a recording starts, so do not suggest it can still be changed.
    this.patientId.disabled = this.sessionName.disabled = isRecording;
    this.hudRecording.hidden = !isRecording;
    if (isRecording) {
      // The clock, e.g. "REC 1:07", plus the markers set so far, e.g. "2 markers".
      const minutes = Math.floor(seconds / 60);
      const rest = String(Math.floor(seconds % 60)).padStart(2, '0');
      const markerText = markers === 0 ? '' : `  |  ${markers} ${markers === 1 ? 'marker' : 'markers'}`;
      this.hudRecording.textContent = `REC ${minutes}:${rest}${markerText}`;
    }
  }

  /** The setup check is running (or not): relabel its button. (v0.8) */
  setSetupCheckRunning(running: boolean): void {
    this.setupButton.textContent = running ? 'Stop the check' : 'Check setup';
    this.setupButton.classList.toggle('recording', running);
  }

  /** List the setup check's verdicts, one line each, coloured by status. (v0.8) */
  showSetupResults(results: CheckResult[]): void {
    this.setupResults.replaceChildren(
      ...results.map((result) => {
        const item = document.createElement('li');
        item.className = `check-${result.status}`;
        const head = document.createElement('b');
        head.textContent = `${result.label}: ${result.value}`;
        item.append(head, document.createElement('br'), result.advice);
        return item;
      }),
    );
  }

  /** The line under the drone buttons ("Drone: C3 G3", or a hint). '' hides it. (v0.7) */
  setDroneStatus(text: string): void {
    this.droneStatus.textContent = text;
    this.droneStatus.hidden = text === '';
  }

  /**
   * Switch the drone buttons on or off (v0.7).
   * @param canAdd    a theremin is in use, so there is a note to catch
   * @param canClear  some drones are sounding
   */
  setDroneButtons(canAdd: boolean, canClear: boolean): void {
    this.droneButton.disabled = !canAdd;
    this.clearDronesButton.disabled = !canClear;
  }

  /** What the user typed into the Name box, trimmed. (v0.7) */
  getName(): string {
    return this.sessionName.value.trim();
  }

  /** Fill in the Name box (the name remembered from last time). */
  setName(name: string): void {
    this.sessionName.value = name;
    this.showWho();
  }

  /** The patient ID, trimmed. (v0.11) */
  getPatientId(): string {
    return this.patientId.value.trim();
  }

  setPatientId(id: string): void {
    this.patientId.value = id;
    this.showWho();
  }

  /** The IDs offered while typing in the Patient ID box. (v0.11) */
  setPatientList(ids: string[]): void {
    this.patientList.replaceChildren(...ids.map((id) => new Option('', id)));
    this.forgetButton.hidden = ids.length === 0;
  }

  /** Say next to the Open test button whose recording it will be, so a test is not saved under the last person. */
  private showWho(): void {
    const id = this.getPatientId();
    const name = this.getName();
    this.whoLine.textContent = id ? `Saved for patient ${id}${name ? ` (${name})` : ''}.` : name ? `Saved for ${name}, no patient ID.` : 'Saved without an ID or a name.';
  }

  /** What the user typed into the notes box. */
  getNotes(): string {
    return this.sessionNotes.value;
  }

  /** Should every recording also be saved to the Downloads folder? (i1.00) */
  get savesToDownloads(): boolean {
    return this.downloadToggle.checked;
  }

  /** Tick or untick that box, and report later changes. */
  setSavesToDownloads(on: boolean, onChange: (on: boolean) => void): void {
    this.downloadToggle.checked = on;
    this.downloadToggle.addEventListener('change', () => onChange(this.downloadToggle.checked));
  }

  /**
   * List a finished recording, with a button for its report and links to save
   * its two files (again).
   * (If a browser saved only one of the two files, click the missing one here.)
   */
  addSavedSession(summary: string, files: { name: string; address: string }[], openReport: () => void): void {
    const entry = document.createElement('div');
    const report = document.createElement('button');
    report.textContent = 'Open report';
    report.addEventListener('click', openReport);
    entry.append(summary, document.createElement('br'), report, document.createElement('br'));
    for (const file of files) {
      const link = document.createElement('a');
      link.href = file.address;
      link.download = file.name;
      link.textContent = file.name;
      entry.append(link, document.createElement('br'));
    }
    this.savedFiles.prepend(entry); // newest on top
  }
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] A camera menu (goes with the camera picker in capture/camera.ts).
//    [ ] A mapping editor: pick a gesture, pick a control, drag the range.
//    [ ] A calibration wizard: "show an open hand ... now a fist ...".
//    [ ] Remember the last choices between visits (localStorage).
//    [ ] A panel per add-on (tap test start button, tremor graph ...).
//    [ ] Full-screen stage mode that hides this panel.
// =============================================================================
