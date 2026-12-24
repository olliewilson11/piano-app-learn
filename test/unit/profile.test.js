import assert from 'node:assert/strict';
import test from 'node:test';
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
