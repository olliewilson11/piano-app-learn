import test from 'node:test';
import assert from 'node:assert/strict';
import { continueSilence, frameSpectrum } from '../../hearing-lab/spectrum-model.js';
import { FRAME } from '../../hearing-lab/model.js';

// Compare to the original periodic Hann convolution at the two ends
// of the spectrum and at arbitrary non-zero bins in between.
test('the FFT input matches the model DFT over exactly four frames', () => {
  const previous = Float32Array.from({ length: 5120 }, (_, i) => ((31 * i + 5) % 201 - 100) / 256);
  const input = Float32Array.from({ length: FRAME }, (_, i) => i % 17 / 48);
  for (const history of [undefined, previous]) {
    const mag = frameSpectrum(input, history);
    assert.equal(mag.length, 1025);
    const x = [...(history ?? new Float32Array(1536)).slice(-1536), ...input];
    for (const k of [0, 1, 57, 77, 241, 619, 909, 1023, 1024]) {
      let re = 0, im = 0;
      for (let i = 0; i < x.length; i++) {
        const angle = 2 * Math.PI * i / x.length;
        const hann = .5 - .5 * Math.cos(angle);
        re += x[i] * Math.fround(hann * Math.cos(k * angle));
        im -= x[i] * Math.fround(hann * Math.sin(k * angle));
      }
      assert.ok(Math.abs(mag[k] - Math.hypot(re, im)) < 1e-5, 'DFT bin ' + k);
    }
  }
});

test('the first frame has zero history and the oldest unused samples drop out', () => {
  const silence = new Float32Array(FRAME);
  const history = new Float32Array(5120);
  history[history.length - 1024] = 1;
  assert.ok(frameSpectrum(silence, history).every(m => Math.abs(m - .5) < 1e-6));
  history.fill(0);
  history[history.length - 1537] = 1;
  assert.ok(frameSpectrum(silence, history).every(m => m === 0));
  assert.ok(frameSpectrum(silence).every(m => m === 0));
});

test('quiet frames preserve history, respect the model gate and wake at the float32 boundary', () => {
  const count = BigInt64Array.of(100n);
  const history = new Float32Array(5120);
  history[0] = 1; // falls out of the next window
  history[1024] = .0004;
  const quiet = new Float32Array(FRAME);
  quiet[100] = -.0005;
  assert.equal(continueSilence(quiet, history, count), false);
  assert.equal(history[0], 1);
  count[0] = 101n;
  assert.equal(continueSilence(quiet, history, count), true);
  assert.equal(count[0], 102n);
  assert.equal(history[512], Math.fround(.0004));
  assert.equal(history.at(-412), quiet[100]);
  const before = history.slice();
  const attack = new Float32Array(FRAME);
  attack[511] = .0005;
  assert.equal(continueSilence(attack, history, count), false);
  assert.deepEqual(history, before);
  assert.equal(count[0], 102n);
  attack[511] = .00049;
  assert.equal(continueSilence(attack, history, count), true);
});
