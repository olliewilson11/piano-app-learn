import test from 'node:test';
import assert from 'node:assert/strict';
import { byOutcome, controlKind, feedbackResult, fifthTrials, independentPairs, lower95, octaveTrials, pairedMetrics, practiceOutcome, repeatTrials } from '../../tools/listener-metrics.mjs';
import { matchedDecision, octaveDrillResult, passageResult } from '../../tools/replay-listener.mjs';

test('octave drills count blocked starts, premature advances and late false passes', () => {
  const bass = { position: 0, strike: .25, heard: [55], verdict: 'right' };
  const both = { ...bass, position: 1, strike: .93, heard: [55, 67] };
  const one = { position: 1, strike: .93, heard: [55], type: 'overlap' };
  const result = (required, ...events) => octaveDrillResult(events, 250, 930, required);
  assert.equal(result(true, bass, both), 'verified');
  assert.equal(result(true, bass, one, both), 'missed');
  assert.equal(result(true, bass, { ...both, unchecked: [67] }), 'missed');
  assert.equal(result(false, bass, one), 'refused');
  assert.equal(result(false, bass, one, { ...both, strike: 1.5 }), 'falsePass');
  assert.equal(result(false, bass, { ...both, strike: .55 }), 'early');
  assert.equal(result(false, bass, { ...one, decay: true }), 'noDecision');
  assert.equal(result(false, bass, { ...one, heard: [] }), 'noDecision');
  assert.equal(result(false, bass, { position: 1, strike: .93, type: 'unclear', partial: [67] }), 'noDecision');
  assert.equal(result(false, { ...bass, verdict: 'wrong' }, one), 'blocked');
});

test('a missing decision fails both types of trial and a false pass counts against rejection', () => {
  const both = (trials, yes, missing) => ({ trials, verified: yes, noReading: missing,
    advanced: yes, noSongDecision: missing });
  for (const row of pairedMetrics({ complete: both(10, 9, 1), omit: both(7, 1, 1), extra: both(3, 0, 0) })) {
    assert.equal(row.verified, 9);
    assert.equal(row.rejected, 8);
    assert.equal(row.noDecision, 2);
    assert.equal(row.accuracy, .85);
    assert.equal(row.passed, false);
  }
});

test('the reliability gate keeps a small perfect run from passing', () => {
  assert.equal(lower95(0, 40), 0);
  assert.ok(Math.abs(lower95(12, 12) - .05 ** (1/12)) < 1e-10);
  assert.ok(lower95(125, 125) < .98);
  assert.ok(lower95(152, 152) > .98);
  assert.ok(lower95(151, 152) < .98);
  assert.ok(lower95(635, 640) > .98);
});

test('a later retry cannot replace the first matched verdict', () => {
  const { result, song, anyAdvance, lateLabPass, lateSongPass } = matchedDecision({
    results: [{at: 100, complete: true}, {at: 510, complete: false}, {at: 580, complete: true}],
    practice: [{strike: .51, heard: [], type: 'overlap'}, {strike: .58, heard: [60], verdict: 'right'}],
    readings: [],
  }, 500);
  assert.equal(result.complete, false);
  assert.equal(song.type, 'overlap');
  assert.equal(anyAdvance, true);
  assert.equal(lateLabPass, true);
  assert.equal(lateSongPass, true);
  assert.equal(matchedDecision({ results: [], practice: [song], readings: [] }, 500).anyAdvance, false);
  assert.equal(practiceOutcome(song), 'retry');
  assert.equal(practiceOutcome({ verdict: 'wrong', unchecked: [48] }), 'wrong');
  assert.equal(practiceOutcome({ verdict: 'right' }), 'advanced');
  assert.equal(practiceOutcome(undefined), 'noSongDecision');
});

