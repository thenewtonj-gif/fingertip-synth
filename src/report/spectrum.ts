// =============================================================================
//  report/spectrum.ts  -  SPLITTING A MOVEMENT INTO SLOW AND FAST PARTS
// =============================================================================
//  WHAT THIS FILE DOES
//    A Fourier transform turns "position over time" into "how much movement at
//    each speed of shaking (Hz)". The tremor report needs it twice:
//      bandSplit()  keeps only the fast part (tremor) or the slow part (playing)
//      welch()      measures how strong each frequency is
//
//    The twin of fft_filter() and welch() in analysis/python/tremor.py.
//
//  HOW THE TRANSFORM WORKS
//    The quick textbook method (fftPowerOfTwo) only takes lengths 2, 4, 8 ...
//    Recordings have any length, so transform() uses Bluestein's trick, which
//    rewrites a transform of any length as three of a handy length.
// =============================================================================

type Complex = { re: Float64Array; im: Float64Array };

/** In-place transform; the length must be a power of two. */
function fftPowerOfTwo(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  // Shuffle into bit-reversed order.
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / n);
    sin[i] = -Math.sin((2 * Math.PI * i) / n);
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2;
    const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const a = start + k;
        const b = a + half;
        const wr = cos[k * step];
        const wi = sin[k * step];
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
}

/** Transform of any length (Bluestein). */
function transform({ re, im }: Complex): Complex {
  const n = re.length;
  let m = 1;
  while (m < 2 * n) m *= 2;
  const cos = new Float64Array(n);
  const sin = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const angle = (Math.PI * ((i * i) % (2 * n))) / n; // the remainder keeps the angle small and exact
    cos[i] = Math.cos(angle);
    sin[i] = Math.sin(angle);
  }
  const ar = new Float64Array(m);
  const ai = new Float64Array(m);
  const br = new Float64Array(m);
  const bi = new Float64Array(m);
  for (let i = 0; i < n; i++) {
    ar[i] = re[i] * cos[i] + im[i] * sin[i];
    ai[i] = im[i] * cos[i] - re[i] * sin[i];
    br[i] = cos[i];
    bi[i] = sin[i];
    if (i > 0) {
      br[m - i] = cos[i];
      bi[m - i] = sin[i];
    }
  }
  fftPowerOfTwo(ar, ai);
  fftPowerOfTwo(br, bi);
  for (let i = 0; i < m; i++) {
    const r = ar[i] * br[i] - ai[i] * bi[i];
    const q = ar[i] * bi[i] + ai[i] * br[i];
    ar[i] = q; // swapping the two parts turns the next transform into its inverse
    ai[i] = r;
  }
  fftPowerOfTwo(ar, ai);
  const outRe = new Float64Array(n);
  const outIm = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const r = ai[i] / m;
    const q = ar[i] / m;
    outRe[i] = r * cos[i] + q * sin[i];
    outIm[i] = q * cos[i] - r * sin[i];
  }
  return { re: outRe, im: outIm };
}

/** The frequency of entry k of a transform of n samples taken `rate` times a second. */
const frequencyStep = (n: number, rate: number): number => 1 / (n * (1 / rate));

/**
 * Filter two signals at once (sideways and up-down movement). For each band
 * [low, high] in Hz, returns both signals with only those frequencies left.
 *
 * First the straight-line trend is removed. The signal is then continued,
 * point-mirrored, at both ends so that the edges do not ring.
 *
 * Both signals travel through one transform, one as the real part and one as
 * the imaginary part. That is allowed because the filter treats +f and -f alike.
 */
export function bandSplit(x: Float64Array, y: Float64Array, rate: number, bands: [low: number, high: number][]): { x: Float64Array; y: Float64Array }[] {
  const n = x.length;
  const padded = { re: mirrored(withoutTrend(x)), im: mirrored(withoutTrend(y)) };
  const total = 3 * n;
  const spectrum = transform(padded);
  const step = frequencyStep(total, rate);
  return bands.map(([low, high]) => {
    // Swapped parts in and out: the inverse transform.
    const kept = { re: new Float64Array(total), im: new Float64Array(total) };
    for (let k = 0; k < total; k++) {
      const f = Math.min(k, total - k) * step;
      if (f < low || f > high) continue;
      kept.re[k] = spectrum.im[k];
      kept.im[k] = spectrum.re[k];
    }
    const back = transform(kept);
    const cut = (values: Float64Array) => values.slice(n, 2 * n).map((v) => v / total);
    return { x: cut(back.im), y: cut(back.re) };
  });
}

function withoutTrend(x: Float64Array): Float64Array {
  const n = x.length;
  const middle = (n - 1) / 2;
  let total = 0;
  let up = 0;
  let down = 0;
  for (let i = 0; i < n; i++) {
    total += x[i];
    up += (i - middle) * x[i];
    down += (i - middle) ** 2;
  }
  const slope = down > 0 ? up / down : 0;
  return x.map((v, i) => v - total / n - slope * (i - middle));
}

function mirrored(x: Float64Array): Float64Array {
  const n = x.length;
  const out = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) {
    out[i] = 2 * x[0] - x[n - 1 - i];
    out[n + i] = x[i];
    out[2 * n + i] = 2 * x[n - 1] - x[n - 1 - i];
  }
  return out;
}

/**
 * Strength of each frequency by Welch's method: cut the signal into windows
 * that overlap by half, fade each in and out (Hann taper), and average their
 * spectra. Returns null when the signal is shorter than one window.
 */
export function welch(x: Float64Array, rate: number, windowSeconds: number): { freqs: number[]; power: Float64Array; windows: number } | null {
  const n = Math.round(windowSeconds * rate);
  if (x.length < n) return null;
  const bins = Math.floor(n / 2) + 1;
  const power = new Float64Array(bins);
  let windows = 0;
  for (let start = 0; start + n <= x.length; start += Math.floor(n / 2)) {
    const piece = x.slice(start, start + n);
    const average = piece.reduce((a, b) => a + b, 0) / n;
    const re = piece.map((v, i) => (v - average) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))));
    const spectrum = transform({ re, im: new Float64Array(n) });
    for (let k = 0; k < bins; k++) power[k] += spectrum.re[k] ** 2 + spectrum.im[k] ** 2;
    windows += 1;
  }
  const step = frequencyStep(n, rate);
  return { freqs: Array.from(power, (_, k) => k * step), power: power.map((p) => p / windows), windows };
}
