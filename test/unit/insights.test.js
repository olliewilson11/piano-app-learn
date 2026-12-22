import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceStats, timingStats, aggregate } from '../../js/practice/analytics.js';
import { readMidi } from '../../js/score/midi.js';

test('activity ignores long gaps and distinguishes rests, missed notes and unchecked pitches', () => {
  const log = practiceStats();
  const right = { verdict: 'right', wrong: [], missing: [], unchecked: [] };
  log.add(right, 100);
  log.add(right, 1100);
  log.add({ verdict: 'wrong', wrong: [61], missing: [60, 48], unchecked: [48] }, 15000);
  assert.deepEqual(log.stats, {
    activeMs: 1000,
    attempts: 3,
    correct: 2,
    longest: 2,
    missed: { 60: 1 },
    extra: { 61: 1 },
  });
  const { timing, missed } = timingStats(
    [null, 0, 500, 960].map((onset) => ({
      time: 500,
      onset,
      notes: [60, 48],
      hidden: new Set([48]),
      played: new Set(onset === null ? [] : [60]),
    })),
    100,
  );
  assert.deepEqual(timing, { early: 1, onTime: 1, late: 1, silent: 1 });
  assert.deepEqual(missed, { 60: 1 });
});
test('recurring trouble stays separate by piece and hand', () => {
  const entry = { id: 'one', hand: 'left', errors: { 0: 1 } };
  const stats = aggregate([entry, { ...entry, hand: 'right' }, entry, { ...entry, id: 'two' }]);
  assert.deepEqual(
    stats.bars.map((x) => x.count),
    [2, 1, 1],
  );
});
test('MIDI running status, simultaneous notes, meter, staff split and malformed inputs', () => {
  const bytes = (hex) => Uint8Array.from(Buffer.from(hex, 'hex')).buffer;
  const track = '00ff58040302180800903c50004050003050603c0000400000300000ff2f00';
  const header = '4d546864000000060000000100604d54726b000000' + (track.length / 2).toString(16);
  const xml = readMidi(bytes(header + track));
  assert.match(xml, /<beats>3<\/beats>/);
  assert.match(xml, /<chord\/>/);
  assert.match(xml, /<octave>3<\/octave>/);
  assert.throws(() => readMidi(bytes(header + track.slice(0, -4))));
  assert.throws(() => readMidi(bytes(header + '00'.repeat(50))));
});

test('recognising a replay removes only the latest extra keys and keeps the missed target', () => {
  const log = practiceStats();
  log.add({ verdict: 'wrong', wrong: [65], missing: [64], unchecked: [] }, 100);
  log.add({ verdict: 'wrong', wrong: [65, 67], missing: [64], unchecked: [] }, 1200);
  log.reassignExtras([65, 67]);
  assert.deepEqual(log.stats.extra, { 65: 1 });
  assert.deepEqual(log.stats.missed, { 64: 2 });
  assert.equal(log.stats.correct, 0);
});
