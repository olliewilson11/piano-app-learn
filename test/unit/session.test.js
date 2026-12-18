import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../../js/practice/session.js';

const note = (midi, staff, key) => ({ midi, staff, key });

// Two bars, six steps. Staff 0 is the right hand, staff 1 the left.
const STEPS = [
  { index: 0, bar: 0, t: 0,    notes: [note(72, 0, '0:0'), note(48, 1, '0:1')], sounding: [] },
  { index: 1, bar: 0, t: 0.25, notes: [note(74, 0, '1:0')], sounding: [48] },
  { index: 2, bar: 0, t: 0.5,  notes: [note(55, 1, '2:0')], sounding: [] },
  { index: 3, bar: 1, t: 1,    notes: [note(76, 0, '3:0'), note(48, 1, '3:1')], sounding: [] },
  { index: 4, bar: 1, t: 1.25, notes: [note(77, 0, '4:0')], sounding: [48] },
  { index: 5, bar: 1, t: 1.5,  notes: [note(79, 0, '5:0'), note(52, 1, '5:1')], sounding: [] },
];

const right = (unchecked = []) => ({ verdict: 'right', missing: [], wrong: [], unchecked });
const wrong = (missing, heard = []) => ({ verdict: 'wrong', missing, wrong: heard, unchecked: [] });

/** Play `count` steps right and return the last result. */
function play(session, count) {
  let result;
  for (let i = 0; i < count; i++) result = session.onVerdict(right());
  return result;
}

test('with both hands every step is expected, with the notes of both staves', () => {
  const session = new Session(STEPS);

  assert.deepEqual(session.current, { index: 0, notes: [48, 72], sounding: [] });
  session.onVerdict(right());
  assert.deepEqual(session.current, { index: 1, notes: [74], sounding: [48] });
});

test('with the right hand, left-hand steps are skipped and left-hand notes count as sounding', () => {
  const session = new Session(STEPS, { hand: 'right' });

  assert.deepEqual(session.current, { index: 0, notes: [72], sounding: [48] });
  session.onVerdict(right());
  assert.deepEqual(session.current, { index: 1, notes: [74], sounding: [48] });
  session.onVerdict(right());
  assert.deepEqual(session.current, { index: 3, notes: [76], sounding: [48] });
});

test('with the left hand, right-hand steps are skipped and right-hand notes count as sounding', () => {
  const session = new Session(STEPS, { hand: 'left' });

  const seen = [];
  let result;
  do { seen.push(session.current); result = session.onVerdict(right()); } while (!result.finished);

  assert.deepEqual(seen, [
    { index: 0, notes: [48], sounding: [72] },
    { index: 2, notes: [55], sounding: [] },
    { index: 3, notes: [48], sounding: [76] },
    { index: 5, notes: [52], sounding: [79] },
  ]);
});

test('the same pitch in both hands is expected once and marked on both staves', () => {
  const unison = [{ index: 0, bar: 0, t: 0, notes: [note(60, 0, '0:0'), note(60, 1, '0:1')], sounding: [60, 43] }];
  const session = new Session(unison);

  assert.deepEqual(session.current, { index: 0, notes: [60], sounding: [43] });
  assert.deepEqual(session.onVerdict(right()).marks, [{ key: '0:0', state: 'right' }, { key: '0:1', state: 'right' }]);
});

test('a right verdict marks every expected note right or unchecked and moves on', () => {
  const session = new Session(STEPS);

  const result = session.onVerdict(right([72]));

  assert.deepEqual(result, {
    marks: [{ key: '0:0', state: 'unchecked' }, { key: '0:1', state: 'right' }],
    moved: true, clearBar: null, clearAll: false, loopCleared: false, finished: false, ignored: false,
  });
  assert.equal(session.current.index, 1);
});

test('a right verdict marks only the chosen hand', () => {
  const session = new Session(STEPS, { hand: 'right' });

  assert.deepEqual(session.onVerdict(right()).marks, [{ key: '0:0', state: 'right' }]);
});

