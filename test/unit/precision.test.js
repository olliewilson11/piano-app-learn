import test from 'node:test';
import assert from 'node:assert/strict';
import { mixNote, rate } from '../../tools/chord-fixtures.mjs';
import { pitchPeaks, reviewChord } from '../../hearing-lab/review.js';
import { assist } from '../../js/listen/combined.js';
import { PianoSetup, profileInput, validProfile } from '../../js/listen/profile.js';
import { checks, compareChord, mixes, precisionPlan, scoreSummary } from '../../js/listen/precision.js';

const quiet = new Float32Array(rate * 2);
function feed(setup, pcm) {
  const events = [];
  for (let i = 0; i < pcm.length; i += 1024) {
    const event = setup.push(pcm.subarray(i, i + 1024));
    if (event) events.push(event);
  }
  return events;
}
function create(keys, stage, shift = 0) {
  const pcm = new Float32Array(rate);
  for (const n of keys) {
    const soft = (stage === 'left' && n >= 60) || (stage === 'right' && n < 60);
    mixNote(pcm, n, shift, soft ? .125 : .3);
  }
  return pcm;
}
function play(setup, { keys, stage }, tuning = 440) {
  const raw = create(keys, stage);
  const pcm = new Float32Array(Math.round(setup.rate * .86));
  for (let i = 0; i < pcm.length; i++) {
    const t = i * tuning / 440 * rate / setup.rate, j = Math.floor(t);
    pcm[i] = raw[j] + (raw[j + 1] - raw[j]) * (t - j);
  }
  const [event] = feed(setup, pcm);
  feed(setup, quiet);
  return event;
}
function calibrate(sr, tuning, omit = false) {
  const setup = new PianoSetup(sr, null, 'precision');
  feed(setup, quiet);
  for (const step of setup.plan) {
    const attempt = omit && step.stage === 'check' && step.keys[0] === 48
      ? { ...step, keys: [48, 64] } : step;
    assert.deepEqual(play(setup, attempt, tuning), { accepted: true }, step.stage + ' ' + step.keys);
  }
  assert.ok(setup.samples.every(x => x === 0));
  return setup.summary();
}

test('precision separates both hands and their balance at phone rates and validates without training on checks', () => {
  for (const keys of checks) assert.ok(!mixes.some(group => group.join() === keys.join()));
  for (const [sr, hz] of [[44100, 440], [48000, 432], [44100, 443]]) {
    const p = calibrate(sr, hz);
    assert.ok(validProfile(p));
    assert.equal(p.tuning, hz);
    assert.equal(Object.keys(p.signatures).length, 11);
    assert.equal(Object.keys(p.precision.treble).length, 10);
    assert.equal(p.precision.mixes.length, 12);
    assert.deepEqual(scoreSummary(p.precision.results), { passed: 6, weak: [] });
    assert.ok(JSON.stringify(p).length < 5000);
    assert.equal(profileInput({ pianoProfile: { ...p, enabled: false } }).precision, undefined);
    for (const invalid of [{ mixes: [] }, { results: [] }, { treble: {} }, { treble: { 60: 'bad' } }])
      assert.equal(validProfile({ ...p, precision: { ...p.precision, ...invalid } }), false);
  }
});

test('a missed octave is scored once, never learned, and can be remeasured without changing the saved piano', () => {
  const p = calibrate(rate, 440, true);
  const clean = calibrate(rate, 440);
  assert.deepEqual(p.signatures, clean.signatures);
  assert.deepEqual(p.precision.treble, clean.precision.treble);
  assert.deepEqual(p.precision.mixes, clean.precision.mixes);
  assert.deepEqual(scoreSummary(p.precision.results), { passed: 5, weak: [60] });
  const retry = new PianoSetup(rate, p, 'recheck');
  assert.deepEqual(retry.exercises, [[60], ...checks]);
  feed(retry, quiet);
  for (const step of retry.plan) {
    assert.equal(retry.summary(), null);
    assert.deepEqual(play(retry, step), { accepted: true });
  }
  assert.equal(scoreSummary(retry.summary().precision.results).passed, 6);
  assert.equal(scoreSummary(p.precision.results).passed, 5);
});

