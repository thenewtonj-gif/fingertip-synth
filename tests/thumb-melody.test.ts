// =============================================================================
//  tests/thumb-melody.test.ts  -  CHECKS FOR THE THUMB AS A MELODY FINGER (v0.3)
// =============================================================================
//  1. The thumb angle measurement (features module).
//  2. The small helpers in music/thumb-melody.ts.
//  3. The finger = note mode with the Thumb menu set to "Melody": made-up hands
//     fed through the real features module and the real note mode.
// =============================================================================

import { describe, expect, it } from 'vitest';
import { FeatureExtractor } from '../src/features/features';
import type { Layout } from '../src/music/layout';
import { buildLayout } from '../src/music/layout';
import { createNoteMode } from '../src/music/note-modes';
import type { NoteMode, NoteModeInput } from '../src/music/note-modes/note-mode';
import type { ThumbMelodySettings } from '../src/music/thumb-melody';
import { isThumbOut, melodySlot } from '../src/music/thumb-melody';
import { findLayout } from '../src/settings/layouts';
import { SETTINGS } from '../src/settings/settings';
import type { BySide, FingerName, PlayHand, VoiceCommand } from '../src/types';
import { CONTROL_DEFAULTS } from '../src/types';
import type { FakeHandOptions } from './helpers/fake-hand';
import { TEST_ASPECT, fingersUp, handWithPalmAt, measureOne } from './helpers/fake-hand';

const FRAME_MS = 1000 / 30;
const MELODY: ThumbMelodySettings = SETTINGS.notes.thumbMelody;

// -----------------------------------------------------------------------------
//  1. Thumb angle
// -----------------------------------------------------------------------------

describe('thumb angle (features)', () => {
  it('reads the angle the thumb points at, measured against the hand', () => {
    for (const angle of [30, 60, 90, 120]) {
      expect(measureOne({ thumbAngleDegrees: angle }).thumbAngle).toBeCloseTo(angle, 0);
    }
  });

  it('does not change when the whole hand leans or moves', () => {
    const upright = measureOne({ thumbAngleDegrees: 80 }).thumbAngle;
    expect(measureOne({ thumbAngleDegrees: 80, tiltDegrees: 25 }).thumbAngle).toBeCloseTo(upright, 3);
    expect(measureOne({ thumbAngleDegrees: 80, tiltDegrees: -25, wristX: 0.2, wristY: 0.5 }).thumbAngle).toBeCloseTo(upright, 3);
  });

  it('is the same for a left hand', () => {
    expect(measureOne({ thumbAngleDegrees: 70 }, 'left').thumbAngle).toBeCloseTo(70, 0);
  });

  it('is small (or negative) for a thumb tucked across the palm', () => {
    expect(measureOne({ thumbOut: false }).thumbAngle).toBeLessThan(30);
  });
});

// -----------------------------------------------------------------------------
//  2. Helpers
// -----------------------------------------------------------------------------

