// =============================================================================
//  tests/theremin.test.ts  -  CHECKS FOR THE THEREMIN HAND (v0.3)
// =============================================================================
//  The maths (pitch, pull toward the scale, loudness, vibrato) and the
//  theremin itself, fed with made-up hands through the real features module.
// =============================================================================

import { describe, expect, it } from 'vitest';
import { FeatureExtractor } from '../src/features/features';
import type { ThereminSettings } from '../src/music/theremin';
import {
  Theremin,
  brightnessForSpread,
  colourForThumb,
  harmonyOffset,
  heightForPitch,
  loudnessForSize,
  nearestScaleNote,
  pitchForHeight,
  pullToScale,
  vibratoForShake,
  wahForRoll,
} from '../src/music/theremin';
import { isInScale } from '../src/music/theory';
import { findMapping } from '../src/settings/mappings';
import { SETTINGS } from '../src/settings/settings';
import { thereminSound } from '../src/settings/sounds/theremin';
import type { HandFeatures, PlayHand, VoiceCommand } from '../src/types';
import { MELODY_VOICE, MELODY_VOICE_COUNT, SECOND_MELODY_VOICE } from '../src/types';
import type { FakeHandOptions } from './helpers/fake-hand';
import { TEST_ASPECT, fakeRawHand, fingersUp, fist, handWithPalmAt, openHand, pinching } from './helpers/fake-hand';
import { palmSide, thumbCurve } from '../src/measure/hand-angles';

const FRAME_MS = 1000 / 30;
const S: ThereminSettings = SETTINGS.theremin;

// -----------------------------------------------------------------------------
//  The maths
// -----------------------------------------------------------------------------

describe('pullToScale', () => {
  it('changes nothing with pull 0', () => {
    expect(pullToScale(61.3, 'C', 'major', 0)).toBe(61.3);
  });

  it('leaves scale notes exactly where they are', () => {
    for (const midi of [60, 62, 64, 65, 67]) expect(pullToScale(midi, 'C', 'major', 1)).toBeCloseTo(midi, 9);
  });

  it('pulls a pitch near a scale note closer to it', () => {
    const near = 60.3; // a little above C4
    expect(pullToScale(near, 'C', 'major', 0.5)).toBeLessThan(near);
    expect(pullToScale(near, 'C', 'major', 1)).toBeLessThan(pullToScale(near, 'C', 'major', 0.5));
    expect(pullToScale(near, 'C', 'major', 1)).toBeGreaterThan(60);
  });

  it('never jumps: a slow slide in gives a slow slide out, always upward', () => {
    let previous = pullToScale(55, 'C', 'major', 1);
    for (let midi = 55.01; midi <= 80; midi += 0.01) {
      const now = pullToScale(midi, 'C', 'major', 1);
      expect(now).toBeGreaterThanOrEqual(previous - 1e-9); // never goes backwards
      expect(now - previous).toBeLessThan(0.05); //          never jumps
      previous = now;
    }
  });

  it('works in other keys and scales (A minor pentatonic: A C D E G)', () => {
    expect(pullToScale(69, 'A', 'minor pentatonic', 1)).toBeCloseTo(69, 9); // A4 stays
    expect(pullToScale(70.2, 'A', 'minor pentatonic', 1)).toBeLessThan(70.2); // just above A4: pulled down toward it
    expect(pullToScale(70.2, 'A', 'minor pentatonic', 1)).toBeGreaterThan(69);
  });
});

describe('pitch, height, loudness and vibrato', () => {
  it('maps the bottom of the band to the lowest note and the top to two octaves up', () => {
    expect(pitchForHeight(S.bottomY, 'C', S)).toBe(60);
    expect(pitchForHeight(S.topY, 'C', S)).toBe(84);
    expect(pitchForHeight((S.bottomY + S.topY) / 2, 'C', S)).toBeCloseTo(72, 9);
    expect(pitchForHeight(1, 'C', S)).toBe(60); // below the band: held at the lowest note
  });

  it('starts from the key note nearest C4 in other keys', () => {
    expect(pitchForHeight(S.bottomY, 'G', S)).toBe(55); // G3
  });

  it('heightForPitch is the reverse of pitchForHeight', () => {
    for (const y of [0.2, 0.4, 0.66]) expect(pitchForHeight(heightForPitch(pitchForHeight(y, 'D', S), 'D', S), 'D', S)).toBeCloseTo(pitchForHeight(y, 'D', S), 9);
  });

  it('is louder with the hand nearer the camera (bigger)', () => {
    expect(loudnessForSize(S.farSize, S)).toBeCloseTo(S.quietest, 9);
    expect(loudnessForSize(S.nearSize, S)).toBe(1);
    expect(loudnessForSize(0.2, S)).toBeGreaterThan(loudnessForSize(0.15, S));
  });

  it('gives the base vibrato when still and full vibrato when shaking hard', () => {
    expect(vibratoForShake(0, S)).toBeCloseTo(S.vibratoBase, 9);
    expect(vibratoForShake(S.shakeFull, S)).toBe(1);
    expect(vibratoForShake((S.shakeFrom + S.shakeFull) / 2, S)).toBeGreaterThan(S.vibratoBase);
  });
});

