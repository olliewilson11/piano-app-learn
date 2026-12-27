import test from 'node:test';
import assert from 'node:assert/strict';
import { assist, combinedInput, micTime, modelBlocks, positionNotes } from '../../js/listen/combined.js';
import { clearRetry, reviewChord } from '../../hearing-lab/review.js';
import { StepListener } from '../../js/listen/stream.js';

const chord = { notes: [48, 60, 64, 67], hands: [[48], [60, 64, 67]], sounding: [61] };
const event = { type: 'overlap', heard: [48,64], strike: .25 };
const hit = (at, notes) => ({ at, notes, confidence: Object.fromEntries(notes.map(n => [n,.99])) });
const check = (e, notes) => assist(e, chord, [hit(416, notes)], null, reviewChord);

test('model resolves an overlap without charging held or unselected keys as extras', () => {
  const result = check(event, [...chord.notes, 61]);
  assert.equal(result.verdict, 'right');
  assert.deepEqual(result.heard, chord.notes);
  assert.equal(result.strike, event.strike);
  assert.equal(check(event, [48,60,64]), event);
  assert.equal(check(event, [...chord.notes, 66]), event);
  const wrong = { ...event, wrong: [66] };
  assert.equal(check(wrong, chord.notes), wrong);
});

test('a phantom A3 over F2 neither advances practice nor appears in the heard notes', () => {
  const notes = [41, 53, 57, 60];
  const target = { notes, hands: [[41], [53, 57, 60]] };
  const first = hit(416, [41, 53, 60]);
  first.confidence[57] = .016;
  const frames = [first, { ...hit(448, []), confidence: { 57: .013 } }];
  const peaks = [87.3, 174.6, 261.6, 436.5, 873].map(f => ({ f, a: .4 }));
  for (const reading of [
    { type: 'overlap', strike: .25, heard: [41, 57] },
    { type: 'verdict', verdict: 'right', strike: .25, heard: [41, 53, 57], unchecked: [60] },
  ]) {
    const retry = assist(reading, target, frames, () => ({ peaks }), reviewChord);
    assert.deepEqual(retry, { type: 'overlap', strike: .25, heard: [41, 53, 60], extra: false });
    const correct = assist(reading, target, frames, () => ({ peaks: [...peaks, { f: 220, a: .1 }] }), reviewChord);
    assert.equal(correct.verdict, 'right');
    assert.deepEqual(correct.heard, notes);
  }
});

test('brief stalls preserve each block in order without borrowing the calibration buffer', () => {
  const posted = [];
  const worker = { postMessage: ({ id, seq, block }) => posted.push([id, seq, block[0]]) };
  const blocks = modelBlocks(worker, 7, 44100);
  const pcm = new Float32Array(1024);
  for (let i = 1; i <= 24; i++) {
    assert.equal(blocks.full, false);
    pcm[0] = i;
    blocks.push(pcm);
  }
  assert.equal(blocks.full, true);
  assert.equal(posted.length, 4);
  blocks.acknowledge(2);
  assert.equal(blocks.full, false);
  assert.equal(posted.length, 6);
  blocks.acknowledge(2);
  assert.equal(posted.length, 6);
  for (let seq = 3; seq <= 24; seq++) blocks.acknowledge(seq);
  assert.deepEqual(posted, Array.from({ length: 24 }, (_, i) => [7, i + 1, i + 1]));
});

