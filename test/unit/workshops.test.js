import test from 'node:test';
import assert from 'node:assert/strict';
import { sessions, workshopKey, finished, saveWorkshop, yearProgress } from '../../js/practice/piano-year.js';
import { workshops, makeTurn, checkpoint, targets, moveAdvice, timingFault, comparePair, playback } from '../../js/practice/workshops.js';

const later = sessions.slice(5);

test('every later day has five playable skills, repertoire, ten core turns, variations and answerable checks', () => {
  const openings = new Set();
  const ids = new Set();
  const modes = new Set();
  let total = 0;
  for (const s of later) {
    const { blocks, goal, related } = workshops(s);
    assert.ok(related && goal.length > 12, s.id);
    assert.equal(blocks.length, 5);
    assert.equal(blocks.reduce((sum,b) => sum + b.targetMs,0), s.week.minutes * 60000);
    assert.ok(blocks.some(b => b.part.score));
    ids.add(workshopKey(s.day, s.week.number));
    if (!s.day) openings.add(blocks[0].lesson);
    for (const b of blocks) {
      const {question,answers,why,audio} = checkpoint(b);
      assert.ok(question && why && answers.every(Boolean));
      assert.equal(new Set(answers).size, 3);
      if (audio) assert.ok(playback(audio).every(step => step.notes[0].duration > 0));
      assert.equal(b.modes.length, 10);
      const fingerprints = new Set();
      for (let round = 0; round < 21; round++) {
        const t = makeTurn(b,round,{[b.part.notes[0].key]:3, 2:9});
        const events = playback(t.notes,t.mode === 'tap');
        assert.ok(t.notes.length >= 3 && t.notes.length <= 9);
        assert.ok(t.bpm >= 40 && t.label);
        assert.ok(events.every((e,j) => (!j || e.t > events[j-1].t) &&
          e.notes.every(n => n.duration > 0 && n.midi >= 21 && n.midi <= 108)));
        assert.equal(timingFault(t.notes,events.map(e => 425 + e.t * 240000 / t.bpm),t.bpm),null);
        if (round < 10) {
          total++;
          modes.add(t.mode);
          fingerprints.add(t.mode + JSON.stringify(events));
        }
        if (t.mode === 'listen') {
          const pair = comparePair(t);
          assert.ok(pair.answers[pair.correct] && pair.why);
          assert.deepEqual(playback(pair.second).map(e => e.t),events.map(e => e.t));
        }
        if (t.mode === 'create') assert.equal(t.notes.at(-1).key,b.triad[0]);
        if (t.mode === 'interlock' || t.mode === 'duet') {
          assert.equal(s.week.main.hand,'both');
          assert.ok(t.notes.every(n => n.pitches.length === (n.key === 2 ? 2 : 1)));
        }
      }
      assert.ok(fingerprints.size >= 7, s.id + '/' + b.i + ' lacks variety');
    }
  }
  assert.equal(ids.size,255);
  assert.equal(openings.size,51);
  assert.equal(total,12750);
  assert.deepEqual(modes,new Set(Object.keys(targets)));
});

test('changing a third changes the sound of both the broken and blocked examples', () => {
  const harmony = workshops(sessions.find(s => s.id === '16-3')).blocks[2];
  const turn = makeTurn(harmony,3);
  const pair = comparePair(turn);
  assert.equal(pair.answers[pair.correct], 'Minor then major');
  const pitches = notes => playback(notes).at(-1).notes.map(n => n.midi);
  assert.deepEqual(pitches(turn.notes), [62,65,69]);
  assert.deepEqual(pitches(pair.second), [62,66,69]);
  assert.equal(checkpoint(harmony).answers[0],'F♯4');
});

test('timing feedback locates the first rushed or delayed onset relative to the first key', () => {
  const notes = [{gap:1},{gap:.5},{gap:2}];
  assert.equal(timingFault(notes,[250,1250,1750],60),null);
  assert.deepEqual(timingFault(notes,[250,1250,1450],60),{index:2,early:true,gap:.5,ms:300});
  assert.deepEqual(timingFault(notes,[250,1620,1750],60),{index:1,early:false,gap:1,ms:370});
});

test('completed sessions keep their credit after an upgrade and new practice never overwrites Week 1', () => {
  const original = globalThis.localStorage;
  const s = later[0];
  const first = {passed:true,blocks:[{done:true,ms:35000}]};
  const legacy = Object.fromEntries(s.items.map(t => [t.id,{passed:true}]));
  let json = JSON.stringify({...legacy,[workshopKey(0)]:first});
  globalThis.localStorage = {getItem:()=>json,setItem:(_,v)=>{json=v;}};
  try {
    assert.ok(finished(s,yearProgress()));
    assert.ok(saveWorkshop(s.day,2,{round:7,misses:3},s.week.number));
    assert.ok(finished(s,yearProgress()));
    assert.deepEqual(yearProgress()[workshopKey(0)],first);
    assert.equal(yearProgress()[workshopKey(0,2)].resume,2);
    assert.equal(yearProgress()[workshopKey(0,2)].blocks[2].round,7);
    assert.equal(finished(later[1],yearProgress()),false);
  } finally {
    if (original) globalThis.localStorage = original;
    else delete globalThis.localStorage;
  }
});

test('pitch feedback counts physical keys accurately and can withhold the answer', () => {
  assert.equal(moveAdvice(60,64,true),'Move 2 white keys right to E4.');
  assert.equal(moveAdvice(60,59,false),'Move 1 white key left.');
  assert.equal(moveAdvice(72,60,false),'Move 7 white keys left.');
  assert.equal(moveAdvice(67,66,true),'Move 1 key left to F♯4, counting black and white keys.');
});
