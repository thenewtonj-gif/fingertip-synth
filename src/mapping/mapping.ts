// =============================================================================
//  mapping/mapping.ts  -  MODULE 5: MAPPING
// =============================================================================
//  WHAT THIS MODULE DOES
//    Connects gestures to controls. It reads a mapping preset (a settings
//    file) that says things like
//
//        "the control hand's height drives the loudness"
//        "a fist with the control hand is the sustain pedal"
//
//    and, every frame, turns the current gesture numbers into the current
//    control values. Swapping the mapping means choosing another preset or
//    editing a settings file. This code stays the same.
//
//  TAKES   BySide<HandFeatures> (the gesture vocabulary) and a MappingPreset
//  GIVES   Controls (knobs and pedals), plus one-off actions such as "next key"
//
//  A PRESET HAS TWO KINDS OF CONNECTIONS
//    ROUTES    smooth: a gesture NUMBER steers a control continuously.
//              { from: 'control.y', to: 'dynamics', inMin: 0.85, inMax: 0.25 }
//              reads: "as the control hand rises from y = 0.85 to y = 0.25,
//                      dynamics goes from 0 to 1".
//
//    SWITCHES  on/off: a gesture crossing a threshold turns something on, or
//              makes something happen once.
//              { when: 'control.openness', below: 0.2, does: 'sustain' }
//              reads: "while the control hand is a fist, the sustain pedal is down".
//
//  The presets themselves live in settings/mappings/.
// =============================================================================

import type { BySide, ControlName, Controls, FingerName, HandFeatures, Side } from '../types';
import { CONTROL_DEFAULTS } from '../types';
import type { SignalName } from '../features/signals';
import { readSignal } from '../features/signals';
import { remap } from '../features/geometry';
import type { NoteModeId } from '../music/note-modes/note-mode';
import type { ScaleName } from '../music/theory';

// -----------------------------------------------------------------------------
//  ROUTE: a gesture number steers a control
// -----------------------------------------------------------------------------

export type Route = {
  /** The gesture number to read. Names are listed in features/signals.ts. */
  from: SignalName;
  /** The control it steers. Names are listed in types.ts (CONTROL_DEFAULTS). */
  to: ControlName;
  /** The gesture value that gives `outMin`. */
  inMin: number;
  /** The gesture value that gives `outMax`. (May be smaller than inMin to reverse the direction.) */
  inMax: number;
  /** Control value at inMin. Leave out for 0. */
  outMin?: number;
  /** Control value at inMax. Leave out for 1. */
  outMax?: number;
  /**
   * What the control does while that hand is out of view:
   *   'default'  go back to the control's resting value (this is the default)
   *   'hold'     stay where it was
   */
  whenMissing?: 'default' | 'hold';
};

// -----------------------------------------------------------------------------
//  SWITCH: a gesture crossing a threshold turns something on
// -----------------------------------------------------------------------------

/** Things that happen ONCE each time a switch turns on. */
export type OneShotAction = 'nextKey' | 'previousKey' | 'nextScale' | 'nextSound';

export type Switch = {
  /** The gesture number to watch. */
  when: SignalName;
  /** The switch is on while the number is ABOVE this value ... */
  above?: number;
  /** ... or while it is BELOW this value. Give one of the two. */
  below?: number;
  /**
   * The gesture must be held this many milliseconds before it counts.
   * Use it for things that would be annoying to trigger by accident.
   * Every switch already waits at least `switchOnMs` (settings), so this is
   * only needed for LONGER holds, such as the key change.
   */
  holdMs?: number;
  /**
   * What it does:
   *   a control name ('sustain', 'sharp', 'flat', ...)  -> that control is 1 while the switch is on
   *   a one-shot action ('nextKey', ...)                -> happens once each time the switch turns on
   */
  does: ControlName | OneShotAction;
};

// -----------------------------------------------------------------------------
//  THE PRESET: everything that defines one way of playing
// -----------------------------------------------------------------------------

