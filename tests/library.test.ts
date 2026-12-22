// =============================================================================
//  tests/library.test.ts  -  CHECKS FOR THE LIST OF RECORDINGS
// =============================================================================

import { describe, expect, it } from 'vitest';
import { RecordingLibrary, pairFiles, peopleIn } from '../src/recorder/library';
import type { StoredRecording } from '../src/recorder/library';

const metaText = (startedAt: string, more: object = {}) =>
  JSON.stringify({ format: 'fingertip-synth-session', formatVersion: '1.6', session: { startedAt, frameCount: 2, ...more } });

describe('RecordingLibrary without a browser database (a private window)', () => {
  it('keeps recordings until the page closes, gives the same text back, and says so', async () => {
    const library = new RecordingLibrary(undefined);
    const { recording, kept } = await library.add('a', metaText('2026-01-01T10:00:00Z'), new Blob(['frame,t_ms\n0,0\n']));
    expect(kept).toBe(false);
    expect(await library.frames(recording.id)).toBe('frame,t_ms\n0,0\n');
    await library.add('b', metaText('2026-01-02T10:00:00Z'), new Blob(['x']));
    await library.add('a copy', metaText('2026-01-01T10:00:00Z'), new Blob(['x'])); // the same recording again
    expect((await library.list()).map((r) => r.name)).toEqual(['b', 'a copy']); // newest first
    await library.remove([recording.id]);
    expect((await library.list()).length).toBe(1);
    await expect(library.frames(recording.id)).rejects.toThrow('no longer');
  });

  it('refuses files that are not recordings', async () => {
    await expect(new RecordingLibrary(undefined).add('a', '{}', new Blob(['x']))).rejects.toThrow('not a Fingertip Synth recording');
  });
});

describe('pairFiles', () => {
  const pair = (...names: string[]) => pairFiles(names.map((name) => ({ name })));
  it('matches data and info files, copies included', () => {
    const { pairs, alone } = pair('fingertip_A_1_frames.csv', 'fingertip_B_2_meta (1).json', 'fingertip_A_1_meta.json', 'fingertip_B_2_frames-2.csv');
    expect(pairs.map((p) => p.name)).toEqual(['fingertip_A_1', 'fingertip_B_2']);
    expect(alone).toEqual([]);
  });
  it('names what does not belong', () => {
    expect(pair('fingertip_A_1_frames.csv', 'holiday.csv').alone.sort()).toEqual(['fingertip_A_1_frames.csv', 'holiday.csv']);
  });
});

describe('peopleIn', () => {
  it('groups by ID first, then by name', () => {
    const one = (patientId: string, name: string) => ({ id: '', name: '', metaText: '', meta: { session: { patientId, name } } }) as StoredRecording;
    const people = peopleIn([one('', ''), one('', 'Alex'), one('P10', 'Kim'), one('p 2', ''), one('P2', 'Sam'), one('', 'alex')]);
    expect(people.map((p) => [p.kind, p.label, p.recordings.length])).toEqual([['id', 'p 2', 2], ['id', 'P10', 1], ['name', 'Alex', 2], ['none', '', 1]]);
  });
});
