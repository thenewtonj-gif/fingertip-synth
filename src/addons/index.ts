// =============================================================================
//  addons/index.ts  -  THE LIST OF ADD-ONS
// =============================================================================
//  Every add-on in this list is run after each camera frame.
//
//  TO ADD ONE
//    1. Copy tap-counter.ts to a new file in this folder and change it.
//    2. Add it to the ADD_ONS list below.
//  TO SWITCH ONE OFF
//    Put two slashes in front of its line.
//
//  The longer wish list, and where each idea would live, is in
//  addons/README.md.
// =============================================================================

import type { AddOn } from './addon';
import { createTapCounter } from './tap-counter';

export const ADD_ONS: AddOn[] = [
  createTapCounter(),
  // createTremorMeter(),      // not written yet, see README.md
  // createMidiOut(),          // not written yet
  // createLiveStream(),       // not written yet
];

export type { AddOn } from './addon';
