// =============================================================================
//  tests/free-mode.test.ts  -  CHECKS FOR THE NOTE LOGIC ("FREE MODE")
// =============================================================================
//  Each test plays a tiny scene: a list of made-up hand poses, one per frame,
//  fed through the real features module and the real note mode. The checks
//  then look at the list of notes that comes out.
// =============================================================================

import { describe, expect, it } from 'vitest';
import { FeatureExtractor } from '../src/features/features';
import { buildLayout } from '../src/music/layout';
import type { Layout } from '../src/music/layout';
import { createNoteMode } from '../src/music/note-modes';
import type { NoteMode, NoteModeInput } from '../src/music/note-modes/note-mode';
import { findLayout } from '../src/settings/layouts';
import { SETTINGS } from '../src/settings/settings';
import { FINGERTIP } from '../src/tracking/hand-model';
import type { BySide, Controls, FingerName, PlayHand, Side, VoiceCommand } from '../src/types';
import { CONTROL_DEFAULTS, FINGER_NAMES } from '../src/types';
import type { FakeHandOptions } from './helpers/fake-hand';
import { TEST_ASPECT, fakeLandmarks, fingersUp, fist, handWithPalmAt, openHand } from './helpers/fake-hand';

const FRAME_MS = 1000 / 30;

/** A small stage for playing scenes: keeps the features module, the note mode and the clock. */
class Scene {
  // Most checks here are about fingertips, so the row follows the FINGERTIP
  // (the v0.1 behaviour). The palm-picks-the-row checks are further down.
  layout: Layout = buildLayout({ ...findLayout('double-rank'), rankBy: 'fingertip' }, 'C', 'major');
  playingHand: Side = 'right';
  playingSides: Side[] = ['right'];
  fingers: readonly FingerName[] = FINGER_NAMES;
  onMove: NoteModeInput['onMove'] = 'retrigger';
  controls: Controls = { ...CONTROL_DEFAULTS };

  private extractor = new FeatureExtractor(SETTINGS.features);
  private mode: NoteMode = createNoteMode('free');
  private timeMs = 0;

  /** Forget all notes, as the app does when the key or the keyboard changes. */
  reset(): void {
    this.mode.reset();
  }

  /** Play one frame with the given hands and return the notes that sound. */
  frame(hands: BySide<PlayHand>, advanceMs = FRAME_MS): VoiceCommand[] {
    this.timeMs += advanceMs;
    const features = this.extractor.update(hands, advanceMs / 1000, TEST_ASPECT);
    return this.mode.update({
      features,
      controls: this.controls,
      layout: this.layout,
      timeMs: this.timeMs,
      playingHand: this.playingHand,
      playingSides: this.playingSides,
      fingers: this.fingers,
      onMove: this.onMove,
      settings: { ...SETTINGS.notes, thumbJob: 'bass' },
    });
  }
}

/**
 * A made-up hand placed so that a chosen fingertip sits on the centre of a
 * chosen keyboard cell.
 */
function handOver(layout: Layout, side: Side, finger: FingerName, rank: number, column: number, pose: FakeHandOptions): PlayHand {
  const cell = layout.cells[rank][column];
  const targetX = (cell.x0 + cell.x1) / 2;
  const targetY = (cell.y0 + cell.y1) / 2;
  // Draw the hand anywhere, see where the fingertip landed, then shift the whole hand.
  const draft = fakeLandmarks({ ...pose, wristX: 0, wristY: 0 });
  const tip = draft[FINGERTIP[finger]];
  return { side, landmarks: draft.map((p) => ({ x: p.x - tip.x + targetX, y: p.y - tip.y + targetY, z: 0 })) };
}

/** Short text for a list of notes, e.g. "index:E4 middle:G4". */
function names(voices: VoiceCommand[]): string {
  return voices.map((v) => `${v.finger}:${v.label}${v.held ? '(held)' : ''}`).join(' ');
}

