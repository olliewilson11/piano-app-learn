// Replay exactly the same model frames through the lab and practice.
// Run in Node, one replay at a time. Only the worker transport is faked:
// there is no network or CPU backlog. No reference timestamps enter here.
import { ChordListener } from '../hearing-lab/review.js';
import { combinedInput } from '../js/listen/combined.js';
import { FRAME_MS } from '../hearing-lab/model.js';

export async function replayListener(pcm, rate, keys, batches) {
  const hands = keys.length > 1 ? [[keys[0]], keys.slice(1)] : [keys];
  const current = new ChordListener(rate, keys, hands);
  const readings = [], results = [], practice = [];
  const original = globalThis.Worker;
  let worker;
  globalThis.Worker = class {
    constructor() { worker = this; }
    postMessage(message) {
      if (message.type === 'load') this.onmessage({ data: { type: 'ready' } });
      if (message.type === 'start') this.id = message.id;
    }
    terminate() {}
  };
  const model = combinedInput(() => {}, event => practice.push(event));
  try {
    model.attach(current);
    await model.enable(true);
    if (!worker?.id) throw Error('Practice listener failed to start');
    let through = 0;
    for (let i = 0, b = 0; i < pcm.length; i += 1024, b++) {
      const block = pcm.subarray(i, i + 1024);
      const events = current.push(block);
      model.block(block);
      for (const e of events) {
        if (e.heard) readings.push(e);
        if (e.type !== 'strike') model.check(e);
      }
      const frames = batches[b];
      through += frames.length * FRAME_MS;
      results.push(...current.update(frames, through));
      worker.onmessage({ data: { type: 'listening', id: worker.id, seq: b + 1, frames, through } });
    }
    return { readings, results, practice };
  } finally {
    model.close();
    if (original === undefined) delete globalThis.Worker;
    else globalThis.Worker = original;
  }
}

export function matchedDecision({ readings, results, practice }, at) {
  const match = t => t >= at - 90 && t <= at + 140;
  return {
    result: results.find(e => match(e.at)),
    usual: readings.find(e => match(e.strike * 1000)),
    song: practice.find(e => e.heard && match(e.strike * 1000)),
  };
}