describe('melodySlot', () => {
  const settings: ThumbMelodySettings = { ...MELODY, highAngle: 40, lowAngle: 120, notes: 8, stickiness: 0.3 };

  it('gives the highest note for the high angle and the lowest for the low angle', () => {
    expect(melodySlot(40, null, settings)).toBe(7);
    expect(melodySlot(120, null, settings)).toBe(0);
    expect(melodySlot(0, null, settings)).toBe(7); //   beyond the ends: held at the ends
    expect(melodySlot(170, null, settings)).toBe(0);
  });

  it('climbs one note at a time as the thumb swings up', () => {
    const slots = [115, 105, 95, 85, 75, 65, 55, 45].map((angle) => melodySlot(angle, null, settings));
    expect(slots).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('is sticky near a border, so a shaking thumb does not flicker between notes', () => {
    // Each note spans 10 degrees. Note 3 covers 80..90 degrees.
    expect(melodySlot(79, null, settings)).toBe(4); //   without memory: note 4
    expect(melodySlot(79, 3, settings)).toBe(3); //      coming from note 3: stays
    expect(melodySlot(76, 3, settings)).toBe(4); //      clearly past the border: moves
  });

  it('isThumbOut uses two thresholds', () => {
    expect(isThumbOut(0.7, false, MELODY)).toBe(false); // below onAt
    expect(isThumbOut(0.8, false, MELODY)).toBe(true);
    expect(isThumbOut(0.6, true, MELODY)).toBe(true); //  above offAt: stays out
    expect(isThumbOut(0.4, true, MELODY)).toBe(false);
  });
});

// -----------------------------------------------------------------------------
//  3. The finger = note mode with a melody thumb
// -----------------------------------------------------------------------------

class Scene {
  layout: Layout = buildLayout(findLayout('chord-zones'), 'C', 'major');
  fingers: readonly FingerName[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];
  thumbJob: NoteModeInput['settings']['thumbJob'] = 'melody';
  mode: NoteMode = createNoteMode('finger');
  private extractor = new FeatureExtractor(SETTINGS.features);
  private timeMs = 0;

  frame(hands: BySide<PlayHand>): VoiceCommand[] {
    this.timeMs += FRAME_MS;
    return this.mode.update({
      features: this.extractor.update(hands, FRAME_MS / 1000, TEST_ASPECT),
      controls: { ...CONTROL_DEFAULTS },
      layout: this.layout,
      timeMs: this.timeMs,
      playingHand: 'right',
      playingSides: ['right'],
      fingers: this.fingers,
      onMove: 'retrigger',
      settings: { ...SETTINGS.notes, thumbJob: this.thumbJob },
    });
  }

  inZone(rank: number, column: number, pose: FakeHandOptions): PlayHand {
    const cell = this.layout.cells[rank][column];
    return handWithPalmAt('right', (cell.x0 + cell.x1) / 2, (cell.y0 + cell.y1) / 2, pose);
  }
}

/** A pose: these fingers up, and the thumb out at this angle. */
function chordWithThumb(up: FingerName[], thumbAngle: number): FakeHandOptions {
  return { ...fingersUp([...up, 'thumb']), thumbAngleDegrees: thumbAngle };
}

function thumbVoice(voices: VoiceCommand[]): VoiceCommand | undefined {
  return voices.find((v) => v.finger === 'thumb');
}

describe('finger = note mode, thumb plays melody', () => {
  it('plays the lowest melody note (C4) with the thumb out and down, the highest (C5) pointing up', () => {
    const low = new Scene();
    expect(thumbVoice(low.frame({ right: low.inZone(0, 0, chordWithThumb([], 120)) }))?.label).toBe('C4');
    const high = new Scene();
    expect(thumbVoice(high.frame({ right: high.inZone(0, 0, chordWithThumb([], 45)) }))?.label).toBe('C5');
  });

  it('keeps the chord on the fingers while the thumb plays the melody', () => {
    const scene = new Scene();
    const voices = scene.frame({ right: scene.inZone(0, 0, chordWithThumb(['index', 'middle', 'ring'], 100)) });
    const chord = voices.filter((v) => v.finger !== 'thumb').map((v) => v.label);
    expect(chord).toEqual(['C3', 'E3', 'G3']);
    expect(thumbVoice(voices)?.source).toBe('thumb');
    expect(voices.find((v) => v.finger === 'index')?.source).toBe('finger');
  });

  it('strikes a new note each time the thumb swings to another note, and holds still notes', () => {
    const scene = new Scene();
    const first = thumbVoice(scene.frame({ right: scene.inZone(0, 0, chordWithThumb(['index'], 115)) }));
    expect(first?.attack).toBe(true);
    const same = thumbVoice(scene.frame({ right: scene.inZone(0, 0, chordWithThumb(['index'], 113)) }));
    expect(same?.attack).toBe(false);
    expect(same?.midi).toBe(first?.midi);
    const next = thumbVoice(scene.frame({ right: scene.inZone(0, 0, chordWithThumb(['index'], 95)) }));
    expect(next?.attack).toBe(true);
    expect(next!.midi).toBeGreaterThan(first!.midi);
  });

  it('does not change the melody note when the palm moves to another chord', () => {
    const scene = new Scene();
    const inC = thumbVoice(scene.frame({ right: scene.inZone(0, 0, chordWithThumb(['index'], 90)) }));
    const inG = thumbVoice(scene.frame({ right: scene.inZone(0, 4, chordWithThumb(['index'], 90)) }));
    expect(inG?.midi).toBe(inC?.midi);
    expect(inG?.attack).toBe(false);
  });

  it('moves up an octave in the top row of chord zones (followRow)', () => {
    const bottom = new Scene();
    const top = new Scene();
    const low = thumbVoice(bottom.frame({ right: bottom.inZone(0, 0, chordWithThumb([], 120)) }));
    const high = thumbVoice(top.frame({ right: top.inZone(1, 0, chordWithThumb([], 120)) }));
    expect(high!.midi - low!.midi).toBe(12);
  });

  it('stops when the thumb is tucked in', () => {
    const scene = new Scene();
    scene.frame({ right: scene.inZone(0, 0, chordWithThumb(['index'], 90)) });
    const voices = scene.frame({ right: scene.inZone(0, 0, fingersUp(['index'])) });
    expect(thumbVoice(voices)).toBeUndefined();
  });

  it('with the Thumb menu on "Bass note" the thumb still plays the bass (as in v0.2)', () => {
    const scene = new Scene();
    scene.thumbJob = 'bass';
    const voices = scene.frame({ right: scene.inZone(0, 0, chordWithThumb(['index'], 45)) });
    expect(thumbVoice(voices)?.label).toBe('C2');
    expect(thumbVoice(voices)?.source).toBe('finger');
  });
});
