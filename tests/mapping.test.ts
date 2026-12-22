// =============================================================================
//  tests/mapping.test.ts  -  CHECKS FOR THE MAPPING MODULE AND THE PRESETS
// =============================================================================

import { describe, expect, it } from 'vitest';
import { listSignals } from '../src/features/signals';
import type { MappingPreset } from '../src/mapping/mapping';
import { Mapper } from '../src/mapping/mapping';
import { findLayout } from '../src/settings/layouts';
import { MAPPINGS, findMapping } from '../src/settings/mappings';
import { SETTINGS } from '../src/settings/settings';
import { SCALE_NAMES } from '../src/music/theory';
import { CONTROL_DEFAULTS } from '../src/types';
import { fist, measure, openHand, pinching } from './helpers/fake-hand';

const dt = 1 / 30;

/** A bare preset to hang routes and switches on. */
function presetWith(parts: Partial<MappingPreset>): MappingPreset {
  return {
    id: 'test',
    name: 'Test',
    howToPlay: [],
    whoPlays: 'play-hand',
    fingers: ['index'],
    noteMode: 'free',
    onMove: 'retrigger',
    startWith: { layout: 'single-row', scale: 'major' },
    routes: [],
    switches: [],
    ...parts,
  };
}

/** A mapper that reacts instantly (no easing), so results are exact. */
function instantMapper(preset: MappingPreset): Mapper {
  return new Mapper(preset, { controlGlideMs: 0, switchMargin: 0.1, switchOnMs: 0, switchOffMs: 0 });
}

describe('routes', () => {
  it('leaves every control at its resting value when nothing is connected', () => {
    const mapper = instantMapper(presetWith({}));
    const { controls } = mapper.update(measure({ right: openHand() }), 'right', 0, dt);
    expect(controls).toEqual(CONTROL_DEFAULTS);
  });

  it('stretches a gesture range onto 0..1, and stops at the ends', () => {
    const mapper = instantMapper(
      presetWith({ routes: [{ from: 'control.y', to: 'dynamics', inMin: 0.85, inMax: 0.25 }] }),
    );
    const at = (wristY: number) => {
      const features = measure({ left: openHand({ wristX: 0.25, wristY }) });
      const y = features.left!.y; // the palm centre, which is what 'control.y' reads
      return { y, dynamics: mapper.update(features, 'right', 0, dt).controls.dynamics };
    };

    const low = at(1.1);
    expect(low.y).toBeGreaterThan(0.85);
    expect(low.dynamics).toBe(0); // below the range: silent

    const high = at(0.3);
    expect(high.y).toBeLessThan(0.25);
    expect(high.dynamics).toBe(1); // above the range: full

    const middle = at(0.7);
    expect(middle.dynamics).toBeCloseTo((0.85 - middle.y) / 0.6, 9); // in between: a straight line
  });

  it('uses outMin and outMax when given', () => {
    const mapper = instantMapper(
      presetWith({ routes: [{ from: 'control.tilt', to: 'brightness', inMin: -0.5, inMax: 0.5, outMin: 0.2, outMax: 1 }] }),
    );
    const brightness = (tiltDegrees: number) =>
      mapper.update(measure({ left: openHand({ tiltDegrees }) }), 'right', 0, dt).controls.brightness;
    expect(brightness(-60)).toBeCloseTo(0.2, 9);
    expect(brightness(0)).toBeCloseTo(0.6, 9);
    expect(brightness(60)).toBeCloseTo(1, 9);
  });

  it('returns a control to rest when its hand leaves the picture', () => {
    const mapper = instantMapper(
      presetWith({ routes: [{ from: 'control.y', to: 'dynamics', inMin: 0.85, inMax: 0.25 }] }),
    );
    mapper.update(measure({ left: openHand({ wristY: 0.3 }) }), 'right', 0, dt);
    const { controls } = mapper.update(measure({}), 'right', 33, dt);
    expect(controls.dynamics).toBe(CONTROL_DEFAULTS.dynamics);
  });

  it("can hold a control where it was instead (whenMissing: 'hold')", () => {
    const mapper = instantMapper(
      presetWith({ routes: [{ from: 'control.y', to: 'dynamics', inMin: 0.85, inMax: 0.25, whenMissing: 'hold' }] }),
    );
    const before = mapper.update(measure({ left: openHand({ wristY: 0.7 }) }), 'right', 0, dt).controls.dynamics;
    const after = mapper.update(measure({}), 'right', 33, dt).controls.dynamics;
    expect(after).toBe(before);
  });

  it("uses a preset's own resting values", () => {
    const mapper = instantMapper(presetWith({ controlDefaults: { reverb: 0.9 } }));
    expect(mapper.update(measure({}), 'right', 0, dt).controls.reverb).toBe(0.9);
  });

  it('follows the control hand when the playing hand is swapped', () => {
    const mapper = instantMapper(
      presetWith({ routes: [{ from: 'control.openness', to: 'brightness', inMin: 0, inMax: 1 }] }),
    );
    const features = measure({ left: fist({ wristX: 0.25 }), right: openHand({ wristX: 0.75 }) });
    expect(mapper.update(features, 'right', 0, dt).controls.brightness).toBe(0); // control = left = fist
    expect(mapper.update(features, 'left', 33, dt).controls.brightness).toBe(1); //  control = right = open
  });
});

