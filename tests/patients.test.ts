// =============================================================================
//  tests/patients.test.ts  -  CHECKS FOR THE LIST OF PATIENT IDS (v0.11)
// =============================================================================

import { describe, expect, it } from 'vitest';
import { PatientList, sameId } from '../src/recorder/patients';

/** A stand-in for the browser's storage. */
function fakeStorage(): Storage {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, text: string) => void kept.set(key, text),
    removeItem: (key: string) => void kept.delete(key),
  } as Storage;
}

describe('the list of patient IDs', () => {
  it('treats IDs as the same whatever their capitals and spaces', () => {
    expect(sameId('p 001', 'P001')).toBe(true);
    expect(sameId('P001', 'P0011')).toBe(false);
  });

  it('brings back the name of a known ID, written the way it was first written', () => {
    const list = new PatientList(fakeStorage());
    list.remember('P001', 'Ann');
    list.remember('P002', 'Bob');
    expect(list.choose(' p001 ', 'Bob')).toEqual({ id: 'P001', name: 'Ann' });
  });

  it("does not give a new ID somebody else's name, but keeps a name that was just typed", () => {
    const list = new PatientList(fakeStorage());
    list.remember('P001', 'Ann');
    expect(list.choose('P002', 'Ann')).toEqual({ id: 'P002', name: '' });
    expect(list.choose('P002', 'Bob')).toEqual({ id: 'P002', name: 'Bob' });
  });

  it('remembers between visits, sorts by number, and forgets when asked', () => {
    const storage = fakeStorage();
    const list = new PatientList(storage);
    for (const id of ['P10', 'P2', 'p2', '']) list.remember(id, '');
    const later = new PatientList(storage);
    expect(later.ids()).toEqual(['P2', 'P10']);
    expect(later.current()).toBe('p2');
    later.forget();
    expect(new PatientList(storage).ids()).toEqual([]);
    expect(new PatientList(storage).current()).toBe('');
  });

  it('works without storage, and with a damaged list', () => {
    const list = new PatientList(null);
    list.remember('P001', 'Ann');
    expect(list.ids()).toEqual(['P001']);
    const storage = fakeStorage();
    storage.setItem('fingertip-synth.patients', '{"oops"');
    expect(new PatientList(storage).ids()).toEqual([]);
  });
});
