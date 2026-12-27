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
    moved: true, clearBars: [], clearAll: false, loopCleared: false, finished: false, ignored: false,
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
    moved: false, clearBars: [], clearAll: false, loopCleared: false, finished: false, ignored: false,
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
    moved: true, clearBars: [], clearAll: true, loopCleared: false, finished: false, ignored: false,
  });
  assert.equal(second.clearAll, false);
  assert.equal(session.current.index, 2);
});

test('while the finished piece waits at the top, a wrong verdict is ignored', () => {
  const session = new Session(STEPS);
  play(session, 6);

  const stray = session.onVerdict(wrong([72], [70]));

  assert.deepEqual(stray, { marks: [], moved: false, clearBars: [], clearAll: false, loopCleared: false, finished: false, ignored: true });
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

  assert.deepEqual(session.onVerdict(right()), { marks: [], moved: false, clearBars: [], clearAll: false, loopCleared: false, finished: false, ignored: true });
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
  assert.deepEqual({ moved: first.moved, clearBars: first.clearBars, loopCleared: first.loopCleared }, { moved: true, clearBars: [0], loopCleared: false });
  assert.equal(session.current.index, 0);
  assert.equal(session.loop.clean, 1);

  play(session, 3);
  const third = play(session, 3);
  assert.deepEqual({ moved: third.moved, clearBars: third.clearBars, loopCleared: third.loopCleared, finished: third.finished },
    { moved: true, clearBars: [], loopCleared: true, finished: false });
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

  assert.deepEqual(pass.clearBars, [0]);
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

// A repeat with two endings, as the score model walks it: bar 0, bar 1 (first ending), bar 0 again, bar 2 (second ending).
const REPEAT = [
  { index: 0, bar: 0, t: 0,   notes: [note(72, 0, '0:0'), note(48, 1, '0:1')], sounding: [] },
  { index: 1, bar: 0, t: 0.5, notes: [note(74, 0, '1:0')], sounding: [48] },
  { index: 2, bar: 1, t: 1,   notes: [note(76, 0, '2:0'), note(52, 1, '2:1')], sounding: [] },
  { index: 3, bar: 1, t: 1.5, notes: [note(77, 0, '3:0')], sounding: [52] },
  { index: 4, bar: 0, t: 0,   notes: [note(72, 0, '4:0'), note(48, 1, '4:1')], sounding: [] },
  { index: 5, bar: 0, t: 0.5, notes: [note(74, 0, '5:0')], sounding: [48] },
  { index: 6, bar: 2, t: 2,   notes: [note(79, 0, '6:0'), note(53, 1, '6:1')], sounding: [] },
  { index: 7, bar: 2, t: 2.5, notes: [note(81, 0, '7:0')], sounding: [53] },
];

test('when the music goes back for a repeat, the bars about to be played again are wiped and no others', () => {
  const session = new Session(REPEAT);

  const firstTime = [1, 2, 3, 4].map(() => session.onVerdict(right()).clearBars);
  assert.deepEqual(firstTime, [[], [], [], [0]]);                  // the first ending keeps its marks
  assert.equal(session.current.index, 4);

  const secondTime = [1, 2, 3, 4].map(() => session.onVerdict(right()));
  assert.deepEqual(secondTime.map((r) => r.clearBars), [[], [], [], []]);
  assert.equal(secondTime[3].finished, true);
});

test('a bar that comes round again is judged afresh: a slip the first time does not spoil the second', () => {
  const session = new Session(REPEAT);

  session.onVerdict(wrong([72]));
  play(session, 2);                               // bar 0, the first time, with a slip
  assert.deepEqual(session.cleanBars, []);
  play(session, 4);                               // the first ending, then bar 0 again

  assert.deepEqual(session.cleanBars, [0, 1]);
});

test('a single bar repeated on its own ends where its repeat sign is, each time', () => {
  const oneBar = [
    { index: 0, bar: 0, t: 0,   notes: [note(60, 0, '0:0')], sounding: [] },
    { index: 1, bar: 0, t: 0.5, notes: [note(62, 0, '1:0')], sounding: [] },
    { index: 2, bar: 0, t: 0,   notes: [note(60, 0, '2:0')], sounding: [] },
    { index: 3, bar: 0, t: 0.5, notes: [note(62, 0, '3:0')], sounding: [] },
    { index: 4, bar: 1, t: 1,   notes: [note(64, 0, '4:0')], sounding: [] },
  ];
  const session = new Session(oneBar);

  session.onVerdict(wrong([60]));
  const endOfFirst = play(session, 2);
  assert.deepEqual(endOfFirst.clearBars, [0]);    // wiped for the second time through
  assert.deepEqual(session.cleanBars, []);        // the first time had a slip
  const endOfSecond = play(session, 2);

  assert.deepEqual(endOfSecond.clearBars, []);
  assert.deepEqual(session.cleanBars, [0]);       // the second time was clean
  assert.equal(session.current.index, 4);
});

test('looping a bar inside a repeat stays in the time through that is being played', () => {
  const session = new Session(REPEAT);
  play(session, 5);                               // into bar 0 for the second time
  assert.equal(session.current.index, 5);

  session.setLoop(0);
  assert.equal(session.current.index, 4);
  const pass = play(session, 2);

  assert.deepEqual(pass.clearBars, [0]);
  assert.equal(session.current.index, 4);

  const early = new Session(REPEAT);
  play(early, 1);
  early.setLoop(0);
  assert.equal(early.current.index, 0);           // the first time through loops the first time through
});

test('choosing a hand inside a repeat starts the bar again in the same time through', () => {
  const session = new Session(REPEAT);
  play(session, 5);

  session.setHand('left');

  assert.equal(session.current.index, 4);
});

test('the steps of the bar the marker is in are those of this time through only', () => {
  const session = new Session(REPEAT);
  assert.deepEqual(session.barSteps.map((s) => s.index), [0, 1]);

  play(session, 5);

  assert.deepEqual(session.barSteps.map((s) => s.index), [4, 5]);
});

test('the count of bars is of the bars the chosen hand plays, each counted once', () => {
  const leftRests = [
    { index: 0, bar: 0, t: 0, notes: [note(72, 0, '0:0'), note(48, 1, '0:1')], sounding: [] },
    { index: 1, bar: 1, t: 1, notes: [note(74, 0, '1:0')], sounding: [] },
    { index: 2, bar: 2, t: 2, notes: [note(76, 0, '2:0'), note(52, 1, '2:1')], sounding: [] },
  ];

  assert.equal(new Session(leftRests).bars, 3);
  assert.equal(new Session(leftRests, { hand: 'left' }).bars, 2);
  assert.equal(new Session(REPEAT).bars, 3);      // bar 0 comes round twice and counts once
});

test('an entirely unverified strike cannot move the marker or earn a clean bar', () => {
  const session = new Session([STEPS[0]], { hand: 'right' });
  session.setLoop(0);
  assert.equal(session.onVerdict(right([72])).ignored, true);
  assert.equal(session.loop.clean, 0);
  assert.deepEqual(session.cleanBars, []);
  assert.equal(session.onVerdict(right()).moved, true);
  assert.equal(session.loop.clean, 1);
});

function missAt(note, strike) {
  return { ...wrong([72], [note]), heard: [note], strike };
}

test('following skips one missed step for this hand and checks just that note at lesson end', () => {
  const s = new Session(STEPS, { hand: 'right' });
  play(s, 1);
  const miss = missAt(73, 1);
  s.onVerdict(miss);
  assert.equal(s.followMiss(miss, missAt(76, 1.8), true), 'ahead');
  assert.equal(s.current.index, 3);
  assert.equal(play(s, 3).finished, false);
  assert.deepEqual(s.cleanBars, [1]);
  assert.equal(s.checking, true);
  assert.equal(s.current.index, 1);
  assert.equal(s.followMiss(miss, missAt(76, 2), true), null);
  assert.equal(play(s, 1).finished, true);
  assert.equal(s.checking, false);
  assert.deepEqual(s.cleanBars, [1]);
});

test('two neighbouring notes can catch up when a strike went completely unheard', () => {
  const s = new Session(STEPS, { hand: 'right' });
  const miss = missAt(74, 1);
  s.onVerdict(miss);
  assert.equal(s.followMiss(miss, missAt(76, 1.45)), 'pair');
  assert.equal(s.current.index, 1);
  play(s, 2);
  assert.equal(s.current.index, 4);
  assert.deepEqual(s.cleanBars, []);
  assert.equal(play(s, 2).finished, true);
});

test('two distinct earlier notes can restart a nearby phrase across a bar line', () => {
  const s = new Session(STEPS, { hand: 'right' });
  play(s, 3);
  const miss = missAt(72, 1);
  s.onVerdict(miss);
  assert.equal(s.followMiss(miss, missAt(74, 1.55), true), 'replay');
  assert.equal(s.current.index, 1);
  play(s, 1);
  assert.equal(s.current.index, 3);
  assert.equal(play(s, 3).finished, true);
});

test('a retry, weak evidence, partial chord, long pause or loop keeps the current step', () => {
  const s = new Session(STEPS);
  const miss = missAt(66, 1);
  s.onVerdict(miss);
  for (const next of [
    { ...right(), heard: [48, 72], strike: 2 },
    { ...missAt(74, 2), heard: [] },
    { ...missAt(74, 2), unchecked: [48] },
    { ...missAt(74, 2), heard: [74, 77] },
    { ...missAt(74, 2), wrong: [74, 77] },
    missAt(72, 2),
    missAt(74, 4),
    missAt(74, 1),
  ]) assert.equal(s.followMiss(miss, next), null);
  assert.equal(s.current.index, 0);
  assert.equal(s.followMiss(missAt(74, 1), missAt(74, 2)), null);
  s.setLoop(0);
  s.onVerdict(miss);
  assert.equal(s.followMiss(miss, missAt(74, 2)), null);
  assert.equal(s.current.index, 0);
});

test('ambiguous replay and forward matches do not move the score', () => {
  const steps = [72, 74, 76, 74, 79].map((midi, index) => ({
    bar: 0, t: index, index, notes: [note(midi, 0, String(index))], sounding: [],
  }));
  const s = new Session(steps);
  play(s, 2);
  const miss = missAt(72, 1);
  s.onVerdict(miss);
  assert.equal(s.followMiss(miss, missAt(74, 2)), null);
  assert.equal(s.current.index, 2);
});

test('an unclear chord can follow a distinct next attack without awarding the chord or a clean bar', () => {
  const s = new Session(STEPS);
  const pending = s.partialChord({ type: 'overlap', strike: 1, heard: [48] });
  assert.deepEqual(pending.missing, [72]);
  assert.equal(s.current.index, 0);
  const deferred = s.followPartial(pending, missAt(74, 1.67), true);
  assert.deepEqual(deferred, { bar: 0, keys: ['0:0', '0:1'] });
  assert.equal(s.current.index, 1);
  assert.equal(play(s, 5).finished, false);
  assert.equal(s.checking, true);
  assert.deepEqual(s.current.notes, [48, 72]);
  assert.equal(s.partialChord({ type: 'overlap', strike: 6, heard: [72] }), null);
  assert.equal(play(s, 1).finished, true);
  assert.deepEqual(s.cleanBars, [1]);
});

test('an ambiguous partial, staggered hand, wrong next key or late note cannot move the marker', () => {
  const s = new Session(STEPS);
  const event = { type: 'overlap', strike: 1, heard: [72] };
  for (const change of [{ extra: true }, { octave: true }, { heard: [48, 72] }, { heard: [] },
    { heard: [74] }, { heard: [72, 73] }, { verdict: 'wrong' }])
    assert.equal(s.partialChord({ ...event, ...change }), null);
  const p = s.partialChord({ type: 'unclear', partial: [72], strike: 1 });
  const next = missAt(74, 1.6);
  for (const change of [{ strike: 1.23 }, { strike: 4 }, { verdict: 'right' }, { unchecked: [48] },
    { heard: [72, 74] }, { wrong: [74, 79] }, { recovered: true }, { advice: { heard: [74, 75] } }])
    assert.equal(s.followPartial(p, { ...next, ...change }, false), null);
  assert.equal(s.current.index, 0);
  s.setLoop(0);
  assert.equal(s.followPartial(p, next, false), null);
  assert.equal(s.partialChord(event), null);
  const repeat = new Session([STEPS[0], { ...STEPS[1], notes: [note(72, 0, '1:0')] }]);
  assert.equal(repeat.partialChord(event), null);
});

test('a partial chord in free play never forces a return or completes the last step alone', () => {
  const s = new Session(STEPS);
  const p = s.partialChord({ type: 'overlap', strike: 1, heard: [72] });
  assert.ok(s.followPartial(p, missAt(74, 2), false));
  play(s, 4);
  assert.equal(s.partialChord({ type: 'overlap', strike: 7, heard: [79] }), null);
  assert.equal(s.resting, false);
  assert.equal(play(s, 1).finished, true);
  assert.deepEqual(s.cleanBars, [1]);
});

function phraseSession(list, hand = 'right') {
  return new Session(list.map((keys, i) => ({
    bar: Math.floor(i / 4), t: i, index: i, sounding: [],
    notes: [keys].flat().map((m, j) => note(m, 0, i + ':' + j)),
  })), { hand });
}
function sequence(s, notes, check = true) {
  return notes.map((n, i) => {
    const v = typeof n === 'object' ? n : missAt(n, 1 + .5 * i);
    const found = s.followPhrase(v, check);
    if (!found?.skipped) s.onVerdict(v);
    return found;
  });
}

test('a unique three-note phrase recovers in the next bar, leaving every unverified key for review', () => {
  const s = phraseSession([60, 62, 64, 67, 72, 71, 69, 67]);
  play(s, 1);
  const [first, second, found] = sequence(s, [72, 71, 69]);
  assert.equal(first, null);
  assert.ok(second.waiting);
  assert.deepEqual(found.skipped.map(step => step.bar), [0, 0, 0, 1, 1]);
  assert.equal(s.current.index, 6);
  assert.equal(found.previous.length, 2);
  play(s, 2);
  assert.equal(s.checking, true);
  assert.deepEqual([...s.toCheck], [1, 2, 3, 4, 5]);
  assert.equal(s.followPhrase(missAt(72, 3)), null);
  assert.equal(play(s, 5).finished, true);
  assert.deepEqual(s.cleanBars, []);
});

test('a model-only location clue can start a phrase but can never earn credit or finish one', () => {
  const s = phraseSession([41, 48, 53, 48, [36, 48], 43, 48, 43]);
  const first = { ...missAt(55, 1), heard: [55, 60, 64], positionNotes: [36, 48] };
  const found = sequence(s, [first, 43, 48], false)[2];
  assert.equal(found.skipped.length, 6);
  assert.deepEqual(found.skipped.at(-2).keys, ['4:0', '4:1']);
  assert.equal(s.current.index, 6);
  assert.equal(s.toCheck.size, 0);
  const other = phraseSession([41, 48, 53, 48, 43, 48, 36]);
  sequence(other, [43, 48, { ...missAt(60, 2), positionNotes: [36] }]);
  assert.equal(other.current.index, 0);
});

test('recurring phrases, repeated keys, pauses and conflicting evidence cannot force a jump', () => {
  const make = () => phraseSession([60, 62, 64, 67, 72, 71, 69, 67, 72, 71, 69, 68]);
  const s = make();
  sequence(s, [72, 71, 69]);
  assert.equal(s.pos, 0);
  assert.equal(s.followPhrase(missAt(68, 2.5)).skipped.length, 11);
  const repeated = phraseSession([60, 61, 62, 63, 65, 65, 65, 65]);
  sequence(repeated, [65, 65, 65, 65]);
  assert.equal(repeated.pos, 0);
  for (const change of [{ strike: 4 }, { strike: 1.04 }, { unchecked: [72] }, { recovered: true },
    { wrong: [74] }, { advice: { heard: [71, 74] } }, { extra: true }]) {
    const x = phraseSession([60, 62, 64, 67, 72, 71, 69, 67]);
    sequence(x, [72, { ...missAt(71, 1.5), ...change }, 69]);
    assert.equal(x.pos, 0);
  }
  for (const reset of [s => s.setHand('right'), s => s.setLoop(0), s => s.clearPhrase(),
    s => s.onVerdict(right())]) {
    const x = phraseSession([60, 62, 64, 67, 72, 71, 69, 67]);
    sequence(x, [72, 71]);
    reset(x);
    assert.equal(x.followPhrase(missAt(69, 2)), null);
  }
});

test('a restart can span an earlier bar and jumps are limited to two bar visits', () => {
  const s = phraseSession([60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75]);
  sequence(s, [72, 73, 74]);
  assert.equal(s.pos, 0);
  play(s, 8);
  const found = sequence(s, [62, 63, 64])[2];
  assert.deepEqual(found.skipped, []);
  assert.deepEqual(found.displaced, ['8:0']);
  assert.equal(s.pos, 4);
  assert.equal(s.toCheck.size, 0);
});