test('Precision can finish as Quick, cannot skip core keys or accept identical hand balance', () => {
  const s = new PianoSetup(rate, null, 'precision');
  feed(s, quiet);
  s.skipKey();
  assert.equal(s.readings.length, 0);
  for (const step of precisionPlan) {
    if (step.optional) s.skipKey();
    else {
      if (step.stage === 'bass') {
        const quick = s.summary();
        assert.ok(validProfile(quick));
        assert.equal(quick.precision, undefined);
      }
      if (step.stage === 'left' || step.stage === 'right')
        assert.deepEqual(play(s, { ...step, stage: 'even' }), { issue: step.stage });
      assert.deepEqual(play(s, step), { accepted: true });
    }
  }
  assert.ok(validProfile(s.summary()));
  assert.equal(scoreSummary(s.summary().precision.results).passed, 6);
});

test('the personalised chord decision needs every key in the audio, even when the model claims all keys', () => {
  const p = calibrate(rate, 440);
  const { precision } = profileInput({ pianoProfile: p });
  let full = 0, omissions = 0, assisted = 0;
  for (const keys of [...mixes.slice(0, 6), ...checks]) {
    const notes = keys.filter(n => !keys.includes(n - 12));
    const event = { type: 'overlap', heard: notes, strike: 0 };
    const target = { notes: keys, hands: keys[0] < 60 ? [[keys[0]], keys.slice(1)] : [keys] };
    const onset = { at: 166, notes, active: keys, confidence: Object.fromEntries(keys.map(n => [n, notes.includes(n) ? .94 : 0])) };
    const frames = [onset, ...[198, 230].map(at => ({ at, active: keys, notes: [], confidence: {} }))];
    for (const shift of [0, .01, .02]) for (const omit of [null, ...keys]) {
      const pcm = create(keys.filter(k => k !== omit), 'even', shift);
      const peaks = t => pitchPeaks(pcm.slice(Math.round((t - 120) * rate / 1000), Math.round((t + 20) * rate / 1000)), rate);
      const match = compareChord(keys, [145, 190].map(peaks), precision.references, precision.mixes);
      const result = assist(event, target, frames, peaks, reviewChord, 0, Infinity, p.signatures, precision);
      if (omit) {
        omissions++;
        assert.ok(match.missing.includes(omit));
        assert.ok(!result.personalised);
      } else {
        full++;
        assert.deepEqual(match.missing, []);
        assert.equal(match.extra, false);
        if (notes.length === keys.length) continue;
        assert.notEqual(assist(event, target, frames, peaks, reviewChord).verdict, 'right');
        assert.equal(result.personalised, true);
        assert.equal(result.verdict, 'right');
        assisted++;
        const ringing = { at: 64, active: keys, notes: [], confidence: {} };
        for (const input of [[onset], [ringing, ...frames], [{ ...onset, notes: [...notes, 77] }, ...frames.slice(1)]])
          assert.ok(!assist(event, target, input, peaks, reviewChord, 0, Infinity, p.signatures, precision).personalised);
      }
    }
  }
  assert.deepEqual({ full, omissions, assisted }, { full: 36, omissions: 108, assisted: 18 });
});

test('extra sounds reduce the check score and a failed recheck cannot corrupt a complete profile', () => {
  const profile = calibrate(rate, 440);
  const initial = JSON.stringify(profile);
  const setup = new PianoSetup(rate, profile, 'recheck');
  feed(setup, quiet);
  assert.deepEqual(setup.exercises, checks);
  for (const [i, step] of setup.plan.entries()) {
    const attempt = i === 0 ? { ...step, keys: [...step.keys, 66] } : step;
    assert.deepEqual(play(setup, attempt), { accepted: true });
  }
  const rechecked = setup.summary();
  assert.ok(validProfile(rechecked));
  assert.equal(rechecked.precision.results[0].extra, true);
  assert.equal(scoreSummary(rechecked.precision.results).passed, 5);
  assert.equal(JSON.stringify(profile), initial);
  const cancelled = new PianoSetup(rate, profile, 'recheck');
  feed(cancelled, quiet);
  play(cancelled, cancelled.plan[0]);
  cancelled.dispose();
  assert.equal(cancelled.summary(), null);
  assert.equal(JSON.stringify(profile), initial);
});
