// =============================================================================
//  tests/settings.test.ts  -  A SAFETY NET FOR THE SETTINGS FILES
// =============================================================================
//  The settings files are meant to be edited freely. These checks catch the
//  slips that the editor's red underlines cannot: a threshold pair the wrong
//  way round, a starting preset that no longer exists, a value out of range.
//  If one fails after you changed a setting, its name says what to look at.
// =============================================================================

import { describe, expect, it } from 'vitest';
import { clamp, clamp01, distance, mix, remap } from '../src/features/geometry';
import { CHORD_TONES, KEY_NAMES } from '../src/music/theory';
import { findLayout } from '../src/settings/layouts';
import { findMapping } from '../src/settings/mappings';
import { SETTINGS } from '../src/settings/settings';
import { SOUNDS, findSound } from '../src/settings/sounds';

describe('settings.ts', () => {
  it('starts with a mapping, a sound and a key that exist', () => {
    expect(() => findMapping(SETTINGS.startWith.mapping)).not.toThrow();
    expect(() => findSound(SETTINGS.startWith.sound)).not.toThrow();
    expect(KEY_NAMES).toContain(SETTINGS.startWith.key);
    expect(() => findLayout(findMapping(SETTINGS.startWith.mapping).startWith.layout)).not.toThrow();
  });

  it('keeps the volume between 0 and 1', () => {
    expect(SETTINGS.startWith.volume).toBeGreaterThanOrEqual(0);
    expect(SETTINGS.startWith.volume).toBeLessThanOrEqual(1);
  });

  it('has a finger stop its note at a LOWER extension than it starts it', () => {
    expect(SETTINGS.notes.raiseOff).toBeLessThan(SETTINGS.notes.raiseOn);
    expect(SETTINGS.notes.raiseOn).toBeLessThanOrEqual(1);
    expect(SETTINGS.notes.raiseOff).toBeGreaterThanOrEqual(0);
  });

  it('has its "curled" and "straight" thresholds the right way round', () => {
    const f = SETTINGS.features;
    expect(f.fingerCurledAt).toBeLessThan(f.fingerStraightAt);
    expect(f.thumbInAt).toBeLessThan(f.thumbOutAt);
    expect(f.pinchTouchAt).toBeLessThan(f.pinchFarAt); // touching is the SMALLER distance
    expect(f.spreadClosedAt).toBeLessThan(f.spreadOpenAt);
    expect(f.motionSmoothing).toBeGreaterThanOrEqual(0);
    expect(f.motionSmoothing).toBeLessThan(1);
    expect(f.pinchNeedsOpenFingers).toBeLessThanOrEqual(3); // a pinching finger has only three neighbours
  });

  it('has sensible numbers for speed-to-loudness', () => {
    expect(SETTINGS.notes.slowRate).toBeLessThan(SETTINGS.notes.fastRate);
    expect(SETTINGS.notes.velocitySensitivity).toBeGreaterThanOrEqual(0);
    expect(SETTINGS.notes.velocitySensitivity).toBeLessThanOrEqual(1);
    expect(SETTINGS.notes.level).toBeGreaterThan(0);
    expect(SETTINGS.notes.level).toBeLessThanOrEqual(1);
  });

  it('has positive filter settings and one voice per finger', () => {
    expect(SETTINGS.smoothing.minCutoff).toBeGreaterThan(0);
    expect(SETTINGS.smoothing.dCutoff).toBeGreaterThan(0);
    expect(SETTINGS.smoothing.beta).toBeGreaterThanOrEqual(0);
    expect(SETTINGS.synth.voiceCount).toBeGreaterThanOrEqual(10);
  });

  it('asks the camera and the tracker for sensible things', () => {
    expect(SETTINGS.capture.width).toBeGreaterThan(0);
    expect(SETTINGS.capture.height).toBeGreaterThan(0);
    expect(SETTINGS.capture.frameRate).toBeGreaterThan(0);
    expect(SETTINGS.tracking.maxHands).toBe(2);
    for (const value of [SETTINGS.tracking.minDetectionConfidence, SETTINGS.tracking.minPresenceConfidence, SETTINGS.tracking.minTrackingConfidence]) {
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('darkens the camera picture by a fraction between 0 and 1', () => {
    expect(SETTINGS.visuals.dimCamera).toBeGreaterThanOrEqual(0);
    expect(SETTINGS.visuals.dimCamera).toBeLessThanOrEqual(1);
  });
});

describe('settings added in v0.2', () => {
  it('has a sensible debounce for fists and pinches (0.1 to 0.15 s to switch on)', () => {
    expect(SETTINGS.mapping.switchOnMs).toBeGreaterThanOrEqual(100);
    expect(SETTINGS.mapping.switchOnMs).toBeLessThanOrEqual(150);
    expect(SETTINGS.mapping.switchOffMs).toBeGreaterThanOrEqual(0);
  });

  it('gives every finger a chord tone that exists', () => {
    for (const tone of Object.values(SETTINGS.notes.fingerTones)) expect(CHORD_TONES).toContain(tone);
  });

  it('starts with the thumb off and a sustain gate that needs a chord', () => {
    expect(SETTINGS.hands.thumb).toBe('off');
    expect(SETTINGS.sustainGate.needs).toBe('chord');
    expect(SETTINGS.sustainGate.minHeldMs).toBeLessThan(SETTINGS.sustainGate.struckWithinMs);
  });

  it('splits the screen somewhere sensible and pauses between downloads', () => {
    expect(SETTINGS.hands.splitAt).toBeGreaterThan(0.2);
    expect(SETTINGS.hands.splitAt).toBeLessThan(0.8);
    expect(SETTINGS.recorder.downloadGapMs).toBeGreaterThanOrEqual(300);
  });
});

describe('sound presets', () => {
  it('have unique ids', () => {
    expect(new Set(SOUNDS.map((s) => s.id)).size).toBe(SOUNDS.length);
  });

  it('have values the sound engine can use', () => {
    for (const sound of SOUNDS) {
      const where = `sound "${sound.id}"`;
      expect(sound.unison, where).toBeGreaterThanOrEqual(1);
      expect(Number.isInteger(sound.unison), where).toBe(true);
      expect(sound.envelope.attack, where).toBeGreaterThan(0);
      expect(sound.envelope.decay, where).toBeGreaterThan(0);
      expect(sound.envelope.release, where).toBeGreaterThan(0);
      expect(sound.envelope.sustain, where).toBeGreaterThanOrEqual(0);
      expect(sound.envelope.sustain, where).toBeLessThanOrEqual(1);
      expect(sound.filter.darkHz, where).toBeGreaterThan(20);
      expect(sound.filter.darkHz, where).toBeLessThan(sound.filter.brightHz);
      expect(sound.filter.brightHz, where).toBeLessThanOrEqual(20000);
      expect(sound.filter.resonance, where).toBeGreaterThan(0);
      expect(sound.reverb.seconds, where).toBeGreaterThan(0);
      expect(sound.reverb.maxMix, where).toBeGreaterThanOrEqual(0);
      expect(sound.reverb.maxMix, where).toBeLessThanOrEqual(1);
      expect(sound.vibrato.rateHz, where).toBeGreaterThan(0);
      expect(sound.glideSeconds, where).toBeGreaterThanOrEqual(0);
      expect(sound.volumeDb, where).toBeLessThanOrEqual(0); // never louder than full scale
      expect(sound.name.length, where).toBeGreaterThan(0);
      expect(sound.description.length, where).toBeGreaterThan(0);
    }
  });

  it('complains about a sound id that does not exist', () => {
    expect(() => findSound('no-such-sound')).toThrow();
  });
});

describe('the small math helpers', () => {
  it('remap stretches one range onto another and stops at the ends', () => {
    expect(remap(5, 0, 10)).toBe(0.5);
    expect(remap(5, 0, 10, 100, 200)).toBe(150);
    expect(remap(99, 0, 10)).toBe(1);
    expect(remap(-3, 0, 10)).toBe(0);
    expect(remap(2, 10, 0)).toBeCloseTo(0.8, 12); // ranges may run backwards
    expect(remap(1, 4, 4, 7, 9)).toBe(7); //        an empty range does not divide by zero
  });

  it('clamp keeps numbers inside a range', () => {
    expect(clamp(12, 0, 10)).toBe(10);
    expect(clamp(-2, 0, 10)).toBe(0);
    expect(clamp(4, 0, 10)).toBe(4);
    expect(clamp01(1.7)).toBe(1);
  });

  it('distance is the straight-line distance', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });

  it('mix blends old and new', () => {
    expect(mix(10, 20, 0)).toBe(20); //   keep nothing of the old value
    expect(mix(10, 20, 1)).toBe(10); //   keep all of it
    expect(mix(10, 20, 0.5)).toBe(15);
  });
});
