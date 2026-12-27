import assert from 'node:assert/strict';
import test from 'node:test';
import { savedPianos, choosePiano } from '../../js/listen/pianos.js';
import { pitchPeaks } from '../../hearing-lab/review.js';
import { bassOvertone, bassKeys } from '../../js/listen/harmonics.js';
import { mixNote, rate } from '../../tools/chord-fixtures.mjs';
import { PianoSetup, exercises, validProfile, profileInput } from '../../js/listen/profile.js';

const quiet = new Float32Array(rate * 2);
function feed(setup, pcm) {
  const events = [];
  for (let i = 0; i < pcm.length; i += 1024) {
    const change = setup.push(pcm.subarray(i, i + 1024));
    if (change) events.push(change);
  }
  return events;
}

function play(setup, notes, tuning = 440, gain = .3) {
  // Existing isolated piano samples only, never sent to the speakers.
  const input = new Float32Array(rate);
  for (const n of notes) mixNote(input, n, 0, gain);
  const pcm = new Float32Array(rate * .86);
  for (let i = 0; i < pcm.length; i++) {
    const t = i * tuning / 440 * rate / setup.rate, k = Math.floor(t);
    pcm[i] = input[k] + (input[k + 1] - input[k]) * (t - k);
  }
  const events = feed(setup, pcm);
  feed(setup, quiet);
  return events;
}

test('setup learns actual tuning and chord levels at both phone sample rates', () => {
  for (const sr of [44100, 48000]) {
    for (const hz of [432, 440, 444]) {
      const setup = new PianoSetup(sr);
      feed(setup, quiet);
      for (const notes of exercises) {
        assert.deepEqual(play(setup, notes, hz), [{ accepted: true }], sr + ' / ' + hz + ' / ' + notes);
      }
      const profile = setup.summary();
      assert.ok(validProfile(profile));
      assert.equal(profile.chords, 3);
      assert.equal(profile.tuning, hz);
      assert.ok(profile.chordDb > profile.noteDb);
      assert.ok(setup.samples.every(x => x === 0));
      assert.ok(JSON.stringify(profile).length < 250);
    }
  }
});

test('unreliable attempts do not advance setup and chords are optional', () => {
  const s = new PianoSetup(rate);
  feed(s, quiet);
  assert.equal(s.summary(), null);
  assert.equal(play(s, [48])[0].issue, 'other');
  assert.equal(play(s, [62])[0].issue, 'other');
  assert.equal(play(s, [60, 64])[0].issue, 'other');
  assert.equal(s.readings.length, 0);
  for (const key of exercises.slice(0, 3)) play(s, key);
  const basic = s.summary(442);
  assert.ok(validProfile(basic));
  assert.equal(basic.chords, 0);
  assert.equal(basic.previousTuning, 442);
  assert.equal(play(s, [60, 67])[0].issue, 'missing');
  assert.deepEqual(s.summary(442), basic);
  assert.equal(play(s, [60, 64, 67], 440, 12)[0].issue, 'loud');
  s.dispose();
  assert.ok(s.samples.every(x => x === 0));
});

test('room interruptions retry, gains are bounded and one session keeps the same scale', () => {
  const s = new PianoSetup(rate);
  assert.equal(feed(s, quiet.slice().fill(.2))[0].issue, 'room');
  assert.equal(s.phase, 'room');
  feed(s, quiet); // let the last noisy blocks leave the retry window
  feed(s, quiet);
  assert.equal(s.phase, 'ready');
  for (const n of exercises.slice(0, 3)) assert.deepEqual(play(s, n, 440, .09).filter(e => !e.ready), [{ accepted: true }]);
  const p = s.summary();
  assert.ok(validProfile(p));
  const input = profileInput({ pianoProfile: p });
  assert.equal(input.gainDb, 6);
  assert.equal(input.sensitivity, 1.1);
  const raw = Float32Array.of(.1, .2, -.125);
  const adjusted = input.prepare(raw);
  assert.ok(adjusted[0] > .19 && adjusted[0] < .21);
  assert.equal(adjusted[1], 2 * adjusted[0]);
  const busy = profileInput({ pianoProfile: { ...p, noteDb: -28, roomDb: -45 } });
  assert.ok(busy.gainDb < 0 && busy.sensitivity < 1);
  const chords = profileInput({ pianoProfile: { ...p, chords: 3, chordDb: -27, peakDb: -6 } });
  assert.equal(chords.gainDb, 1);
  for (const pianoProfile of [null, {}, { ...p, tuning: 440.5 }, { ...p, noteDb: NaN }, { ...p, enabled: false }]) {
    const off = profileInput({ pianoProfile, sensitivity: 1.35 });
    assert.equal(off.sensitivity, 1.35);
    assert.equal(off.prepare(raw), raw);
  }
});

