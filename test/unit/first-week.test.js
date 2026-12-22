import test from 'node:test';
import assert from 'node:assert/strict';
import { days, events, extraRound, moveHint, pitches, timingError } from '../../js/practice/first-week.js';
import { sessions, saveYear, saveWorkshop, finished, yearProgress } from '../../js/practice/piano-year.js';
test('five beginner workshops per day with varied, playable turns and extensions', () => {
  assert.equal(days.length, 5);
  for (const [day, d] of days.entries()) {
    assert.equal(d.blocks.length, 5);
    const patterns = new Set();
    for (const b of d.blocks) {
      assert.equal(b.rounds.length, 10);
      assert.equal(new Set(b.answers).size, 3);
      assert.ok(new Set(b.rounds.map((r) => r.notes)).size >= 7, b.title);
      for (const r of [...b.rounds, ...Array.from({ length: 20 }, (_, i) => extraRound(b, i, { C: 2 }))]) {
        const sequence = events(r.notes);
        assert.ok(
          sequence.length > 0 && sequence.at(-1).beat + sequence.at(-1).length === r.notes.length,
          r.notes,
        );
        assert.equal(r.notes.includes('?'), r.mode === 'compose');
        for (const { letter } of sequence) assert.ok(letter in pitches || letter === '?');
        if (day < 2) assert.ok(!r.notes.includes('F'));
      }
      for (const r of b.rounds) patterns.add(r.mode + '-' + r.notes);
    }
    assert.ok(patterns.size >= 40);
  }
});
test('timing compares actual key starts, including held beats and counted entries', () => {
  const melody = events('C-ED');
  assert.equal(timingError(melody, [500, 3500, 5000]), null);
  assert.deepEqual(timingError(melody, [500, 3700, 5000], 500, 150), { index: 1, early: false });
  assert.deepEqual(timingError(melody, [500, 2000, 5000]), { index: 1, early: true });
  assert.deepEqual(timingError(melody, [500, 3500, 5000], 0), { index: 0, early: false });
  assert.match(moveHint(62, 60), /1 white key left to C with your thumb/);
});
test('guided practice and song checks can be finished in either order, legacy passes remain', () => {
  const original = globalThis.localStorage,
    db = new Map();
  globalThis.localStorage = { getItem: (k) => db.get(k), setItem: (k, v) => db.set(k, v) };
  try {
    for (const [day, s] of sessions.slice(0, 2).entries()) {
      const score = () => s.items.forEach((t) => saveYear(t, true));
      const practice = () => {
        for (let i = 0; i < 5; i++) saveWorkshop(day, i, { done: true });
      };
      (day ? practice : score)();
      assert.equal(finished(s, yearProgress()), false);
      (day ? score : practice)();
      assert.equal(finished(s, yearProgress()), true);
    }
    const legacy = Object.fromEntries(sessions[2].items.map((t) => [t.id, { passed: true }]));
    assert.equal(finished(sessions[2], legacy), true);
  } finally {
    globalThis.localStorage = original;
  }
});
