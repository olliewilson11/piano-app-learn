import test from 'node:test';
import assert from 'node:assert/strict';
import { fftMag } from '../../js/listen/fft.js';
import { spectrum, pickPeaks, levelAt, noiseProfile } from '../../js/listen/spectrum.js';

const RATE = 48000;
const SLICE = 6672; // 139 ms at 48 kHz

function tones(parts, length = SLICE, rate = RATE) {
  const out = new Float32Array(length);
  for (const [freq, amp] of parts) {
    for (let i = 0; i < length; i++) out[i] += amp * Math.sin(2 * Math.PI * freq * i / rate);
  }
  return out;
}
const dB = (ratio) => 20 * Math.log10(ratio);

test('fftMag returns nfft/2 + 1 magnitudes', () => {
  assert.equal(fftMag(tones([[440, 0.5]], 1000), 2048).length, 1025);
});

test('a steady 440 Hz tone of amplitude 0.5 gives one peak at 440 Hz with height 0.5', () => {
  const spec = spectrum(tones([[440, 0.5]]), RATE);
  const { peaks, top } = pickPeaks(spec);

  assert.equal(peaks.length, 1);
  assert.ok(Math.abs(peaks[0].f - 440) < 1, `peak at ${peaks[0].f} Hz`);
  assert.ok(Math.abs(dB(peaks[0].a / 0.5)) < 0.5, `peak height ${peaks[0].a}`);
  assert.ok(Math.abs(dB(top / 0.5)) < 0.5);
});

test('middle C and the E above it are resolved as two peaks in a 139 ms slice', () => {
  const { peaks } = pickPeaks(spectrum(tones([[262, 0.4], [330, 0.4]]), RATE));

  assert.equal(peaks.length, 2);
  assert.ok(Math.abs(peaks[0].f - 262) < 2, `first peak at ${peaks[0].f} Hz`);
  assert.ok(Math.abs(peaks[1].f - 330) < 2, `second peak at ${peaks[1].f} Hz`);
});

test('a faint peak on the skirt of a much stronger neighbour is dropped', () => {
  // 470 Hz is a separate local maximum 1.1 semitones above 440 Hz, 34 dB weaker.
  const { peaks } = pickPeaks(spectrum(tones([[440, 1.0], [470, 0.02]]), RATE));

  assert.deepEqual(peaks.map((p) => Math.round(p.f)), [440]);
});

test('a faint peak far from the strong one is kept', () => {
  const { peaks } = pickPeaks(spectrum(tones([[440, 1.0], [880, 0.02]]), RATE));

  assert.deepEqual(peaks.map((p) => Math.round(p.f)), [440, 880]);
});

test('peaks below 70 Hz and above 5000 Hz are ignored', () => {
  const { peaks } = pickPeaks(spectrum(tones([[50, 0.5], [440, 0.5], [6000, 0.5]]), RATE));

  assert.deepEqual(peaks.map((p) => Math.round(p.f)), [440]);
});

test('nothing that the noise profile already contains is reported as a peak', () => {
  const spec = spectrum(tones([[440, 0.5]]), RATE);

  const { peaks } = pickPeaks(spec, spec.mag);

  assert.equal(peaks.length, 0);
});

test('levelAt reads the height of the spectrum near a frequency', () => {
  const spec = spectrum(tones([[440, 0.5]]), RATE);

  assert.ok(Math.abs(dB(levelAt(spec, 440) / 0.5)) < 0.5);
  assert.ok(levelAt(spec, 660) < 0.005);
});

test('noiseProfile keeps the largest value seen in each bin', () => {
  const quiet = tones([[200, 0.01]]);
  const loud = tones([[200, 0.03], [900, 0.02]]);

  const profile = noiseProfile([quiet, loud], RATE);
  const spec = { mag: profile, binHz: spectrum(quiet, RATE).binHz };

  assert.ok(Math.abs(dB(levelAt(spec, 200) / 0.03)) < 0.5);
  assert.ok(Math.abs(dB(levelAt(spec, 900) / 0.02)) < 0.5);
});
