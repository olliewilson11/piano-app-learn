// Slide the lab's isolated sample drills across one full inference frame.
// Evaluate both the first response and any later score advance. No audio
// is played, saved or uploaded. Run from the repository root with FFmpeg.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assets, verify } from '../hearing-lab/assets.js';
import { chords } from '../hearing-lab/examples.js';
import { createListener, FRAME_MS, resampler } from '../hearing-lab/model.js';
import { mixNote, rate } from './chord-fixtures.mjs';
import { matchedDecision, replayListener } from './replay-listener.mjs';

const [dir, flag] = process.argv.slice(2);
if (!dir || (flag && flag !== '--details')) {
  throw Error('Usage: node tools/benchmark-alignment.mjs MODEL_DIR [--details]');
}
const files = assets.map(asset => resolve(dir, asset.name));
const [, wasm, model] = await Promise.all(assets.map(async (a, i) => verify(a, await readFile(files[i]))));
const listener = await createListener(await import(pathToFileURL(files[0])), model, wasm);

async function predict(input) {
  listener.reset();
  const convert = resampler(rate);
  const batches = [];
  let at = 0;
  for (let i = 0; i < input.length; i += 1024) {
    const batch = [];
    for (const frame of convert(input.subarray(i, i + 1024))) {
      const { attacks, active, confidence } = await listener.run(frame);
      at += FRAME_MS;
      batch.push({ at, notes: attacks, active, confidence });
    }
    batches.push(batch);
  }
  return batches;
}

const summary = {};
for (const { name, notes } of chords) {
  for (const [index, omit] of [null, ...notes].entries()) {
    const label = ['complete', 'no bass', 'no octave', 'no third', 'no fifth'][index];
    const row = summary[name + ' / ' + label] = {
      trials: 0, labPass: 0, firstPass: 0, unchecked: 0, noDecision: 0, anyAdvance: 0, lateOnly: 0,
    };
    const clip = new Float32Array(rate);
    for (const note of notes) if (note !== omit) mixNote(clip, note, .25, .25);
    const start = clip.findIndex(x => Math.abs(x) > .001);
    if (start < 0) throw Error('Silent fixture');
    for (let offset = 0; offset < FRAME_MS; offset += 4) {
      const lead = rate + Math.round(rate * offset / 1000);
      const input = new Float32Array(lead + clip.length);
      input.set(clip, lead);
      const batches = await predict(input);
      const replay = await replayListener(input, rate, notes, batches);
      const { result, song, anyAdvance } = matchedDecision(replay, (lead + start) * 1000 / rate);
      const pass = song?.verdict === 'right';
      row.trials++;
      if (result?.complete) row.labPass++;
      if (pass) row.firstPass++;
      if (pass && song.unchecked?.length) row.unchecked++;
      if (!song) row.noDecision++;
      if (anyAdvance) row.anyAdvance++;
      if (anyAdvance && !pass) row.lateOnly++;
      if (flag) console.log(JSON.stringify({ name, omit, offset, result, song, anyAdvance }));
    }
  }
}
console.table(summary);
