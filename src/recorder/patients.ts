// =============================================================================
//  recorder/patients.ts  -  THE LIST OF PATIENT IDS (v0.11)
// =============================================================================
//  WHAT THIS MODULE DOES
//    Remembers, in this browser only, which patient IDs were recorded and which
//    name went with each, so that
//      - an ID can be picked instead of typed again (a typing mistake would
//        start a second history), and
//      - changing the ID also changes the name, so one person's recording is
//        not saved with another person's name.
//
//  The list holds no measurements. Those are in the recordings, and
//  analysis/python/history.py puts them together.
// =============================================================================

const LIST_KEY = 'fingertip-synth.patients';
const CURRENT_KEY = 'fingertip-synth.patient-id';

type Patient = { id: string; name: string };

/** IDs match whatever their capitals and spaces: "p 001" is "P001". (history.py uses the same rule.) */
export function sameId(a: string, b: string): boolean {
  const plain = (text: string) => text.replace(/\s+/g, '').toLowerCase();
  return plain(a) === plain(b);
}

export class PatientList {
  private storage: Storage | null;
  private list: Patient[] = [];

  /** @param storage the browser's storage, or null where it is blocked (the list then lasts until the page closes) */
  constructor(storage: Storage | null) {
    this.storage = storage;
    try {
      const saved: unknown = JSON.parse(storage?.getItem(LIST_KEY) ?? '[]');
      if (Array.isArray(saved)) {
        this.list = saved.filter((p): p is Patient => typeof p?.id === 'string' && typeof p?.name === 'string');
      }
    } catch {
      // unreadable: start with an empty list
    }
  }

  /** All IDs, in alphabetical order (P2 before P10). */
  ids(): string[] {
    return this.list.map((p) => p.id).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }

  /** The ID that was in the box last time. */
  current(): string {
    try {
      return this.storage?.getItem(CURRENT_KEY) ?? '';
    } catch {
      return '';
    }
  }

  /**
   * An ID was typed or picked. Returns the ID as it was written the first time,
   * and the name to show: the one that belongs to this ID, or for a new ID
   * the name in the box, unless that name belongs to somebody else in the list.
   */
  choose(typed: string, nameInBox: string): Patient {
    const text = typed.trim().replace(/\s+/g, ' ');
    const known = text ? this.find(text) : undefined;
    const id = known?.id ?? text;
    this.save(CURRENT_KEY, id);
    if (known) return { id, name: known.name };
    const taken = this.list.some((p) => p.name !== '' && p.name === nameInBox.trim());
    return { id, name: taken ? '' : nameInBox };
  }

  /** A recording starts for this ID: keep it, with the name in use. */
  remember(id: string, name: string): void {
    if (!id) return;
    const known = this.find(id);
    if (known) known.name = name;
    else this.list.push({ id, name });
    this.save(CURRENT_KEY, id);
    this.save(LIST_KEY, JSON.stringify(this.list));
  }

  /** Clear the list and the last ID. Recordings are not touched. */
  forget(): void {
    this.list = [];
    try {
      this.storage?.removeItem(LIST_KEY);
      this.storage?.removeItem(CURRENT_KEY);
    } catch {
      // storage blocked: nothing was kept
    }
  }

  private find(id: string): Patient | undefined {
    return this.list.find((p) => sameId(p.id, id));
  }

  private save(key: string, text: string): void {
    try {
      this.storage?.setItem(key, text);
    } catch {
      // storage blocked or full: it still works for this visit
    }
  }
}
