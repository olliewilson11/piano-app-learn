// Compare the original graph and FFT input, or FFT with and without the
// zero-skipping projection, on local development drills.
// No microphone, network access or timing thresholds. Run on an idle machine.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assets, verify } from '../../hearing-lab/assets.js';
import { createListener, FRAME, resampler } from '../../hearing-lab/model.js';

const [folder, drills, mode] = process.argv.slice(2);
if (!drills || (mode && mode !== '--projection')) {
  throw Error('Usage: node test/integration/listener-speed.mjs MODEL_DIR OCTAVE_INTERRUPTION_DIR [--projection]');
}
const projection = mode === '--projection';
const files = assets.map(a => resolve(folder, a.name));
const [, wasm, model] = await Promise.all(assets.map(async (a, i) => verify(a, await readFile(files[i]))));
// Exercise the same fallback as a browser that rejects the FFT graph.
let attempts = 0;
const fallback = await createListener({
  env: { wasm: {} },
  InferenceSession: {
    async create(data) {
      attempts++;
      if (data !== model) throw Error('Unsupported input');
      return { inputMetadata: [] };
    },
  },
}, model, wasm, { sparse: false });
assert.equal(attempts, 2);
assert.equal(fallback.optimized, false);
// A failed second session must release the first and still use the FFT.
attempts = 0;
let released = false;
const single = await createListener({
  env: { wasm: {} },
  InferenceSession: {
    async create() {
      if (++attempts === 2) throw Error('Second graph unsupported');
      return { inputMetadata: [], async release() { released = true; } };
    },
  },
}, model, wasm);
assert.ok(released);
assert.equal(attempts, 3);
assert.equal(single.optimized, true);
assert.equal(single.projected, false);
await verify(assets[2], model);
const ort = await import(pathToFileURL(files[0]));
const original = await createListener(ort, model, wasm, { optimize: projection, sparse: false });
const fast = await createListener(ort, model, wasm, { sparse: projection });
assert.equal(original.optimized, projection);
assert.equal(original.projected, false);
assert.equal(fast.projected, projection);
assert.equal(fast.optimized, true, 'check the FFT graph digest, inputs and runtime');

// Exercise resets, three types of interruption and each kind of strike.
const cases = JSON.parse(await readFile(resolve(drills, 'manifest.json'), 'utf8'))
  .filter(row => /^mono-48-(lost|silence|repeat)-/.test(row.file));
assert.equal(cases.length, 18, 'use the octave-interruptions development fixtures');
const clips = [];
for (const { file, sha256, sr } of cases) {
  const data = await readFile(resolve(drills, 'excerpts', file));
  assert.equal(createHash('sha256').update(data).digest('hex'), sha256);
  const pcm = new Float32Array(data.length / 4);
  for (let i = 0; i < pcm.length; i++) pcm[i] = data.readInt16LE(4 * i) / 32768;
  clips.push(resampler(sr)(pcm));
}
const samples = { reference: [], candidate: [] };
let frames = 0, maxDelta = 0, changedScores = 0;
async function play(listener, clip, timings) {
  listener.reset();
  const output = [];
  for (const frame of clip) {
    const start = performance.now();
    output.push(await listener.run(frame));
    timings?.push(performance.now() - start);
  }
  return output;
}
await play(original, clips[0]);
await play(fast, clips[0]);
for (const [i, clip] of clips.entries()) {
  let a, b;
  // Alternate ordering to share the effects of scheduling and warm caches.
  if (i % 2 === 0) a = await play(original, clip, samples.reference);
  b = await play(fast, clip, samples.candidate);
  if (i % 2 !== 0) a = await play(original, clip, samples.reference);
  for (const [j, reference] of a.entries()) {
    frames++;
    const where = cases[i].file + ' frame ' + j;
    assert.deepEqual(b[j].active, reference.active, where + ' active notes');
    assert.deepEqual(b[j].attacks, reference.attacks, where + ' new strikes');
    const before = reference.confidence, after = b[j].confidence;
    if (projection) assert.deepEqual(after, before, where + ' confidence');
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const delta = Math.abs((before[key] ?? 0) - (after[key] ?? 0));
      if (delta > 0) changedScores++;
      maxDelta = Math.max(maxDelta, delta);
    }
  }
}
function stats(values) {
  values.sort((a, b) => a - b);
  const mean = values.reduce((n, v) => n + v, 0) / values.length;
  return { meanMs: +mean.toFixed(2), p95Ms: +values[Math.ceil(.95 * values.length) - 1].toFixed(2) };
}
function report(times, from = 0, to) {
  console.table({
    [projection ? 'fft' : 'original']: stats(times.reference.slice(from, to)),
    [projection ? 'skipZeros' : 'fft']: stats(times.candidate.slice(from, to)),
  });
}
report(samples);
console.log({ frames, changedScores, maxDelta });

// Let the real model close its silence gate, drift very slightly while
// quiet, then compare the first untouched strike and its full decay.
const pause = Array.from({ length: 135 }, (_, i) => new Float32Array(FRAME).fill(i * .000001));
const wake = [...pause, ...clips[0]];
const quietTimes = { reference: [], candidate: [] };
const ref = await play(original, wake, quietTimes.reference);
const actual = await play(fast, wake, quietTimes.candidate);
assert.ok(ref.slice(pause.length).some(x => x.attacks.length));
let preGateDelta = 0;
for (const [i, out] of ref.entries()) {
  if (projection) assert.deepEqual(actual[i], out, 'silence and wake frame ' + i);
  // The FFT can round sub-threshold scores differently before the gate
  // closes. The closed gate must agree exactly, including all scores.
  if (i < 100) {
    const scores = actual[i].confidence;
    for (const key of new Set([...Object.keys(out.confidence), ...Object.keys(scores)])) {
      preGateDelta = Math.max(preGateDelta, Math.abs((out.confidence[key] ?? 0) - (scores[key] ?? 0)));
    }
  } else if (i < pause.length) {
    assert.deepEqual(out, { active: [], attacks: [], confidence: {} });
    assert.deepEqual(actual[i], out);
  }
  assert.deepEqual(actual[i].active, out.active);
  assert.deepEqual(actual[i].attacks, out.attacks);
}
console.log({ preGateDelta });
console.log('Verified quiet frames and the first strike after a pause.');
report(quietTimes, 101, pause.length);
