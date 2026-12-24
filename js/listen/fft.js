// Windowed, zero-padded magnitude spectrum. No dependencies.

const tables = new Map();   // nfft -> { cos, sin, rev }
const windows = new Map();  // length -> Blackman window and its sum

function tableFor(nfft) {
  let t = tables.get(nfft);
  if (t) return t;
  const half = nfft >> 1;
  const cos = new Float64Array(half), sin = new Float64Array(half);
  for (let i = 0; i < half; i++) {
    const angle = -2 * Math.PI * i / nfft;
    cos[i] = Math.cos(angle); sin[i] = Math.sin(angle);
  }
  const rev = new Uint32Array(nfft);
  let bits = 0;
  while ((1 << bits) < nfft) bits++;
  for (let i = 0; i < nfft; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
    rev[i] = r;
  }
  t = { cos, sin, rev };
  tables.set(nfft, t);
  return t;
}

function blackman(n) {
  let w = windows.get(n);
  if (w) return w;
  const values = new Float64Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const x = n > 1 ? i / (n - 1) : 0;
    values[i] = 0.42 - 0.5 * Math.cos(2 * Math.PI * x) + 0.08 * Math.cos(4 * Math.PI * x);
    sum += values[i];
  }
  w = { values, sum };
  windows.set(n, w);
  return w;
}

// Single-frequency DFT with the same amplitude scale as fftMag. Keep
// phase for comparing equally spaced windows of an already ringing note.
export function component(samples, sampleRate, hz) {
  if (!(hz > 0 && hz < sampleRate / 2) || samples.length < 3) return;
  const win = blackman(samples.length);
  const angle = -2 * Math.PI * hz / sampleRate;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  let c = 1, s = 0, re = 0, im = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i] * win.values[i];
    re += x * c;
    im += x * s;
    const next = c * cos - s * sin;
    s = c * sin + s * cos;
    c = next;
  }
  return { re: 2 * re / win.sum, im: 2 * im / win.sum };
}

/**
 * Magnitude spectrum of `samples` under a Blackman window, zero-padded to `nfft` (a power of two).
 * Returns nfft/2 + 1 values, scaled so a steady tone of amplitude A peaks at A.
 */
export function fftMag(samples, nfft) {
  return windowedMagnitude(samples, nfft);
}

// The transcription model uses a periodic Hann window and unscaled
// magnitudes. The acoustic listener uses a normalised Blackman window.
export function windowedMagnitude(samples, nfft, window, scale = 1) {
  if (nfft < 2 || (nfft & (nfft - 1)) !== 0) throw new Error('nfft must be a power of two');
  const n = Math.min(samples.length, nfft);
  if (!window) {
    const win = blackman(n);
    window = win.values;
    scale = win.sum > 0 ? 2 / win.sum : 0;
  }
  const { cos, sin, rev } = tableFor(nfft);
  const re = new Float64Array(nfft), im = new Float64Array(nfft);
  for (let i = 0; i < n; i++) re[rev[i]] = samples[i] * window[i];

  for (let size = 2; size <= nfft; size <<= 1) {
    const half = size >> 1, step = nfft / size;
    for (let start = 0; start < nfft; start += size) {
      for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = start + j, b = a + half;
        const tr = re[b] * cos[k] - im[b] * sin[k];
        const ti = re[b] * sin[k] + im[b] * cos[k];
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
      }
    }
  }

  const out = new Float32Array((nfft >> 1) + 1);
  for (let k = 0; k < out.length; k++) out[k] = Math.hypot(re[k], im[k]) * scale;
  return out;
}
