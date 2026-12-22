// =============================================================================
//  tracking/tracker.ts  -  MODULE 2: TRACKING
// =============================================================================
//  WHAT THIS MODULE DOES
//    Looks at one camera picture and reports where the hands are: 21 points
//    per hand, plus which hand is the left and which is the right.
//    The heavy lifting is done by Google's MediaPipe "Hand Landmarker".
//    This file is a thin wrapper, so the rest of the app never touches
//    MediaPipe directly. To try a different tracker later, replace only this file.
//
//  TAKES   the <video> element and the time of the current frame
//  GIVES   BySide<RawHand>: up to one left hand and one right hand, untouched
//
//  IMPORTANT
//    The hands returned here are the RAW stream. Nothing in the app is allowed
//    to modify them. The recorder saves them exactly as they are.
//
//  GOOD THINGS TO TWEAK  (in settings/settings.ts)
//    tracking.minDetectionConfidence   raise it if "ghost hands" appear,
//                                      lower it if real hands are missed
//    tracking.swapHandedness           flip it if left and right come out reversed
// =============================================================================

import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { BySide, RawHand } from '../types';
import { sortIntoSides } from './sort-hands';

// -----------------------------------------------------------------------------
//  Settings this module understands
// -----------------------------------------------------------------------------

export type TrackingSettings = {
  /** Where the hand model file lives (inside the public/ folder). */
  modelPath: string;
  /** Folder with the tracking engine files (inside the public/ folder). */
  wasmPath: string;
  /** How many hands to look for. Two is what the instrument needs. */
  maxHands: number;
  /** 'GPU' uses the graphics chip (fast). 'CPU' is slower but works everywhere. */
  delegate: 'GPU' | 'CPU';
  /** 0..1: how sure the tracker must be before it reports a NEW hand. */
  minDetectionConfidence: number;
  /** 0..1: how sure it must be that a hand is still there. */
  minPresenceConfidence: number;
  /** 0..1: how sure it must be to keep following a hand between frames. */
  minTrackingConfidence: number;
  /**
   * Swap the tracker's left and right labels.
   * Leave this false for a normal webcam: the tracker names the player's real
   * left and right hands correctly when it gets the un-mirrored camera picture,
   * which is what we give it. Turn it on only if your setup shows them reversed.
   */
  swapHandedness: boolean;
};

// -----------------------------------------------------------------------------
//  What you get back from createTracker()
// -----------------------------------------------------------------------------

export type Tracker = {
  /** Find the hands in the current video picture. Call once per frame. */
  detect(video: HTMLVideoElement, timeMs: number): BySide<RawHand>;
  /** Change the left/right swap while running. */
  setSwapHandedness(swap: boolean): void;
  /** Which engine ended up being used (GPU may fall back to CPU). */
  delegate: 'GPU' | 'CPU';
  /** Free the tracker's memory. */
  close(): void;
};

// -----------------------------------------------------------------------------
//  createTracker: load the engine and the model (takes a second or two)
// -----------------------------------------------------------------------------

export async function createTracker(settings: TrackingSettings): Promise<Tracker> {
  // Check that the two files we need are really there, so that a missing file
  // gives a clear message instead of a cryptic one.
  await checkFileExists(`${settings.wasmPath}/vision_wasm_internal.wasm`, 'The hand tracking engine could not be loaded. Check your internet connection and reload the page.');
  await checkFileExists(settings.modelPath, 'The hand model could not be loaded. Check your internet connection and reload the page.');

  // Tell MediaPipe where its engine files are.
  const engineFiles = await FilesetResolver.forVisionTasks(settings.wasmPath);

  /** Build a landmarker on the GPU or the CPU. */
  const build = (delegate: 'GPU' | 'CPU') =>
    HandLandmarker.createFromOptions(engineFiles, {
      baseOptions: { modelAssetPath: settings.modelPath, delegate },
      runningMode: 'VIDEO', // "VIDEO" lets it follow hands from frame to frame
      numHands: settings.maxHands,
      minHandDetectionConfidence: settings.minDetectionConfidence,
      minHandPresenceConfidence: settings.minPresenceConfidence,
      minTrackingConfidence: settings.minTrackingConfidence,
    });

  // Try the fast engine first; fall back to the slow one if that fails.
  let delegate = settings.delegate;
  let landmarker: HandLandmarker;
  try {
    landmarker = await build(delegate);
  } catch (error) {
    if (delegate === 'CPU') throw error; // nothing left to fall back to
    console.warn('[tracker] The GPU engine did not start, using the CPU instead.', error);
    delegate = 'CPU';
    landmarker = await build('CPU');
  }

  let swap = settings.swapHandedness;
  let lastTimeMs = -1; // MediaPipe insists that time always moves forward

  return {
    delegate,

    detect(video, timeMs) {
      // Guard: never hand MediaPipe a time that is not later than the last one.
      const safeTimeMs = Math.max(timeMs, lastTimeMs + 1);
      lastTimeMs = safeTimeMs;

      // This one line runs the neural network on the current picture.
      const result = landmarker.detectForVideo(video, safeTimeMs);

      return sortIntoSides(result, swap);
    },

    setSwapHandedness(newSwap) {
      swap = newSwap;
    },

    close() {
      landmarker.close();
    },
  };
}

/** Ask the server for a file's header only, and complain clearly if it is not there. */
async function checkFileExists(url: string, messageIfMissing: string): Promise<void> {
  let ok = false;
  try {
    const response = await fetch(url, { method: 'HEAD' });
    // The development server answers "here is the web page" for unknown files,
    // so also make sure we did not get a web page back.
    const type = response.headers.get('content-type') ?? '';
    ok = response.ok && !type.includes('text/html');
  } catch {
    ok = false;
  }
  if (!ok) throw new Error(`${messageIfMissing} (looked for ${url})`);
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Hand identity: remember which hand is which from frame to frame by
//        position, so a single wrong left/right label cannot swap the hands.
//    [ ] Run the tracker in a Web Worker so drawing never waits for it.
//    [ ] A second camera or a depth camera for a measured Z.
//    [ ] Optical flow on fingertip patches for fine tremor below the tracker's
//        resolution.
//    [ ] MediaPipe Gesture Recognizer for ready-made gestures (thumbs up, victory).
// =============================================================================
