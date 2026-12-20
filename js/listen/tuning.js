import { pickPeaks, spectrum } from './spectrum.js';

// Require a stable A4 across three non-overlapping windows. No audio leaves the page.
export function estimateA4(samples, rate) {
  const size = Math.floor(rate * 0.18);
  const pitches = [];
  for (let end = size; end <= samples.length; end += size) {
    const { peaks, top } = pickPeaks(spectrum(samples.subarray(end - size, end), rate));
    const fundamental = peaks.find((p) => p.f >= 429.5 && p.f < 446.5 && p.a >= 0.25 * top);
    if (!fundamental || top < 0.003) continue;
    pitches.push(fundamental.f);
  }
  pitches.sort((a, b) => a - b);
  const median = pitches[Math.floor(pitches.length / 2)];
  return pitches.filter((f) => Math.abs(f - median) < 1.2).length >= 3 ? Math.round(median) : null;
}
