// =============================================================================
//  tests/finger-mode.test.ts  -  CHECKS FOR THE FINGER = NOTE MODE
// =============================================================================
//  Scenes of made-up hands, fed through the real features module and the real
//  note mode. The palm is placed in a chord zone; fingers go up and down.
// =============================================================================

import { describe, expect, it } from 'vitest';
import { FeatureExtractor } from '../src/features/features';
import type { Layout } from '../src/music/layout';
import { buildLayout } from '../src/music/layout';
import { createNoteMode } from '../src/music/note-modes';
import type { NoteMode, NoteModeInput } from '../src/music/note-modes/note-mode';
import { findLayout } from '../src/settings/layouts';
import { SETTINGS } from '../src/settings/settings';
import type { BySide, Controls, FingerName, PlayHand, Side, VoiceCommand } from '../src/types';
import { CONTROL_DEFAULTS } from '../src/types';
import type { FakeHandOptions } from './helpers/fake-hand';
import { TEST_ASPECT, fingersUp, fist, handWithPalmAt } from './helpers/fake-hand';

const FRAME_MS = 1000 / 30;

class Scene {
  layout: Layout = buildLayout(findLayout('chord-zones'), 'C', 'major');
  playingSides: Side[] = ['right'];
  fingers: readonly FingerName[] = ['index', 'middle', 'ring', 'pinky'];
  onMove: NoteModeInput['onMove'] = 'retrigger';
  controls: Controls = { ...CONTROL_DEFAULTS };
  mode: NoteMode = createNoteMode('finger');
  private extractor = new FeatureExtractor(SETTINGS.features);
  private timeMs = 0;

  frame(hands: BySide<PlayHand>, advanceMs = FRAME_MS): VoiceCommand[] {
    this.timeMs += advanceMs;
    return this.mode.update({
      features: this.extractor.update(hands, advanceMs / 1000, TEST_ASPECT),
      controls: this.controls,
      layout: this.layout,
      timeMs: this.timeMs,
      playingHand: 'right',
      playingSides: this.playingSides,
      fingers: this.fingers,
      onMove: this.onMove,
      settings: { ...SETTINGS.notes, thumbJob: 'bass' },
    });
  }

  /** A right hand with its palm in the middle of a zone, in the given pose. */
  inZone(rank: number, column: number, pose: FakeHandOptions, side: Side = 'right'): PlayHand {
    const cell = this.layout.cells[rank][column];
    return handWithPalmAt(side, (cell.x0 + cell.x1) / 2, (cell.y0 + cell.y1) / 2, pose);
  }
}

/** "index:C3 middle:E3", sorted by voice. */
function names(voices: VoiceCommand[]): string {
  return [...voices]
    .sort((a, b) => a.voice - b.voice)
    .map((v) => `${v.finger}:${v.label}${v.held ? '(held)' : ''}`)
    .join(' ');
}

describe('finger = note: the palm picks the chord', () => {
  it('plays root, third and fifth of the chord under the palm with index, middle and ring', () => {
    const scene = new Scene();
    scene.frame({ right: scene.inZone(0, 0, fist()) });
    const voices = scene.frame({ right: scene.inZone(0, 0, fingersUp(['index', 'middle', 'ring'])) });
    expect(names(voices)).toBe('index:C3 middle:E3 ring:G3');
    expect(voices.every((v) => v.attack)).toBe(true);
  });

  it('gives the pinky the octave', () => {
    const scene = new Scene();
    const voices = scene.frame({ right: scene.inZone(0, 0, fingersUp(['pinky'])) });
    expect(names(voices)).toBe('pinky:C4');
  });

  it('plays D minor in the second zone and A minor in the sixth', () => {
    const scene = new Scene();
    expect(names(scene.frame({ right: scene.inZone(0, 1, fingersUp(['index', 'middle', 'ring'])) }))).toBe('index:D3 middle:F3 ring:A3');
    const other = new Scene();
    expect(names(other.frame({ right: other.inZone(0, 5, fingersUp(['index', 'middle', 'ring'])) }))).toBe('index:A3 middle:C4 ring:E4');
  });

  it('plays an octave higher with the palm in the top row', () => {
    const scene = new Scene();
    expect(names(scene.frame({ right: scene.inZone(1, 0, fingersUp(['index'])) }))).toBe('index:C4');
  });

  it('does not care where the fingertips are, only which fingers are up', () => {
    // Fingers bunched together or fanned wide: the same chord.
    const narrow = new Scene();
    const wide = new Scene();
    const a = names(narrow.frame({ right: narrow.inZone(0, 3, fingersUp(['index', 'middle', 'ring'], { fan: 0 })) }));
    const b = names(wide.frame({ right: wide.inZone(0, 3, fingersUp(['index', 'middle', 'ring'], { fan: 2 })) }));
    expect(a).toBe('index:F3 middle:A3 ring:C4');
    expect(b).toBe(a);
  });

  it('reports the zone each palm is in, for drawing', () => {
    const scene = new Scene();
    scene.frame({ right: scene.inZone(1, 4, fist()) });
    expect(scene.mode.zones?.()).toEqual({ right: { column: 4, rank: 1 } });
  });
});

