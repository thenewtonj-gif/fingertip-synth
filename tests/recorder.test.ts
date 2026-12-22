// =============================================================================
//  tests/recorder.test.ts  -  CHECKS FOR THE RECORDER
// =============================================================================
//  The recorder is fed a few made-up frames, then the two files it produces
//  are read back and checked, the way an analysis script would read them.
// =============================================================================

import { describe, expect, it, vi } from 'vitest';
import { CSV_COLUMNS, FORMAT_NAME, FORMAT_VERSION } from '../src/recorder/csv-format';
import type { SessionFacts } from '../src/recorder/recorder';
import { Recorder, fileSafeName, localStamp, saveFilesToDownloads } from '../src/recorder/recorder';
import type { HandFrame } from '../src/types';
import { CONTROL_DEFAULTS } from '../src/types';
import { fakeRawHand, fist, openHand } from './helpers/fake-hand';

const facts: SessionFacts = {
  app: { name: 'fingertip-synth', version: '0.0.0-test' },
  camera: { label: 'Test camera', width: 1280, height: 720, frameRate: 30, requested: { width: 1280, height: 720, frameRate: 60 } },
  tracking: { library: 'test', swapHandedness: false },
  instrument: { key: 'C', scale: 'major' },
};

/** Frame number `i` of a pretend 30 fps session. Odd frames have lost the left hand. */
function frame(i: number): HandFrame {
  const timeMs = 5000 + i * (1000 / 30);
  return {
    clock: { index: 100 + i, timeMs, dt: 1 / 30, timeSource: 'capture', arrivalMs: timeMs + 12, cameraFrame: 900 + i },
    image: { width: 1280, height: 720, aspect: 1280 / 720 },
    raw: {
      ...(i % 2 === 0 ? { left: fakeRawHand('left', fist({ wristX: 0.7 })) } : {}),
      right: fakeRawHand('right', openHand({ wristX: 0.3, wristY: 0.8 - i * 0.01 })),
    },
    hands: {},
    features: {},
    controls: { ...CONTROL_DEFAULTS },
    voices: [],
  };
}

/** Split CSV text into a header and rows of cells. */
function parseCsv(text: string): { header: string[]; rows: string[][] } {
  const lines = text.trimEnd().split('\n');
  return { header: lines[0].split(','), rows: lines.slice(1).map((line) => line.split(',')) };
}