test('worker results follow the sample clock, drop obsolete targets and fall back on lag', async t => {
  let worker;
  const original = globalThis.Worker;
  globalThis.Worker = class {
    constructor() { worker = this; }
    postMessage(m) {
      if (m.type === 'start') this.id = m.id;
      if (m.type === 'block') this.lastSeq = m.seq;
    }
    terminate() { this.terminated = true; }
    send(data) { this.onmessage({ data: { id: this.id, ...data } }); }
  };
  t.after(() => { globalThis.Worker = original; });
  const states = [], results = [];
  const model = combinedInput(state => states.push(state), event => results.push(event));
  const src = new StepListener({ sampleRate: 48000 });
  src.count = 48000;
  src.expect(chord);
  model.attach(src);
  assert.equal(worker, undefined);
  await model.enable(true);
  worker.send({ type:'ready' });
  src.count += 35040;
  const attempt = { ...event, strike: 1.25 };
  model.check(attempt);
  const frames = [hit(416, chord.notes)];
  worker.send({ type:'listening', seq: 0, frames, through: 768 });
  assert.equal(results[0].combined, true);
  model.reset();
  const next = { ...attempt, strike: 1.98 };
  src.count += 35040;
  model.check(next);
  src.expect(chord);
  worker.send({ type:'listening', seq: 0, frames, through: 768 });
  assert.equal(results.length, 1);
  const overload = () => {
    for (let i = 0; i < 30; i++) model.block(new Float32Array(1024));
  };
  model.reset();
  src.count += 35040;
  const pending = { ...event, strike: 2.71 };
  model.check(pending);
  overload();
  assert.equal(worker.lastSeq, 4, 'abandoned blocks must not delay the next attempt');
  assert.equal(states.at(-1), 'recovering');
  assert.equal(results.at(-1), pending);
  model.check(event);
  assert.equal(results.at(-1), event);
  const stale = worker.id;
  const drain = () => worker.send({ type:'listening', seq:worker.lastSeq, frames, through:768 });
  worker.send({ type:'listening', seq:worker.lastSeq - 1, frames, through:768 });
  assert.equal(states.at(-1), 'recovering');
  drain();
  assert.equal(states.at(-1), 'active');
  assert.notEqual(worker.id, stale);
  src.count += 35040;
  model.check({ ...event, strike: 3.44 });
  worker.send({ type:'listening', id:stale, seq:worker.lastSeq, frames, through:768 });
  assert.equal(results.length, 3);
  worker.send({ type:'listening', seq:0, frames, through:768 });
  assert.equal(results.at(-1).combined, true);
  overload();
  drain();
  overload();
  assert.equal(worker.terminated, true);
  model.check(event);
  assert.equal(results.at(-1), event);
  assert.deepEqual(states.slice(-5), ['recovering', 'active', 'recovering', 'active', 'fallback']);
  model.close();
});

test('piano assets are reusable, verified on read, and work even without cache space',async t => {
  const {loadAsset} = await import('../../hearing-lab/assets.js');
  const {createHash} = await import('node:crypto');
  const data = new Uint8Array([3, 1, 4]);
  const asset = {url:'https://example.org/piano', bytes:3, hash:createHash('sha256').update(data).digest('hex')};
  const previous = globalThis.caches;
  let cached, calls = 0;
  const download = async () => { calls++; return data; };
  const cache = {match:async()=>cached?.clone(),put:async (_,response)=>{ cached = response; }};
  globalThis.caches = {open:async()=>cache};
  t.after(()=>{ if(previous) globalThis.caches=previous; else delete globalThis.caches; });
  assert.deepEqual(await loadAsset(asset,download),data);
  assert.deepEqual(await loadAsset(asset,download),data);
  assert.equal(calls,1);
  cached = new Response(new Uint8Array([1,2,3]));
  assert.deepEqual(await loadAsset(asset,download),data);
  assert.equal(calls,2);
  cached = undefined;
  cache.put = async () => {throw Error('full');};
  assert.deepEqual(await loadAsset(asset,download),data);
  await assert.rejects(loadAsset(asset,async()=>new Uint8Array([9,9,9])),/File check failed/);
});

test('no microphone means no worker, and pauses resume on the new sample clock',async t => {
  let worker;
  const old = globalThis.Worker;
  globalThis.Worker = class {
    constructor(){worker=this;this.messages=[];}
    postMessage(m){this.messages.push(m);}
    terminate(){this.stopped=true;}
  };
  t.after(()=>{globalThis.Worker=old;});
  const model = combinedInput(()=>{},()=>{});
  await model.enable(true);
  assert.equal(worker,undefined);
  const src = new StepListener({sampleRate:44100});
  model.attach(src);
  await model.enable(true);
  worker.onmessage({data:{type:'ready'}});
  const block=new Float32Array(1024);
  for(let n=0;n<30;n++) {src.push(block);model.block(block);}
  assert.equal(worker.messages.filter(m=>m.type==='block').length,0);
  src.expect(chord);
  src.push(block);
  model.block(block);
  assert.equal(worker.messages.at(-1).seq,1);
  model.close();
  assert.ok(worker.stopped);
});

test('a disputed chord can be rechecked without charging a new mistake or crediting a held key', () => {
  const previous = { ...hit(288, []), active: [67] };
  const peaksAt = () => ({ peaks: [{ f: 130.81, a: 1 }] });
  const acoustic = { ...event, type: 'verdict', verdict: 'right', heard: chord.notes, unchecked: [] };
  const result = assist(acoustic, chord, [previous, hit(416, [48,60,64])], peaksAt, reviewChord);
  assert.equal(result.type, 'overlap');
  assert.deepEqual(result.heard, [48,60,64]);
  assert.equal(result.verdict, undefined);
  const wrong = { ...acoustic, verdict: 'wrong', wrong: [65], heard: [48,60,65] };
  assert.equal(assist(wrong, chord, [previous, hit(416, [...chord.notes,65])], peaksAt, reviewChord), wrong);
  assert.equal(assist(wrong, chord, [previous, hit(416, chord.notes)], peaksAt, reviewChord).combined, true);
});

