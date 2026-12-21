import test from 'node:test';
import assert from 'node:assert/strict';
import { timeline, assess, nearest, strike } from '../../js/practice/performance.js';
const steps = [0, 0.25, 0.5, 0.75].map((at, index) => ({
  at,
  index,
  bar: Math.floor(index / 2),
  notes: [
    { midi: 60 + index, staff: 0 },
    { midi: 40, staff: 1 },
  ],
  sounding: [],
}));
test('timing, pitch and steadiness are independent and missed notes count', () => {
  const events = timeline(steps, 'right', 120);
  strike(events[0], [60], 0);
  strike(events[1], [68], 500);
  strike(events[2], [62], 1200);
  const result = assess(events, 120);
  assert.equal(result.rhythm, 50);
  assert.equal(result.accuracy, 40);
  assert.deepEqual(result.errors, { 0: 1, 1: 2 });
  assert.equal(nearest(events, 810), events[2]);
  assert.equal(nearest(events, -360), null);
});
test('uncheckable mic notes do not artificially increase accuracy', () => {
  const lowBass = steps.map((step) => ({ ...step, notes: [step.notes[0], { midi: 27, staff: 1 }] }));
  const events = timeline(lowBass, 'both', 60, true);
  assert.equal(assess(events, 60).uncertain, 4);
  assert.equal(assess(events, 60).accuracy, 0);
  for (const event of events) strike(event, event.notes, event.time);
  const result = assess(events, 60);
  assert.equal(result.consistency, 100);
  assert.equal(result.accuracy, 100);
  assert.equal(result.clean, 2);
});

import { estimateA4 } from '../../js/listen/tuning.js';
import { chordName, fingers } from '../../js/ui/hints.js';
test('tuning needs a stable A4 and rejects silence and adjacent keys', () => {
  const tone = (f) =>
    Float32Array.from({ length: 48000 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * i * f) / 48000));
  assert.equal(estimateA4(tone(432), 48000), 432);
  assert.equal(estimateA4(tone(0), 48000), null);
  assert.equal(estimateA4(tone(466), 48000), null);
});
test('triads work across inversions and fingers are limited to supported pieces', () => {
  assert.equal(chordName([64, 67, 72]), 'C major');
  assert.equal(chordName([60, 63, 67]), 'C minor');
  assert.equal(fingers({ id: 'starter' }, [48, 64]), 'L5 R3');
  assert.equal(fingers({ id: 'unknown' }, [48, 64]), '');
});

test('timed right-hand practice does not exclude a melody above optional bass notes', () => {
  const chord = { ...steps[0], notes: [{ midi: 64, staff: 0 }, { midi: 36, staff: 1 }] };
  const [event] = timeline([chord], 'right', 60, true);
  assert.equal(event.hidden.size, 0);
  assert.equal(assess([event], 60).accuracy, 0);
  strike(event, [64], 0);
  assert.equal(assess([event], 60).accuracy, 100);
});
