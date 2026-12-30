// =============================================================================
//  notion-tempo/main.ts  -  CONDUCT NOTION WITH ONE HAND (a small test)
// =============================================================================
//  camera -> hand tracker -> beat detector -> MIDI note -> Notion's NTempo mode
//
//  The page is packed into ONE html file (see build.mjs). It is separate from
//  the synth: nothing here is part of the published site.
// =============================================================================

import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { startCamera } from '../src/capture/camera';
import { BeatDetector } from './beat-detector';
import { MidiLink } from './midi';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>('video');
const canvas = $<HTMLCanvasElement>('picture');
const ctx = canvas.getContext('2d')!;

const detector = new BeatDetector({ minStroke: 0.5, earliness: 0.4 });
let midi: MidiLink | null = null;
let audio: AudioContext | null = null;

// ----- the hand tracker, unpacked from this html file -------------------------

async function unpack(id: string): Promise<Uint8Array<ArrayBuffer>> {
  const element = $(id);
  const packed = Uint8Array.from(atob(element.textContent!.trim()), (c) => c.charCodeAt(0));
  element.remove();
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function loadTracker(): Promise<HandLandmarker> {
  const [loader, wasm, model] = await Promise.all([unpack('pack-loader'), unpack('pack-wasm'), unpack('pack-model')]);
  const files: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> = {
    wasmLoaderPath: URL.createObjectURL(new Blob([loader], { type: 'text/javascript' })),
    wasmBinaryPath: URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })),
  };
  const build = (delegate: 'GPU' | 'CPU') =>
    HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: model.slice(), delegate },
      runningMode: 'VIDEO',
      numHands: 1,
      minTrackingConfidence: 0.4,
    });
  try {
    return await build('GPU');
  } catch (error) {
    console.warn('GPU did not start, using the CPU.', error);
    return build('CPU');
  }
}

// ----- numbers for judging the delay ------------------------------------------

const fromBottom: number[] = []; //  note sent, counted from the bottom of the stroke
const processing: number[] = []; //  note sent, counted from the camera picture
const beatTimes: number[] = [];
const frameTimes: number[] = [];
let knowsCaptureTime = false;
let beats = 0;
let pausedCount = 0;

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const keep = <T>(a: T[], value: T, most: number) => {
  a.push(value);
  if (a.length > most) a.shift();
};
/** The size that nine out of ten values stay within. */
const mostly = (a: number[]) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * 0.9))];

const fps = () => (frameTimes.length < 5 ? null : ((frameTimes.length - 1) * 1000) / (frameTimes[frameTimes.length - 1] - frameTimes[0]));
const tempo = () => {
  const gaps = beatTimes.slice(1).map((t, i) => t - beatTimes[i]);
  return gaps.length ? 60000 / median(gaps) : null;
};
const relative = (ms: number) => `${Math.abs(Math.round(ms))} ms ${ms >= 0 ? 'after' : 'before'}`;

function showNumbers(): void {
  const rate = fps();
  $('fps').textContent = rate ? `${Math.round(rate)} per second` : '–';
  $('beats').textContent = String(beats);
  const bpm = tempo();
  $('bpm').textContent = bpm ? String(Math.round(bpm)) : '–';
  $('bottom').textContent = fromBottom.length ? relative(median(fromBottom)) : '–';
  $('processing').textContent = processing.length ? `${Math.round(median(processing))} ms (90% under ${Math.round(mostly(processing))} ms)` : '–';
}

function summary(): string {
  const rate = fps();
  return [
    'Notion tempo test',
    `Beats: ${beats}, tempo now: ${tempo()?.toFixed(0) ?? '-'} bpm`,
    `Note sent, from bottom of stroke: ${fromBottom.length ? relative(median(fromBottom)) : '-'} (last ${fromBottom.length} beats: ${fromBottom.map((x) => Math.round(x)).join(', ')})`,
    `Note sent, from camera picture: ${processing.length ? `${Math.round(median(processing))} ms, 90% under ${Math.round(mostly(processing))} ms` : '-'}`,
    `Camera: ${rate?.toFixed(1) ?? '-'} pictures per second, ${canvas.width} x ${canvas.height}, camera's own clock: ${knowsCaptureTime ? 'yes' : 'no'}`,
    `Settings: stroke size ${detector.settings.minStroke}, early ${detector.settings.earliness}`,
    `Sent to: ${midi?.chosen?.name ?? 'nothing connected'}, page paused ${pausedCount} times`,
  ].join('\n');
}

// ----- one beat ---------------------------------------------------------------

function click(): void {
  if (!audio || !$<HTMLInputElement>('click').checked) return;
  const tone = audio.createOscillator();
  const gain = audio.createGain();
  tone.frequency.value = 1200;
  gain.gain.setValueAtTime(0.4, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.05);
  tone.connect(gain).connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + 0.06);
}

function flash(): void {
  $('lamp').animate([{ opacity: 1 }, { opacity: 0.12 }], { duration: 250 });
}

// ----- start ------------------------------------------------------------------

function say(text: string, isProblem = false): void {
  $('status').textContent = text;
  $('status').classList.toggle('problem', isProblem);
}

const KNUCKLES = [5, 9, 13, 17]; // they follow both the arm and the wrist, and blur less than fingertips

