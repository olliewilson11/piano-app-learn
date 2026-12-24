import { pickPeaks, spectrum } from './spectrum.js';

// Require a stable A4 across three non-overlapping windows. No audio leaves the page.
export function estimateA4(samples, rate) {
  const size = Math.floor(rate * 0.18);
  const pitches = [];
  for (let end = size; end <= samples.length; end += size) {
    const { peaks, top } = pickPeaks(spectrum(samples.subarray(end - size, end), rate));
    const fundamental = peaks.find((p) => p.f >= 429.5 && p.f < 446.5 && p.a >= 0.25 * top);
    if (!fundamental || top < 0.003) continue;
    // A3 can have a stronger second harmonic than its fundamental.
    // A clear lower string under this peak makes it unsafe to calibrate.
    if (peaks.some(p => p.a >= .12 * top && [2, 3, 4].some(order =>
      Math.abs(1200 * Math.log2(p.f * order / fundamental.f)) < 30))) continue;
    pitches.push(fundamental.f);
  }
  pitches.sort((a, b) => a - b);
  const median = pitches[Math.floor(pitches.length / 2)];
  return pitches.filter((f) => Math.abs(f - median) < 1.2).length >= 3 ? Math.round(median) : null;
}

// Borrow the open microphone for at most three seconds of samples. The
// caller owns the stream. Cancelling never applies a partial measurement.
export function measureA4(stream) {
  const samples = new Float32Array(stream.sampleRate * 3);
  let offset = 0, unsubscribe, timeout, resolve, finished = false;
  const result = new Promise(done => { resolve = done; });
  function finish(cancelled = false) {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    unsubscribe?.();
    resolve(cancelled ? null : estimateA4(samples.subarray(0, offset), stream.sampleRate));
    samples.fill(0);
  }
  timeout = setTimeout(finish, 3500);
  unsubscribe = stream.onBlock(block => {
    if (finished) return;
    const chunk = block.subarray(0, samples.length - offset);
    samples.set(chunk, offset);
    offset += chunk.length;
    if (offset === samples.length) finish();
  });
  return { result, cancel: () => finish(true) };
}
