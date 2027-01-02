// =============================================================================
//  tests/chord-sequence.test.ts  -  CHECKS FOR THE CHORD SEQUENCE (i1.09)
// =============================================================================
import { describe, expect, it } from 'vitest';
import { FeatureExtractor } from '../src/features/features';
import { ChordSequencer, chordsOfKey, readSequence } from '../src/music/chord-sequence';
import { buildLayout } from '../src/music/layout';
import { createNoteMode } from '../src/music/note-modes';
import { KEY_NAMES, SCALE_NAMES } from '../src/music/theory';
import { lowestNote, voiceChord } from '../src/music/voicing';
import { findLayout } from '../src/settings/layouts';
import { PROGRESSIONS } from '../src/settings/progressions';
import { SETTINGS } from '../src/settings/settings';
import { CONTROL_DEFAULTS } from '../src/types';
import type { FingerName, VoiceCommand } from '../src/types';
import type { FakeHandOptions } from './helpers/fake-hand';
import { TEST_ASPECT, fingersUp, fist, handWithPalmAt, openHand } from './helpers/fake-hand';

const names = (text: string, key: Parameters<typeof readSequence>[1] = 'C', scale: Parameters<typeof readSequence>[2] = 'major') =>
  readSequence(text, key, scale).chords.map((c) => c.name + (c.times > 1 ? `*${c.times}` : '')).join(' ');

describe('reading a chord sequence', () => {
  it('reads names, lengths and separators', () => {
    expect(names('C  am, F x2 | G7 - Bbmaj7 F#m7b5 C/G')).toBe('C Am F*2 G7 Bbmaj7 F#m7b5 C/G');
    expect(names('Cx2 Dmin7 EM7 B° Asus')).toBe('C*2 Dm7 Emaj7 Bdim Asus4');
  });

  it('reads numbers in the key', () => {
    expect(names('I V vi IV')).toBe('C G Am F');
    expect(names('ii7 V7 Imaj7', 'Bb')).toBe('Cm7 F7 Bbmaj7');
    expect(names('i VI III VII', 'A', 'minor')).toBe('Am F C G');
    expect(names('i bVI bIII bVII', 'A', 'minor')).toBe('Am F C G'); // with a b: counted from major
  });

  it('leaves out and reports what it cannot read', () => {
    const { chords, unknown } = readSequence('C H7 G hello Fx99', 'C', 'major');
    expect(chords.map((c) => c.name)).toEqual(['C', 'G']);
    expect(unknown).toEqual(['H7', 'hello', 'F x99']);
  });

  it('can read every ready-made sequence and every button, in every key and scale', () => {
    for (const key of KEY_NAMES) {
      for (const p of PROGRESSIONS) expect(readSequence(p.chords, key, 'major').unknown, p.id).toEqual([]);
      for (const scale of SCALE_NAMES) {
        const buttons = chordsOfKey(key, scale);
        expect(readSequence(buttons.join(' '), key, scale).unknown, `${key} ${scale}`).toEqual([]);
      }
    }
    expect(chordsOfKey('C', 'major')).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim']);
  });
});

describe('the place in the sequence', () => {
  it('changes chords after the right number of beats and starts again at the end', () => {
    const s = new ChordSequencer();
    s.setChords(readSequence('C F x2', 'C', 'major').chords);
    s.length = '2-beats';
    const heard = Array.from({ length: 8 }, () => (s.beat(4) ? s.chord?.name : '.')).join(' ');
    expect(heard).toBe('C . F . . . C .');
  });

  it('follows the bar length of the beat', () => {
    const s = new ChordSequencer();
    s.setChords(readSequence('C F', 'C', 'major').chords);
    expect(Array.from({ length: 6 }, () => s.beat(3))).toEqual([true, false, false, true, false, false]);
  });
});

describe('voicing', () => {
  const chord = (text: string) => readSequence(text, 'C', 'major').chords[0];

  it('spreads the notes apart when open, and keeps the seventh', () => {
    expect(voiceChord(chord('C'), 48, false)).toEqual([48, 52, 55, 60]);
    expect(voiceChord(chord('C'), 48, true)).toEqual([48, 55, 64, 72]);
    expect(voiceChord(chord('Cmaj7'), 48, true)).toEqual([48, 55, 59, 64]);
  });

  it('puts the chord note nearest to the hand at the bottom, so chords join smoothly', () => {
    expect(lowestNote(chord('C'), 52.4)).toBe(52);
    expect(lowestNote(chord('Am'), 52.4)).toBe(52); // E is in both chords: it stays
    expect(lowestNote(chord('C/G'), 52)).toBe(55); // the slash decides
  });

  it('holds on to the lowest note near a border', () => {
    expect(lowestNote(chord('C'), 50.3, 48, 1)).toBe(48);
    expect(lowestNote(chord('C'), 50.9, 48, 1)).toBe(52);
  });
});

class Scene {
  sequencer = new ChordSequencer();
  mode = createNoteMode('sequence');
  playing = false;
  byHand = false;
  fingers: FingerName[] = ['index', 'middle', 'ring', 'pinky'];
  private extractor = new FeatureExtractor(SETTINGS.features);
  private timeMs = 0;

  constructor(text: string) {
    this.sequencer.setChords(readSequence(text, 'C', 'major').chords);
  }