test('tuning correction normalises the model pitch and preserves the wall-clock duration', async () => {
  const { modelRate } = await import('../../js/listen/combined.js');
  const { resampler, FRAME_MS } = await import('../../hearing-lab/model.js');
  for (const rate of [44100, 48000]) {
    for (const hz of [430, 440, 450]) {
      const adjusted = modelRate(rate, 1200 * Math.log2(hz / 440));
      const input = Float32Array.from({ length: 3 * rate }, (_, i) => Math.sin(i * 2 * Math.PI * hz / rate));
      const frames = resampler(adjusted)(input);
      const clock = frames.length * FRAME_MS * adjusted / rate;
      assert.ok(Math.abs(clock - 3000) < 34);
      const data = Float32Array.from(frames.flatMap(f => [...f]));
      const crossings = data.reduce((count, x, i) => count + (x >= 0 && data[i - 1] < 0), 0);
      assert.ok(Math.abs(16000 * crossings / data.length - 440) < .5);
    }
  }
});

test('a clear single note can be disputed by a simultaneous extra but not the next beat', () => {
  const good = { type: 'verdict', strike: .25, verdict: 'right', heard: [64], unchecked: [], wrong: [] };
  const target = { notes: [64] };
  const check = extra => assist(good, target, [hit(416, [64]), hit(extra, [66])], null, reviewChord);
  assert.deepEqual(check(448).heard, [64, 66]);
  assert.equal(check(448).type, 'overlap');
  assert.equal(check(576), good);
  assert.equal(assist(good, { ...target, sounding: [66] }, [hit(416, [64,66])], null, reviewChord), good);
});

test('a lingering note cannot veto a clear melody attack or cover a real substitution', () => {
  const target = { notes: [60] };
  const wrong = { type: 'verdict', verdict: 'wrong', strike: .25, heard: [60, 64], wrong: [64], unchecked: [] };
  const previous = { ...hit(320, []), active: [64] };
  const check = (sound, e = wrong) => assist(e, target, [previous, hit(416, sound)], () => ({ peaks: [] }), reviewChord);
  assert.equal(check([60]).verdict, 'right');
  assert.equal(check([60, 64]), wrong);
  assert.equal(check([64]), wrong);
  const missed = { ...wrong, heard: [64], missing: [60] };
  assert.equal(check([60], missed), missed);
});

test('strong octave disagreement asks for a retry without inventing a mistake', () => {
  const good = { type: 'verdict', strike: .25, verdict: 'right', heard: [60], unchecked: [], wrong: [] };
  const target = { notes: [60] };
  const check = (frames, step = target) => assist(good, step, frames, null, reviewChord);
  const dispute = check([hit(416, [48])]);
  assert.deepEqual(dispute, { type: 'overlap', strike: .25, heard: [48], octave: true });
  assert.equal(check([hit(416, [72])]).octave, true);
  assert.equal(check([hit(416, [48])], { ...target, sounding: [48] }), good);
  assert.equal(check([hit(512, [48])]), good);
  assert.equal(check([{ ...hit(416, [48]), confidence: { 48: .8, 60: .15 } }]), good);
  assert.equal(check([hit(416, [60])]), good);
});

test('melody practice disputes a newly struck octave but allows a held or unselected hand', () => {
  const target = { notes: [60] };
  const note = { type: 'verdict', strike: .25, verdict: 'right', heard: [60], wrong: [], unchecked: [] };
  const listen = (frames, step = target) => assist(note, step, frames, null, reviewChord);
  const both = hit(416, [48, 60]);
  const conflict = listen([both]);
  assert.equal(conflict.type, 'overlap');
  assert.equal(conflict.verdict, undefined);
  assert.deepEqual(conflict.heard, [60, 48]);
  assert.equal(listen([both], { ...target, sounding: [48] }), note);
  assert.equal(listen([{ ...hit(320, []), active: [48] }, both]), note);
  assert.equal(listen([hit(416, [60]), hit(544, [72])]), note);
  assert.equal(listen([{ ...both, confidence: { 48: .55, 60: .99 } }]), note);
});