// -----------------------------------------------------------------------------
//  The theremin with made-up hands
// -----------------------------------------------------------------------------

class Scene {
  theremin = new Theremin();
  private extractor = new FeatureExtractor(SETTINGS.features);
  timeMs = 0;

  /** One frame with the left hand in the given place and pose (or no hand): all the theremin's notes. */
  notes(hand: PlayHand | undefined, settings: ThereminSettings = S): VoiceCommand[] {
    this.timeMs += FRAME_MS;
    const features = this.extractor.update(hand ? { left: hand } : {}, FRAME_MS / 1000, TEST_ASPECT);
    return this.theremin.update({ hand: features.left as HandFeatures | undefined, side: 'left', key: 'C', scale: 'major', timeMs: this.timeMs, settings });
  }

  /** The same, but only the theremin note itself (null = silence). */
  frame(hand: PlayHand | undefined, settings: ThereminSettings = S): VoiceCommand | null {
    return this.notes(hand, settings).find((note) => note.voice === MELODY_VOICE) ?? null;
  }
}

function leftAt(y: number, pose: FakeHandOptions = openHand(), x = 0.25): PlayHand {
  return handWithPalmAt('left', x, y, pose);
}

describe('the theremin hand', () => {
  it('sings with an open hand, on the melody voice, with its own glide', () => {
    const scene = new Scene();
    const note = scene.frame(leftAt(0.5));
    expect(note).not.toBeNull();
    expect(note!.voice).toBe(MELODY_VOICE);
    expect(note!.attack).toBe(true);
    expect(note!.source).toBe('theremin');
    expect(note!.glideSeconds).toBe(S.glideSeconds);
  });

  it('is silent with a closed hand, and starts again when it opens', () => {
    const scene = new Scene();
    expect(scene.frame(leftAt(0.5, fist()))).toBeNull();
    const opened = scene.frame(leftAt(0.5));
    expect(opened?.attack).toBe(true);
    expect(scene.frame(leftAt(0.5))?.attack).toBe(false); // still open: the same note carries on
    expect(scene.frame(leftAt(0.5, fist()))).toBeNull();
  });

  it('slides the pitch up smoothly as the hand rises, without new attacks', () => {
    const scene = new Scene();
    let previous = scene.frame(leftAt(0.8))!.midi;
    for (let y = 0.79; y >= 0.2; y -= 0.01) {
      const note = scene.frame(leftAt(y))!;
      expect(note.attack).toBe(false);
      expect(note.midi).toBeGreaterThanOrEqual(previous - 1e-9);
      expect(note.midi - previous).toBeLessThan(1); // small steps, no jumps
      previous = note.midi;
    }
    expect(previous).toBeGreaterThan(80);
  });

  it('lands exactly on a scale note when the hand sits on its line', () => {
    const scene = new Scene();
    const note = scene.frame(leftAt(heightForPitch(67, 'C', S)))!; // G4
    expect(note.midi).toBeCloseTo(67, 2);
    expect(isInScale(Math.round(note.midi), 'C', 'major')).toBe(true);
    expect(note.label).toBe('G4');
  });

  it('is louder when the hand is nearer the camera', () => {
    const far = new Scene().frame(leftAt(0.5, openHand({ size: 0.14 })))!;
    const near = new Scene().frame(leftAt(0.5, openHand({ size: 0.26 })))!;
    expect(near.loudness!).toBeGreaterThan(far.loudness!);
  });

  it('adds vibrato when the hand shakes sideways, and lets it fade when the hand is still', () => {
    const scene = new Scene();
    const still = scene.frame(leftAt(0.5))!;
    expect(still.vibrato).toBeCloseTo(S.vibratoBase, 2);
    let shaking: VoiceCommand | null = null;
    // Shake 6 times a second, 5% of the screen width either way, for half a second.
    for (let i = 0; i < 15; i++) {
      const x = 0.25 + 0.05 * Math.sin((2 * Math.PI * 6 * scene.timeMs) / 1000);
      shaking = scene.frame(leftAt(0.5, openHand(), x));
    }
    expect(shaking!.vibrato!).toBeGreaterThan(0.5);
    let calm: VoiceCommand | null = null;
    for (let i = 0; i < 30; i++) calm = scene.frame(leftAt(0.5, openHand(), 0.25));
    expect(calm!.vibrato!).toBeLessThan(0.25);
  });

  it('rides over short tracking dropouts, and stops when the hand is really gone', () => {
    const scene = new Scene();
    const singing = scene.frame(leftAt(0.5))!;
    const during = scene.frame(undefined); // one lost frame
    expect(during?.midi).toBe(singing.midi);
    for (let i = 0; i < 10; i++) scene.frame(undefined);
    expect(scene.frame(undefined)).toBeNull();
  });

  it('gives the overlay note lines for every scale note in its range', () => {
    const scene = new Scene();
    scene.frame(leftAt(0.5));
    const view = scene.theremin.view()!;
    expect(view.side).toBe('left');
    expect(view.lines.length).toBe(15); // C4 to C6 in C major: two octaves of 7 notes, plus the top C
    expect(view.lines.filter((line) => line.isTonic).length).toBe(3);
    expect(view.hand?.sounding).toBe(true);
  });

  it('reset() silences it', () => {
    const scene = new Scene();
    scene.frame(leftAt(0.5));
    scene.theremin.reset();
    expect(scene.frame(leftAt(0.5))?.attack).toBe(true);
  });
});