describe('raising and curling a finger', () => {
  it('starts a note when a finger comes up, at the cell under its tip', () => {
    const scene = new Scene();
    const down = handOver(scene.layout, 'right', 'index', 0, 2, fist());
    const up = handOver(scene.layout, 'right', 'index', 0, 2, fingersUp(['index']));

    expect(scene.frame({ right: down })).toEqual([]);
    const voices = scene.frame({ right: up });
    expect(names(voices)).toBe('index:E3');
    expect(voices[0].attack).toBe(true);
    expect(voices[0].voice).toBe(6); // right hand = voices 5..9, index = the second of them
    expect(voices[0].frequency).toBeCloseTo(164.81, 2);
    expect([voices[0].rank, voices[0].column]).toEqual([0, 2]);
  });

  it('keeps the note going, without restarting it, while the finger stays up', () => {
    const scene = new Scene();
    const up = handOver(scene.layout, 'right', 'index', 0, 2, fingersUp(['index']));
    scene.frame({ right: up });
    for (let i = 0; i < 10; i++) {
      const voices = scene.frame({ right: up });
      expect(names(voices)).toBe('index:E3');
      expect(voices[0].attack).toBe(false);
    }
  });

  it('stops the note when the finger curls', () => {
    const scene = new Scene();
    scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 2, fingersUp(['index'])) });
    expect(scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 2, fist()) })).toEqual([]);
  });

  it('does not stutter when a finger hovers half raised', () => {
    const scene = new Scene();
    const half = (curl: number) => handOver(scene.layout, 'right', 'index', 0, 2, { ...fist(), curl: { index: curl, middle: 1, ring: 1, pinky: 1 } });
    // Find two curls whose extension lies between raiseOff (0.5) and raiseOn (0.7).
    scene.frame({ right: half(1) });
    expect(scene.frame({ right: half(0.52) })).toEqual([]); //  extension about 0.6: not enough to START
    expect(scene.frame({ right: half(0) }).length).toBe(1); //  fully up: starts
    expect(scene.frame({ right: half(0.52) }).length).toBe(1); // back to 0.6: enough to KEEP GOING
    expect(scene.frame({ right: half(1) })).toEqual([]); //     curled: stops
  });

  it('plays louder when the finger opens faster', () => {
    const slowScene = new Scene();
    const fastScene = new Scene();
    const curls = [1, 0.8, 0.6, 0.45, 0.3, 0.15, 0]; // opening over several frames
    let slow: VoiceCommand | undefined;
    for (const curl of curls) {
      const hand = handOver(slowScene.layout, 'right', 'index', 0, 2, { ...fist(), curl: { index: curl, middle: 1, ring: 1, pinky: 1 } });
      const voices = slowScene.frame({ right: hand }, 100); // 10 frames per second: a slow raise
      slow ??= voices.find((v) => v.attack);
    }
    fastScene.frame({ right: handOver(fastScene.layout, 'right', 'index', 0, 2, fist()) });
    const fast = fastScene.frame({ right: handOver(fastScene.layout, 'right', 'index', 0, 2, fingersUp(['index'])) })[0];

    expect(slow).toBeDefined();
    expect(fast.level).toBeGreaterThan(slow!.level);
    expect(fast.level).toBeLessThanOrEqual(1);
    expect(slow!.level).toBeGreaterThan(0);
  });
});

describe('several fingers', () => {
  it('gives every raised finger its own note and its own voice', () => {
    const scene = new Scene();
    // A wide fan, big and low enough that the five tips land on five different cells.
    const hand = handOver(scene.layout, 'right', 'middle', 1, 7, openHand({ size: 0.34, fan: 2.2 }));
    scene.frame({ right: hand });
    const voices = scene.frame({ right: hand });
    expect(voices.length).toBe(5);
    expect(new Set(voices.map((v) => v.voice)).size).toBe(5);
    expect(new Set(voices.map((v) => v.midi)).size).toBe(5);
    expect(voices.map((v) => v.voice).sort()).toEqual([5, 6, 7, 8, 9]);
  });

  it('uses voices 0..4 for the left hand', () => {
    const scene = new Scene();
    scene.playingHand = 'left';
    scene.playingSides = ['left'];
    const voices = scene.frame({ left: handOver(scene.layout, 'left', 'index', 0, 2, fingersUp(['index'])) });
    expect(voices.map((v) => v.voice)).toEqual([1]);
  });

  it('only listens to the fingers a preset allows', () => {
    const scene = new Scene();
    scene.fingers = ['index'];
    const voices = scene.frame({ right: handOver(scene.layout, 'right', 'middle', 1, 7, openHand({ size: 0.34, fan: 2.2 })) });
    expect(voices.map((v) => v.finger)).toEqual(['index']);
  });

  it('ignores the control hand completely', () => {
    const scene = new Scene(); // right hand plays
    const voices = scene.frame({ left: handOver(scene.layout, 'left', 'index', 0, 2, openHand()) });
    expect(voices).toEqual([]);
  });

  it('lets both hands play when the preset says so', () => {
    const scene = new Scene();
    scene.playingSides = ['left', 'right'];
    const voices = scene.frame({
      left: handOver(scene.layout, 'left', 'index', 0, 2, fingersUp(['index'])),
      right: handOver(scene.layout, 'right', 'index', 0, 9, fingersUp(['index'])),
    });
    expect(names(voices)).toBe('index:E3 index:E4');
    expect(voices.map((v) => v.side)).toEqual(['left', 'right']);
  });
});