test('lab and practice keep tuned model timings on the microphone clock across a long session', () => {
  const data = { id: 1, seq: 91, frames: [{ at: 3600000, notes: [60] }], through: 3600032 };
  assert.equal(micTime(data, 1), data);
  const scale = 440 / 432;
  const lab = micTime(data, scale);
  const song = micTime(data, scale, 730);
  assert.equal(lab.through, data.through * scale);
  assert.equal(lab.frames[0].at, data.frames[0].at * scale);
  assert.equal(song.through, lab.through + 730);
  assert.equal(song.frames[0].at, lab.frames[0].at + 730);
  assert.equal(data.frames[0].at, 3600000);
  assert.equal(song.seq, data.seq);
});

test('a quiet leading key can join a chord only after the new target starts', () => {
  const frames = [hit(288, [64]), hit(352, [48, 60, 67])];
  const play = (since, group = frames) => assist(event, chord, group, null, reviewChord, since);
  const result = play(100);
  assert.equal(result.verdict, 'right');
  assert.equal(result.strike, event.strike);
  assert.equal(play(200), event); // estimated at 128 ms, still on the preceding step
  assert.equal(play(0, [hit(192, [72]), ...frames]), event);
  assert.equal(play(0, [{ ...hit(192, []), active: [64] }, ...frames]), event);
  assert.equal(play(0, [hit(224, [64]), frames[1]]), event);
  assert.equal(play(0, [hit(288, [64, 66]), frames[1]]), event);
  assert.equal(play(0, [frames[0]]), event);
});

test('one more frame between hands requires a sustained lead and a clean chord on this step', () => {
  const early = hit(288, [64]);
  const tail = [320, 352].map(at => ({ ...hit(at, []), active: [64] }));
  const other = hit(416, [48, 60, 67]);
  const listen = (frames, since = 0) => assist(event, chord, frames, null, reviewChord, since);
  const frames = [early, ...tail, other];
  assert.equal(listen(frames, 128).verdict, 'right');
  assert.equal(listen(frames).strike, event.strike);
  assert.equal(listen(frames, 129), event);
  assert.equal(listen([early, tail[0], other]), event);
  assert.equal(listen([early, ...tail, hit(448, other.notes)]), event);
  // One hand repeats its upper note on the next attempt, leaving
  // the lower note behind. Don't credit it from the first attempt.
  assert.equal(listen([hit(288, [60, 64]), ...tail, hit(416, [48, 64, 67])]), event);
  assert.equal(listen([early, ...tail, hit(384, [66]), other]), event);
  assert.equal(listen([early, ...tail, hit(416, [48, 60])]), event);
});

test('ringing strings alone cannot extend the window for a repeated chord', () => {
  const previous = { ...hit(192, []), active: chord.notes };
  const frames = [previous, hit(288, [64]), ...[320, 352].map(at =>
    ({ ...hit(at, []), active: chord.notes })), hit(384, [48, 60, 67])];
  const play = () => assist(event, chord, frames, null, reviewChord);
  assert.equal(play(), event);
  previous.active = [64];
  assert.equal(play().verdict, 'right');
  frames[1].confidence[64] = .65;
  assert.equal(play(), event);
});

test('chord feedback names the attacked key, without feeding overtones or corrected notes into score following', () => {
  const target = { notes: [48, 55], hands: [[48], [55]] };
  const raw = { type: 'verdict', strike: .25, verdict: 'wrong', heard: [48, 55, 63, 70],
    missing: [], wrong: [63, 70], unchecked: [] };
  const played = [48, 51, 55];
  const body = () => ({ peaks: [{ f: 155.56, a: 1 }] });
  const checked = assist(raw, target, [hit(416, played)], body, reviewChord);
  assert.equal(checked.verdict, 'wrong');
  assert.deepEqual(checked.heard, raw.heard);
  assert.deepEqual(checked.wrong, raw.wrong);
  assert.deepEqual(checked.advice, { heard: played, wrong: [51], missing: [] });
  const late = assist(raw, target, [hit(416, [48, 55]), hit(640, [51])], body, reviewChord);
  assert.ok(!late.advice?.heard.includes(51));
  const other = assist(raw, target, [hit(416, [65])], body, reviewChord);
  assert.equal(other, raw);
});