export type MappingPreset = {
  /** Short name used in settings files, e.g. 'performance'. */
  id: string;
  /** Name shown in the app's menu. */
  name: string;
  /** Short how-to-play lines shown in the app. */
  howToPlay: string[];

  /** Who plays notes: only the playing hand, or both hands. */
  whoPlays: 'play-hand' | 'both-hands';
  /** Which fingers may play notes. */
  fingers: FingerName[];
  /** How notes are chosen (see music/note-modes/). */
  noteMode: NoteModeId;
  /** A raised finger slides to another cell: restart the note there, or slide the pitch? */
  onMove: 'retrigger' | 'glide';

  /**
   * The keyboard layout and scale this preset starts with (both can be
   * changed in the app). `columns` overrides the layout's number of columns.
   */
  startWith: { layout: string; scale: ScaleName; columns?: number };

  /**
   * Which part of the screen the keyboard covers:
   *   'full'      the layout's whole area (the default)
   *   'own-half'  only the playing hand's half, so it can reach every cell
   *               while the control hand has the other half to itself
   */
  playArea?: 'full' | 'own-half';

  /**
   * What the hand that does not play notes does (new in v0.3):
   *   'controls'  (the default) it steers the routes and switches below
   *   'theremin'  it plays a smooth theremin melody (music/theremin.ts);
   *               give it no routes or switches that read 'control.*'
   */
  controlHand?: 'controls' | 'theremin';

  /**
   * What the playing hand does (new in v0.7):
   *   'notes'     (the default) it plays the keyboard, as chosen above
   *   'theremin'  it is a SECOND theremin instead ("Dual theremin"). Use it
   *               together with controlHand: 'theremin'. The keyboard is
   *               then not drawn and plays nothing.
   */
  playHand?: 'notes' | 'theremin';

  /** Resting values for controls, where they should differ from CONTROL_DEFAULTS. */
  controlDefaults?: Partial<Controls>;

  /** Smooth connections: gesture number -> control. */
  routes: Route[];
  /** On/off connections: gesture threshold -> pedal or action. */
  switches: Switch[];
};

// -----------------------------------------------------------------------------
//  Settings this module understands
// -----------------------------------------------------------------------------

export type MappingSettings = {
  /**
   * Smoothing time for continuous controls, in milliseconds. Also softens the
   * jump when a hand leaves the picture and its controls return to rest.
   */
  controlGlideMs: number;
  /**
   * How far a gesture must come BACK past a switch's threshold before the
   * switch turns off again. Stops switches from chattering right at the threshold.
   */
  switchMargin: number;
  /**
   * DEBOUNCE, switching on: every switch gesture (fist, pinch) must be held
   * at least this many milliseconds before it counts. In the first
   * recording, a fist "flickered" on for less than 0.15 s six times by
   * accident. 120 ms filters those out and is still quick to play.
   */
  switchOnMs: number;
  /**
   * DEBOUNCE, switching off: a switch stays on through a gap this short.
   * Stops a single badly tracked frame from lifting the sustain pedal.
   */
  switchOffMs: number;
};

/** Controls that must react instantly (never smoothed). */
const INSTANT_CONTROLS: readonly ControlName[] = ['sustain', 'sharp', 'flat'];

/**
 * What the mapper remembers about one switch between frames.
 *   past      is the gesture past its threshold in this very frame?
 *   pastSince when it last crossed INTO the "past" state (ms)
 *   offSince  when it last dropped OUT of the "past" state (ms)
 *   active    does the switch count as on (after the debounce)?
 *   fired     has its one-off action already happened for this press?
 */
type SwitchState = { past: boolean; pastSince: number; offSince: number; active: boolean; fired: boolean };

// -----------------------------------------------------------------------------
//  Mapper
// -----------------------------------------------------------------------------

export class Mapper {
  private preset: MappingPreset;
  private settings: MappingSettings;

  /** The smoothed control values (null until the first frame). */
  private current: Controls | null = null;
  /** The last value each route produced, for `whenMissing: 'hold'`. */
  private lastRouteOutput: (number | undefined)[] = [];
  /** One memory slot per switch in the preset. */
  private switchStates: SwitchState[] = [];

  constructor(preset: MappingPreset, settings: MappingSettings) {
    this.preset = preset;
    this.settings = settings;
    this.setPreset(preset);
  }

  /** Switch to another mapping preset. */
  setPreset(preset: MappingPreset): void {
    this.preset = preset;
    this.current = null;
    this.lastRouteOutput = preset.routes.map(() => undefined);
    this.switchStates = preset.switches.map(() => ({ past: false, pastSince: 0, offSince: 0, active: false, fired: false }));
  }