describe('one note per key', () => {
  /** Index and middle fingers up and held close together, so both tips are over the same cell. */
  function twoFingersOnOneKey(scene: Scene, pose: FakeHandOptions): PlayHand {
    return handOver(scene.layout, 'right', 'index', 0, 5, { size: 0.12, fan: 0, ...pose });
  }

  it('plays a key once when two fingers are over it', () => {
    const scene = new Scene();
    const hand = twoFingersOnOneKey(scene, fingersUp(['index', 'middle'], { size: 0.12, fan: 0 }));
    scene.frame({ right: hand });
    const voices = scene.frame({ right: hand });
    expect(names(voices)).toBe('index:A3');
  });

  it('hands the key to the second finger when the first one leaves', () => {
    const scene = new Scene();
    const both = twoFingersOnOneKey(scene, fingersUp(['index', 'middle'], { size: 0.12, fan: 0 }));
    const middleOnly = twoFingersOnOneKey(scene, fingersUp(['middle'], { size: 0.12, fan: 0 }));
    scene.frame({ right: both });
    scene.frame({ right: both });

    const handover = [scene.frame({ right: middleOnly }), scene.frame({ right: middleOnly })];
    const last = handover[1];
    expect(names(last)).toBe('middle:A3');
    // The middle finger's note began with a fresh attack on one of those two frames.
    expect(handover.flat().filter((v) => v.finger === 'middle' && v.attack).length).toBe(1);
  });

  it('never sounds the same pitch twice, even from two different cells', () => {
    const scene = new Scene();
    scene.playingSides = ['left', 'right'];
    // G3 exists twice in the double rank layout: bottom rank column 4, top rank column 0.
    expect(scene.layout.cells[0][4].label).toBe('G3');
    expect(scene.layout.cells[1][0].label).toBe('G3');
    const voices = scene.frame({
      left: handOver(scene.layout, 'left', 'index', 1, 0, fingersUp(['index'])),
      right: handOver(scene.layout, 'right', 'index', 0, 4, fingersUp(['index'])),
    });
    expect(voices.length).toBe(1);
  });
});

describe('moving between cells', () => {
  it("restarts the note in the new cell with 'retrigger'", () => {
    const scene = new Scene();
    scene.onMove = 'retrigger';
    scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 2, fingersUp(['index'])) });
    const moved = scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 3, fingersUp(['index'])) });
    expect(names(moved)).toBe('index:F3');
    expect(moved[0].attack).toBe(true);
  });

  it("slides to the new pitch without restarting with 'glide'", () => {
    const scene = new Scene();
    scene.onMove = 'glide';
    scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 2, fingersUp(['index'])) });
    const moved = scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 3, fingersUp(['index'])) });
    expect(names(moved)).toBe('index:F3');
    expect(moved[0].attack).toBe(false);
  });

  it('moves between the two ranks: straight up is a fifth higher', () => {
    const scene = new Scene();
    const low = scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 2, fingersUp(['index'])) });
    const high = scene.frame({ right: handOver(scene.layout, 'right', 'index', 1, 2, fingersUp(['index'])) });
    expect(names(low)).toBe('index:E3');
    expect(names(high)).toBe('index:B3');
    expect(high[0].midi - low[0].midi).toBe(7);
  });
});

