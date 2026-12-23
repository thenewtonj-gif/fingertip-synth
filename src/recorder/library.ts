// =============================================================================
//  recorder/library.ts  -  THE RECORDINGS KEPT IN THIS BROWSER
// =============================================================================
//  WHAT THIS MODULE DOES
//    Keeps the two files of every recording inside the browser (in its built-in
//    database, called IndexedDB), so that the app can show reports and compare
//    tests over time without asking for files.
//
//    Nothing here goes over the internet. The recordings stay on this computer,
//    in this browser, until they are deleted here or the browser's website data
//    is cleared. A browser may also clear them by itself (Safari does after
//    about a week without a visit), so the files in Downloads are the ones to
//    keep.
//
//  WHERE THE DATABASE IS BLOCKED (some private windows)
//    The recordings then live in memory until the page closes.
//
//  WHAT IT DOES NOT DO
//    It does not look inside the data. report/session.ts does that.
// =============================================================================

import type { SessionMeta } from '../report/session';
import { parseMeta } from '../report/session';
import { testOf } from '../report/index';

const DATABASE = 'fingertip-synth';
const INFO = 'info'; //     one small entry per recording: the info file
const FRAMES = 'frames'; // the big data files, only read when needed

/** One recording in the list. */
export type StoredRecording = {
  /** The same for two copies of one recording, so adding a file twice changes nothing. */
  id: string;
  /** The beginning both file names share. */
  name: string;
  meta: SessionMeta;
  /** The info file exactly as it was, for saving it again. */
  metaText: string;
};

type StoredFrames = { id: string; bytes: ArrayBuffer; zipped: boolean };

export class RecordingLibrary {
  private database: Promise<IDBDatabase | null>;
  private memory = new Map<string, { recording: StoredRecording; frames: StoredFrames }>();

  constructor(factory: IDBFactory | undefined) {
    this.database = open(factory);
  }

  /**
   * Keep a recording. Returns it, and whether it will still be there after the
   * page closes (false when the browser's storage is blocked or full).
   */
  async add(name: string, metaText: string, frames: Blob): Promise<{ recording: StoredRecording; kept: boolean }> {
    const meta = parseMeta(metaText);
    const id = [meta.session?.startedAt ?? name, meta.session?.frameCount ?? '', testOf(meta)].join('|');
    const recording: StoredRecording = { id, name, meta, metaText };
    const stored: StoredFrames = { id, ...(await zip(frames)) };
    const db = await this.database;
    if (db) {
      try {
        await finished(db, 'readwrite', (tx) => {
          tx.objectStore(INFO).put(recording);
          tx.objectStore(FRAMES).put(stored);
        });
        return { recording, kept: true };
      } catch (error) {
        console.warn('[library] The browser could not keep this recording:', error); // most likely full
      }
    }
    this.memory.set(id, { recording, frames: stored });
    return { recording, kept: false };
  }

  /** All recordings, newest first. */
  async list(): Promise<StoredRecording[]> {
    const db = await this.database;
    const stored = db ? await answer<StoredRecording[]>(db.transaction(INFO).objectStore(INFO).getAll()) : [];
    const all = [...stored, ...[...this.memory.values()].map((m) => m.recording)];
    const when = (r: StoredRecording) => r.meta.session?.startedAt ?? '';
    return all.sort((a, b) => when(b).localeCompare(when(a)));
  }

  /** The data file of one recording, as text. */
  async frames(id: string): Promise<string> {
    const db = await this.database;
    const stored = this.memory.get(id)?.frames ?? (db ? await answer<StoredFrames | undefined>(db.transaction(FRAMES).objectStore(FRAMES).get(id)) : undefined);
    if (!stored) throw new Error('The data of this recording is no longer in the browser.');
    return unzip(stored);
  }

  async remove(ids: string[]): Promise<void> {
    for (const id of ids) this.memory.delete(id);
    const db = await this.database;
    if (!db) return;
    await finished(db, 'readwrite', (tx) => {
      for (const id of ids) {
        tx.objectStore(INFO).delete(id);
        tx.objectStore(FRAMES).delete(id);
      }
    });
  }
}

