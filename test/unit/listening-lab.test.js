import test from 'node:test';
import assert from 'node:assert/strict';
import { createListener, resampler, FRAME, FRAME_MS } from '../../hearing-lab/model.js';
import { verify } from '../../hearing-lab/assets.js';

test('mic resampling stays on the 32 ms clock across uneven input blocks', () => {
  for (const rate of [44100, 48000]) {
    const pcm = Float32Array.from({ length: rate }, (_, i) => Math.sin(i * 2 * Math.PI * 440 / rate));
    const push = resampler(rate);
    const frames = [];
    for (let i = 0; i < pcm.length; i += 1024) frames.push(...push(pcm.subarray(i, i + 1024)));
    assert.equal(frames.length, Math.floor(1000 / FRAME_MS));
    assert.ok(frames.every(frame => frame.length === FRAME));
    assert.deepEqual(frames, resampler(rate)(pcm));
    assert.ok(Math.abs(frames[0][100] + 1) < 0.01);
  }
});

test('resampling suppresses out-of-band aliases that could look like piano keys', () => {
  const pcm = Float32Array.from({ length: 4800 }, (_, i) => Math.sin(i * 2 * Math.PI * 13000 / 48000));
  const [, frame] = resampler(48000)(pcm);
  assert.ok(frame.every(value => Math.abs(value) < 0.01));
});

test('repeated onsets count once, re-attacks count again, and trials reset the model', async () => {
  class Tensor {
    constructor(type, data) { this.data = data; }
    dispose() {}
  }
  const resets = [];
  const states = [3n, 3n, 2n, 4n, 4n];
  const session = {
    inputMetadata: [{ name: 'previous_output', type: 'int64', shape: [1, 1, 88] }],
    async run({ reset }) {
      resets.push(reset.data[0]);
      const keys = new BigInt64Array(88);
      keys[39] = states.shift();
      return {
        scores: new Tensor(), signal_active: new Tensor('bool', [1]),
        previous_output_out: new Tensor('int64', keys),
      };
    },
  };
  const ort = { Tensor, env: { wasm: {} }, InferenceSession: { create: async () => session } };
  const listener = await createListener(ort);
  const read = async () => (await listener.run(new Float32Array(FRAME))).attacks;
  assert.deepEqual([await read(), await read(), await read(), await read()], [[60], [], [], [60]]);
  listener.reset();
  assert.deepEqual(await read(), [60]);
  assert.deepEqual(resets, [1, 0, 0, 0, 1]);
  assert.equal(ort.env.wasm.numThreads, 1);
});

test('lab rejects substituted and incomplete assets before loading code', async () => {
  const asset = { name: 'fixture', bytes: 3, hash: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' };
  const bytes = new TextEncoder().encode('abc');
  assert.equal(await verify(asset, bytes), bytes);
  await assert.rejects(verify(asset, new Uint8Array(3)), /File check failed/);
  await assert.rejects(verify(asset, bytes.slice(1)), /File check failed/);
});