describe('sharp and flat', () => {
  it('raises or lowers the played note by a half step', () => {
    const scene = new Scene();
    const up = handOver(scene.layout, 'right', 'index', 0, 3, fingersUp(['index'])); // F3
    expect(names(scene.frame({ right: up }))).toBe('index:F3');

    scene.controls = { ...CONTROL_DEFAULTS, sharp: 1 };
    const sharp = scene.frame({ right: up });
    expect(names(sharp)).toBe('index:F#3');
    expect(sharp[0].attack).toBe(false); // the sounding note bends, it does not restart

    scene.controls = { ...CONTROL_DEFAULTS, flat: 1 };
    expect(names(scene.frame({ right: up }))).toBe('index:E3');

    scene.controls = { ...CONTROL_DEFAULTS, sharp: 1, flat: 1 };
    expect(names(scene.frame({ right: up }))).toBe('index:F3'); // both at once cancel out
  });
});

describe('sustain pedal', () => {
  const pedalDown: Controls = { ...CONTROL_DEFAULTS, sustain: 1 };

  it('keeps a note ringing after its finger comes down', () => {
    const scene = new Scene();
    scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 2, fingersUp(['index'])) });
    scene.controls = pedalDown;
    const held = scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 2, fist()) });
    expect(names(held)).toBe('index:E3(held)');
    expect(held[0].attack).toBe(false);
  });

  it('lets the held note go when the pedal comes up', () => {
    const scene = new Scene();
    const down = handOver(scene.layout, 'right', 'index', 0, 2, fist());
    scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 2, fingersUp(['index'])) });
    scene.controls = pedalDown;
    scene.frame({ right: down });
    scene.controls = { ...CONTROL_DEFAULTS };
    expect(scene.frame({ right: down })).toEqual([]);
  });

  it('keeps held notes even when the playing hand leaves the picture', () => {
    const scene = new Scene();
    scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 2, fingersUp(['index'])) });
    scene.controls = pedalDown;
    for (let i = 0; i < 30; i++) scene.frame({}); // one second with no hand
    expect(names(scene.frame({}))).toBe('index:E3(held)');
  });

  it('replaces a held note when the same finger plays again', () => {
    const scene = new Scene();
    scene.controls = pedalDown;
    scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 2, fingersUp(['index'])) });
    scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 2, fist()) });
    const again = scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 6, fingersUp(['index'])) });
    expect(names(again)).toBe('index:B3');
    expect(again[0].attack).toBe(true);
    expect(again[0].held).toBe(false);
  });

  it('builds up a chord from several fingers under the pedal', () => {
    const scene = new Scene();
    scene.controls = pedalDown;
    scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 0, fingersUp(['index'])) }); // C3
    scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 0, fist()) });
    scene.frame({ right: handOver(scene.layout, 'right', 'middle', 0, 2, fingersUp(['middle'])) }); // E3
    scene.frame({ right: handOver(scene.layout, 'right', 'middle', 0, 2, fist()) });
    const chord = scene.frame({ right: handOver(scene.layout, 'right', 'ring', 0, 4, fingersUp(['ring'])) }); // G3
    expect(names(chord)).toBe('index:C3(held) middle:E3(held) ring:G3');
  });
});

describe('tracking dropouts', () => {
  it('carries notes through a dropout shorter than the grace period', () => {
    const scene = new Scene();
    const up = handOver(scene.layout, 'right', 'index', 0, 2, fingersUp(['index']));
    scene.frame({ right: up });
    // The hand vanishes for three frames (100 ms), less than the 150 ms grace period.
    for (let i = 0; i < 3; i++) {
      const voices = scene.frame({});
      expect(names(voices)).toBe('index:E3');
      expect(voices[0].attack).toBe(false);
    }
    const back = scene.frame({ right: up });
    expect(names(back)).toBe('index:E3');
    expect(back[0].attack).toBe(false); // no stutter when the hand comes back
  });

  it('stops notes when the hand stays away longer than that', () => {
    const scene = new Scene();
    scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 2, fingersUp(['index'])) });
    let voices: VoiceCommand[] = [];
    for (let i = 0; i < 8; i++) voices = scene.frame({});
    expect(voices).toEqual([]);
  });
});

