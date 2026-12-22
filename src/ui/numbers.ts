// =============================================================================
//  ui/numbers.ts  -  THE "SHOW NUMBERS" READOUT
// =============================================================================
//  WHAT THIS FILE DOES
//    Turns the gesture vocabulary of one frame into a small text table, so you
//    can watch the numbers move while you move your hands. This is the main
//    tool for tuning thresholds in settings/settings.ts: hold a pose, read the
//    value, set the threshold.
//
//    Example of what it prints:
//
//      RIGHT  PLAY      x 0.62  y 0.48  size 0.21  open 0.93  spread 0.41  tilt -0.08  thumb angle   75
//               extend  pinch  speed
//        thumb    1.00      -   0.03
//        index    0.98   0.00   0.05   <- "extend" above 0.70 starts a note
//        ...
// =============================================================================

import type { BySide, HandFrame } from '../types';
import { FINGER_NAMES, MELODY_VOICE, MELODY_VOICE_COUNT, SECOND_MELODY_VOICE, SIDES } from '../types';

/** A number as text with two decimals, padded to a fixed width so columns line up. */
function cell(value: number, width = 6): string {
  return value.toFixed(2).padStart(width);
}

/**
 * Build the readout text for one frame.
 * @param frame       the finished frame
 * @param roleLabels  e.g. { right: 'PLAY', left: 'CONTROL' }
 * @param extraLines  lines contributed by add-ons
 */
export function formatNumbers(frame: HandFrame, roleLabels: BySide<string>, extraLines: string[]): string {
  const lines: string[] = [];

  for (const side of SIDES) {
    const hand = frame.features[side];
    const title = `${side.toUpperCase().padEnd(6)} ${(roleLabels[side] ?? '').padEnd(8)}`;

    if (!hand) {
      lines.push(`${title} not in view`, '');
      continue;
    }

    // Whole-hand numbers on one line.
    lines.push(
      `${title} x${cell(hand.x, 5)}  y${cell(hand.y, 5)}  size${cell(hand.size, 5)}  open${cell(hand.openness, 5)}` +
        `  spread${cell(hand.spread, 5)}  tilt${cell(hand.tilt, 6)}  thumb angle${hand.thumbAngle.toFixed(0).padStart(5)}`,
    );

    // One line per finger.
    lines.push('         extend  pinch  speed');
    for (const finger of FINGER_NAMES) {
      const f = hand.fingers[finger];
      const pinch = finger === 'thumb' ? '     -' : cell(hand.pinch[finger]);
      lines.push(`  ${finger.padEnd(6)} ${cell(f.extension)} ${pinch} ${cell(f.speed)}`);
    }
    lines.push('');
  }

  // Timing of this frame.
  const fps = frame.clock.dt > 0 ? (1 / frame.clock.dt).toFixed(0) : '-';
  lines.push(`frame ${frame.clock.index}   ${fps} fps   time from: ${frame.clock.timeSource}`);

  // The theremin's note, if one is sounding (v0.3). Two in Dual theremin (v0.7).
  for (const lead of [MELODY_VOICE, SECOND_MELODY_VOICE]) {
    const melody = frame.voices.find((voice) => voice.voice === lead);
    if (!melody) continue;
    const harmony = frame.voices
      .filter((voice) => voice.source === 'theremin' && voice.voice > lead && voice.voice < lead + MELODY_VOICE_COUNT)
      .map((voice) => voice.label);
    lines.push(
      `theremin ${melody.side.padEnd(5)}  ${melody.label}  pitch ${melody.midi.toFixed(2)}  loudness ${(melody.loudness ?? 1).toFixed(2)}  vibrato ${(melody.vibrato ?? 0).toFixed(2)}` +
        `  bright ${(melody.tone?.brightness ?? 0).toFixed(2)}  wah ${(melody.tone?.wah ?? 0).toFixed(2)}` +
        (harmony.length ? `  also ${harmony.join(' ')}` : '') +
        `  colour ${(melody.tone?.colour ?? 0).toFixed(2)}`,
    );
  }
  const droneNotes = frame.voices.filter((voice) => voice.source === 'drone').map((voice) => voice.label);
  if (droneNotes.length) lines.push(`drone     ${droneNotes.join(' ')}`);

  // Anything the add-ons want to show.
  lines.push(...extraLines);

  return lines.join('\n');
}
