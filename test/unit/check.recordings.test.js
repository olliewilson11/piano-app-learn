// The step check against recordings of a real piano. Skipped when the recordings are not on this machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readWav, localRecording } from '../helpers/wav.js';
import { spectrum, noiseProfile } from '../../js/listen/spectrum.js';
import { hiddenNotes, checkStep } from '../../js/listen/check.js';

export const REC1 = [
  [1.70, [60, 64, 67]], [5.32, [67, 71, 74]], [9.39, [71, 74, 78]], [14.27, [53, 59, 62, 65]], [17.62, [55, 59, 64]],
];
export const REC3_HELD = [
  [5.27, [60, 64, 67]], [9.51, [60, 64, 67, 72]], [16.38, [55, 59, 64]], [20.44, [55, 59, 64, 67]],
  [30.19, [53, 59, 62]], [34.13, [53, 59, 62, 65]], [55.05, [48, 60, 64, 67]], [59.80, [48, 64, 67]],
];

const SLICE_S = 0.139;

function looks(wav, strike) {
  const { samples, sampleRate } = wav;
  const n = Math.round(SLICE_S * sampleRate);
  const at = (t) => samples.subarray(Math.round(t * sampleRate), Math.round(t * sampleRate) + n);
  const quiet = [];
  for (let t = 0.25; t + SLICE_S <= 1.5; t += 0.035) quiet.push(at(t));
  return {
    now: spectrum(at(strike + 0.06), sampleRate),
    pre: spectrum(at(strike - 0.02 - SLICE_S), sampleRate),
    later: spectrum(at(strike + 0.06 + 0.12), sampleRate),
    noise: noiseProfile(quiet, sampleRate),
  };
}

function oneNoteOff(chord) {
  const out = [];
  chord.forEach((note, k) => {
    for (const shift of [-2, -1, 1, 2]) {
      const moved = note + shift;
      if (chord.includes(moved)) continue;
      const variant = [...chord.slice(0, k), moved, ...chord.slice(k + 1)].sort((a, b) => a - b);
      if (hiddenNotes(variant).has(moved)) continue;   // the checker would take it on trust
      out.push(variant);
    }
  });
  return out;
}

for (const [name, chords] of [['rec1.wav', REC1], ['rec3.wav', REC3_HELD]]) {
  const file = localRecording(name);

  test(`${name}: every chord that was played is right`, { skip: !file }, () => {
    const wav = readWav(file);
    for (const [strike, chord] of chords) {
      const v = checkStep(looks(wav, strike), chord);
      assert.ok(v, `no verdict for the chord at ${strike} s`);
      assert.equal(v.verdict, 'right', `chord at ${strike} s: missing ${v.missing}, wrong ${v.wrong}`);
    }
  });

  test(`${name}: at least 95% of chords with one note changed are not right`, { skip: !file }, () => {
    const wav = readWav(file);
    let total = 0, rejected = 0;
    const accepted = [];
    for (const [strike, chord] of chords) {
      const l = looks(wav, strike);
      for (const variant of oneNoteOff(chord)) {
        total++;
        const v = checkStep(l, variant);
        if (v && v.verdict !== 'right') rejected++;
        else accepted.push(`${strike}s as ${variant}`);
      }
    }
    assert.ok(rejected / total >= 0.95, `${rejected} of ${total} rejected; accepted: ${accepted.join(' | ')}`);
  });
}