describe('easing', () => {
  it('moves continuous controls smoothly toward their target', () => {
    const mapper = new Mapper(
      presetWith({ routes: [{ from: 'control.openness', to: 'brightness', inMin: 0, inMax: 1 }] }),
      { controlGlideMs: 80, switchMargin: 0.1, switchOnMs: 0, switchOffMs: 0 },
    );
    mapper.update(measure({ left: fist() }), 'right', 0, dt); // brightness 0
    const values: number[] = [];
    for (let i = 1; i <= 30; i++) {
      values.push(mapper.update(measure({ left: openHand() }), 'right', i * 33, dt).controls.brightness);
    }
    expect(values[0]).toBeGreaterThan(0); //   it starts moving at once ...
    expect(values[0]).toBeLessThan(0.5); //    ... but does not jump
    for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThan(values[i - 1]);
    expect(values[29]).toBeGreaterThan(0.99); // and arrives within a second
  });

  it('lets pedals jump instantly, even with easing on', () => {
    const mapper = new Mapper(
      presetWith({ switches: [{ when: 'control.openness', below: 0.2, does: 'sustain' }] }),
      { controlGlideMs: 500, switchMargin: 0.1, switchOnMs: 0, switchOffMs: 0 },
    );
    mapper.update(measure({ left: openHand() }), 'right', 0, dt);
    expect(mapper.update(measure({ left: fist() }), 'right', 33, dt).controls.sustain).toBe(1);
    expect(mapper.update(measure({ left: openHand() }), 'right', 66, dt).controls.sustain).toBe(0);
  });
});

describe('switches', () => {
  it('turns a pedal on while the gesture is past its threshold', () => {
    const mapper = instantMapper(presetWith({ switches: [{ when: 'control.pinch.index', above: 0.7, does: 'sharp' }] }));
    expect(mapper.update(measure({ left: openHand() }), 'right', 0, dt).controls.sharp).toBe(0);
    expect(mapper.update(measure({ left: pinching('index') }), 'right', 33, dt).controls.sharp).toBe(1);
    expect(mapper.update(measure({ left: openHand() }), 'right', 66, dt).controls.sharp).toBe(0);
  });

  it('needs a clear retreat before turning off again (no chatter at the threshold)', () => {
    const mapper = instantMapper(presetWith({ switches: [{ when: 'control.pinch.index', above: 0.7, does: 'sharp' }] }));
    // pinchGap 0.2 gives a pinch amount of about 0.86, gap 0.27 about 0.66, gap 0.35 about 0.43.
    const sharpAt = (pinchGap: number, timeMs: number) =>
      mapper.update(measure({ left: pinching('index', { pinchGap }) }), 'right', timeMs, dt).controls.sharp;

    expect(sharpAt(0.27, 0)).toBe(0); //   0.66: not yet past 0.7
    expect(sharpAt(0.2, 33)).toBe(1); //   0.86: on
    expect(sharpAt(0.27, 66)).toBe(1); //  0.66: slipped under 0.7, but inside the margin, so still on
    expect(sharpAt(0.35, 99)).toBe(0); //  0.43: clearly released
  });

  it('turns a pedal off when the hand leaves the picture', () => {
    const mapper = instantMapper(presetWith({ switches: [{ when: 'control.openness', below: 0.2, does: 'sustain' }] }));
    expect(mapper.update(measure({ left: fist() }), 'right', 0, dt).controls.sustain).toBe(1);
    expect(mapper.update(measure({}), 'right', 33, dt).controls.sustain).toBe(0);
  });

  it('fires a one-off action once per gesture, only after the hold time', () => {
    const mapper = instantMapper(
      presetWith({ switches: [{ when: 'control.pinch.ring', above: 0.7, holdMs: 400, does: 'nextKey' }] }),
    );
    const pinch = measure({ left: pinching('ring') });
    const open = measure({ left: openHand() });
    const fired: number[] = [];
    const run = (features: typeof pinch, timeMs: number) => {
      if (mapper.update(features, 'right', timeMs, dt).actions.includes('nextKey')) fired.push(timeMs);
    };

    run(open, 0);
    for (let t = 100; t <= 1500; t += 100) run(pinch, t); // held from 100 ms to 1500 ms
    expect(fired).toEqual([500]); // once, 400 ms after the pinch began, and not again while held

    run(open, 1600);
    for (let t = 1700; t <= 2300; t += 100) run(pinch, t); // a second pinch
    expect(fired).toEqual([500, 2100]);
  });

  it('ignores a pinch that is too brief', () => {
    const mapper = instantMapper(
      presetWith({ switches: [{ when: 'control.pinch.ring', above: 0.7, holdMs: 400, does: 'nextKey' }] }),
    );
    const actions: string[] = [];
    actions.push(...mapper.update(measure({ left: pinching('ring') }), 'right', 0, dt).actions);
    actions.push(...mapper.update(measure({ left: pinching('ring') }), 'right', 200, dt).actions);
    actions.push(...mapper.update(measure({ left: openHand() }), 'right', 300, dt).actions);
    actions.push(...mapper.update(measure({ left: openHand() }), 'right', 800, dt).actions);
    expect(actions).toEqual([]);
  });
});

