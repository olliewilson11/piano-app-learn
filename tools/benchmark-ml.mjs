// Run from the repo root with a directory containing the three files
// listed in hearing-lab/assets.js. See hearing-lab/README.md.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { trials, rate } from './chord-fixtures.mjs';
import { createListener, resampler, FRAME_MS } from '../hearing-lab/model.js';
import { assets, verify } from '../hearing-lab/assets.js';

const dir = process.argv[2];
if (!dir) throw new Error('Pass a directory containing the downloaded model and runtime');
const files = assets.map(asset => resolve(dir, asset.name));
const [, wasm, model] = await Promise.all(assets.map(async (asset, i) => verify(asset, await readFile(files[i]))));
const ort = await import(pathToFileURL(files[0]));
const listener = await createListener(ort, model, wasm);
const totals = {};
const durations = [];
for (const { input, notes, played, kind, delay, balance } of trials()) {
  const found = new Set();
  const hits = [];
  listener.reset();
  let frame = 0;
  for (const audio of resampler(rate)(input)) {
    const start = performance.now();
    const { attacks } = await listener.run(audio);
    const ms = performance.now() - start;
    const t = ++frame * FRAME_MS - 250;
    if (t >= 160) durations.push(ms);
    if (attacks.length) hits.push({ t, attacks });
    for (const n of attacks) found.add(n);
    if (t >= 600) break;
  }
  const group = kind === 'complete' ? Math.abs(delay) + ' ms' : kind;
  const row = totals[group] ??= { trials: 0, exact: 0, allPlayed: 0, extras: 0, falseMatch: 0 };
  row.trials++;
  const all = played.every(n => found.has(n));
  if (all) row.allPlayed++;
  if (all && found.size === played.length) row.exact++;
  if ([...found].some(n => !played.includes(n))) row.extras++;
  if (notes.some(n => !played.includes(n)) && notes.every(n => found.has(n))) row.falseMatch++;
  if (process.argv.includes('--details')) console.log(JSON.stringify({ notes, played, kind, delay, balance, hits }));
}
console.table(totals);
durations.sort((a, b) => a - b);
console.log('Frame compute ms, median and p95', ...[0.5, 0.95].map(q => durations[Math.floor(q * durations.length)].toFixed(1)));