test('a ringing key must rise again before it can trigger the next prompt', () => {
  const setup = new PianoSetup(rate);
  feed(setup, quiet);
  const loud = new Float32Array(rate);
  mixNote(loud, 60, 0, .75);
  assert.deepEqual(feed(setup, loud.subarray(0, Math.round(.65 * rate))), [{ accepted: true }]);
  // A residual signal quieter than the release point but above the room gate.
  const tail = new Float32Array(rate).fill(10 ** (-49 / 20));
  assert.deepEqual(feed(setup, tail), [{ ready: true }]);
  assert.equal(setup.phase, 'ready');
  assert.deepEqual(play(setup, [67], 440, .09), [{ accepted: true }]);
});

test('extended calibration stores two compact spectra per bass key and preserves the original tuning', () => {
  for (const sr of [44100, 48000]) {
    const main = new PianoSetup(sr);
    feed(main, quiet);
    for (const notes of exercises.slice(0, 3)) play(main, notes, 432);
    const base = main.summary();
    const extended = new PianoSetup(sr, base);
    feed(extended, quiet);
    assert.equal(play(extended, [60], 432)[0].issue, 'missing');
    assert.equal(extended.summary(), null);
    for (const notes of extended.exercises) {
      assert.deepEqual(play(extended, notes, 432), [{ accepted: true }], sr + ' / ' + notes);
    }
    const p = extended.summary();
    assert.ok(validProfile(p));
    assert.equal(p.tuning, 432);
    assert.equal(p.chords, 0);
    assert.equal(Object.keys(p.signatures).length, 11);
    assert.equal(p.signatures[48][1].length, 10);
    assert.ok(extended.samples.every(v => !v));
    assert.ok(JSON.stringify(p).length < 2200);
    assert.equal(profileInput({ pianoProfile: p }).signatures, p.signatures);
    assert.equal(profileInput({ pianoProfile: { ...p, enabled: false } }).signatures, undefined);
    for (const invalid of [{ 48: [[]] }, { 47: p.signatures[48] }, { 48: [p.signatures[48][0], [Infinity]] }])
      assert.equal(validProfile({ ...p, signatures: invalid }), false);
    const update = new PianoSetup(sr, p);
    feed(update, quiet);
    update.skipKey();
    assert.deepEqual(play(update, [50], 432), [{ accepted: true }]);
    assert.deepEqual(update.summary().signatures[48], p.signatures[48]);
  }
});

test('learned bass spectra resolve isolated keys and keep quieter played octaves separate', () => {
  const basic = new PianoSetup(rate);
  feed(basic, quiet);
  for (const notes of exercises.slice(0, 3)) play(basic, notes);
  const setup = new PianoSetup(rate, basic.summary());
  feed(setup, quiet);
  for (const key of bassKeys) play(setup, [key]);
  const { signatures } = setup.summary();
  for (const key of bassKeys) {
    // Hold the disputed model output constant to test only the profile
    // decision. The independent evidence comes from the two waveforms.
    const event = { strike: 0, heard: [key], verdict: 'right' };
    const attack = { notes: [key, key + 12], confidence: { [key]: .99, [key + 12]: .91 } };
    const resolve = (upper, shift) => {
      const pcm = new Float32Array(rate);
      mixNote(pcm, key, 0, .18);
      if (upper) mixNote(pcm, key + 12, 0, upper);
      const sample = ms => Math.round(rate * (ms + shift) / 1000);
      const peaks = at => pitchPeaks(pcm.subarray(sample(at - 120), sample(at + 20)), rate);
      return bassOvertone(event, key, [attack], attack, [key + 12], peaks, signatures);
    };
    assert.equal(resolve(0, 0), true, 'isolated ' + key);
    assert.equal(resolve(0, 10), true, 'shifted ' + key);
    for (const upper of [.18, .09, .045]) assert.equal(resolve(upper, 0), false, key + ' with octave at ' + upper);
  }
});

test('legacy profiles keep settings across multiple switches and invalid saved profiles are ignored', () => {
  const piano = { version: 1, enabled: true, previousTuning: 443, tuning: 432,
    noteDb: -21, peakDb: -7, roomDb: -56, chords: 0, chordDb: null };
  const old = { pianoProfile: piano, sensitivity: 1.35, tuning: 435, otherPianos: [
    null, { ...piano, adjustedTuning: 0 }, { ...piano, sensitivity: 100 }, { ...piano, name: ' ' },
  ] };
  const saved = savedPianos(old);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, 'My piano');
  assert.equal(saved[0].adjustedTuning, 435);
  const studio = choosePiano(old, { ...piano, name: 'Studio', tuning: 442, sensitivity: .75 }, saved);
  assert.equal(studio.tuning, 442);
  assert.equal(studio.sensitivity, .75);
  assert.equal(studio.otherPianos[0].enabled, false);
  const [first, second] = savedPianos(studio);
  const home = choosePiano(studio, second, [first]);
  assert.equal(home.sensitivity, 1.35);
  assert.equal(home.tuning, 435);
  assert.equal(home.pianoProfile.previousTuning, 443);
  assert.equal(choosePiano(home, null, []).tuning, 435);
  assert.equal(choosePiano(studio, null, []).tuning, 443);
  assert.equal(piano.name, undefined);
});
