import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Run the actual processor, including the block transfer that detaches its buffer.
export function worklet() {
  const output = [];
  let processor;
  runInNewContext(readFileSync(new URL('../../js/listen/mic-worklet.js', import.meta.url), 'utf8'), {
    Float32Array,
    AudioWorkletProcessor: class {
      port = { postMessage: (block, transfer) => output.push(structuredClone(block, { transfer })) };
    },
    registerProcessor: (name, Processor) => { processor = new Processor(); },
  });
  return { output, push: (...channels) => processor.process([channels]) };
}