test('a pass during earlier music is separate from a late pass on the target', () => {
  const read = strike => matchedDecision({
    readings: [], results: [{ at: strike * 1000, complete: true }],
    practice: [{ strike, heard: [60], verdict: 'right' }],
  }, 1000);
  const early = read(.6), late = read(1.3), matched = read(1.05);
  assert.equal(early.anyAdvance, true);
  assert.equal(early.lateLabPass, false);
  assert.equal(early.lateSongPass, false);
  assert.equal(late.song, undefined);
  assert.equal(late.lateLabPass, true);
  assert.equal(late.lateSongPass, true);
  assert.equal(matched.lateLabPass, false);
  assert.equal(matched.lateSongPass, false);
});

test('the gate excludes unchecked chords and counts late false credit once per trial', () => {
  const [lab, song] = pairedMetrics(byOutcome({
    'phone complete': { trials: 152, verified: 152, advanced: 152, uncheckedPass: 1 },
    'phone omit': { trials: 100, lateSongPass: 1 },
    'phone held': { trials: 52, lateLabPass: 1, lateSongPass: 1, noSongDecision: 1, unmatchedSongPass: 1 },
  }));
  assert.deepEqual([lab.verified, lab.rejected, lab.falsePasses], [152, 151, 1]);
  assert.deepEqual([song.verified, song.rejected, song.falsePasses], [151, 150, 2]);
  assert.equal(song.noDecision, 1);
  assert.equal(lab.passed, false);
  assert.equal(song.passed, false);
});

test('a melody and its following chord must both advance at their own attacks', () => {
  const note = { position: 0, strike: .5, heard: [65], verdict: 'right' };
  const chord = { position: 1, strike: 1.25, heard: [48, 60, 64], verdict: 'right' };
  const result = (...events) => passageResult(events, 500, 1260);
  assert.equal(result(note, chord).bothPassed, true);
  assert.equal(result({ ...note, strike: .1 }, note, chord).bothPassed, false);
  assert.equal(result(note, { ...chord, strike: .55 }).bothPassed, false);
  assert.equal(result({ ...note, verdict: 'wrong' }, note, chord).notePassed, false);
  assert.equal(result(chord).missing, true);
  assert.equal(result(chord).advanced, false);
});

test('a control target reached during the preceding music is tracked separately from a false pass', () => {
  const early = { position: 0, strike: .33, heard: [72], verdict: 'right' };
  const result = passageResult([early], 700, 1260);
  assert.equal(result.early, true);
  assert.equal(result.advanced, false);
  assert.equal(result.notePassed, false);
  assert.equal(passageResult([{ ...early, strike: .705 }], 700, 1260).advanced, true);
});

test('multi-room results include every recording and reject duplicates in the reliability gate', () => {
  const row = { path: 'A', sha256: 'a', split: 'test', kind: 'complete', keys: [48, 60], control: [60], error: 'extra' };
  const other = { ...row, path: 'B', sha256: 'b' };
  assert.equal(independentPairs([row, other]), true);
  assert.equal(independentPairs([row, { ...other, path: 'A' }]), false);
  assert.equal(independentPairs([row, { ...other, sha256: 'a' }]), false);
  assert.equal(independentPairs([{ ...row, split: 'train' }]), false);
  const yes = { trials: 1, verified: 1, advanced: 1, noReading: 0, noSongDecision: 0 };
  const no = { ...yes, verified: 0, advanced: 0 };
  const totals = byOutcome({ 'A complete': no, 'A extra': yes, 'B complete': yes, 'B extra': no });
  for (const result of pairedMetrics(totals)) {
    assert.equal(result.recordings, 2);
    assert.equal(result.falsePasses, 1);
    assert.equal(result.accuracy, .5);
  }
});

test('paired controls distinguish a held key from an omission without changing the target', () => {
  const row = { path: 'A', sha256: 'a', split: 'test', kind: 'complete', keys: [60, 64],
    control: [48, 60, 64], error: 'omit' };
  assert.equal(controlKind(row), 'omit');
  assert.equal(independentPairs([row]), false); // no record of held pitches
  assert.equal(independentPairs([{ ...row, held: [] }]), true);
  assert.equal(controlKind({ ...row, held: [48] }), 'held');
  assert.equal(controlKind({ ...row, held: [48], control: [48, 60] }), 'substitute');
  assert.equal(independentPairs([{ ...row, error: 'held', held: [48] }]), true);
  for (const control of [[60, 64], [48, 64, 67], [60, 64, 64], [60, 64, 120]]) {
    assert.equal(controlKind({ ...row, control }), undefined);
  }
  assert.equal(controlKind({ ...row, held: [60] }), undefined);
});