  /** One camera picture. `struckAt`: a beat brings the next chord. */
  frame(pose: FakeHandOptions | null, y = 0.5, struckAt: number | null = null): VoiceCommand[] {
    this.timeMs += 1000 / 30;
    if (struckAt !== null) this.sequencer.next();
    return this.mode.update({
      features: this.extractor.update(pose ? { right: handWithPalmAt('right', 0.7, y, pose) } : {}, 1 / 30, TEST_ASPECT),
      controls: { ...CONTROL_DEFAULTS },
      layout: buildLayout(findLayout('chord-zones'), 'C', 'major'),
      timeMs: this.timeMs,
      playingHand: 'right',
      playingSides: ['right'],
      fingers: this.fingers,
      onMove: 'retrigger',
      settings: { ...SETTINGS.notes, thumbJob: 'bass' },
      sequence: { sequencer: this.sequencer, shape: SETTINGS.sequence, playing: this.playing, byHand: this.byHand, struckAt },
    });
  }

  frames(count: number, pose: FakeHandOptions | null, y = 0.5): VoiceCommand[] {
    let last: VoiceCommand[] = [];
    for (let i = 0; i < count; i++) last = this.frame(pose, y);
    return last;
  }
}

const pitches = (voices: VoiceCommand[]) => voices.map((v) => v.midi).sort((a, b) => a - b);

describe('the hand shapes the chord', () => {
  it('moves the chord up with the palm', () => {
    const scene = new Scene('C');
    const low = pitches(scene.frames(5, openHand({ fan: 0 }), 0.8));
    const high = pitches(scene.frames(5, openHand({ fan: 0 }), 0.3));
    expect(high[0]).toBeGreaterThan(low[0] + 12);
    for (const midi of [...low, ...high]) expect([0, 4, 7]).toContain(midi % 12);
  });

  it('spreads the notes with the fingers', () => {
    const scene = new Scene('C');
    const close = pitches(scene.frames(5, openHand({ fan: 0 })));
    const open = pitches(scene.frames(5, openHand({ fan: 2.5 })));
    expect(open[0]).toBe(close[0]);
    expect(open[3] - open[0]).toBeGreaterThan(close[3] - close[0]);
  });

  it('gives each finger one note, and silence to a fist, even while the sequence plays', () => {
    const scene = new Scene('C');
    scene.playing = true;
    const all = pitches(scene.frames(3, openHand({ fan: 0 })));
    expect(pitches(scene.frames(3, fingersUp(['index', 'ring'])))).toEqual([all[0], all[2]]);
    expect(scene.frames(3, fist())).toEqual([]);
  });

  it('strikes the whole chord on the beat, at the given moment', () => {
    const scene = new Scene('C F');
    scene.playing = true;
    scene.frame(openHand({ fan: 0 }), 0.5, 1.5);
    expect(scene.frame(openHand({ fan: 0 })).some((v) => v.attack)).toBe(false);
    const f = scene.frame(openHand({ fan: 0 }), 0.5, 2.5);
    expect(f.every((v) => v.attack && v.startAt === 2.5)).toBe(true);
    expect(new Set(f.map((v) => v.midi % 12))).toEqual(new Set([5, 9, 0]));
  });

  it('keeps notes that both shapes share and strikes only the new ones, each on a voice of its own', () => {
    const scene = new Scene('C');
    let before = scene.frames(5, openHand({ fan: 0 }), 0.6);
    for (let y = 0.6; y > 0.3; y -= 0.005) {
      const now = scene.frame(openHand({ fan: 0 }), y);
      for (const v of now) {
        const old = before.find((o) => o.midi === v.midi);
        expect(v.attack).toBe(!old);
        if (old) expect(v.voice).toBe(old.voice);
      }
      expect(new Set(now.map((v) => v.voice)).size).toBe(4);
      before = now;
    }
  });

  it('plays the whole chord with no hand in the picture, but only while the sequence plays', () => {
    const scene = new Scene('C');
    expect(scene.frames(10, null)).toEqual([]);
    scene.playing = true;
    expect(pitches(scene.frame(null, 0, 1))).toEqual([48, 52, 55, 60]);
  });

  it('adds the bass with the thumb', () => {
    const scene = new Scene('C');
    scene.fingers = ['thumb', 'index', 'middle', 'ring', 'pinky'];
    expect(pitches(scene.frames(3, openHand({ fan: 0 })))[0]).toBe(36);
  });

  it('by hand: close and open for the next chord, starting with the first', () => {
    const scene = new Scene('C F G');
    scene.byHand = true;
    const heard: string[] = [];
    for (let i = 0; i < 4; i++) {
      scene.frames(6, fist());
      scene.frames(6, openHand());
      heard.push(scene.sequencer.chord!.name);
    }
    expect(heard).toEqual(['C', 'F', 'G', 'C']);

    // With the hand open from the beginning, the first chord is not repeated.
    const open = new Scene('C F');
    open.byHand = true;
    open.frames(6, openHand());
    open.frames(6, fist());
    open.frames(6, openHand());
    expect(open.sequencer.chord!.name).toBe('F');
  });

  it('by hand: losing the hand for a while does not skip a chord', () => {
    const scene = new Scene('C F');
    scene.byHand = true;
    scene.frames(6, openHand());
    scene.frames(20, null);
    scene.frames(6, openHand());
    expect(scene.sequencer.chord!.name).toBe('C');
  });
});