// ----- The browser's database, which answers through events -------------------------

function open(factory: IDBFactory | undefined): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (!factory) return resolve(null);
    try {
      const request = factory.open(DATABASE, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(INFO, { keyPath: 'id' });
        request.result.createObjectStore(FRAMES, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function answer<T>(request: IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as T);
    request.onerror = () => reject(request.error);
  });
}

/** Do several changes as one: either all of them happen or none. */
function finished(db: IDBDatabase, mode: IDBTransactionMode, change: (tx: IDBTransaction) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([INFO, FRAMES], mode);
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
    change(tx);
  });
}

// ----- Making the data files smaller (they are text, which shrinks to about a third) ---

async function zip(blob: Blob): Promise<{ bytes: ArrayBuffer; zipped: boolean }> {
  if (typeof CompressionStream === 'undefined') return { bytes: await blob.arrayBuffer(), zipped: false };
  return { bytes: await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(), zipped: true };
}

async function unzip({ bytes, zipped }: StoredFrames): Promise<string> {
  if (!zipped) return new TextDecoder().decode(bytes);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

// ----- Opening files from Downloads ----------------------------------------------------

/**
 * Pair up the files somebody picked: every recording is a ..._frames.csv and a
 * ..._meta.json with the same beginning. Files without their partner are named
 * in `alone`. Copies such as "..._meta (1).json" or "..._meta-2.json" are fine.
 */
export function pairFiles<T extends { name: string }>(files: T[]): { pairs: { name: string; frames: T; meta: T }[]; alone: string[] } {
  const found = new Map<string, { frames?: T; meta?: T }>();
  const alone: string[] = [];
  for (const file of files) {
    const match = /^(.*)_(frames|meta)(?:[ -]*\(?\d+\)?)?\.(?:csv|json)$/i.exec(file.name);
    if (!match) {
      alone.push(file.name);
      continue;
    }
    const pair = found.get(match[1]) ?? {};
    if (match[2].toLowerCase() === 'frames') pair.frames ??= file;
    else pair.meta ??= file;
    found.set(match[1], pair);
  }
  const pairs: { name: string; frames: T; meta: T }[] = [];
  for (const [name, { frames, meta }] of found) {
    if (frames && meta) pairs.push({ name, frames, meta });
    else alone.push((frames ?? meta)!.name);
  }
  return { pairs, alone };
}

// ----- Whose recordings? ------------------------------------------------------------------

export type Person = { /** What to show: the ID, the name, or '' for neither. */ label: string; kind: 'id' | 'name' | 'none'; recordings: StoredRecording[] };

/** The person with this ID, or (without an ID) this name. (i1.02) */
export function personWith(recordings: StoredRecording[], id: string, name: string): Person | undefined {
  const kind = id ? 'id' : name ? 'name' : 'none';
  return peopleIn(recordings).find((p) => p.kind === kind && plainName(p.label) === plainName(id || name));
}

/** Names are compared without spaces and capitals. */
const plainName = (text: string) => text.replace(/\s+/g, '').toLowerCase();

/** Recordings grouped by patient ID, then by name for those without an ID (capitals and spaces do not matter). */
export function peopleIn(recordings: StoredRecording[]): Person[] {
  const people = new Map<string, Person>();
  for (const recording of recordings) {
    const patient = (recording.meta.session?.patientId ?? '').trim();
    const name = (recording.meta.session?.name ?? '').trim();
    const kind = patient ? 'id' : name ? 'name' : 'none';
    const key = `${kind} ${plainName(patient || name)}`;
    if (!people.has(key)) people.set(key, { label: patient || name, kind, recordings: [] });
    people.get(key)!.recordings.push(recording);
  }
  const order = { id: 0, name: 1, none: 2 };
  return [...people.values()].sort((a, b) => order[a.kind] - order[b.kind] || a.label.localeCompare(b.label, undefined, { numeric: true }));
}