// -----------------------------------------------------------------------------
//  The preset and the sound
// -----------------------------------------------------------------------------

describe('the "Theremin + chords" preset and the theremin sound', () => {
  it('gives the other hand to the theremin and no gestures to the mapper', () => {
    const preset = findMapping('theremin-chords');
    expect(preset.controlHand).toBe('theremin');
    expect(preset.noteMode).toBe('finger');
    expect(preset.routes).toEqual([]);
    expect(preset.switches).toEqual([]);
  });

  it('has a sound that holds while the hand is open', () => {
    expect(thereminSound.envelope.sustain).toBe(1);
    expect(thereminSound.vibrato.maxCents).toBeGreaterThan(0);
  });

  it('has settings in a sensible order', () => {
    expect(S.openAt).toBeGreaterThan(S.closeAt);
    expect(S.nearSize).toBeGreaterThan(S.farSize);
    expect(S.bottomY).toBeGreaterThan(S.topY);
    expect(S.shakeFull).toBeGreaterThan(S.shakeFrom);
    expect(S.pull).toBeGreaterThanOrEqual(0);
    expect(S.pull).toBeLessThanOrEqual(1);
  });
});

// -----------------------------------------------------------------------------
//  v0.5: harmony, brightness and wah
// -----------------------------------------------------------------------------

describe('harmony maths', () => {
  it('finds the nearest scale note', () => {
    expect(nearestScaleNote(60.9, 'C', 'major')).toBe(60); // C4 and D4 are 2 apart: 60.9 is nearer C
    expect(nearestScaleNote(61.6, 'C', 'major')).toBe(62);
    expect(nearestScaleNote(64.4, 'C', 'major')).toBe(64);
  });

  it('counts harmonies in scale steps, so they stay in the key', () => {
    expect(harmonyOffset(60, 'C', 'major', 'third')).toBe(4); //  C -> E
    expect(harmonyOffset(62, 'C', 'major', 'third')).toBe(3); //  D -> F
    expect(harmonyOffset(71, 'C', 'major', 'fifth')).toBe(6); //  B -> F
    expect(harmonyOffset(67, 'C', 'major', 'fifth')).toBe(7); //  G -> D
    expect(harmonyOffset(64, 'C', 'major', 'third-below')).toBe(-4); // E -> C
    expect(harmonyOffset(62.3, 'C', 'major', 'octave-below')).toBe(-12);
    expect(harmonyOffset(62.3, 'C', 'major', 'sixth')).toBe(9); // D -> B
    expect(harmonyOffset(69, 'A', 'minor pentatonic', 'third')).toBe(5); // A -> D (two steps of A C D E G)
  });

  it('maps spread to brightness and roll to wah, with a dead zone', () => {
    expect(brightnessForSpread(S.spreadDark, S)).toBe(0);
    expect(brightnessForSpread(S.spreadBright, S)).toBe(1);
    expect(wahForRoll(0, S)).toBe(0);
    expect(wahForRoll(S.rollDeadZone * 0.9, S)).toBe(0);
    expect(wahForRoll(S.rollFull, S)).toBe(1);
    expect(wahForRoll(-S.rollFull, S)).toBe(-1);
  });
});