test('an agreed extra key does not turn a corroborated quiet pitch into a second accusation', () => {
  const target = { notes: [60, 65, 69, 77] };
  const raw = { ...event, type: 'verdict', verdict: 'wrong', heard: [53, 60, 65, 69],
    wrong: [53], missing: [], unchecked: [77] };
  const frames = [
    { ...hit(288, []), active: [65] },
    hit(416, [53, 60, 69, 77]),
    hit(448, []),
  ];
  frames[1].confidence[65] = .07;
  frames[2].confidence[65] = .05;
  const body = () => ({ peaks: [{ f: 174.6, a: 1 }, { f: 349.2, a: .3 }] });
  const listen = e => assist(e, target, frames, body, reviewChord);
  const result = listen(raw);
  assert.equal(result.verdict, 'wrong');
  assert.deepEqual(result.advice, { heard: [53, 60, 65, 69, 77], wrong: [53], missing: [] });
  assert.deepEqual(result.heard, raw.heard);
  assert.deepEqual(listen({ ...raw, wrong: [] }).advice.missing, [65]);
  assert.deepEqual(listen({ ...raw, heard: [53, 60, 69] }).advice.missing, [65]);
  frames[2].confidence[65] = 0;
  assert.deepEqual(listen(raw).advice.missing, [65]);
});

async function fakeListener(t) {
  let worker;
  const original = globalThis.Worker;
  globalThis.Worker = class {
    constructor() { worker = this; }
    postMessage(m) {
      if (m.type === 'start') this.id = m.id;
      if (m.type === 'block') this.lastBlock = m;
    }
    terminate() {}
    send(data) { this.onmessage({ data: { id: this.id, ...data } }); }
  };
  t.after(() => { globalThis.Worker = original; });
  const results = [];
  const model = combinedInput(() => {}, event => results.push(event));
  const src = new StepListener({ sampleRate: 48000 });
  src.expect(chord);
  model.attach(src);
  await model.enable(true);
  worker.send({ type: 'ready' });
  t.after(() => model.close());
  const play = (event, seq, frames) => {
    const through = event.strike * 1000 + 512;
    src.count = through * src.rate / 1000;
    model.check(event);
    worker.send({ type: 'listening', seq, frames, through });
    return results.at(-1);
  };
  return { worker, src, model, results, play };
}

async function stalledChord(t, sustained = false, afterDrain) {
  const state = await fakeListener(t);
  const { src, model, worker } = state;
  const old = worker.id;
  const strike = .8;
  const notes = [48, 64, 69];
  src.expect({ notes, hands: [[48], [64, 69]] });
  src.count = 1.28 * src.rate;
  src.ring.fill(.15, sustained ? 0 : strike * src.rate, src.count);
  for (let i = 0; i < 30; i++) model.block(new Float32Array(1024));
  const attempt = { ...event, strike };
  if (afterDrain) {
    // Recovery ends between the strike and its final acoustic look.
    src.count = 1.24 * src.rate;
    worker.send({ type: 'listening', seq: worker.lastBlock.seq, through: 640, frames: [] });
    src.count = 1.28 * src.rate;
    afterDrain(state);
  }
  model.check(attempt);
  const { seq, id } = worker.lastBlock;
  const reply = (keys = notes, session = id) => worker.send({
    type: 'listening', id: session, seq, through: 608,
    frames: [{ ...hit(320, keys), active: keys }],
  });
  return { ...state, old, id, attempt, reply };
}

test('a stalled model can verify one isolated overlap without reusing its frames', async t => {
  const { old, id, worker, reply, results, attempt, src } = await stalledChord(t);
  assert.notEqual(old, id);
  assert.equal(worker.lastBlock.block.length, src.rate * .64);
  reply(undefined, old);
  assert.equal(results.length, 0);
  reply();
  assert.equal(results[0].verdict, 'right');
  assert.equal(results[0].strike, attempt.strike);
  assert.notEqual(worker.id, id);
  reply();
  assert.equal(results.length, 1);
});

test('recovery keeps a missing note ungraded', async t => {
  const { reply, results, attempt } = await stalledChord(t);
  reply([48, 64]);
  assert.deepEqual(results, [attempt]);
});

test('a chord crossing the end of recovery gets one check on the original clock', async t => {
  const { worker, results, attempt, reply, model } = await stalledChord(t, false, () => {});
  assert.equal(worker.lastBlock.seq, 0);
  assert.equal(results.length, 0);
  reply();
  assert.equal(results[0].strike, attempt.strike);
  assert.equal(results[0].verdict, 'right');
  const session = worker.id;
  model.check(attempt);
  assert.equal(worker.id, session);
  assert.deepEqual(results.slice(1), [attempt]);
});

