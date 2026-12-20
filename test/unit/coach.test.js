import test from 'node:test';
import assert from 'node:assert/strict';
import { correction } from '../../js/ui/coach.js';

test('only a single wrong and a single missing note suggest a direction', () => {
  assert.equal(correction({ wrong: [59], missing: [60] }), 'Move up 1 semitone to C4.');
  assert.equal(correction({ wrong: [72], missing: [60] }), 'Move down one octave to C4.');
  assert.equal(correction({ wrong: [], missing: [60, 64] }), 'Try C4 E4 again.');
  assert.equal(correction({ wrong: [61], missing: [] }), 'Leave out C♯4.');
});