test('a wrong verdict marks the missing notes wrong and stays on the step', () => {
  const session = new Session(STEPS);

  const result = session.onVerdict(wrong([72], [71]));

  assert.deepEqual(result, {
    marks: [{ key: '0:0', state: 'wrong' }, { key: '0:1', state: 'none' }],
    moved: false, clearBar: null, clearAll: false, loopCleared: false, finished: false, ignored: false,
  });
  assert.equal(session.current.index, 0);
});

test('a note marked wrong on one try is cleared when the next try misses a different note', () => {
  const session = new Session(STEPS);
  session.onVerdict(wrong([72]));

  const { marks } = session.onVerdict(wrong([48]));

  assert.deepEqual(marks, [{ key: '0:0', state: 'none' }, { key: '0:1', state: 'wrong' }]);
});

test('at the end of the piece the session says so, goes back to the top and waits there', () => {
  const session = new Session(STEPS);

  const last = play(session, 6);

  assert.equal(last.finished, true);
  assert.equal(last.moved, true);
  assert.deepEqual(session.current, { index: 0, notes: [48, 72], sounding: [] });
});

test('the first right step of the next time through clears the marks of the last', () => {
  const session = new Session(STEPS);
  play(session, 6);

  const first = session.onVerdict(right());
  const second = session.onVerdict(right());

  assert.deepEqual(first, {
    marks: [{ key: '0:0', state: 'right' }, { key: '0:1', state: 'right' }],
    moved: true, clearBar: null, clearAll: true, loopCleared: false, finished: false, ignored: false,
  });
  assert.equal(second.clearAll, false);
  assert.equal(session.current.index, 2);
});

test('while the finished piece waits at the top, a wrong verdict is ignored', () => {
  const session = new Session(STEPS);
  play(session, 6);

  const stray = session.onVerdict(wrong([72], [70]));

  assert.deepEqual(stray, { marks: [], moved: false, clearBar: null, clearAll: false, loopCleared: false, finished: false, ignored: true });
  assert.equal(session.current.index, 0);
  assert.deepEqual(session.cleanBars, [0, 1]);
  assert.equal(session.onVerdict(right()).clearAll, true);        // the next time through starts with a right step
  assert.equal(session.onVerdict(wrong([74])).ignored, false);    // and from then on a wrong note counts again
});

test('looping a bar after the end starts practice again: wrong verdicts count and the old marks are cleared', () => {
  const session = new Session(STEPS);
  play(session, 6);

  session.setLoop(1);
  const slip = session.onVerdict(wrong([76]));

  assert.equal(slip.ignored, false);
  assert.equal(slip.clearAll, true);
  assert.deepEqual(slip.marks, [{ key: '3:0', state: 'wrong' }, { key: '3:1', state: 'none' }]);
});

test('a verdict when the chosen hand has nothing to play is ignored', () => {
  const rightOnly = [{ index: 0, bar: 0, t: 0, notes: [note(72, 0, '0:0')], sounding: [] }];
  const session = new Session(rightOnly, { hand: 'left' });

  assert.deepEqual(session.onVerdict(right()), { marks: [], moved: false, clearBar: null, clearAll: false, loopCleared: false, finished: false, ignored: true });
});

test('a session with no steps for the chosen hand has nothing to wait for', () => {
  const rightOnly = [{ index: 0, bar: 0, t: 0, notes: [note(72, 0, '0:0')], sounding: [] }];

  assert.equal(new Session(rightOnly, { hand: 'left' }).current, null);
  assert.equal(new Session([]).current, null);
});

test('a bar passed without a wrong verdict is a clean bar', () => {
  const session = new Session(STEPS);

  play(session, 3);                 // bar 0, clean
  session.onVerdict(wrong([76]));   // bar 1, one slip
  play(session, 3);

  assert.deepEqual(session.cleanBars, [0]);
});