describe('Recorder', () => {
  it('does nothing until a recording is started', () => {
    const recorder = new Recorder({ decimals: 5, maxMinutes: 20, downloadGapMs: 0 });
    expect(recorder.isRecording).toBe(false);
    expect(recorder.addFrame(frame(0))).toBe(true);
    expect(recorder.frameCount).toBe(0);
    expect(recorder.stop('')).toBeNull();
  });

  it('records one row per frame and hands back two files', async () => {
    const recorder = new Recorder({ decimals: 5, maxMinutes: 20, downloadGapMs: 0 });
    recorder.start(facts);
    expect(recorder.isRecording).toBe(true);
    for (let i = 0; i < 31; i++) recorder.addFrame(frame(i));
    expect(recorder.frameCount).toBe(31);
    expect(recorder.elapsedSeconds).toBeCloseTo(1, 6);

    const session = recorder.stop('a test take');
    expect(session).not.toBeNull();
    expect(recorder.isRecording).toBe(false);
    expect(session!.frameCount).toBe(31);
    expect(session!.durationSeconds).toBeCloseTo(1, 6);
    expect(session!.meanFrameRate).toBeCloseTo(30, 6);
    expect(session!.framesFileName).toMatch(/^fingertip_\d{8}_\d{6}_frames\.csv$/);
    expect(session!.metaFileName).toBe(session!.framesFileName.replace('_frames.csv', '_meta.json'));

    // ----- the data file, read back like an analysis script would ---------------
    const { header, rows } = parseCsv(await session!.frames.text());
    expect(header).toEqual([...CSV_COLUMNS]);
    expect(rows.length).toBe(31);
    for (const row of rows) expect(row.length).toBe(CSV_COLUMNS.length);

    const column = (name: string) => rows.map((row) => row[header.indexOf(name)]);
    expect(column('frame').map(Number)).toEqual(rows.map((_, i) => i)); //   0, 1, 2 ...
    expect(Number(column('t_ms')[0])).toBe(0); //                            time starts at zero
    expect(Number(column('t_ms')[30])).toBeCloseTo(1000, 2);
    expect(Number(column('t_arrival_ms')[0])).toBe(0);
    expect(column('camera_frame')[1]).toBe('901');
    expect(column('left_present').slice(0, 4)).toEqual(['1', '0', '1', '0']); // lost on odd frames
    expect(column('left_wrist_x')[1]).toBe(''); //                              ... and then empty
    expect(column('right_present').every((cell) => cell === '1')).toBe(true);
    // The right hand moved up by 1% of the picture per frame.
    expect(Number(column('right_wrist_y')[10]) - Number(column('right_wrist_y')[0])).toBeCloseTo(-0.1, 4);

    // ----- the info file ---------------------------------------------------------
    const meta = JSON.parse(await session!.meta.text());
    expect(meta.format).toBe(FORMAT_NAME);
    expect(meta.formatVersion).toBe(FORMAT_VERSION);
    expect(meta.app).toEqual(facts.app);
    expect(meta.session.frameCount).toBe(31);
    expect(meta.session.durationSeconds).toBeCloseTo(1, 3);
    expect(meta.session.meanFrameRate).toBeCloseTo(30, 2);
    expect(meta.session.notes).toBe('a test take');
    expect(new Date(meta.session.startedAt).getTime()).not.toBeNaN();
    expect(meta.files).toEqual({ frames: session!.framesFileName, meta: session!.metaFileName });
    expect(meta.timing.source).toBe('capture');
    expect(meta.timing.firstFrameDelayMs).toBeCloseTo(12, 6);
    expect(meta.camera).toEqual(facts.camera);
    expect(meta.columns.count).toBe(262);
    expect(meta.columns.landmarks.length).toBe(21);
    expect(meta.instrument).toEqual(facts.instrument);
    expect(meta.events).toEqual([]);
  });

  it('stamps markers and setting changes with the recording time', async () => {
    const recorder = new Recorder({ decimals: 5, maxMinutes: 20, downloadGapMs: 0 });
    recorder.addEvent('marker', { label: 'ignored: not recording yet' });
    recorder.start(facts);
    recorder.addEvent('marker', { label: 'ignored: no frame recorded yet' });
    for (let i = 0; i <= 15; i++) recorder.addFrame(frame(i));
    recorder.addEvent('marker', { label: 'halfway' });
    for (let i = 16; i <= 30; i++) recorder.addFrame(frame(i));
    recorder.addEvent('setting', { name: 'key', value: 'G' });

    const meta = JSON.parse(await recorder.stop('')!.meta.text());
    expect(meta.events).toEqual([
      { t_ms: 500, type: 'marker', label: 'halfway' },
      { t_ms: 1000, type: 'setting', name: 'key', value: 'G' },
    ]);
  });

  it('counts the markers of the current recording only', () => {
    const recorder = new Recorder({ decimals: 5, maxMinutes: 20, downloadGapMs: 0 });
    expect(recorder.markerCount).toBe(0);

    recorder.start(facts);
    recorder.addFrame(frame(0));
    recorder.addEvent('marker', { label: 'marker 1' });
    recorder.addEvent('setting', { name: 'key', value: 'G' }); // not a marker
    recorder.addEvent('marker', { label: 'marker 2' });
    expect(recorder.markerCount).toBe(2);

    // A new recording starts counting from zero again.
    recorder.stop('');
    recorder.start(facts);
    expect(recorder.markerCount).toBe(0);
  });

  it('saves what add-ons ask it to save', async () => {
    const recorder = new Recorder({ decimals: 5, maxMinutes: 20, downloadGapMs: 0 });
    recorder.start(facts);
    recorder.addFrame(frame(0));
    const meta = JSON.parse(await recorder.stop('', { 'tap-counter': { left: { taps: 3 } } })!.meta.text());
    expect(meta.addOns).toEqual({ 'tap-counter': { left: { taps: 3 } } });
  });

  it('keeps notes with commas, quotes and line breaks intact', async () => {
    const recorder = new Recorder({ decimals: 5, maxMinutes: 20, downloadGapMs: 0 });
    recorder.start(facts);
    recorder.addFrame(frame(0));
    const notes = 'take 2, "slow", then\nfast';
    const meta = JSON.parse(await recorder.stop(notes)!.meta.text());
    expect(meta.session.notes).toBe(notes);
  });

  it('says when the time limit is reached', () => {
    const recorder = new Recorder({ decimals: 5, maxMinutes: 1 / 60, downloadGapMs: 0 }); // a one second limit
    recorder.start(facts);
    const answers: boolean[] = [];
    for (let i = 0; i <= 35; i++) answers.push(recorder.addFrame(frame(i)));
    expect(answers[0]).toBe(true);
    expect(answers[29]).toBe(true); //  0.967 s: still inside the limit
    expect(answers[30]).toBe(false); // 1.000 s: time to stop
  });

  it('starts every recording from a clean sheet', async () => {
    const recorder = new Recorder({ decimals: 5, maxMinutes: 20, downloadGapMs: 0 });
    recorder.start(facts);
    for (let i = 0; i < 5; i++) recorder.addFrame(frame(i));
    recorder.addEvent('marker', { label: 'first take' });
    recorder.stop('');

    recorder.start(facts);
    for (let i = 10; i < 13; i++) recorder.addFrame(frame(i));
    const session = recorder.stop('')!;
    const { rows } = parseCsv(await session.frames.text());
    const meta = JSON.parse(await session.meta.text());
    expect(rows.length).toBe(3);
    expect(rows[0][0]).toBe('0'); //         frame numbers start again at 0
    expect(Number(rows[0][1])).toBe(0); //   and so does time
    expect(meta.events).toEqual([]);
  });
});

