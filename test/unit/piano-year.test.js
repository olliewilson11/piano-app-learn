import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  weeks,
  sessions,
  yearTasks,
  yearStudy,
  finished,
  concertPass,
  saveYear,
  saveWorkshop,
  yearProgress,
  resumeSession,
  rememberSession,
} from '../../js/practice/piano-year.js';
import { readingPiece, readingScore } from '../../js/score/theory.js';
import { syllabus } from '../../js/ui/syllabus-data.js';

test('a year of distinct studies, teaching prompts, reachable scores and cumulative review', () => {
  assert.equal(weeks.length, 52);
  const readingScores = weeks.map((week) =>
    readingScore(readingPiece(week.tasks.find((t) => t.id.endsWith('-read')).pieceId)),
  );
  assert.equal(new Set(readingScores).size, 52);
  assert.equal(yearTasks.size, 520);
  assert.equal(sessions.length, 260);
  assert.equal(new Set(weeks.flatMap((w) => w.prompts)).size, 260);
  assert.equal(new Set(weeks.map((w) => w.technique.notes.join())).size, 52);
  const songs = ['melodies', 'pop', 'repertoire'].flatMap(
    (shelf) =>
      JSON.parse(readFileSync(new URL('../../pieces/library/' + shelf + '.json', import.meta.url))).pieces,
  );
  for (const week of weeks) {
    assert.ok(syllabus.some((l) => l.slug === week.concept));
    assert.equal(week.prompts.length, 5);
    assert.ok(week.recall < week.number && (week.recall > 0 || week.number === 1));
    assert.equal(week.tasks.filter((t) => t.concert).length, 1);
    assert.equal(week.technique.notes.length % 4, 0);
    for (const t of week.tasks) {
      assert.ok([40, 52, 60, 72, 84, 96].includes(t.bpm));
      if (t.echo) continue;
      assert.ok(['left', 'right', 'both'].includes(t.hand));
      assert.ok(t.start > 0 && t.end >= t.start);
      if (t.pieceId) {
        assert.ok(yearStudy(t.pieceId) || readingPiece(t.pieceId));
        continue;
      }
      assert.ok(t.file === 'starter.musicxml' || songs.some((song) => song.file === t.file), t.file);
      const xml = readFileSync(new URL('../../pieces/' + t.file, import.meta.url), 'utf8');
      const bars = xml.match(/<measure\b/g).length;
      assert.ok(t.end <= bars, t.id);
      if (t.concert && week.number >= 50) {
        assert.equal(songs.find((s) => s.file === t.file).level, 'Intermediate');
        assert.equal(t.start, 1);
        assert.equal(t.end, bars);
        assert.equal(t.hand, 'both');
      }
    }
  }
  assert.equal(new Set(weeks.slice(-3).map((w) => w.main.file)).size, 3);
  assert.equal(
    sessions.reduce((n, s) => n + s.week.minutes, 0),
    7150,
  );
});
test('concerts require the assigned hand, pitch, rhythm and tempo and preserve verified passes', () => {
  const task = weeks.at(-1).tasks.at(-1);
  const score = { accuracy: 90, rhythm: 80, bpm: 72 };
  assert.equal(concertPass(task, 'both', 72, score), true);
  for (const [hand, bpm, s] of [
    ['right', 72, score],
    ['both', 60, score],
    ['both', 72, { ...score, rhythm: 79 }],
    ['both', 72, { ...score, accuracy: 89 }],
  ]) {
    assert.equal(concertPass(task, hand, bpm, s), false);
  }
  const data = new Map();
  const original = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v) };
  try {
    const session = sessions.at(-1);
    rememberSession(session);
    saveYear(task, false, { ...score, errors: { 5: 3, 9: 7 } });
    assert.equal(resumeSession(yearProgress()), session);
    assert.equal(yearProgress()[task.id].last.bar, 10);
    saveYear(task, true, { ...score, uncertain: 2 });
    assert.ok(!finished(session, yearProgress()));
    for (let i = 0; i < 5; i++) saveWorkshop(session.day, i, { done: true }, session.week.number);
    assert.ok(finished(session, yearProgress()));
    assert.ok(!yearProgress()[task.id].verified);
    assert.equal(resumeSession(yearProgress()), sessions[0]);
    saveYear(task, true, score);
    saveYear(task, false, { ...score, rhythm: 40 });
    assert.ok(yearProgress()[task.id].verified);
    assert.equal(yearProgress()[task.id].pass.rhythm, 80);
  } finally {
    if (original) globalThis.localStorage = original;
    else delete globalThis.localStorage;
  }
});

test('tap rhythm preserves offbeats, anchors at the first tap and diagnoses a rushed or late entry', async () => {
  const { rhythmExcerpt, tapResult } = await import('../../js/ui/year-rhythm.js');
  const steps = [0, 0.25, 0.375, 0.75].map((t) => ({ t, bar: 3, notes: [{ staff: 0 }, { staff: 1 }] }));
  const clip = rhythmExcerpt(steps, { start: 4, end: 4, hand: 'both' });
  assert.equal(clip.length, 4);
  assert.match(tapResult(clip, [100, 1100, 1600, 3100], 60), /3 \/ 3/);
  assert.match(tapResult(clip, [100, 1100, 1300, 3100], 60), /Tap 3 came early/);
  assert.match(tapResult(clip, [100, 1400, 1600, 3100], 60), /Tap 2 came late/);
});

test('lesson timing includes retries, excludes breaks and freezes at the first completed set', async () => {
  const { checkClock, sessionPace, rateSession } = await import('../../js/practice/piano-year.js');
  const original = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = { getItem:k=>store.get(k), setItem:(k,v)=>store.set(k,v) };
  try {
    const session = sessions[7]; // Week 2 has an echo, a reading and a transfer check on day three.
    assert.equal(session.items.length,3);
    for (let i = 0; i < 5; i++) saveWorkshop(2,i,{ms:210000,done:true},2);
    assert.equal(sessionPace(session,yearProgress()),null);
    assert.equal(rateSession(session,'Too short'),false);
    for (const task of session.items) {
      const clock = checkClock(task);
      for (const t of [0,4000,90000,92000]) clock.play(t);
      clock.flush();
      saveYear(task,false);
      clock.play(93000);
      clock.play(97000);
      clock.flush();
      saveYear(task,true);
      clock.play(98000);
      clock.play(104000);
      clock.flush();
    }
    saveWorkshop(2,0,{done:true,ms:600000},2);
    assert.equal(rateSession(session,'About right'),true);
    assert.equal(rateSession(session,'other'),false);
    assert.deepEqual(sessionPace(session,yearProgress()),{
      week:2,day:3,targetMinutes:20,guidedSeconds:1050,checkSeconds:30,activeSeconds:1080,feedback:'About right',
    });
    const old = Object.fromEntries(session.items.map(t=>[t.id,{passed:true}]));
    assert.ok(finished(session,old));
    assert.equal(sessionPace(session,old),null);
    assert.equal(checkClock({id:'ordinary-song'}),null);
  } finally {
    if (original) globalThis.localStorage = original;
    else delete globalThis.localStorage;
  }
});