describe('the performance preset, end to end', () => {
  // Holds the pose for 0.2 s (6 frames), longer than the switch debounce, and
  // returns the controls of the last frame.
  const run = (hands: Parameters<typeof measure>[0]) => {
    const mapper = new Mapper(findMapping('performance'), { ...SETTINGS.mapping, controlGlideMs: 0 });
    let controls = mapper.update(measure(hands), 'right', 0, dt).controls;
    for (let t = 1; t <= 6; t++) controls = mapper.update(measure(hands), 'right', t * dt * 1000, dt).controls;
    return controls;
  };

  it('control hand high is loud, low is quiet', () => {
    const high = run({ left: openHand({ wristY: 0.45 }) }).dynamics;
    const low = run({ left: openHand({ wristY: 0.95 }) }).dynamics;
    expect(high).toBeGreaterThan(0.8);
    expect(low).toBeLessThan(0.3);
  });

  it('a fist with the control hand is the sustain pedal, and nothing else', () => {
    const controls = run({ left: fist() });
    expect(controls.sustain).toBe(1);
    expect(controls.sharp).toBe(0);
    expect(controls.flat).toBe(0);
  });

  it('thumb to index is sharp, thumb to middle is flat, never both', () => {
    const sharp = run({ left: pinching('index') });
    expect([sharp.sharp, sharp.flat, sharp.sustain]).toEqual([1, 0, 0]);
    const flat = run({ left: pinching('middle') });
    expect([flat.sharp, flat.flat, flat.sustain]).toEqual([0, 1, 0]);
  });

  it('ignores gestures made with the PLAYING hand', () => {
    const controls = run({ right: fist() });
    expect(controls.sustain).toBe(0);
    expect(controls.dynamics).toBe(CONTROL_DEFAULTS.dynamics); // no control hand in view: resting value
  });
});

describe('the ready-made presets', () => {
  it('have unique ids', () => {
    expect(new Set(MAPPINGS.map((m) => m.id)).size).toBe(MAPPINGS.length);
  });

  it('include the preset the app starts with', () => {
    expect(() => findMapping(SETTINGS.startWith.mapping)).not.toThrow();
  });

  it('only use gesture names, layouts and scales that exist', () => {
    const knownSignals = new Set([...listSignals('left'), ...listSignals('right'), ...listSignals('play'), ...listSignals('control')]);
    for (const preset of MAPPINGS) {
      for (const route of preset.routes) expect(knownSignals.has(route.from), `${preset.id}: ${route.from}`).toBe(true);
      for (const sw of preset.switches) {
        expect(knownSignals.has(sw.when), `${preset.id}: ${sw.when}`).toBe(true);
        // Every switch needs exactly one of "above" and "below".
        expect((sw.above === undefined) !== (sw.below === undefined), `${preset.id}: ${sw.when}`).toBe(true);
      }
      expect(() => findLayout(preset.startWith.layout)).not.toThrow();
      expect(SCALE_NAMES).toContain(preset.startWith.scale);
      // A preset whose playing hand is a theremin (v0.7) plays no finger notes.
      if (preset.playHand === 'theremin') expect(preset.controlHand).toBe('theremin');
      else expect(preset.fingers.length).toBeGreaterThan(0);
      expect(preset.howToPlay.length).toBeGreaterThan(0);
    }
  });

  it('complains about a preset id that does not exist', () => {
    expect(() => findMapping('no-such-preset')).toThrow();
  });
});