test('a chord crossing recovery cannot borrow an omitted key or a new target', async t => {
  const missing = await stalledChord(t, false, ({ model }) => model.block(new Float32Array(1024)));
  missing.reply([48, 64]);
  assert.deepEqual(missing.results, [missing.attempt]);
  const changed = await stalledChord(t, false, ({ src }) => src.expect(chord));
  assert.notEqual(changed.worker.lastBlock.seq, 0);
  assert.deepEqual(changed.results, [changed.attempt]);
  const held = await stalledChord(t, true, () => {});
  assert.notEqual(held.worker.lastBlock.seq, 0);
  assert.deepEqual(held.results, [held.attempt]);
});

test('an overdue chord cannot advance a new target', async t => {
  const next = await stalledChord(t);
  next.src.expect(chord);
  next.reply();
  assert.deepEqual(next.results, []);
});

test('a held chord cannot start a replay from a silent model state', async t => {
  const held = await stalledChord(t, true);
  assert.equal(held.id, held.old);
  assert.deepEqual(held.results, [held.attempt]);
});

test('a newer attempt cancels the pending chord recheck', async t => {
  const second = await stalledChord(t);
  const newer = { ...event, strike: 1.1 };
  second.model.check(newer);
  second.reply();
  assert.deepEqual(second.results, [second.attempt, newer]);
});

test('a late worker reply cannot turn a retry into a pass', async t => {
  let time = 0;
  t.mock.method(performance, 'now', () => time);
  const late = await stalledChord(t);
  time = 501;
  late.reply();
  assert.deepEqual(late.results, [late.attempt]);
});

test('a silent worker returns the original overlap once after half a second', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { results, reply, attempt } = await stalledChord(t);
  t.mock.timers.tick(499);
  assert.deepEqual(results, []);
  t.mock.timers.tick(1);
  reply();
  assert.deepEqual(results, [attempt]);
});

test('a worker stall cannot turn an isolated bass harmonic into an octave', () => {
  const notes = [55, 67];
  const frames = [{ ...hit(320, notes), active: notes }];
  const sound = levels => ({ peaks: levels.map((a, i) => ({ f: 196 * (i + 1), a })) });
  const octave = sound([.35, 1, .2, .45, .15]);
  const bass = sound([1, .9, .12, .4, .1]);
  const faded = sound([.35, 1, .2, .08, .15]);
  assert.equal(clearRetry(notes, frames, 160, () => octave), true);
  assert.equal(clearRetry(notes, frames, 160, () => bass), false);
  assert.equal(clearRetry(notes, frames, 160, at => at === 320 ? octave : faded), false);
  assert.equal(clearRetry(notes, [...frames, hit(352, [56])], 160, () => octave), false);
});

test('a slow first model batch leaves time for the other hand without waiting indefinitely', async t => {
  let clock = 0;
  t.mock.method(performance, 'now', () => clock);
  const { worker, src, model, results } = await fakeListener(t);
  src.count = 460 * 48;
  model.check(event);
  clock = 145;
  worker.send({ type: 'listening', seq: 1, frames: [hit(416, [48])], through: 480 });
  assert.equal(results.length, 0);
  clock = 340;
  worker.send({ type: 'listening', seq: 2, frames: [hit(608, [60, 64, 67])], through: 768 });
  assert.equal(results.length, 1);
  assert.equal(results[0].combined, true);

  const timeout = { ...event, strike: 1.25 };
  src.count = 1460 * 48;
  model.check(timeout);
  clock += 420;
  worker.send({ type: 'listening', seq: 3, frames: [], through: 1440 });
  assert.equal(results.length, 2);
  assert.equal(results[1], timeout);
});

test('a late bass-only model frame cannot erase a correct microphone readout', async t => {
  let clock = 0;
  t.mock.method(performance, 'now', () => clock);
  const { worker, src, model, results } = await fakeListener(t);
  const notes = [55, 62];
  src.expect({ notes, hands: [[55], [62]] });
  const raw = { type: 'verdict', strike: .25, verdict: 'wrong', heard: [55, 58, 62],
    wrong: [58], missing: [], unchecked: [] };
  src.count = 730 * 48;
  model.check(raw);
  clock = 200;
  worker.send({ type: 'listening', seq: 1, frames: [hit(384, [55])], through: 392 });
  assert.deepEqual(results, [raw]);
  worker.send({ type: 'listening', seq: 2, frames: [hit(416, [58, 62])], through: 768 });
  assert.deepEqual(results, [raw]);
  const next = { ...raw, strike: 1.25 };
  src.count = 1730 * 48;
  model.check(next);
  worker.send({ type: 'listening', seq: 3, frames: [hit(1384, [55]), hit(1416, [58, 62])], through: 1768 });
  assert.deepEqual(results[1].advice.heard, raw.heard);
});

