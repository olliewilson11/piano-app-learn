// Feed the Listening lab the audio and target only. Reference attacks and
// intentional omissions are used for scoring after inference.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assets, verify } from '../hearing-lab/assets.js';
import { createListener, resampler, FRAME_MS } from '../hearing-lab/model.js';
import { ChordListener } from '../hearing-lab/review.js';

const [modelDir, directory, ...options] = process.argv.slice(2);
if (!directory || options.some(o => !['--details', '--cold'].includes(o))) {
  throw Error('Usage: node tools/benchmark-acoustic.mjs MODEL_DIR CLIP_DIR [--details] [--cold]');
}
const files = assets.map(asset => resolve(modelDir, asset.name));
const [, wasm, model] = await Promise.all(assets.map(async (asset, i) => verify(asset, await readFile(files[i]))));
const listener = await createListener(await import(pathToFileURL(files[0])), model, wasm);

async function replay(pcm, rate, keys) {
  const convert = resampler(rate);
  listener.reset();
  const current = new ChordListener(rate, keys, [[keys[0]], keys.slice(1)]);
  const readings = [], results = [], attacks = [];
  let through = 0;
  for (let i = 0; i < pcm.length; i += 1024) {
    const block = pcm.subarray(i, i + 1024);
    readings.push(...current.push(block).filter(e => e.heard));
    const frames = [];
    for (const frame of convert(block)) {
      const { attacks: notes, confidence } = await listener.run(frame);
      through += FRAME_MS;
      frames.push({ at: through, notes, confidence });
      if (notes.length) attacks.push({ at: through, notes });
    }
    results.push(...current.update(frames, through));
  }
  return { readings, results, attacks };
}

const rows = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
const totals = {};
for (const { sr, group, kind, file, sha256, keys, onsetMs } of rows) {
  const bytes = await readFile(join(directory, 'excerpts', file));
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw Error('Mismatched audio: ' + file);
  const cold = options.includes('--cold');
  if (cold && onsetMs < 1260) throw Error('--cold requires the concert set');
  const data = cold ? bytes.subarray(4 * sr) : bytes;
  // Stereo PCM16 downmix. Pad only the end so the last decision can finish.
  const pcm = new Float32Array(data.length / 4 + Math.ceil(.2 * sr));
  for (let i = 0; i < data.length; i += 4) {
    pcm[i / 4] = (data.readInt16LE(i) + data.readInt16LE(i + 2)) / 65536;
  }
  const { readings, results, attacks } = await replay(pcm, sr, keys);
  // Score only the first matched verdict. Never substitute an earlier
  // resonance or cherry-pick the best reading from multiple attempts.
  const at = onsetMs - (cold ? 1000 : 0);
  const match = t => t >= at - 90 && t <= at + 140;
  const result = results.find(e => match(e.at));
  const usual = readings.find(e => match(e.strike * 1000));
  const modelNotes = [...new Set(attacks.filter(e => e.at >= at + 70 && e.at <= at + 500).flatMap(e => e.notes))];
  const summary = totals[group + ' ' + kind] ??= {
    trials: 0, verified: 0, noReading: 0, topUnclear: 0, modelTop: 0, modelAll: 0, usualAll: 0,
  };
  summary.trials++;
  if (result?.complete) summary.verified++;
  if (!result) summary.noReading++;
  if (result?.unresolved.includes(keys.at(-1))) summary.topUnclear++;
  if (modelNotes.includes(keys.at(-1))) summary.modelTop++;
  if (keys.every(k => modelNotes.includes(k))) summary.modelAll++;
  if (usual?.verdict === 'right' && !usual.unchecked.length) summary.usualAll++;
  if (options.includes('--details')) console.log(JSON.stringify({ file, group, kind, keys, result, usual, modelNotes }));
}
console.table(totals);
