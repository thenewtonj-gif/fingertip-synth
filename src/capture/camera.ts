// =============================================================================
//  capture/camera.ts  -  MODULE 1: CAPTURE
// =============================================================================
//  WHAT THIS MODULE DOES
//    Opens the webcam, shows it in a <video> element, and calls you back once
//    for every NEW camera picture, with a careful timestamp for that picture.
//
//  TAKES   a <video> element from the page and the capture settings
//  GIVES   a Camera object, and a FrameClock for every frame
//
//  WHY THE TIMESTAMP MATTERS
//    Speed, acceleration and (later) tremor frequency are all "change divided
//    by time". If the time is sloppy, every one of those numbers is sloppy.
//    So this module asks the browser for the best clock it has.
//
//  GOOD THINGS TO TWEAK  (in settings/settings.ts, not here)
//    capture.width / capture.height   the picture size to ask for
//    capture.frameRate                the frames per second to ask for
// =============================================================================

import type { FrameClock, TimeSource } from '../types';

// -----------------------------------------------------------------------------
//  Settings this module understands
// -----------------------------------------------------------------------------

export type CaptureSettings = {
  /** Picture width to ask the camera for, in pixels. */
  width: number;
  /** Picture height to ask the camera for, in pixels. */
  height: number;
  /**
   * Frames per second to ask for. This is a wish, not an order: the browser
   * gives the closest rate the camera really supports (often 30).
   */
  frameRate: number;
};

// -----------------------------------------------------------------------------
//  What you get back from startCamera()
// -----------------------------------------------------------------------------

export type Camera = {
  /** The <video> element that shows the camera. */
  video: HTMLVideoElement;
  /** The picture size the camera REALLY delivers (may differ from the request). */
  width: number;
  height: number;
  /** The frame rate the camera says it delivers, or null if it does not say. */
  frameRate: number | null;
  /** The camera's name, e.g. "FaceTime HD Camera". */
  label: string;
  /** What we asked for, kept so the recorder can write it down. */
  requested: CaptureSettings;
  /** Register the function to run for every new camera frame. */
  onFrame(listener: (clock: FrameClock) => void): void;
  /** Turn the camera off. */
  stop(): void;
};

// -----------------------------------------------------------------------------
//  startCamera: ask for permission, open the camera, start the frame loop
// -----------------------------------------------------------------------------
//  "async" means this function takes a while (the user has to click "Allow"),
//  so whoever calls it writes `await startCamera(...)` to wait for it.
// -----------------------------------------------------------------------------