async function start(): Promise<void> {
  $<HTMLButtonElement>('start').disabled = true;
  try {
    audio = new AudioContext({ latencyHint: 'interactive' });
    say('Opening the camera. Click Allow if Chrome asks.');
    const camera = await startCamera(video, { width: 640, height: 480, frameRate: 60 });
    canvas.width = camera.width;
    canvas.height = camera.height;
    say('Loading the hand tracker, a few seconds…');
    const tracker = await loadTracker();
    say('Ready. Hold one hand up and conduct: each downward stroke is one beat.');
    $('start').hidden = true;

    let palm = 0; //            palm length in picture heights, steadied
    let height = 0; //          distance travelled downward, in palm lengths
    let lastY: number | null = null;
    let sentAt = 0;
    let lastClockMs = -1;
    const trail: { x: number; y: number }[] = [];

    camera.onFrame((clock) => {
      if (clock.dt > 0.4) pausedCount += 1;
      $('covered').hidden = pausedCount === 0;
      knowsCaptureTime = clock.timeSource === 'capture';
      // Without the camera's own clock, count from when the picture reached us.
      const t = knowsCaptureTime ? clock.timeMs : clock.arrivalMs;
      if (t <= lastClockMs) return;
      lastClockMs = t;
      keep(frameTimes, t, 60);

      const points = tracker.detectForVideo(video, t).landmarks[0];
      if (points) {
        const aspect = canvas.width / canvas.height;
        const length = Math.hypot((points[9].x - points[0].x) * aspect, points[9].y - points[0].y);
        // Bending the wrist makes the palm look shorter, so shrink the estimate slowly.
        palm = palm === 0 || length > palm * 1.5 ? length : palm + (length - palm) * (length > palm ? 0.2 : 0.02);
        const x = KNUCKLES.reduce((sum, i) => sum + points[i].x, 0) / KNUCKLES.length;
        const y = KNUCKLES.reduce((sum, i) => sum + points[i].y, 0) / KNUCKLES.length;

        // Add up the movement step by step: dividing the position itself would turn
        // every small change of the palm estimate into a false movement.
        if (lastY !== null) height += (y - lastY) / palm;
        lastY = y;

        for (const event of detector.update(height, t)) {
          if (event.type === 'beat') {
            if ($<HTMLInputElement>('send').checked) midi?.beat();
            sentAt = performance.now();
            click();
            flash();
            beats += 1;
            // After a rest, start the tempo afresh.
            if (beatTimes.length && t - beatTimes[beatTimes.length - 1] > 2500) beatTimes.length = 0;
            keep(beatTimes, t, 6);
            keep(processing, sentAt - t, 20);
          } else {
            keep(fromBottom, sentAt - event.timeMs, 20);
          }
        }
        keep(trail, { x, y }, 12);
      } else {
        trail.shift();
      }

      // Draw after the beat has been sent, so drawing never delays it.
      ctx.save();
      ctx.scale(-1, 1);
      ctx.drawImage(video, -canvas.width, 0, canvas.width, canvas.height);
      ctx.restore();
      trail.forEach((p, i) => {
        ctx.fillStyle = `rgba(255, 190, 60, ${(i + 1) / trail.length})`;
        ctx.beginPath();
        ctx.arc((1 - p.x) * canvas.width, p.y * canvas.height, 3 + i, 0, 7);
        ctx.fill();
      });
      showNumbers();
    });
  } catch (error) {
    say(`That did not work: ${(error as Error).message}`, true);
    $<HTMLButtonElement>('start').disabled = false;
  }
}

// ----- the MIDI connection ----------------------------------------------------

function showPorts(): void {
  const ports = $<HTMLSelectElement>('ports');
  ports.replaceChildren(...(midi?.outputs ?? []).map((o) => new Option(o.name ?? o.id, o.id, false, o === midi?.chosen)));
  const ready = !!midi?.chosen;
  ports.hidden = !ready;
  $<HTMLButtonElement>('test').disabled = !ready;
  $('midi-status').textContent = ready
    ? 'Connected. Press "Send one beat" and Notion should move by one beat.'
    : 'No MIDI port found. Turn on the IAC Driver (step 1 below) and it will appear here.';
}

async function connect(): Promise<void> {
  try {
    midi = await MidiLink.open(showPorts);
    showPorts();
    $('connect').hidden = true;
  } catch (error) {
    $('midi-status').textContent = `Could not connect: ${(error as Error).message}`;
  }
}

$('start').addEventListener('click', () => void start());
$('connect').addEventListener('click', () => void connect());
$('test').addEventListener('click', () => midi?.beat());
$('ports').addEventListener('change', () => midi?.choose($<HTMLSelectElement>('ports').value));
for (const id of ['stroke', 'early'] as const) {
  $(id).addEventListener('input', () => {
    detector.settings = {
      minStroke: Number($<HTMLInputElement>('stroke').value),
      earliness: Number($<HTMLInputElement>('early').value),
    };
    // Old numbers belong to the old setting.
    fromBottom.length = processing.length = 0;
    showNumbers();
  });
}
$('copy').addEventListener('click', async () => {
  $('copied').textContent = summary();
  $('copied').hidden = false;
  try {
    await navigator.clipboard.writeText(summary());
    $('copy').textContent = 'Copied';
  } catch {
    $('copy').textContent = 'Select the text below and copy it';
  }
});