describe('housekeeping', () => {
  it('reset() forgets every note, including ones the pedal was holding', () => {
    const scene = new Scene();
    const up = handOver(scene.layout, 'right', 'index', 0, 2, fingersUp(['index']));
    scene.controls = { ...CONTROL_DEFAULTS, sustain: 1 };
    scene.frame({ right: up });
    scene.frame({ right: handOver(scene.layout, 'right', 'index', 0, 2, fist()) });
    expect(names(scene.frame({}))).toBe('index:E3(held)');

    scene.reset();
    expect(scene.frame({})).toEqual([]);

    // A finger that is still up afterwards simply strikes its note again.
    const again = scene.frame({ right: up });
    expect(names(again)).toBe('index:E3');
    expect(again[0].attack).toBe(true);
  });

  it('says that it is the free mode and that it is ready', () => {
    const mode = createNoteMode('free');
    expect(mode.id).toBe('free');
    expect(mode.ready).toBe(true);
  });

  it('the placeholder modes exist, say they are not ready and play nothing', () => {
    for (const id of ['shape', 'interval'] as const) {
      const mode = createNoteMode(id);
      expect(mode.id).toBe(id);
      expect(mode.ready).toBe(false);
      const scene = new Scene();
      const features = new FeatureExtractor(SETTINGS.features).update(
        { right: handOver(scene.layout, 'right', 'index', 0, 2, openHand()) },
        0,
        TEST_ASPECT,
      );
      const voices = mode.update({
        features,
        controls: { ...CONTROL_DEFAULTS },
        layout: scene.layout,
        timeMs: 0,
        playingHand: 'right',
        playingSides: ['right'],
        fingers: FINGER_NAMES,
        onMove: 'retrigger',
        settings: { ...SETTINGS.notes, thumbJob: 'bass' },
      });
      expect(voices).toEqual([]);
    }
  });
});

describe('the palm picks the row (new in v0.2)', () => {
  /** A scene whose double rank keyboard takes the row from the palm, as the app does by default. */
  function palmScene(): Scene {
    const scene = new Scene();
    scene.layout = buildLayout(findLayout('double-rank'), 'C', 'major');
    expect(scene.layout.settings.rankBy).toBe('palm');
    return scene;
  }

  it('plays in the bottom row with the palm low, even if the fingertip reaches into the top row', () => {
    const scene = palmScene();
    const c = scene.layout.cells[0][2];
    const lineBetweenRows = c.y0;
    // Palm just below the line between rows; the raised index fingertip is far above it.
    const hand = handWithPalmAt('right', (c.x0 + c.x1) / 2, lineBetweenRows + 0.05, fingersUp(['index']));
    const tipY = hand.landmarks[FINGERTIP.index].y;
    expect(tipY).toBeLessThan(lineBetweenRows); // the fingertip IS over the top row
    const voices = scene.frame({ right: hand });
    expect(voices.length).toBe(1);
    expect(voices[0].rank).toBe(0); // ...but the palm decides: bottom row
  });

  it('plays every finger of the hand in the same row', () => {
    const scene = palmScene();
    const c = scene.layout.cells[1][4];
    const voices = scene.frame({ right: handWithPalmAt('right', (c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, fingersUp(['index', 'middle', 'ring', 'pinky'])) });
    expect(voices.length).toBeGreaterThan(1);
    expect(new Set(voices.map((v) => v.rank))).toEqual(new Set([1]));
  });
});

describe('the thumb (new in v0.2)', () => {
  it('needs to stick out further than the other fingers before it plays', () => {
    expect(SETTINGS.notes.thumbRaiseOn).toBeGreaterThan(SETTINGS.notes.raiseOn);
    expect(SETTINGS.notes.thumbRaiseOff).toBeLessThan(SETTINGS.notes.thumbRaiseOn);
  });

  it('does not play when it is not in the list of playing fingers', () => {
    const scene = new Scene();
    scene.fingers = ['index', 'middle', 'ring', 'pinky'];
    const voices = scene.frame({ right: handOver(scene.layout, 'right', 'thumb', 0, 2, fingersUp(['thumb'])) });
    expect(voices).toEqual([]);
  });
});