test('a fading subset keeps the chord correction, but a new attack is never suppressed', async t => {
  const { play, results } = await fakeListener(t);
  const wrong = { ...event, type: 'verdict', verdict: 'wrong', wrong: [65], missing: [], unchecked: [] };
  const initial = play(wrong, 1, [hit(416, [...chord.notes, 65])]);
  assert.deepEqual(initial.advice.wrong, [65]);
  assert.equal(play({ ...event, strike: .85, heard: [48] }, 2, []).decay, true);
  assert.equal(play({ type: 'unclear', strike: .94 }, 3, []).decay, true);
  const held = { ...hit(1320, []), active: [...chord.notes, 65] };
  const fading = { ...hit(1420, [...chord.notes, 65]), confidence: { ...hit(1420, chord.notes).confidence, 65: .95 } };
  const release = { type: 'unclear', strike: 1.26 };
  // The phrase model discounts a held extra even when it re-triggers.
  assert.equal(assist(release, chord, [held, fading], () => ({}), reviewChord).combined, true);
  const count = results.length;
  play(release, 4, [held, fading]);
  assert.equal(results.length, count);
  const quieter = { ...hit(1800, fading.notes), confidence: { ...fading.confidence, 65: .55 } };
  play({ ...release, strike: 1.64 }, 5, [{ ...held, at: 1700 }, quieter]);
  assert.equal(results.length, count);
  const retry = play({ ...event, strike: 2.06 }, 6, [hit(2220, chord.notes)]);
  assert.equal(retry.verdict, 'right');
  assert.equal(retry.decay, undefined);
});

test('a fading extra cannot turn an octave overtone into a second mistake or replace the correction', async t => {
  const { src, play, results } = await fakeListener(t);
  const full = [...chord.notes, 65].sort((a, b) => a - b);
  const wrong = { type: 'verdict', strike: .25, verdict: 'wrong', heard: full, wrong: [65], missing: [], unchecked: [] };
  play(wrong, 1, [hit(416, full)]);
  assert.deepEqual(results[0].advice.heard, full);
  const held = at => ({ ...hit(at, []), active: full });
  const overtone = { ...wrong, strike: 1.1, heard: [89], wrong: [89] };
  src.ring.fill(.1);
  src.ring.fill(.03, 1100 * 48);
  play(overtone, 2, [held(1100), hit(1260, [65])]);
  assert.equal(results.length, 1);
  play({ ...event, strike: 1.36, heard: [48] }, 3, [held(1360), hit(1520, [48])]);
  assert.equal(results.length, 1);
  src.ring.fill(.2, 1550 * 48);
  play({ ...event, strike: 1.55 }, 4, [held(1550), hit(1710, chord.notes)]);
  assert.equal(results.length, 2);
  assert.equal(results[1].verdict, 'right');
});

test('a new pitch or a louder retry still gets feedback while the chord rings', async t => {
  const { src, play, results } = await fakeListener(t);
  const full = [...chord.notes, 65].sort((a, b) => a - b);
  const wrong = { type: 'verdict', strike: .25, verdict: 'wrong', heard: full, wrong: [65], missing: [], unchecked: [] };
  src.ring.fill(.01);
  play(wrong, 1, [hit(416, full)]);
  const held = at => ({ ...hit(at, []), active: full });
  src.ring.fill(.2, 800 * 48);
  play({ ...event, strike: .8 }, 2, [held(800), hit(960, [48])]);
  assert.equal(results.length, 2);
  play({ ...wrong, strike: 1.25 }, 3, [hit(1410, full)]);
  play({ ...wrong, strike: 1.65, heard: [89], wrong: [89] }, 4, [held(1650), hit(1810, [89])]);
  assert.equal(results.length, 4);
  assert.deepEqual(results[3].wrong, [89]);
});

test('a weak model-only repeat cannot turn a fading rejected chord into a pass', async t => {
  const { src, play, results } = await fakeListener(t);
  const full = [...chord.notes, 65].sort((a, b) => a - b);
  const wrong = { type: 'verdict', strike: .25, verdict: 'wrong', heard: full, wrong: [65], missing: [], unchecked: [] };
  play(wrong, 1, [hit(416, full)]);
  const held = at => ({ ...hit(at, []), active: full });
  const retry = at => [held(at), {
    ...hit(at + 160, chord.notes), active: full,
    confidence: Object.fromEntries(chord.notes.map(n => [n, .64])),
  }, held(at + 192)];
  const unclear = { type: 'unclear', strike: 1.1 };
  assert.equal(assist(unclear, chord, retry(1100), () => ({}), reviewChord).verdict, 'right');
  src.ring.fill(.1);
  src.ring.fill(.03, 1100 * 48);
  play(unclear, 2, retry(1100));
  assert.equal(results.length, 1);
  src.ring.fill(.2, 1550 * 48);
  play({ ...unclear, strike: 1.55 }, 3, retry(1550));
  assert.equal(results.length, 2);
  assert.equal(results[1].verdict, 'right');
});

