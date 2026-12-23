import test from 'node:test';
import assert from 'node:assert/strict';
import { lower95, pairedMetrics } from '../../tools/listener-metrics.mjs';
import { matchedDecision } from '../../tools/replay-listener.mjs';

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
  const { result, song } = matchedDecision({
    results: [{at: 100, complete: true}, {at: 510, complete: false}, {at: 580, complete: true}],
    practice: [{strike: .51, heard: [], type: 'overlap'}, {strike: .58, heard: [60], verdict: 'right'}],
    readings: [],
  }, 500);
  assert.equal(result.complete, false);
  assert.equal(song.type, 'overlap');
});