  /**
   * Work out this frame's control values.
   * @param features     the gesture vocabulary
   * @param playingHand  which hand is the playing hand (so 'play' and 'control' can be resolved)
   * @param timeMs       frame time in milliseconds
   * @param dt           seconds since the previous frame
   */
  update(features: BySide<HandFeatures>, playingHand: Side, timeMs: number, dt: number): { controls: Controls; actions: OneShotAction[] } {
    const preset = this.preset;

    // 1. Start every control at its resting value.
    const target: Controls = { ...CONTROL_DEFAULTS, ...preset.controlDefaults };

    // 2. ROUTES: let each gesture number steer its control.
    preset.routes.forEach((route, i) => {
      const value = readSignal(route.from, features, playingHand);

      if (value === undefined) {
        // That hand is not in view.
        const held = this.lastRouteOutput[i];
        if (route.whenMissing === 'hold' && held !== undefined) target[route.to] = held;
        return; // otherwise the control stays at its resting value
      }

      const output = remap(value, route.inMin, route.inMax, route.outMin ?? 0, route.outMax ?? 1);
      this.lastRouteOutput[i] = output;
      target[route.to] = output; // if two routes steer the same control, the later one wins
    });

    // 3. SWITCHES: thresholds turn pedals on and fire one-off actions.
    const actions: OneShotAction[] = [];
    preset.switches.forEach((sw, i) => {
      const state = this.switchStates[i];
      const value = readSignal(sw.when, features, playingHand);

      // Is the gesture past its threshold? (A missing hand counts as "no".)
      // While the switch is on, the threshold is eased by the margin.
      const wasPast = state.past;
      state.past = value !== undefined && this.isPastThreshold(value, sw, state.active || wasPast);
      if (state.past && !wasPast) state.pastSince = timeMs; // start the "held for" clock
      if (!state.past && wasPast) state.offSince = timeMs; //  start the "let go for" clock

      // DEBOUNCE. On: the gesture must be held long enough. Off: it must be
      // gone long enough. Brief flickers either way change nothing.
      const holdNeeded = Math.max(sw.holdMs ?? 0, this.settings.switchOnMs);
      if (!state.active && state.past && timeMs - state.pastSince >= holdNeeded) {
        state.active = true;
        state.fired = false; // a new press: its one-off action may fire again
      } else if (state.active && !state.past && timeMs - state.offSince >= this.settings.switchOffMs) {
        state.active = false;
      }
      if (!state.active) return;

      if (isControlName(sw.does)) {
        target[sw.does] = 1; // a pedal: down for as long as the gesture is held
      } else if (!state.fired) {
        state.fired = true; // a one-off action: fire once per gesture
        actions.push(sw.does);
      }
    });

    // 4. EASE the continuous controls toward their targets, so they move
    //    smoothly instead of in steps. Pedals jump instantly.
    if (this.current === null) {
      this.current = target; // very first frame: nothing to ease from
    } else {
      // Fraction of the remaining distance to cover this frame (0..1).
      const glideSeconds = this.settings.controlGlideMs / 1000;
      const fraction = glideSeconds > 0 ? 1 - Math.exp(-dt / glideSeconds) : 1;
      for (const name of Object.keys(target) as ControlName[]) {
        if (INSTANT_CONTROLS.includes(name)) {
          this.current[name] = target[name];
        } else {
          this.current[name] += (target[name] - this.current[name]) * fraction;
        }
      }
    }

    // Hand out a copy, so nobody else can change our memory by accident.
    return { controls: { ...this.current }, actions };
  }

  /** Is the value on the "on" side of the switch's threshold? */
  private isPastThreshold(value: number, sw: Switch, wasOn: boolean): boolean {
    // Once a switch is on, the threshold moves back by the margin. The gesture
    // then has to retreat clearly before the switch turns off again.
    const margin = wasOn ? this.settings.switchMargin : 0;
    if (sw.above !== undefined) return value > sw.above - margin;
    if (sw.below !== undefined) return value < sw.below + margin;
    return false; // a switch with neither "above" nor "below" never turns on
  }
}

/** Is this text the name of a control (as opposed to a one-shot action)? */
function isControlName(name: string): name is ControlName {
  return name in CONTROL_DEFAULTS;
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Curves on routes (gentle start, fast start) instead of straight lines.
//    [ ] Per-voice routes: each playing finger shapes its own note
//        (e.g. from: 'finger.speed', to: 'voice.brightness').
//    [ ] A mapping editor in the app ("patch bay"): pick a gesture, pick a
//        control, drag the ranges, save the preset as a file.
//    [ ] "Learn" button: move your hand through its range and let the app fill
//        in inMin and inMax.
//    [ ] Loading presets from JSON files, so they can be shared without code.
//        (Presets are already plain data, which makes this a small step.)
// =============================================================================
