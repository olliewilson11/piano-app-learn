// The streaming online_amt export takes one 32 ms frame and its recurrent
// state. See README.md for the model, source revision and licences.
export const RATE = 16000;
export const FRAME = 512;
export const FRAME_MS = FRAME * 1000 / RATE;

export async function createListener(ort, model, wasm) {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = wasm;
  const session = await ort.InferenceSession.create(model, {
    executionProviders: ['wasm'], executionMode: 'sequential',
  });
  const state = {};
  for (const { name, type, shape } of session.inputMetadata) {
    if (name === 'audio_chunk' || name === 'reset') continue;
    const ArrayType = type === 'int64' ? BigInt64Array : Float32Array;
    state[name] = new ort.Tensor(type, new ArrayType(shape.reduce((a, b) => a * b)), shape);
  }
  let fresh = true;
  return {
    reset() { fresh = true; },
    async run(frame) {
      const audio = new ort.Tensor('float32', frame, [1, FRAME]);
      const reset = new ort.Tensor('bool', Uint8Array.of(Number(fresh)), [1]);
      const result = await session.run({ audio_chunk: audio, reset, ...state });
      audio.dispose();
      reset.dispose();
      const active = [], attacks = [], confidence = {};
      const keys = result.previous_output_out.data;
      if (result.signal_active.data[0]) {
        for (let i = 0; i < keys.length; i++) {
          // The 88 states start at A0. 2 is sustain, 3 and 4 are new attacks.
          const value = Number(keys[i]);
          if (value >= 2) active.push(21 + i);
          if (value >= 3 && (fresh || keys[i] !== state.previous_output.data[i])) attacks.push(21 + i);
        }
      }
      // Five non-negative state weights per key. Preserve sub-threshold
      // onset evidence for the acoustic check, separate from hard attacks.
      const scores = result.scores.data;
      for (let i = 0; i < keys.length; i++) {
        const k = i * 5;
        const sum = scores[k] + scores[k + 1] + scores[k + 2] + scores[k + 3] + scores[k + 4];
        const onset = (scores[k + 3] + scores[k + 4]) / sum;
        if (onset > 0.004) confidence[i + 21] = Math.round(onset * 10000) / 10000;
      }
      for (const name in state) {
        state[name].dispose();
        state[name] = result[name + '_out'];
      }
      result.signal_active.dispose();
      result.scores.dispose();
      fresh = false;
      return { active, attacks, confidence };
    },
  };
}

// Band-limit phone mic audio before downsampling. Keep filter history,
// fractional position and unfinished output across AudioWorklet messages.
export function resampler(rate) {
  if (!Number.isFinite(rate) || rate < RATE || rate > 192000) throw new Error('Unsupported sample rate.');
  const radius = 24;
  const phases = 128;
  const cutoff = 0.90 * RATE / rate;
  const filters = Array.from({ length: phases }, (_, phase) => {
    const coeffs = Float32Array.from({ length: 2 * radius }, (_, i) => {
      const t = i - radius + 1 - phase / phases;
      const sinc = t === 0 ? cutoff : Math.sin(Math.PI * t * cutoff) / (Math.PI * t);
      return sinc * (0.5 + 0.5 * Math.cos(Math.PI * t / radius));
    });
    const norm = coeffs.reduce((a, b) => a + b);
    return coeffs.map(x => x / norm);
  });
  let tail = new Float32Array(radius - 1);
  let pos = (radius - 1) * RATE;
  let output = new Float32Array(FRAME), used = 0;
  return function push(block) {
    const samples = new Float32Array(tail.length + block.length);
    samples.set(tail);
    samples.set(block, tail.length);
    const frames = [];
    while (Math.floor(pos / RATE) + radius < samples.length) {
      const start = Math.floor(pos / RATE) - radius + 1;
      const filter = filters[Math.floor((pos % RATE) * phases / RATE)];
      let sum = 0;
      for (let i = 0; i < filter.length; i++) sum += samples[start + i] * filter[i];
      output[used++] = sum;
      if (used === FRAME) {
        frames.push(output);
        used = 0;
        output = new Float32Array(FRAME);
      }
      pos += rate;
    }
    const discard = Math.floor(pos / RATE) - radius + 1;
    tail = samples.slice(discard);
    pos -= discard * RATE;
    return frames;
  };
}
