// Spectra of short slices of sound, and the peaks that stand out in them.
import { fftMag } from './fft.js';

const NOISE_MARGIN = 10 ** (12 / 20);   // a peak must stand 12 dB clear of the room noise at its frequency
const SKIRT_DROP = 10 ** (24 / 20);     // a peak this far below a close, stronger neighbour is a ripple on its skirt
const SKIRT_SEMITONES = 1.6;

/** Spectrum of a slice, zero-padded `pad` times for fine frequency sampling. */
export function spectrum(samples, sampleRate, pad = 8) {
  let nfft = 2;
  while (nfft < samples.length * pad) nfft <<= 1;
  return { mag: fftMag(samples, nfft), binHz: sampleRate / nfft };
}

/**
 * Peaks between fmin and fmax that stand above the floor and, when a noise profile is given, above the room noise.
 * `noise` is a Float32Array on the same bins as `spec.mag`.
 */
export function pickPeaks(spec, noise = null, { relFloorDb = -40, fmin = 70, fmax = 5000 } = {}) {
  const { mag, binHz } = spec;
  const lo = Math.max(1, Math.ceil(fmin / binHz));
  const hi = Math.min(mag.length - 2, Math.floor(fmax / binHz));
  let top = 0;
  for (let k = lo; k <= hi; k++) if (mag[k] > top) top = mag[k];
  const floor = top * 10 ** (relFloorDb / 20);

  const found = [];
  for (let k = lo; k <= hi; k++) {
    const v = mag[k];
    if (v <= mag[k - 1] || v < mag[k + 1]) continue;
    const threshold = noise ? Math.max(floor, noise[k] * NOISE_MARGIN) : floor;
    if (v < threshold || v <= 0) continue;
    // Parabola through the log magnitudes of the three bins around the maximum.
    const a = Math.log(mag[k - 1] + 1e-15), b = Math.log(v + 1e-15), c = Math.log(mag[k + 1] + 1e-15);
    const den = a - 2 * b + c;
    const d = den !== 0 ? 0.5 * (a - c) / den : 0;
    found.push({ f: (k + d) * binHz, a: Math.exp(b - 0.25 * (a - c) * d) });
  }

  const peaks = found.filter((p) => !found.some((q) =>
    q !== p && q.a > p.a * SKIRT_DROP && Math.abs(12 * Math.log2(p.f / q.f)) < SKIRT_SEMITONES));
  return { peaks, top };
}

/** Largest value of the spectrum within `cents` of frequency `f`. */
export function levelAt(spec, f, cents = 25) {
  const { mag, binHz } = spec;
  const ratio = 2 ** (cents / 1200);
  let lo = Math.ceil(f / ratio / binHz), hi = Math.floor(f * ratio / binHz);
  if (hi < lo) lo = hi = Math.round(f / binHz);
  lo = Math.max(0, lo); hi = Math.min(mag.length - 1, hi);
  let level = 0;
  for (let k = lo; k <= hi; k++) if (mag[k] > level) level = mag[k];
  return level;
}

/** Room-noise profile: the largest value seen in each bin over several quiet slices of equal length. */
export function noiseProfile(frames, sampleRate, pad = 8) {
  let profile = null;
  for (const frame of frames) {
    const { mag } = spectrum(frame, sampleRate, pad);
    if (!profile) { profile = mag.slice(); continue; }
    for (let k = 0; k < profile.length; k++) if (mag[k] > profile[k]) profile[k] = mag[k];
  }
  return profile;
}