describe('finger = note: changing chords', () => {
  it("re-strikes the raised fingers in the new chord with 'retrigger'", () => {
    const scene = new Scene();
    const shape = fingersUp(['index', 'middle', 'ring']);
    scene.frame({ right: scene.inZone(0, 0, shape) });
    const moved = scene.frame({ right: scene.inZone(0, 4, shape) });
    expect(names(moved)).toBe('index:G3 middle:B3 ring:D4');
    expect(moved.every((v) => v.attack)).toBe(true);
  });

  it("slides to the new chord without restarting with 'glide'", () => {
    const scene = new Scene();
    scene.onMove = 'glide';
    const shape = fingersUp(['index', 'middle']);
    scene.frame({ right: scene.inZone(0, 0, shape) });
    const moved = scene.frame({ right: scene.inZone(0, 3, shape) });
    expect(names(moved)).toBe('index:F3 middle:A3');
    expect(moved.some((v) => v.attack)).toBe(false);
  });

  it('keeps the chord when the palm rests just over a zone border (sticky zones)', () => {
    const scene = new Scene();
    const c = scene.layout.cells[0][0];
    const width = c.x1 - c.x0;
    const y = (c.y0 + c.y1) / 2;
    scene.frame({ right: handWithPalmAt('right', (c.x0 + c.x1) / 2, y, fingersUp(['index'])) });
    // 10% of a zone past the border into Dm: still C.
    const nearBorder = scene.frame({ right: handWithPalmAt('right', c.x1 + 0.1 * width, y, fingersUp(['index'])) });
    expect(names(nearBorder)).toBe('index:C3');
  });
});

describe('finger = note: thumb, curling and the pedal', () => {
  it('ignores the thumb unless it is allowed to play', () => {
    const scene = new Scene();
    const voices = scene.frame({ right: scene.inZone(0, 0, fingersUp(['thumb', 'index'])) });
    expect(names(voices)).toBe('index:C3');
  });

  it('lets an allowed thumb play the bass, an octave below the root', () => {
    const scene = new Scene();
    scene.fingers = ['thumb', 'index', 'middle', 'ring', 'pinky'];
    const voices = scene.frame({ right: scene.inZone(0, 0, fingersUp(['thumb', 'index'])) });
    expect(names(voices)).toBe('thumb:C2 index:C3');
  });

  it('stops a note when its finger curls', () => {
    const scene = new Scene();
    scene.frame({ right: scene.inZone(0, 0, fingersUp(['index', 'middle'])) });
    expect(names(scene.frame({ right: scene.inZone(0, 0, fingersUp(['index'])) }))).toBe('index:C3');
  });

  it('keeps notes ringing after the fingers curl while the sustain control is on', () => {
    const scene = new Scene();
    scene.frame({ right: scene.inZone(0, 0, fingersUp(['index', 'middle', 'ring'])) });
    scene.controls = { ...CONTROL_DEFAULTS, sustain: 1 };
    const held = scene.frame({ right: scene.inZone(0, 0, fist()) });
    expect(names(held)).toBe('index:C3(held) middle:E3(held) ring:G3(held)');
    scene.controls = { ...CONTROL_DEFAULTS, sustain: 0 };
    expect(scene.frame({ right: scene.inZone(0, 0, fist()) })).toEqual([]);
  });

  it('applies sharp and flat to the chord tones', () => {
    const scene = new Scene();
    scene.controls = { ...CONTROL_DEFAULTS, sharp: 1 };
    expect(names(scene.frame({ right: scene.inZone(0, 0, fingersUp(['middle'])) }))).toBe('middle:F3');
  });

  it('ignores the control hand', () => {
    const scene = new Scene();
    const voices = scene.frame({ left: scene.inZone(0, 0, fingersUp(['index', 'middle']), 'left') });
    expect(voices).toEqual([]);
  });
});
