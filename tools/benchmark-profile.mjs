// Compare identical isolated key samples before and after guided setup.
// No network, playback or real microphone. The examples share source keys.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assets, verify } from '../hearing-lab/assets.js';
import { chords } from '../hearing-lab/examples.js';
import { createListener, FRAME_MS, resampler } from '../hearing-lab/model.js';
import { exercises, PianoSetup, profileInput } from '../js/listen/profile.js';
import { modelRate } from '../js/listen/combined.js';
import { mixNote, rate } from './chord-fixtures.mjs';
import { matchedDecision, replayListener } from './replay-listener.mjs';

const folder = process.argv[2];
if (!folder) throw Error('Usage: node tools/benchmark-profile.mjs MODEL_DIR');
const files = assets.map(a => resolve(folder, a.name));
const [, wasm, model] = await Promise.all(assets.map(async (a, i) => verify(a, await readFile(files[i]))));
const listener = await createListener(await import(pathToFileURL(files[0])), model, wasm);
if (!listener.projected) throw Error('Projection unavailable');

function sample(notes, hz) {
  const keys = new Float32Array(rate);
  for (const key of notes) mixNote(keys, key, 0, .25);
  const clip = new Float32Array(rate);
  for (let i = rate / 4; i < rate; i++) {
    const x = (i - rate / 4) * hz / 440, k = Math.floor(x);
    clip[i] = keys[k] + (keys[k + 1] - keys[k]) * (x - k);
  }
  return clip;
}

function measure(hz) {
  const setup = new PianoSetup(rate);
  const feed = input => {
    for (let i = 0; i < input.length; i += 1024) setup.push(input.subarray(i, i + 1024));
  };
  feed(new Float32Array(2 * rate));
  for (const keys of exercises) {
    feed(sample(keys, hz));
    feed(new Float32Array(rate / 2));
  }
  if (setup.phase !== 'done') throw Error('Setup failed on ' + exercises[setup.readings.length]);
  return setup.summary();
}

async function check(clip, notes, profile) {
  const input = profileInput({ pianoProfile: profile });
  const tune = 1200 * Math.log2((profile?.tuning || 440) / 440);
  const convert = resampler(modelRate(rate, tune));
  const pcm = input.prepare(clip), batches = [];
  listener.reset();
  let at = 0;
  for (let i = 0; i < pcm.length; i += 1024) {
    const batch = [];
    for (const frame of convert(pcm.subarray(i, i + 1024))) {
      const { attacks, active, confidence } = await listener.run(frame);
      at += FRAME_MS;
      batch.push({ at, notes: attacks, active, confidence });
    }
    batches.push(batch);
  }
  const replay = await replayListener(pcm, rate, notes, batches, null, tune, input.sensitivity);
  const onset = clip.findIndex(x => Math.abs(x) > .001) * 1000 / rate;
  return matchedDecision(replay, onset);
}

for (const hz of [432, 440]) {
  const profile = measure(hz);
  console.log('Source A4', hz, 'Measured', profile.tuning, 'Gain dB', profileInput({ pianoProfile: profile }).gainDb);
  for (const calibration of [null, profile]) {
    const misses = [], falsePasses = [], unanswered = [];
    for (const { name, notes } of chords) {
      for (const omit of [null, ...notes]) {
        const clip = sample(notes.filter(n => n !== omit), hz);
        const { song, anyAdvance } = await check(clip, notes, calibration);
        if (!song) unanswered.push([name, omit]);
        if (!omit && (song?.verdict !== 'right' || song.unchecked?.length)) misses.push(name);
        if (omit && anyAdvance) falsePasses.push([name, omit]);
      }
    }
    console.log(JSON.stringify({ calibrated: !!calibration, complete: 3, omissions: 12, misses, falsePasses, unanswered }));
  }
}
