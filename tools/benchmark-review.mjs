// Run the same combined check as the lab on isolated chords, without
// giving it fixture timing, intended omissions or the played pitches.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { trials, rate } from './chord-fixtures.mjs';
import { validationTrials } from './validation-chords.mjs';
import { createListener, resampler, FRAME_MS } from '../hearing-lab/model.js';
import { assets, verify } from '../hearing-lab/assets.js';
import { ChordListener } from '../hearing-lab/review.js';

const [dir, set = 'original', piano] = process.argv.slice(2).filter(s => s !== '--details');
if (!dir || !['original', 'second', 'fresh', 'holdout'].includes(set) || (set !== 'original' && !piano)) {
  throw new Error('Usage: node tools/benchmark-review.mjs MODEL_DIR [original|second|fresh|holdout] [PCM_DIR] [--details]');
}
const files = assets.map(asset => resolve(dir, asset.name));
const [, wasm, model] = await Promise.all(assets.map(async (asset, i) => verify(asset, await readFile(files[i]))));
const ort = await import(pathToFileURL(files[0]));
const listener = await createListener(ort, model, wasm);
const totals = {};
const examples = set === 'original' ? trials() : validationTrials(piano, set);
for (const { input, notes, hands, played, kind, delay, balance } of examples) {
  const current = new ChordListener(rate, notes, hands);
  const convert = resampler(rate);
  const detected = new Set(), readings = [], results = [];
  let through = 0;
  listener.reset();
  for (let i = 0; i < input.length; i += 1024) {
    const block = input.subarray(i, i + 1024);
    for (const event of current.push(block)) {
      if (event.verdict === 'right') readings.push(event);
    }
    const frames = [];
    for (const frame of convert(block)) {
      const { attacks, confidence, active } = await listener.run(frame);
      through += FRAME_MS;
      frames.push({ at: through, notes: attacks, confidence, active });
      // Only the old offline comparison was given the fixture start time.
      if (through <= (set === 'original' ? 250 : 240) + 500) {
        for (const key of attacks) detected.add(key);
      }
    }
    results.push(...current.update(frames, through));
  }
  const row = totals[kind] ??= { trials: 0, previousPasses: 0, combinedPasses: 0 };
  row.trials++;
  if (readings.some(r => r.unchecked.every(key => detected.has(key)))) row.previousPasses++;
  if (results.some(result => result.complete)) row.combinedPasses++;
  if (process.argv.includes('--details')) console.log(JSON.stringify({ notes, played, kind, delay, balance, results }));
}
console.table(totals);