test('a phone holdout cannot reuse an entire take or a key log, or pool concert recordings', () => {
  const a = { group: 'phone', path: 'A', sha256: 'a', sourceHash: 'take1', logHash: 'log1',
    split: 'test', kind: 'complete', keys: [48, 60], control: [60], error: 'extra' };
  const b = { ...a, path: 'B', sha256: 'b', sourceHash: 'take2', logHash: 'log2' };
  assert.equal(independentPairs([a, b]), true);
  assert.equal(independentPairs([a, { ...b, sourceHash: 'take1' }]), false);
  assert.equal(independentPairs([a, { ...b, logHash: 'log1' }]), false);
  assert.equal(independentPairs([a, { ...b, group: 'concert' }]), false);
});

test('feedback counts partial, absent and misleading corrections separately from right guidance', () => {
  const check = (wrong, missing, heard) => feedbackResult([50, 57], [50, 56], { wrong, missing, heard });
  assert.deepEqual(check([57], [56], [57, 50]), { kind: 'exact', heardExact: true });
  assert.equal(check([57], [], [50, 57]).kind, 'partial');
  assert.equal(check([], [], [50]).kind, 'unnamed');
  assert.deepEqual(check([69], [56], [50, 69]), { kind: 'misleading', heardExact: false });
  assert.equal(check([], [50], [57]).kind, 'misleading');
});

test('fifth diagnostics separate real strikes, extra keys, omissions and previously held keys', () => {
  const c = [48, 60, 64, 67];
  assert.deepEqual(fifthTrials(c, []), [['complete', c], ['extra', [48, 60, 64]]]);
  assert.deepEqual(fifthTrials([43, 55, 59], [62]), [['held', [43, 55, 59, 62]]]);
  assert.deepEqual(fifthTrials([41, 53, 57, 65], []), [['omit', [41, 53, 57, 60, 65]]]);
  assert.deepEqual(fifthTrials([70, 74], []), []);
  assert.throws(() => fifthTrials([48, 60]), /held keys/);
});

test('repeated chord trials distinguish a new strike from an already held key', () => {
  const keys = [48, 60, 64, 67];
  assert.deepEqual(repeatTrials(keys, [55, 72], [60, 67]), [
    ['complete', keys], ['extra', [48, 64, 67]], ['extra', [48, 60, 64]],
    ['held', [48, 55, 60, 64, 67]], ['held', [48, 60, 64, 67, 72]],
  ]);
  assert.deepEqual(repeatTrials([60, 64], [48], []), [['held', [48, 60, 64]]]);
  assert.deepEqual(repeatTrials(keys, [], []), []);
});

test('octave trials use each target once, including the middle of a stack', () => {
  assert.deepEqual(octaveTrials([48, 72], [60]), [
    ['complete', [48, 72]], ['lower omit', [36, 48, 72]],
    ['middle held', [48, 60, 72]], ['upper omit', [48, 72, 84]],
  ]);
  assert.deepEqual(octaveTrials([48, 60, 72], [36]), [
    ['complete', [48, 60, 72]], ['lower held', [36, 48, 60, 72]],
    ['middle extra', [48, 72]], ['lower extra', [60, 72]],
    ['upper extra', [48, 60]], ['upper omit', [48, 60, 72, 84]],
  ]);
  assert.deepEqual(octaveTrials([36, 88], []), [
    ['complete', [36, 88]], ['upper omit', [36, 48, 88]], ['lower omit', [36, 76, 88]],
  ]);
  assert.throws(() => octaveTrials([48, 60]), /held keys/);
  assert.throws(() => octaveTrials([48], []), /chord/);
});
