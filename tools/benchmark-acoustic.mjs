// Feed the Listening lab the audio and target only. Reference attacks and
// intentional omissions are used for scoring after inference.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assets, verify } from '../hearing-lab/assets.js';
import { createListener, resampler, FRAME_MS } from '../hearing-lab/model.js';
import { modelRate } from '../js/listen/combined.js';
import { byOutcome, controlKind, feedbackResult, fifthTrials, independentPairs, octaveTrials, pairedMetrics, practiceOutcome, repeatTrials } from './listener-metrics.mjs';
import { matchedDecision, octaveDrillResult, passageResult, replayListener } from './replay-listener.mjs';

const [modelDir, directory, ...args] = process.argv.slice(2);
// Match the one saved Coach setting for the whole run. Never infer it
// from the target chord, file name or performance labels.
const references = args.filter(arg => arg.startsWith('--a4='));
const options = args.filter(arg => !references.includes(arg));
const hz = references.length ? Number(references[0].slice(5)) : 440;
if (references.length > 1 || !Number.isInteger(hz) || hz < 430 || hz > 446) {
  throw Error('Use one A4 frequency in whole Hz from 430 to 446');
}
const tuneCents = 1200 * Math.log2(hz / 440);
if (references.length) console.log('A4 reference · ' + hz + ' Hz');
const melodyTest = options.includes('--melody');
const fifths = options.includes('--fifths');
const repeats = options.includes('--repeats');
const octaves = options.includes('--octaves');
const diagnostic = fifths || repeats || octaves;
if (diagnostic && (melodyTest || [fifths, repeats, octaves].filter(Boolean).length > 1 || options.includes('--require-98'))) {
  throw Error('Run each diagnostic separately from the paired gate and other exercises');
}
if (melodyTest && (options.includes('--cold') || options.includes('--require-98'))) {
  throw Error('The melody exercise uses full development clips only');
}
if (!directory || options.some(o => !['--details', '--cold', '--require-98', '--melody', '--fifths', '--repeats', '--octaves'].includes(o))) {
  throw Error('Usage: node tools/benchmark-acoustic.mjs MODEL_DIR CLIP_DIR [--a4=440] [--details] [--cold] [--require-98] [--melody|--fifths|--repeats|--octaves]');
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
const drills = rows.some(row => row.nextMs !== undefined);
if (drills && (diagnostic || melodyTest || options.includes('--cold') || options.includes('--require-98') ||
    rows.some(row => !(row.nextMs > row.onsetMs) || row.keys.length !== 2 || row.keys[1] - row.keys[0] !== 12 ||
      !['together', 'soft', 'spread', 'no-upper', 'no-lower', 'held'].includes(row.kind)))) {
  throw Error('Run octave-drills separately, without the paired gate or other exercises');
}
const totals = {};
const corrections = {};
function trackFeedback(label, played, target, response) {
  const summary = corrections[label] ??= { trials: 0, exact: 0, partial: 0, misleading: 0, unnamed: 0, heardExact: 0 };
  const { kind, heardExact } = feedbackResult(played, target, response);
  summary.trials++;
  summary[kind]++;
  if (heardExact) summary.heardExact++;
}

const melodyStats = {
  notes: 0, correct: 0, noDecision: 0, wrongTargets: 0, falseAdvances: 0,
  noControlDecision: 0, earlyControl: 0, pairs: 0, both: 0,
};
if (melodyTest && !rows.some(row => row.melody)) throw Error('Prepare paired-train with melody labels first');
const paired = rows.length > 0 && rows.every(r => r.control && r.error);
if (paired) {
  for (const row of rows) {
    const kind = controlKind(row);
    if (!kind) throw Error('Expected exactly one key change in the control for ' + row.file);
    if (kind !== row.error) {
      console.warn('Reclassified %s control as %s for %s', row.error, kind, row.file);
      row.error = kind;
    }
  }
}
if (options.includes('--require-98') && !independentPairs(rows)) {
  throw Error('Use a paired test manifest with independent recordings for --require-98');
}
if (fifths && (!paired || rows.some(row => !Array.isArray(row.held)))) {
  throw Error('Rebuild the paired manifest with held keys for --fifths');
}
if (octaves && (!paired || options.includes('--cold') || rows.some(row =>
  (row.split !== 'train' && row.group !== 'upright') || !Array.isArray(row.held)))) {
  throw Error('Use full paired-train or disklavier clips with held key labels for --octaves');
}
if (repeats && (!paired || options.includes('--cold') || rows.some(row =>
  row.split !== 'train' || !Array.isArray(row.repeated) || !Array.isArray(row.held)))) {
  throw Error('Use full paired-train clips with repeated and held key labels for --repeats');
}
for (const { sr, group, kind: label, file, sha256, keys: score, control, error, onsetMs, nextMs, melody, held, repeated } of rows) {
  if (repeats && !repeated.length && !held.length) continue;
  if (melodyTest && !melody) continue;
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
  const { batches, attacks } = await infer(pcm, modelRate(sr, tuneCents));
  if (drills) {
    const { practice } = await replayListener(pcm, sr, [score[0]], batches, score, tuneCents);
    const required = ['together', 'soft', 'spread'].includes(label);
    const outcome = octaveDrillResult(practice, onsetMs, nextMs, required);
    const summary = totals[group + ' ' + label] ??= {
      trials: 0, verified: 0, missed: 0, refused: 0, falsePass: 0, blocked: 0, early: 0, noDecision: 0,
    };
    summary.trials++;
    summary[outcome]++;
    if (options.includes('--details')) console.log(JSON.stringify({ file, group, kind: label, outcome, practice }));
    continue;
  }
  if (melodyTest) {
    const { pitch, adjacent } = melody;
    // Use the file digest alone to choose a neighbouring key or octave.
    const distance = parseInt(sha256[0], 16) % 2 ? 1 : 12;
    const wrong = pitch + (pitch < 62 ? distance : -distance);
    const run = async key => {
      const { practice } = await replayListener(pcm, sr, [key], batches, score, tuneCents);
      return passageResult(practice, melody.onsetMs, onsetMs);
    };
    const positive = await run(pitch), negative = await run(wrong);
    melodyStats.notes++;
    if (positive.notePassed) melodyStats.correct++;
    if (positive.missing) melodyStats.noDecision++;
    melodyStats.wrongTargets++;
    if (negative.early) melodyStats.earlyControl++;
    if (negative.advanced) melodyStats.falseAdvances++;
    if (negative.missing) melodyStats.noControlDecision++;
    if (adjacent) {
      melodyStats.pairs++;
      if (positive.bothPassed) melodyStats.both++;
    }
    if (options.includes('--details')) console.log(JSON.stringify({ file, pitch, wrong, adjacent, positive, negative }));
    continue;
  }
  const tests = repeats ? repeatTrials(score, held, repeated)
    : fifths ? fifthTrials(score, held)
    : octaves ? octaveTrials(score, held) : [[label, score]];
  if (control && !diagnostic) tests.push([error, control]);
  for (const [kind, keys] of tests) {
    const replay = await replayListener(pcm, sr, keys, batches, null, tuneCents);
    // Score only the first matched verdict. Never substitute an earlier
    // resonance or cherry-pick the best reading from multiple attempts.
    const at = onsetMs - (cold ? 1000 : 0);
    const { result, usual, song, anyAdvance, lateLabPass, lateSongPass } = matchedDecision(replay, at);
    const modelNotes = [...new Set(attacks.filter(e => {
      const time = e.at * modelRate(sr, tuneCents) / sr;
      return time >= at + 70 && time <= at + 500;
    }).flatMap(e => e.notes))];
    const summary = totals[group + ' ' + kind] ??= {
      trials: 0, verified: 0, noReading: 0, advanced: 0, uncheckedPass: 0, wrong: 0, retry: 0, noSongDecision: 0,
      lateLabPass: 0, lateSongPass: 0, unmatchedLabPass: 0, unmatchedSongPass: 0,
      topUnclear: 0, modelTop: 0, modelAll: 0, usualAll: 0, anyAdvance: 0,
    };
    summary.trials++;
    if (result?.complete) summary.verified++;
    if (!result) summary.noReading++;
    summary[practiceOutcome(song)]++;
    if (anyAdvance) summary.anyAdvance++;
    if (lateLabPass) {
      summary.lateLabPass++;
      if (!result) summary.unmatchedLabPass++;
    }
    if (lateSongPass) {
      summary.lateSongPass++;
      if (!song) summary.unmatchedSongPass++;
    }
    if (!diagnostic && control && kind === error && keys.length > 1 && song?.verdict === 'wrong') {
      trackFeedback('Original correction', score, keys, song);
      trackFeedback('Displayed correction', score, keys, song.advice ?? song);
    }
    if (song?.verdict === 'right' && song.unchecked?.length) summary.uncheckedPass++;
    if (result?.unresolved.includes(keys.at(-1))) summary.topUnclear++;
    if (modelNotes.includes(keys.at(-1))) summary.modelTop++;
    if (keys.every(k => modelNotes.includes(k))) summary.modelAll++;
    if (usual?.verdict === 'right' && !usual.unchecked.length) summary.usualAll++;
    if (options.includes('--details')) console.log(JSON.stringify({
      file, group, kind, keys, result, usual, song, modelNotes, anyAdvance, lateLabPass, lateSongPass,
    }));
  }
}
if (melodyTest) console.table([melodyStats]);
else console.table(totals);
if (paired && !melodyTest && !diagnostic) {
  if (Object.keys(corrections).length) console.table(corrections);
  const report = pairedMetrics(byOutcome(totals));
  const percent = x => (100 * x).toFixed(2) + '%';
  console.table(report.map(r => ({ ...r, accuracy: percent(r.accuracy),
    lowerVerified: percent(r.lowerVerified), lowerRejected: percent(r.lowerRejected) })));
  if (options.includes('--require-98') && report.some(r => !r.passed)) process.exitCode = 1;
}