describe('the theremin hand, v0.5', () => {
  it('adds a third above while thumb and index pinch, on its own voice, sliding along', () => {
    const scene = new Scene();
    scene.notes(leftAt(heightForPitch(60, 'C', S))); // C4, open hand
    const notes = scene.notes(leftAt(heightForPitch(60, 'C', S), pinching('index')));
    expect(notes.length).toBe(2);
    const harmony = notes.find((n) => n.voice === MELODY_VOICE + 1)!;
    expect(harmony.label).toBe('E4');
    expect(harmony.attack).toBe(true);
    expect(harmony.loudness!).toBeCloseTo(notes[0].loudness! * S.harmonyLevel, 9);
    expect(harmony.glideSeconds).toBe(S.glideSeconds);
    // Still pinching, hand moves up a little: the harmony slides, no new strike.
    const next = scene.notes(leftAt(heightForPitch(60.5, 'C', S), pinching('index')));
    expect(next.find((n) => n.voice === MELODY_VOICE + 1)!.attack).toBe(false);
  });

  it('keeps singing while pinching (the hand counts as open)', () => {
    const scene = new Scene();
    scene.notes(leftAt(0.5));
    for (const finger of ['index', 'middle', 'ring'] as const) {
      expect(scene.frame(leftAt(0.5, pinching(finger))), finger).not.toBeNull();
    }
  });

  it('plays a fifth with the middle finger and an octave below with the ring finger', () => {
    const y = heightForPitch(67, 'C', S); // G4
    const middle = new Scene();
    middle.notes(leftAt(y));
    expect(middle.notes(leftAt(y, pinching('middle'))).find((n) => n.voice === MELODY_VOICE + 2)?.label).toBe('D5');
    const ring = new Scene();
    ring.notes(leftAt(y));
    expect(ring.notes(leftAt(y, pinching('ring'))).find((n) => n.voice === MELODY_VOICE + 3)?.label).toBe('G3');
  });

  it('drops the harmony when the pinch opens, and adds none for a pinch set to off', () => {
    const scene = new Scene();
    scene.notes(leftAt(0.5));
    scene.notes(leftAt(0.5, pinching('index')));
    expect(scene.notes(leftAt(0.5)).length).toBe(1);
    const off = new Scene();
    const settings = { ...S, harmony: { ...S.harmony, index: 'off' as const } };
    off.notes(leftAt(0.5), settings);
    expect(off.notes(leftAt(0.5, pinching('index')), settings).length).toBe(1);
  });

  it('is brighter with the fingers fanned and wahs when the hand rolls', () => {
    const together = new Scene().frame(leftAt(0.5, openHand({ fan: 0 })))!;
    const fanned = new Scene().frame(leftAt(0.5, openHand({ fan: 2.5 })))!;
    expect(fanned.tone!.brightness).toBeGreaterThan(together.tone!.brightness);
    expect(new Scene().frame(leftAt(0.5))!.tone!.wah).toBe(0);
    expect(new Scene().frame(leftAt(0.5, openHand({ tiltDegrees: 40 })))!.tone!.wah).toBeGreaterThan(0.5);
    expect(new Scene().frame(leftAt(0.5, openHand({ tiltDegrees: -40 })))!.tone!.wah).toBeLessThan(-0.5);
  });

  it('holds the brightness still while a pinch is on (a pinch changes the spread by itself)', () => {
    const scene = new Scene();
    const before = scene.frame(leftAt(0.5))!.tone!.brightness;
    const during = scene.frame(leftAt(0.5, pinching('ring')))!.tone!.brightness;
    expect(during).toBe(before);
  });

  it('shows the harmony and tone to the overlay', () => {
    const scene = new Scene();
    scene.notes(leftAt(heightForPitch(60, 'C', S)));
    scene.notes(leftAt(heightForPitch(60, 'C', S), pinching('index')));
    const hand = scene.theremin.view()!.hand!;
    expect(hand.harmony).toEqual(['E4']);
    expect(hand.brightness).toBeGreaterThanOrEqual(0);
  });
});