describe('name, date and time of a session (new in v0.7, format 1.2)', () => {
  it('saves the name, the local start time and the UTC offset in the info file', async () => {
    const recorder = new Recorder({ decimals: 5, maxMinutes: 20, downloadGapMs: 0 });
    recorder.start({ ...facts, name: '  Alex  ' });
    for (let i = 0; i < 3; i++) recorder.addFrame(frame(i));
    const session = recorder.stop('');
    const meta = JSON.parse(await session!.meta.text());
    expect(meta.formatVersion).toBe(FORMAT_VERSION);
    expect(meta.session.name).toBe('Alex');
    expect(meta.session.startedLocal).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
    // The local time and the UTC time agree, given the offset.
    const local = Date.parse(meta.session.startedLocal + 'Z');
    const utc = Math.floor(Date.parse(meta.session.startedAt) / 1000) * 1000;
    expect(local - utc).toBe(meta.session.utcOffsetMinutes * 60000);
    // The name is in the file names, before the date.
    expect(session!.framesFileName).toMatch(/^fingertip_Alex_\d{8}_\d{6}_frames\.csv$/);
    expect(meta.files.frames).toBe(session!.framesFileName);
  });

  it('leaves the name out of the file names when none was typed', async () => {
    const recorder = new Recorder({ decimals: 5, maxMinutes: 20, downloadGapMs: 0 });
    recorder.start(facts);
    recorder.addFrame(frame(0));
    const session = recorder.stop('');
    expect(session!.framesFileName).toMatch(/^fingertip_\d{8}_\d{6}_frames\.csv$/);
    expect(JSON.parse(await session!.meta.text()).session.name).toBe('');
  });

  it('saves the patient ID, and uses it in the file names instead of the name (v0.11, format 1.6)', async () => {
    const recorder = new Recorder({ decimals: 5, maxMinutes: 20, downloadGapMs: 0 });
    recorder.start({ ...facts, name: 'Alex', patientId: ' P 001 ' });
    recorder.addFrame(frame(0));
    const session = recorder.stop('');
    const meta = JSON.parse(await session!.meta.text());
    expect(meta.session.patientId).toBe('P 001');
    expect(meta.session.name).toBe('Alex');
    expect(session!.framesFileName).toMatch(/^fingertip_P-001_\d{8}_\d{6}_frames\.csv$/);
  });

  it('makes names safe for file names', () => {
    expect(fileSafeName('Alex')).toBe('Alex');
    expect(fileSafeName('Alex N.')).toBe('Alex-N');
    expect(fileSafeName('Zoë / test 2')).toBe('Zoe-test-2');
    expect(fileSafeName('   ')).toBe('');
    expect(fileSafeName('a'.repeat(50)).length).toBe(30);
  });

  it('writes the local time as the clock shows it', () => {
    expect(localStamp(new Date(2026, 11, 20, 14, 5, 3))).toBe('2026-12-20T14:05:03');
  });
});