export async function startCamera(video: HTMLVideoElement, settings: CaptureSettings): Promise<Camera> {
  // Browsers only hand out the camera on secure pages: https:// or localhost.
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      'This browser does not let the page use a camera. Open the address with https:// in front, in an up-to-date Chrome, Edge, Safari or Firefox.',
    );
  }

  // Ask for the camera. "ideal" means "as close to this as you can manage".
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false, // we make sound, we do not record it
    video: {
      width: { ideal: settings.width },
      height: { ideal: settings.height },
      frameRate: { ideal: settings.frameRate },
      facingMode: 'user', // the camera that faces the player
    },
  });

  // Show the camera in the <video> element and wait until pictures flow.
  video.srcObject = stream;
  video.muted = true; //        a camera stream has no sound, but browsers insist
  video.playsInline = true; //  stops phones from going full screen
  await video.play();
  if (video.videoWidth === 0) {
    // The picture size is not known yet: wait for the browser to find out.
    await new Promise((resolve) => video.addEventListener('loadedmetadata', resolve, { once: true }));
  }

  // Find out what the camera really gave us.
  const track = stream.getVideoTracks()[0];
  const actual = track.getSettings();

  // ---------------------------------------------------------------------------
  //  The frame loop
  // ---------------------------------------------------------------------------
  let listener: ((clock: FrameClock) => void) | null = null; // who to call per frame
  let running = true; //                    set to false by stop()
  let frameIndex = 0; //                    our own frame counter
  let lastTimeMs: number | null = null; //  timestamp of the previous frame
  let lastArrivalMs = 0; //                 when the previous frame reached us
  let source: TimeSource | null = null; //  which clock we settled on (decided on frame 1)

  /** Build the FrameClock for one frame and hand it to the listener. */
  function emit(arrivalMs: number, captureMs: number | undefined, mediaMs: number | undefined, cameraFrame: number | null) {
    // Decide ONCE which clock to trust, then stick with it. Mixing clocks
    // within one session would put jumps into the time axis.
    if (source === null) {
      source = captureMs !== undefined ? 'capture' : mediaMs !== undefined ? 'media' : 'arrival';
    }

    // Read the frame time from the chosen clock.
    let timeMs = source === 'capture' ? captureMs : source === 'media' ? mediaMs : arrivalMs;
    if (timeMs === undefined) {
      // The chosen clock skipped a beat: estimate from how much later this frame arrived.
      timeMs = (lastTimeMs ?? arrivalMs) + (arrivalMs - lastArrivalMs);
    }

    // Ignore a frame we have already seen (time did not move forward).
    if (lastTimeMs !== null && timeMs <= lastTimeMs) return;

    const clock: FrameClock = {
      index: frameIndex,
      timeMs,
      dt: lastTimeMs === null ? 0 : (timeMs - lastTimeMs) / 1000, // ms -> seconds
      timeSource: source,
      arrivalMs,
      cameraFrame,
    };
    frameIndex += 1;
    lastTimeMs = timeMs;
    lastArrivalMs = arrivalMs;

    listener?.(clock); // "?." means: only call it if someone is listening
  }

  if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
    // BEST CASE (Chrome, Edge, Safari, new Firefox): the browser calls us
    // exactly once per new camera picture and tells us about that picture.
    const onVideoFrame = (_now: number, info: VideoFrameCallbackMetadata) => {
      if (!running) return;
      video.requestVideoFrameCallback(onVideoFrame); // book the next frame first
      emit(
        performance.now(), //      when the frame reached us
        info.captureTime, //       when the camera took it (not every browser says)
        info.mediaTime * 1000, //  the video's own clock, seconds -> ms
        info.presentedFrames, //   the browser's frame counter
      );
    };
    video.requestVideoFrameCallback(onVideoFrame);
  } else {
    // FALLBACK (old browsers): check about 60 times a second whether the video
    // has moved on to a new picture.
    let lastVideoTime = -1;
    const onScreenRefresh = () => {
      if (!running) return;
      requestAnimationFrame(onScreenRefresh);
      if (video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime;
        emit(performance.now(), undefined, video.currentTime * 1000, null);
      }
    };
    requestAnimationFrame(onScreenRefresh);
  }

  // ---------------------------------------------------------------------------
  //  Hand the finished Camera object back
  // ---------------------------------------------------------------------------
  return {
    video,
    width: video.videoWidth,
    height: video.videoHeight,
    frameRate: actual.frameRate ?? null, // "??" means: use null if the camera gave nothing
    label: track.label || 'camera',
    requested: settings,
    onFrame(newListener) {
      listener = newListener;
    },
    stop() {
      running = false;
      for (const t of stream.getTracks()) t.stop(); // switches the camera light off
      video.srcObject = null;
    },
  };
}

// =============================================================================
//  SPACE FOR LATER MODULES
// -----------------------------------------------------------------------------
//    [ ] Camera picker: list cameras with navigator.mediaDevices.enumerateDevices()
//        and pass { deviceId: { exact: id } } above. This is also how an iPhone
//        used as a webcam (Continuity Camera) or a 120 fps USB camera gets chosen.
//    [ ] High speed mode: ask for 120 fps at a smaller picture for tremor work.
//    [ ] Exposure tips: warn when frames are dark or blurry (long exposure smears
//        fast fingers).
//    [ ] Play back a recorded video file instead of a live camera, to re-run a
//        session through new code.
//    [ ] Depth camera input (a real Z instead of an estimate).
// =============================================================================