// -----------------------------------------------------------------------------
//  v0.7: the second theremin and what the drone button reads
// -----------------------------------------------------------------------------

describe('the theremin, v0.7', () => {
  it('can sing on other voices (the second theremin of Dual theremin), harmony included', () => {
    const scene = new Scene();
    scene.theremin = new Theremin(SECOND_MELODY_VOICE);
    scene.notes(leftAt(0.5));
    const notes = scene.notes(leftAt(0.5, pinching('index')));
    expect(notes[0].voice).toBe(SECOND_MELODY_VOICE);
    expect(notes.every((n) => n.voice >= SECOND_MELODY_VOICE && n.voice < SECOND_MELODY_VOICE + MELODY_VOICE_COUNT)).toBe(true);
    expect(notes.some((n) => n.voice === SECOND_MELODY_VOICE + 1)).toBe(true); // the third above
  });

  it('remembers the pitch it sang, also after the hand closes, until reset', () => {
    const scene = new Scene();
    expect(scene.theremin.sungPitch).toBeNull();
    const note = scene.frame(leftAt(heightForPitch(67, 'C', S)))!;
    expect(scene.theremin.isSounding).toBe(true);
    expect(scene.theremin.sungPitch).toBeCloseTo(note.midi, 9);
    scene.frame(leftAt(0.3, fist()));
    expect(scene.theremin.isSounding).toBe(false);
    expect(scene.theremin.sungPitch).toBeCloseTo(note.midi, 9); // a closed hand does not change it
    scene.theremin.reset();
    expect(scene.theremin.sungPitch).toBeNull();
  });

  it('gives each hand of Dual theremin its own range: left lower than right', () => {
    const dual = findMapping('dual-theremin');
    expect(dual.controlHand).toBe('theremin');
    expect(dual.playHand).toBe('theremin');
    const left = pitchForHeight(S.bottomY, 'C', { ...S, lowestNote: SETTINGS.dualTheremin.lowestNote.left });
    const right = pitchForHeight(S.bottomY, 'C', { ...S, lowestNote: SETTINGS.dualTheremin.lowestNote.right });
    expect(left).toBeLessThan(right);
  });
});

// -----------------------------------------------------------------------------
//  v0.8: every finger sings, and the thumb's curve colours the tone
// -----------------------------------------------------------------------------