describe('saving the two files (Safari fix, new in v0.2)', () => {
  it('saves the first file at once and the second one a moment later', () => {
    vi.useFakeTimers();
    try {
      const saved: string[] = [];
      const addresses = saveFilesToDownloads(
        [
          { contents: new Blob(['a,b']), fileName: 'frames.csv' },
          { contents: new Blob(['{}']), fileName: 'meta.json' },
        ],
        800,
        (_address, name) => saved.push(name),
      );
      expect(addresses.length).toBe(2); // addresses for the "save again" links, straight away
      expect(saved).toEqual(['frames.csv']); // the first file at once (Safari needs the click to still count)
      vi.advanceTimersByTime(799);
      expect(saved).toEqual(['frames.csv']); // not yet: starting both at once is what Safari drops
      vi.advanceTimersByTime(1);
      expect(saved).toEqual(['frames.csv', 'meta.json']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('events at a moment on the page clock (v0.9)', () => {
  it('stamps a capture-clock recording exactly, keeps the arrival time, and sorts the events', async () => {
    const recorder = new Recorder({ decimals: 5, maxMinutes: 20, downloadGapMs: 0 });
    recorder.start(facts);
    for (let i = 0; i < 10; i++) recorder.addFrame(frame(i));
    // A click booked ahead: heard at page time 5500 ms = 500 ms after the first frame.
    recorder.addEventAt('beat', 5500, { beat: 1 });
    recorder.addEvent('marker', { label: 'now' }); // at the newest frame, 300 ms
    const meta = JSON.parse(await recorder.stop('')!.meta.text());
    expect(meta.formatVersion).toBe(FORMAT_VERSION);
    expect(meta.events.map((e: { type: string }) => e.type)).toEqual(['marker', 'beat']);
    const beat = meta.events[1];
    expect(beat.t_ms).toBeCloseTo(500, 3);
    expect(beat.t_arrival_ms).toBeCloseTo(500 - 12, 3); // the first frame arrived 12 ms after it was taken
  });

  it('matches the media clock with the smallest delay seen', async () => {
    const recorder = new Recorder({ decimals: 5, maxMinutes: 20, downloadGapMs: 0 });
    recorder.start(facts);
    for (let i = 0; i < 10; i++) {
      const f = frame(i);
      // Video clock starts at 0; pictures arrive 2000 ms + 20..29 ms later on the page clock.
      f.clock = { ...f.clock, timeSource: 'media', timeMs: i * (1000 / 30), arrivalMs: 2000 + i * (1000 / 30) + 20 + (i % 10) };
      recorder.addFrame(f);
    }
    recorder.addEventAt('beat', 2000 + 20 + 500, { beat: 1 });
    const meta = JSON.parse(await recorder.stop('')!.meta.text());
    expect(meta.events[0].t_ms).toBeCloseTo(500, 3);
  });
});