test('clean bars from an earlier visit can be restored', () => {
  const session = new Session(STEPS, { cleanBars: [1] });

  play(session, 3);

  assert.deepEqual(session.cleanBars, [0, 1]);
});

test('a looped bar starts at its first step and repeats until three clean passes in a row', () => {
  const session = new Session(STEPS);
  play(session, 1);

  session.setLoop(0);
  assert.equal(session.current.index, 0);
  assert.deepEqual(session.loop, { bar: 0, clean: 0, target: 3 });

  const first = play(session, 3);
  assert.deepEqual({ moved: first.moved, clearBar: first.clearBar, loopCleared: first.loopCleared }, { moved: true, clearBar: 0, loopCleared: false });
  assert.equal(session.current.index, 0);
  assert.equal(session.loop.clean, 1);

  play(session, 3);
  const third = play(session, 3);
  assert.deepEqual({ moved: third.moved, clearBar: third.clearBar, loopCleared: third.loopCleared, finished: third.finished },
    { moved: true, clearBar: null, loopCleared: true, finished: false });
  assert.equal(session.loop, null);
  assert.equal(session.current.index, 3);
});

test('a wrong verdict in a looped bar sets the count of clean passes back to none', () => {
  const session = new Session(STEPS);
  session.setLoop(0);
  play(session, 3);
  play(session, 3);
  assert.equal(session.loop.clean, 2);

  session.onVerdict(wrong([72]));
  assert.equal(session.loop.clean, 0);
  const pass = play(session, 3);

  assert.equal(pass.clearBar, 0);
  assert.equal(session.loop.clean, 0);
  assert.equal(session.current.index, 0);
});

test('a looped last bar ends the piece once the loop clears, and the session goes back to the top', () => {
  const session = new Session(STEPS, { cleanTarget: 1 });
  session.setLoop(1);

  const result = play(session, 3);

  assert.deepEqual({ loopCleared: result.loopCleared, finished: result.finished }, { loopCleared: true, finished: true });
  assert.equal(session.current.index, 0);
});

test('a loop can be dropped, and looping a bar the hand does not play does nothing', () => {
  const leftAtStart = [
    { index: 0, bar: 0, t: 0, notes: [note(48, 1, '0:0')], sounding: [] },
    { index: 1, bar: 1, t: 1, notes: [note(72, 0, '1:0')], sounding: [] },
  ];
  const session = new Session(leftAtStart, { hand: 'right' });

  session.setLoop(0);
  assert.equal(session.loop, null);
  assert.equal(session.current.index, 1);

  session.setLoop(1);
  session.setLoop(null);
  assert.equal(session.loop, null);
  assert.equal(session.onVerdict(right()).finished, true);
});

test('choosing a hand restarts at the first step of the current bar for that hand', () => {
  const session = new Session(STEPS);
  play(session, 5);
  assert.equal(session.current.index, 5);

  session.setHand('left');

  assert.equal(session.hand, 'left');
  assert.deepEqual(session.current, { index: 3, notes: [48], sounding: [76] });
});

test('choosing a hand after the end starts that hand from the top, with wrong verdicts counting at once', () => {
  const session = new Session(STEPS, { hand: 'right' });
  play(session, 5);

  session.setHand('left');
  const slip = session.onVerdict(wrong([48]));

  assert.equal(session.current.index, 0);
  assert.deepEqual({ ignored: slip.ignored, clearAll: slip.clearAll }, { ignored: false, clearAll: false });
});

test('clean bars belong to the hand that played them, so a new hand starts the count again', () => {
  const session = new Session(STEPS, { hand: 'right' });
  play(session, 2);
  assert.deepEqual(session.cleanBars, [0]);

  session.setHand('both');

  assert.deepEqual(session.cleanBars, []);
});

test('a slip before a hand change does not spoil the fresh pass of the bar', () => {
  const session = new Session(STEPS);
  session.onVerdict(wrong([72]));

  session.setHand('right');
  play(session, 2);

  assert.deepEqual(session.cleanBars, [0]);
});