describe('the theremin, v0.8', () => {
  /** A scene in the every-finger style. */
  const fingerNotes = (scene: Scene, hand: PlayHand) => scene.notes(hand, { ...S, style: 'every-finger' });

  it('every-finger style: each raised finger sings its own note on its own voice', () => {
    const scene = new Scene();
    const notes = fingerNotes(scene, leftAt(0.6, fingersUp(['index', 'middle', 'ring'])));
    expect(notes).toHaveLength(3);
    expect(notes.map((n) => n.voice)).toEqual([MELODY_VOICE, MELODY_VOICE + 1, MELODY_VOICE + 2]);
    expect(notes.every((n) => n.attack)).toBe(true);
    // The middle fingertip is the highest on screen, so it sings the highest note.
    const [index, middle] = notes;
    expect(middle.midi).toBeGreaterThan(index.midi);
    expect(scene.theremin.sungPitches).toHaveLength(3);
  });

  it('every-finger style: curling one finger drops only its note; a fist is silent', () => {
    const scene = new Scene();
    fingerNotes(scene, leftAt(0.6, fingersUp(['index', 'middle', 'ring'])));
    fingerNotes(scene, leftAt(0.6, fingersUp(['index', 'middle', 'ring'])));
    const two = fingerNotes(scene, leftAt(0.6, fingersUp(['index', 'middle'])));
    expect(two.map((n) => n.voice)).toEqual([MELODY_VOICE, MELODY_VOICE + 1]);
    expect(two.every((n) => !n.attack)).toBe(true); // the others carry on
    expect(fingerNotes(scene, leftAt(0.6, fist()))).toEqual([]);
  });

  it('every-finger style: pinches add no harmony', () => {
    const scene = new Scene();
    fingerNotes(scene, leftAt(0.6));
    const notes = fingerNotes(scene, leftAt(0.6, pinching('index')));
    expect(notes.some((n) => n.voice === MELODY_VOICE + MELODY_VOICE_COUNT)).toBe(false);
    expect(notes.length).toBeLessThanOrEqual(4);
  });

  it('maps the thumb curve to a colour: curled = round (0), bent back = buzzy (1)', () => {
    expect(colourForThumb(S.thumbCurledDeg, S)).toBe(0);
    expect(colourForThumb(S.thumbBentBackDeg, S)).toBe(1);
    expect(colourForThumb(0, S)).toBeGreaterThan(0);
    expect(colourForThumb(0, S)).toBeLessThan(1);
  });

  it('measures a thumb curled in as positive and bent back as negative', () => {
    const world = fakeRawHand('right', openHand()).worldLandmarks;
    const palmar = palmSide(world, 'right');
    const ip = world[3];
    const proximal = { x: ip.x - world[2].x, y: ip.y - world[2].y, z: ip.z - world[2].z };
    const len = Math.hypot(proximal.x, proximal.y, proximal.z);
    const along = { x: proximal.x / len, y: proximal.y / len, z: proximal.z / len };
    const bend = (degrees: number) => {
      const a = (degrees * Math.PI) / 180;
      const tip = {
        x: ip.x + (along.x * Math.cos(a) + palmar.x * Math.sin(a)) * len,
        y: ip.y + (along.y * Math.cos(a) + palmar.y * Math.sin(a)) * len,
        z: ip.z + (along.z * Math.cos(a) + palmar.z * Math.sin(a)) * len,
      };
      const bent = world.map((p) => ({ ...p }));
      bent[4] = tip;
      return thumbCurve(bent, 'right');
    };
    expect(bend(30)).toBeCloseTo(30, 0);
    expect(bend(-25)).toBeCloseTo(-25, 0);
    expect(Math.abs(bend(0))).toBeLessThan(1);
  });

  it('turns the thumb curve into the tone colour of its notes', () => {
    const scene = new Scene();
    const world = fakeRawHand('left', openHand()).worldLandmarks;
    scene.timeMs += FRAME_MS;
    const notes = scene.theremin.update({ hand: new FeatureExtractor(SETTINGS.features).update({ left: leftAt(0.5) }, FRAME_MS / 1000, TEST_ASPECT).left, world, side: 'left', key: 'C', scale: 'major', timeMs: scene.timeMs, settings: S });
    expect(notes[0].tone?.colour).toBeGreaterThanOrEqual(0);
    expect(notes[0].tone?.colour).toBeLessThanOrEqual(1);
    expect(scene.theremin.view()?.hand?.thumbCurve).not.toBeNull();
  });

  it('holds the tone colour still while a pinch adds a harmony note (v0.9.2)', () => {
    const scene = new Scene();
    const straight = fakeRawHand('left', openHand()).worldLandmarks;
    // The same thumb with its last bone folded back on itself: a very different curve.
    const bent = straight.map((p) => ({ ...p }));
    bent[4] = { x: straight[3].x - (straight[4].x - straight[3].x), y: straight[3].y, z: straight[3].z + 0.02 };
    const colourWith = (hand: ReturnType<typeof leftAt>, world: typeof straight) => {
      let notes: VoiceCommand[] = [];
      for (let i = 0; i < 30; i++) {
        scene.timeMs += FRAME_MS;
        const features = new FeatureExtractor(SETTINGS.features).update({ left: hand }, FRAME_MS / 1000, TEST_ASPECT).left;
        notes = scene.theremin.update({ hand: features, world, side: 'left', key: 'C', scale: 'major', timeMs: scene.timeMs, settings: S });
      }
      return { colour: notes[0].tone!.colour!, notes: notes.length };
    };
    const before = colourWith(leftAt(0.5), straight);
    const pinched = colourWith(leftAt(0.5, pinching('middle')), bent);
    expect(before.notes).toBe(1);
    expect(pinched.notes).toBe(2);
    expect(pinched.colour).toBe(before.colour);
    // Letting go lets the thumb colour the tone again.
    expect(colourWith(leftAt(0.5), bent).colour).not.toBeCloseTo(before.colour, 2);
  });
});