describe('switch debounce (new in v0.2)', () => {
  // The real settings: a gesture must be held 120 ms to count, and gone 60 ms to stop.
  const performance = () => new Mapper(findMapping('performance'), { ...SETTINGS.mapping, controlGlideMs: 0 });
  const frameMs = 1000 / 30;

  it('ignores a fist that only flickers on for a frame or two', () => {
    const mapper = performance();
    mapper.update(measure({ left: openHand() }), 'right', 0, dt);
    expect(mapper.update(measure({ left: fist() }), 'right', frameMs, dt).controls.sustain).toBe(0);
    expect(mapper.update(measure({ left: fist() }), 'right', 2 * frameMs, dt).controls.sustain).toBe(0);
    expect(mapper.update(measure({ left: openHand() }), 'right', 3 * frameMs, dt).controls.sustain).toBe(0);
  });

  it('turns the pedal on once the fist has been held about 0.12 s', () => {
    const mapper = performance();
    let sustain = 0;
    let onAt = -1;
    for (let i = 0; i < 10; i++) {
      sustain = mapper.update(measure({ left: fist() }), 'right', i * frameMs, dt).controls.sustain;
      if (sustain === 1 && onAt < 0) onAt = i * frameMs;
    }
    expect(sustain).toBe(1);
    expect(onAt).toBeGreaterThanOrEqual(SETTINGS.mapping.switchOnMs);
    expect(onAt).toBeLessThan(SETTINGS.mapping.switchOnMs + 2 * frameMs);
  });

  it('rides over a single badly tracked frame without lifting the pedal', () => {
    const mapper = performance();
    for (let i = 0; i < 8; i++) mapper.update(measure({ left: fist() }), 'right', i * frameMs, dt);
    expect(mapper.update(measure({ left: openHand() }), 'right', 8 * frameMs, dt).controls.sustain).toBe(1); // one odd frame
    expect(mapper.update(measure({ left: fist() }), 'right', 9 * frameMs, dt).controls.sustain).toBe(1);
    // A real release (several frames) does lift it.
    let sustain = 1;
    for (let i = 10; i < 15; i++) sustain = mapper.update(measure({ left: openHand() }), 'right', i * frameMs, dt).controls.sustain;
    expect(sustain).toBe(0);
  });

  it('still needs the longer hold for a key change (0.4 s)', () => {
    const mapper = performance();
    const actions: string[] = [];
    for (let i = 0; i < 10; i++) actions.push(...mapper.update(measure({ left: pinching('ring') }), 'right', i * frameMs, dt).actions);
    expect(actions).toEqual([]); // 0.3 s: not yet
    for (let i = 10; i < 16; i++) actions.push(...mapper.update(measure({ left: pinching('ring') }), 'right', i * frameMs, dt).actions);
    expect(actions).toEqual(['nextKey']);
  });
});

describe('the chords preset', () => {
  it('uses the finger = note mode on the chord zones, in its own half, without the thumb', () => {
    const chords = findMapping('chords');
    expect(chords.noteMode).toBe('finger');
    expect(chords.startWith.layout).toBe('chord-zones');
    expect(chords.playArea).toBe('own-half');
    expect(chords.fingers).not.toContain('thumb');
  });

  it('has the same control hand as the performance preset', () => {
    expect(findMapping('chords').switches).toEqual(findMapping('performance').switches);
    expect(findMapping('chords').routes).toEqual(findMapping('performance').routes);
  });

  it('leaves the thumb out of every preset by default', () => {
    for (const preset of MAPPINGS) expect(preset.fingers, preset.id).not.toContain('thumb');
  });
});
