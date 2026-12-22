// =============================================================================
//  synth/loop-processor.js  -  THE LOOPER'S TAPE MACHINE (v0.10)
// =============================================================================
//  WHAT THIS FILE DOES
//    Records the instrument and plays it back in a circle. It runs inside the
//    browser's sound system (an "AudioWorklet"), not in the page. There it sees every
//    single sample, so a loop starts, ends and repeats exactly on the beat,
//    even when the page is busy tracking your hands.
//
//    It is plain JavaScript, not TypeScript, because the browser loads
//    it directly. synth/band.ts sends it messages; it answers when a layer is done.
//
//  WORDS USED HERE
//    frame    one moment on the sound card's clock (usually 48,000 a second)
//    origin   the frame at which the loop's first sample plays
//    layer    one recorded pass. All layers are equally long and play together
//    take     the layer that is waiting to be recorded, or being recorded
//
//  A TAKE MAY START ANYWHERE IN THE LOOP
//    A new layer may begin at any bar and is recorded round the circle, so
//    you never wait for the whole loop to come round first.
//
//  IF YOU PLAY A LITTLE EARLY
//    People often hit the first note just before the bar line. So the
//    recorder also keeps the last 0.1 s BEFORE the take (the "pickup"). If
//    something was played there, it goes where it belongs in the circle: the
//    very end of the pass. That note then sounds whole on every repeat. If it
//    was quiet, only a 20 ms blend is made, so a held chord has no gap.
//    Either way the join has no click.
// =============================================================================

/** The working part, separate from the browser's wrapper so tests can use it. */
class LoopCore {
  /**
   * @param {number} sampleRate
   * @param {(message: object) => void} tell  called with news for the page
   */
  constructor(sampleRate, tell) {
    this.tell = tell;
    this.pickup = Math.round(0.1 * sampleRate); //    kept from before the take
    this.crossfade = Math.round(0.02 * sampleRate); // blending into the pickup
    this.lead = this.pickup + this.crossfade;
    this.fadeStep = 1 / (0.015 * sampleRate); //      on/off fades last 15 ms
    this.startStep = 1 / (0.003 * sampleRate); //     a new layer comes in within 3 ms
    this.origin = 0;
    this.length = 0;
    this.layers = [];
    this.take = null;
    this.playing = false;
    this.level = 0; // the fade when all loops start or stop
  }

  /** A message from the page. */
  receive(message) {
    switch (message.type) {
      case 'record': // { id, start, length, buffers: [left, right] }
        if (this.layers.every((layer) => layer.leaving)) {
          this.layers = []; // a fresh loop
          this.origin = message.start;
          this.length = message.length;
          this.playing = true;
          this.level = 1;
        }
        this.take = {
          id: message.id,
          start: message.start,
          data: message.buffers,
          before: [new Float32Array(this.lead), new Float32Array(this.lead)],
        };
        break;
      case 'cancel':
        this.take = null;
        break;
      case 'play': // { at }: the loop starts from its beginning at this frame
        this.origin = message.at;
        this.playing = true;
        this.level = 1;
        for (const layer of this.layers) Object.assign(layer, { from: message.at, level: 0 });
        break;
      case 'stop':
        this.playing = false;
        break;
      case 'remove': // { id }: fades out, then is thrown away
        for (const layer of this.layers) if (layer.id === message.id) layer.leaving = true;
        break;
      case 'clear':
        this.take = null;
        this.playing = false;
        for (const layer of this.layers) layer.leaving = true;
        break;
    }
  }

  /** Where in the circle a frame falls. */
  place(frame) {
    const p = (frame - this.origin) % this.length;
    return p < 0 ? p + this.length : p;
  }

