// =============================================================================
//  tests/drone.test.ts  -  CHECKS FOR THE DRONE NOTES (v0.7)
// =============================================================================

import { describe, expect, it } from 'vitest';
import type { DroneSettings } from '../src/music/drone';
import { Drones, tuneDrone } from '../src/music/drone';
import { SETTINGS } from '../src/settings/settings';
import { DRONE_VOICE, DRONE_VOICE_COUNT, MELODY_VOICE, MELODY_VOICE_COUNT, SECOND_MELODY_VOICE } from '../src/types';

const S: DroneSettings = SETTINGS.drone;

describe('tuning a caught pitch', () => {
  it('snaps to the nearest scale note, the nearest half step, or not at all', () => {
    expect(tuneDrone(60.8, 'C', 'major', 'scale')).toBe(60); // C# is not in C major: C is nearer than D
    expect(tuneDrone(61.3, 'C', 'major', 'scale')).toBe(62);
    expect(tuneDrone(61.3, 'C', 'major', 'semitone')).toBe(61);
    expect(tuneDrone(61.3, 'C', 'major', 'off')).toBe(61.3);
  });
});

describe('Drones', () => {
  it('holds a caught note on a drone voice, starting it once', () => {
    const drones = new Drones();
    const added = drones.add([67.2], 'C', 'major', S);
    expect(added).toEqual([{ midi: 67, label: 'G4' }]);
    const first = drones.commands(S);
    expect(first).toHaveLength(1);
    expect(first[0].voice).toBe(DRONE_VOICE);
    expect(first[0].attack).toBe(true);
    expect(first[0].source).toBe('drone');
    expect(first[0].loudness).toBe(S.level);
    const next = drones.commands(S);
    expect(next[0].attack).toBe(false); // the note just carries on
  });

  it('keeps the same note only once, and stacks different ones', () => {
    const drones = new Drones();
    drones.add([60], 'C', 'major', S);
    drones.add([60.2], 'C', 'major', S); // snaps to C again
    drones.add([67, 64], 'C', 'major', S); // both hands of Dual theremin at once
    expect(drones.list().map((n) => n.label)).toEqual(['C4', 'G4', 'E4']);
    expect(new Set(drones.commands(S).map((c) => c.voice)).size).toBe(3);
  });

  it('replaces the oldest drone when all voices are taken, reusing its voice', () => {
    const drones = new Drones();
    drones.add([48, 55, 60, 64], 'C', 'major', S);
    const voiceOfOldest = drones.commands(S)[0].voice;
    drones.add([67], 'C', 'major', S);
    expect(drones.count).toBe(DRONE_VOICE_COUNT);
    expect(drones.list().map((n) => n.label)).toEqual(['G3', 'C4', 'E4', 'G4']);
    const newest = drones.commands(S).find((c) => c.label === 'G4')!;
    expect(newest.voice).toBe(voiceOfOldest);
  });

  it('stops everything on clear', () => {
    const drones = new Drones();
    drones.add([60, 67], 'C', 'major', S);
    drones.clear();
    expect(drones.commands(S)).toEqual([]);
  });

  it('never uses a finger or theremin voice', () => {
    expect(DRONE_VOICE).toBeGreaterThanOrEqual(SECOND_MELODY_VOICE + MELODY_VOICE_COUNT);
    expect(SECOND_MELODY_VOICE).toBeGreaterThanOrEqual(MELODY_VOICE + MELODY_VOICE_COUNT);
    expect(MELODY_VOICE).toBeGreaterThanOrEqual(SETTINGS.synth.voiceCount);
  });
});
