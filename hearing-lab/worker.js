import { assets, loadAsset } from './assets.js';
import { createListener, FRAME, FRAME_MS, resampler } from './model.js';

let listener, convert, test, liveId, index;
const send = (type, data = {}) => postMessage({ type, ...data });

async function download(asset) {
  // Use the browser's HTTP cache where available. The lab checks every
  // byte before using it, even when the download comes from the cache.
  const response = await fetch(asset.url, { credentials: 'omit', cache: 'force-cache', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error('Download failed for ' + asset.name);
  const data = new Uint8Array(asset.bytes);
  const reader = response.body.getReader();
  let at = 0, last = -1;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    data.set(value, at);
    at += value.length;
    const mb = Math.floor(at / 1e6);
    if (last !== mb) {
      last = mb;
      send('progress', { name: asset.name, bytes: at });
    }
  }
  if (at !== asset.bytes) throw new Error('Incomplete download. Try again.');
  return data;
}

async function load() {
  const runtime = await loadAsset(assets[0], download);
  const url = URL.createObjectURL(new Blob([runtime], { type: 'text/javascript' }));
  let ort;
  try {
    ort = await import(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const wasm = await loadAsset(assets[1], download);
  const model = await loadAsset(assets[2], download);
  send('initialising');
  listener = await createListener(ort, model, wasm);
}

function reset(sampleRate) {
  convert = resampler(sampleRate);
  listener.reset();
  index = 0;
}

async function compare(block) {
  const frames = [], timings = [];
  for (const frame of convert(block)) {
    const start = performance.now();
    const notes = await listener.run(frame);
    const elapsed = performance.now() - start;
    index++;
    if (notes.active.length || Object.keys(notes.confidence).length) {
      frames.push({ at: index * FRAME_MS, notes: notes.attacks, active: notes.active, confidence: notes.confidence });
    }
    if (!test || index * FRAME_MS >= 410) timings.push(elapsed);
  }
  return { frames, through: index * FRAME_MS, timings };
}

async function benchmark(examples) {
  test = true;
  const timings = [], rows = [];
  // Compile and initialise the recurrent graph before measuring its
  // running cost. The warm-up chord is discarded and the state reset.
  reset(examples[0].sampleRate);
  await compare(examples[0].samples);
  for (const { samples, sampleRate } of examples) {
    reset(sampleRate);
    const heard = new Set();
    const frames = [];
    let first = null;
    for (let i = 0; i < samples.length; i += 1024) {
      const frame = await compare(samples.subarray(i, i + 1024));
      timings.push(...frame.timings);
      frames.push(...frame.frames);
      for (const event of frame.frames) {
        if (!event.notes.length) continue;
        first ??= event.at - 250;
        event.notes.forEach(n => heard.add(n));
      }
    }
    rows.push({ model: [...heard], first, frames, through: index * FRAME_MS });
    send('example', { count: rows.length });
  }
  test = false;
  send('results', { timings, rows, optimized: listener.optimized, projected: listener.projected });
}

async function handle({ type, id, examples, sampleRate, block, seq, warmup }) {
  if (type === 'load') {
    await load();
    if (warmup) {
      // Compile the graph away from the audio queue. Reset before the
      // first microphone frame so the warm-up cannot affect a verdict.
      const testTone = Float32Array.from({ length: FRAME }, (_, i) => .1 * Math.sin(i * .17));
      for (let i = 0; i < 8; i++) await listener.run(testTone);
      listener.reset();
    }
    send('ready');
  } else if (type === 'benchmark') {
    await benchmark(examples);
  } else if (type === 'start') {
    liveId = id;
    reset(sampleRate);
  } else if (type === 'block' && id === liveId) {
    const result = await compare(block);
    send('listening', { id, seq, ...result });
  } else if (type === 'stop') {
    liveId = null;
    convert = null;
  }
}

// A frame must finish updating the recurrent tensors before the next begins.
let queue = Promise.resolve();
self.onmessage = ({ data }) => {
  queue = queue.then(() => handle(data)).catch(error => send('failure', { message: String(error.message).slice(0, 220) }));
};