test('a new upper note over a held bass can be displayed without grading the octave', () => {
  const keys = [55, 67];
  const target = { notes: keys, hands: [[55], [67]] };
  const unclear = { type: 'unclear', strike: .25 };
  const check = (before, sustain, confidence = .98) => assist(unclear, target, [
    { ...hit(320, []), active: before },
    { ...hit(410, [67]), confidence: { 67: confidence }, active: keys },
    ...sustain.map(at => ({ ...hit(at, []), active: keys })),
  ], () => ({}), reviewChord);
  assert.deepEqual(check([55], [442, 474]), { ...unclear, partial: [67] });
  assert.deepEqual(check(keys, [442, 474]), unclear);
  assert.deepEqual(check([55], [442]), unclear);
  assert.deepEqual(check([55], [442, 474], .6), unclear);
});

test('a loud shared harmonic needs independent evidence before disputing an acoustic bass hit', () => {
  for (const [low, levels] of [
    [48, [.25, 1, .25, .15, .14, 0, .06, 0, .03, .08]],
    [36, [.04, .16, .5, 1, .5, .15, .1, .03, .19, .15]],
  ]) {
    const attack = { ...hit(416, [low, low + 12]), confidence: { [low]: .99, [low + 12]: .91 } };
    const hz = 440 * 2 ** ((low - 69) / 12);
    const good = { type: 'verdict', strike: .25, verdict: 'right', heard: [low], unchecked: [], wrong: [] };
    const review = () => ({ complete: false, unexpected: [low + 12] });
    const read = (change, frames = [attack]) => assist(good, { notes: [low] }, frames,
      at => ({ peaks: levels.map((a, i) => ({ f: hz * (i + 1), a: change?.(at, i, a) ?? a })) }), review);
    assert.equal(read(), good);
    assert.equal(read((at, i) => (at > 420 && i === 5 ? .55 : undefined)).extra, true);
    assert.equal(read(null, [hit(416, [low, low + 12])]).extra, true);
    assert.equal(read(null, [hit(416, [low]), hit(448, [low + 12])]).extra, true);
    assert.equal(read(null, [attack, hit(448, [low + 5])]).extra, true);
    assert.equal(read(null, [{ ...attack, at: 460 }, hit(492, [low + 5])]).extra, true);
    assert.equal(read((at, i) => (i % 2 === 0 ? 0 : undefined)).extra, true);
  }
});

test('a sustained new octave can guide position only when its partials explain what the mic heard', () => {
  const event = { strike: .25, heard: [55, 60, 64] };
  const on = { ...hit(405, [36]), active: [36], confidence: { 36: .65 } };
  const high = { ...hit(437, [48]), active: [36, 48] };
  const hold = { ...hit(469, []), active: [36, 48] };
  assert.deepEqual(positionNotes(event, [on, high, hold]), [36, 48]);
  assert.equal(positionNotes(event, [on, high]), undefined);
  assert.equal(positionNotes({ ...event, heard: [55, 61] }, [on, high, hold]), undefined);
  assert.equal(positionNotes(event, [on, { ...high, confidence: { 48: .65 } }, hold]), undefined);
  assert.equal(positionNotes(event, [on, high, hold, hit(480, [62])]), undefined);
});

test('a measured harmonic signature can resolve a disputed bass without hiding independent upper energy', () => {
  const target = { notes: [48] };
  const event = { type: 'verdict', strike: .25, verdict: 'right', heard: [48], unchecked: [], wrong: [] };
  const attack = { ...hit(416, [48, 60]), confidence: { 48: .99, 60: .85 } };
  const levels = [1, .7, .6, .3, .12, .14, .04, .03, 0, .02];
  const signature = { 48: [levels, levels] };
  const test = (profile, extra = 0) => assist(event, target, [attack], at => ({
    peaks: levels.map((a, i) => ({ f: 130.8 * (i + 1), a: a + (i === 3 && at > 400 ? extra : 0) })),
  }), () => ({ complete: false, unexpected: [60] }), 0, Infinity, profile);
  assert.ok(test().extra);
  assert.ok(test({ 50: signature[48] }).extra);
  assert.equal(test(signature, .01), event);
  assert.ok(test(signature, .25).extra);
});