  /**
   * Handle one block of sound.
   * @param {Float32Array[]} input   what the instrument is playing: 0, 1 or 2 channels
   * @param {Float32Array[]} output  [left, right], to be filled with the loops
   * @param {number} firstFrame      the frame of the block's first sample
   */
  process(input, output, firstFrame) {
    const left = input[0];
    const right = input[1] ?? left; // one channel: the same on both sides
    const count = output[0].length;
    for (let i = 0; i < count; i++) {
      const frame = firstFrame + i;
      this.recordSample(frame, left ? left[i] : 0, right ? right[i] : 0);

      // ----- play every layer -----
      this.level = towards(this.level, this.playing ? 1 : 0, this.fadeStep);
      let outLeft = 0;
      let outRight = 0;
      if (this.layers.length > 0) {
        const p = this.place(frame);
        for (const layer of this.layers) {
          if (frame < layer.from) continue;
          layer.level = layer.leaving ? towards(layer.level, 0, this.fadeStep) : towards(layer.level, 1, this.startStep);
          outLeft += layer.data[0][p] * layer.level;
          outRight += layer.data[1][p] * layer.level;
        }
      }
      output[0][i] = outLeft * this.level;
      if (output[1]) output[1][i] = outRight * this.level;
    }
    // Throw away layers that have faded out (or can no longer be heard).
    if (this.layers.some((layer) => layer.leaving)) {
      this.layers = this.layers.filter((layer) => !(layer.leaving && (layer.level === 0 || this.level === 0)));
    }
  }

  recordSample(frame, left, right) {
    const take = this.take;
    if (!take) return;
    const since = frame - take.start;
    if (since >= this.length) {
      this.finishTake();
    } else if (since >= 0) {
      const p = this.place(frame);
      take.data[0][p] = left;
      take.data[1][p] = right;
    } else if (since >= -this.lead) {
      take.before[0][since + this.lead] = left;
      take.before[1][since + this.lead] = right;
    }
  }

  /** The take is complete: join its ends, and let it play as a layer from this very sample. */
  finishTake() {
    const take = this.take;
    this.take = null;
    const firstPlace = this.place(take.start - this.lead);

    // Was something played in the pickup, compared with the end of the pass?
    let before = 0;
    let end = 0;
    for (let i = 0; i < this.lead; i++) {
      const p = (firstPlace + i) % this.length;
      for (const side of [0, 1]) {
        before += take.before[side][i] ** 2;
        end += take.data[side][p] ** 2;
      }
    }
    const playedEarly = before > 0.25 * end; // at least half as loud
    const blendFrom = playedEarly ? 0 : this.pickup;

    for (let i = blendFrom; i < this.lead; i++) {
      const p = (firstPlace + i) % this.length;
      const share = Math.min(1, (i - blendFrom + 1) / this.crossfade); // 0 = the pass's own end, 1 = what came before
      for (const side of [0, 1]) take.data[side][p] = take.data[side][p] * (1 - share) + take.before[side][i] * share;
    }
    this.layers.push({ id: take.id, data: take.data, from: take.start + this.length, level: 0, leaving: false });
    this.tell({ type: 'layer', id: take.id });
  }
}

/** Move `value` one step towards `goal`. */
function towards(value, goal, step) {
  return value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step);
}

// ----- The browser's wrapper (this part exists only inside the sound system) ---
/* global AudioWorkletProcessor, registerProcessor, sampleRate, currentFrame */
if (typeof registerProcessor === 'function') {
  registerProcessor(
    'loop-processor',
    class extends AudioWorkletProcessor {
      constructor() {
        super();
        this.core = new LoopCore(sampleRate, (message) => this.port.postMessage(message));
        this.port.onmessage = (event) => this.core.receive(event.data);
      }
      process(inputs, outputs) {
        this.core.process(inputs[0] ?? [], outputs[0], currentFrame);
        return true; // keep running, also while silent
      }
    },
  );
} else {
  // Outside the sound system (the tests). There is no "export" in this file,
  // because the sound library cannot load a file that has one.
  globalThis.LoopCore = LoopCore;
}
