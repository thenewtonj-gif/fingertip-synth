// =============================================================================
//  tests/sound-library.test.ts  -  CHECKS FOR NEW SOUNDS AND THE SOUND MAKER (v0.4)
// =============================================================================

import { describe, expect, it } from 'vitest';
import { SOUNDS } from '../src/settings/sounds';
import { RECORDED_SOUNDS } from '../src/settings/sounds/instruments';
import type { KeyValueStore } from '../src/synth/sound-library';
import {
  SOUND_FIELDS,
  SoundLibrary,
  cleanSound,
  getField,
  setField,
  sliderPosition,
  slugify,
  soundFromJson,
  soundToJson,
  soundToPresetFile,
  uniqueId,
  valueAtPosition,
} from '../src/synth/sound-library';
import { fileNoteToNoteName, sampleAddress } from '../src/synth/voices';
// "?raw" gives a file's text; import.meta.glob lists files (both from the build tool).
import credits from '../public/samples/CREDITS.md?raw';
const SAMPLE_FILES = Object.keys(import.meta.glob('../public/samples/**/*.mp3'));

/** A pretend browser storage. */
function fakeStore(): KeyValueStore & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

describe('the built-in sounds', () => {
  it('include at least 9 synth sounds and 11 recorded instruments', () => {
    expect(SOUNDS.filter((s) => !s.samples).length).toBeGreaterThanOrEqual(9);
    expect(SOUNDS.filter((s) => s.samples).length).toBe(11);
  });

  it('pass the Sound maker check unchanged (every number inside its slider range)', () => {
    for (const sound of SOUNDS) {
      const clean = cleanSound(sound);
      for (const field of SOUND_FIELDS) expect(getField(clean, field.path), `${sound.id} ${field.path}`).toBeCloseTo(getField(sound, field.path), 9);
      expect(clean.samples).toEqual(sound.samples);
    }
  });

  it('have every recorded note file in public/samples', () => {
    for (const sound of RECORDED_SOUNDS) {
      for (const note of sound.samples!.notes) {
        const file = `../public/samples/${sound.samples!.instrument}/${note}.mp3`;
        expect(SAMPLE_FILES, file).toContain(file);
      }
    }
  });

  it('credit the recordings', () => {
    expect(credits).toContain('CC BY 3.0');
  });
});

describe('sample file names', () => {
  it('turn "Cs4" into the note name "C#4"', () => {
    expect(fileNoteToNoteName('Cs4')).toBe('C#4');
    expect(fileNoteToNoteName('A2')).toBe('A2');
  });
  it('build the address of a sample', () => {
    expect(sampleAddress('/samples/', 'piano', 'Ds3')).toBe('/samples/piano/Ds3.mp3');
  });
});

describe('sliders', () => {
  it('go back and forth between position and value', () => {
    for (const field of SOUND_FIELDS) {
      for (const p of [0, 0.25, 0.5, 1]) {
        const value = valueAtPosition(field, p);
        expect(value, field.path).toBeGreaterThanOrEqual(field.min);
        expect(value, field.path).toBeLessThanOrEqual(field.max);
        // Back again: the same value (positions are rounded to the field's step).
        expect(valueAtPosition(field, sliderPosition(field, value)), field.path).toBeCloseTo(value, 6);
      }
    }
  });

  it('use ratios for times, so the middle of the attack slider is a short time', () => {
    const attack = SOUND_FIELDS.find((f) => f.path === 'envelope.attack')!;
    expect(valueAtPosition(attack, 0.5)).toBeLessThan(0.1);
  });

  it('setField changes a copy, not the original', () => {
    const original = SOUNDS[0];
    const changed = setField(original, 'envelope.release', 3);
    expect(changed.envelope.release).toBe(3);
    expect(original.envelope.release).not.toBe(3);
  });
});

describe('cleanSound', () => {
  it('fills in missing numbers and pulls wild ones into range', () => {
    const sound = cleanSound({ name: 'Wild', wave: 'noise', unison: 50, envelope: { attack: -1, release: 'long' }, volumeDb: 12 });
    expect(sound.wave).toBe('triangle'); //   unknown wave: the default
    expect(sound.unison).toBe(7); //          clamped
    expect(sound.envelope.attack).toBe(0.001);
    expect(sound.envelope.release).toBe(0.6); // not a number: the default
    expect(sound.volumeDb).toBe(0); //        never louder than full
    expect(sound.id).toBe('wild');
  });

  it('keeps the darkest filter setting below the brightest', () => {
    const sound = cleanSound({ filter: { darkHz: 5000, brightHz: 1000 } });
    expect(sound.filter.darkHz).toBeLessThan(sound.filter.brightHz);
  });

  it('refuses things that are not sounds at all', () => {
    expect(() => cleanSound(null)).toThrow();
    expect(() => cleanSound([1, 2])).toThrow();
    expect(() => soundFromJson('not json')).toThrow(/not JSON/);
  });

  it('drops sample notes with odd names', () => {
    const sound = cleanSound({ samples: { instrument: 'piano', notes: ['C4', '../../evil', 'Ds4'] } });
    expect(sound.samples?.notes).toEqual(['C4', 'Ds4']);
    expect(cleanSound({ samples: { instrument: '../x', notes: ['C4'] } }).samples).toBeUndefined();
  });
});

describe('ids and files', () => {
  it('slugify and uniqueId make safe, free ids', () => {
    expect(slugify('My Warm Bell!')).toBe('my-warm-bell');
    expect(slugify('***')).toBe('my-sound');
    expect(uniqueId('Bell', ['bell', 'bell-2'])).toBe('bell-3');
  });

  it('a sound survives a trip through a sound file', () => {
    const sound = SOUNDS.find((s) => s.id === 'glass-bell')!;
    expect(soundFromJson(soundToJson(sound))).toEqual(sound);
  });

  it('writes a preset file that looks like the built-in ones', () => {
    const text = soundToPresetFile({ ...SOUNDS[0], id: 'my-bell', name: "Alex's bell" });
    expect(text).toContain('export const myBell: SoundPreset = {');
    expect(text).toContain("name: 'Alex\\'s bell'");
    expect(text).toContain("import type { SoundPreset } from '../../synth/sound-preset';");
    const piano = soundToPresetFile(RECORDED_SOUNDS[0]);
    expect(piano).toContain("samples: { instrument: 'piano'");
  });
});

describe('SoundLibrary', () => {
  it('saves, lists, replaces and removes sounds, and remembers them', () => {
    const store = fakeStore();
    const library = new SoundLibrary(store);
    library.save({ ...SOUNDS[0], id: 'mine', name: 'Mine' });
    library.save({ ...SOUNDS[1], id: 'other', name: 'Other' });
    library.save({ ...SOUNDS[2], id: 'mine', name: 'Mine again' }); // same id: replaces
    expect(library.list().map((s) => s.name)).toEqual(['Mine again', 'Other']);

    const reopened = new SoundLibrary(store); // like opening the app again
    expect(reopened.list().map((s) => s.id)).toEqual(['mine', 'other']);
    reopened.remove('mine');
    expect(new SoundLibrary(store).list().map((s) => s.id)).toEqual(['other']);
  });

  it('starts empty when the stored text is damaged, and works without storage', () => {
    const store = fakeStore();
    store.setItem('fingertip-synth.sounds', '{broken');
    expect(new SoundLibrary(store).list()).toEqual([]);
    const memoryOnly = new SoundLibrary(null);
    memoryOnly.save(SOUNDS[0]);
    expect(memoryOnly.has(SOUNDS[0].id)).toBe(true);
  });
});
