// Feed the Listening lab the audio and target only. Reference attacks and
// intentional omissions are used for scoring after inference.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assets, verify } from '../hearing-lab/assets.js';
import { createListener, resampler, FRAME_MS } from '../hearing-lab/model.js';
import { pairedMetrics } from './listener-metrics.mjs';
import { matchedDecision, replayListener } from './replay-listener.mjs';

const [modelDir, directory, ...options] = process.argv.slice(2);
if (!directory || options.some(o => !['--details', '--cold', '--require-98'].includes(o))) {
  throw Error('Usage: node tools/benchmark-acoustic.mjs MODEL_DIR CLIP_DIR [--details] [--cold] [--require-98]');
}
const files = assets.map(asset => resolve(modelDir, asset.name));
const [, wasm, model] = await Promise.all(assets.map(async (asset, i) => verify(asset, await readFile(files[i]))));
const listener = await createListener(await import(pathToFileURL(files[0])), model, wasm);

async function infer(pcm, rate) {
  const convert = resampler(rate);
  listener.reset();
  const batches = [], attacks = [];
  let through = 0;
  for (let i = 0; i < pcm.length; i += 1024) {
    const block = pcm.subarray(i, i + 1024);
    const frames = [];
    for (const frame of convert(block)) {
      const { attacks: notes, confidence, active } = await listener.run(frame);
      through += FRAME_MS;
      frames.push({ at: through, notes, confidence, active });
      if (notes.length) attacks.push({ at: through, notes });
    }
    batches.push(frames);
  }
  return { batches, attacks };
}

const rows = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
const totals = {};
const paired = rows.length > 0 && rows.every(r => r.control && r.error);
if (options.includes('--require-98') && (!paired || rows.some(r => r.split !== 'test') ||
    new Set(rows.map(r => r.path)).size !== rows.length)) {
  throw Error('Use a paired test manifest with independent recordings for --require-98');
}
for (const { sr, group, kind: label, file, sha256, keys: score, control, error, onsetMs } of rows) {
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
  const { batches, attacks } = await infer(pcm, sr);
  const tests = [[label, score]];
  if (control) tests.push([error, control]);
  for (const [kind, keys] of tests) {
    const replay = await replayListener(pcm, sr, keys, batches);
    // Score only the first matched verdict. Never substitute an earlier
    // resonance or cherry-pick the best reading from multiple attempts.
    const at = onsetMs - (cold ? 1000 : 0);
    const { result, usual, song } = matchedDecision(replay, at);
    const modelNotes = [...new Set(attacks.filter(e => e.at >= at + 70 && e.at <= at + 500).flatMap(e => e.notes))];
    const summary = totals[group + ' ' + kind] ??= {
      trials: 0, verified: 0, noReading: 0, advanced: 0, noSongDecision: 0, topUnclear: 0, modelTop: 0, modelAll: 0, usualAll: 0,
    };
    summary.trials++;
    if (result?.complete) summary.verified++;
    if (!result) summary.noReading++;
    if (!song) summary.noSongDecision++;
    if (song?.verdict === 'right') summary.advanced++;
    if (result?.unresolved.includes(keys.at(-1))) summary.topUnclear++;
    if (modelNotes.includes(keys.at(-1))) summary.modelTop++;
    if (keys.every(k => modelNotes.includes(k))) summary.modelAll++;
    if (usual?.verdict === 'right' && !usual.unchecked.length) summary.usualAll++;
    if (options.includes('--details')) console.log(JSON.stringify({ file, group, kind, keys, result, usual, song, modelNotes }));
  }
}
console.table(totals);
if (paired) {
  const byKind = Object.fromEntries(Object.entries(totals).map(([k, v]) => [k.split(' ').at(-1), v]));
  const report = pairedMetrics(byKind);
  const percent = x => (100 * x).toFixed(2) + '%';
  console.table(report.map(r => ({ ...r, accuracy: percent(r.accuracy),
    lowerVerified: percent(r.lowerVerified), lowerRejected: percent(r.lowerRejected) })));
  if (options.includes('--require-98') && report.some(r => !r.passed)) process.exitCode = 1;
}
