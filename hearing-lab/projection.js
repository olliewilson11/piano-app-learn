import { verify } from './assets.js';
import { front, back, kernel, weights } from './projection-data.js';

// Each part is either a [start, end) byte range in the pinned model or
// a short literal header. Verify the assembled graph before opening it.
async function graph(spec, model) {
  const data = new Uint8Array(spec.bytes);
  let cursor = 0;
  for (const part of spec.parts) {
    const chunk = part.length === 2 ? model.subarray(...part) : part;
    data.set(chunk, cursor);
    cursor += chunk.length;
  }
  if (cursor !== data.length) throw Error('Incomplete ' + spec.name);
  return verify(spec, data);
}

export async function projectionKernel() {
  const bytes = Uint8Array.from(atob(kernel), c => c.charCodeAt(0));
  const { instance } = await WebAssembly.instantiate(bytes);
  const { memory, project } = instance.exports;
  return {
    output: new Float32Array(memory.buffer, 36864, 1024),
    input: new Float32Array(memory.buffer, 4096, 7296),
    matrix: new Uint8Array(memory.buffer, 65536),
    project,
  };
}

// The acoustic network sets many inputs to exactly zero. Skip those
// weight rows in the large projection before the recurrent network.
// Keep all weights, the original order and full float32 precision.
export async function projectionSession(ort, model, open) {
  const { input, output, matrix, project } = await projectionKernel();
  matrix.set(await verify(weights, model.subarray(...weights.parts[0])));
  const encoder = await open(await graph(front, model));
  let decoder;
  try {
    decoder = await open(await graph(back, model));
  } catch (error) {
    await encoder.release();
    throw error;
  }
  const internal = new Set(['reset', 'signal_active', 'val_184']);
  return {
    inputMetadata: encoder.inputMetadata.concat(decoder.inputMetadata.filter(x => !internal.has(x.name))),
    async run({ lstm_h, lstm_c, previous_output, ...acoustic }) {
      const { view_9, ...encoded } = await encoder.run(acoustic);
      let projected;
      try {
        input.set(view_9.data);
        project();
        projected = new ort.Tensor('float32', output, [1, 1, 1024]);
        const decoded = await decoder.run({
          reset: acoustic.reset, lstm_h, lstm_c, previous_output,
          val_184: projected, signal_active: encoded.signal_active,
        });
        return { ...encoded, ...decoded };
      } catch (error) {
        for (const tensor of Object.values(encoded)) tensor.dispose();
        throw error;
      } finally {
        view_9.dispose();
        projected?.dispose();
      }
    },
  };
}
