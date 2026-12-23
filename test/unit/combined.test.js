import test from 'node:test';
import assert from 'node:assert/strict';
import { assist, combinedInput } from '../../js/listen/combined.js';
import { reviewChord } from '../../hearing-lab/review.js';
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

test('worker results follow the sample clock, drop obsolete targets and fall back on lag', async t => {
  let worker;
  const original = globalThis.Worker;
  globalThis.Worker = class {
    constructor() { worker = this; }
    postMessage(m) { if (m.type === 'start') this.id = m.id; }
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
  for (let i=0; i<30; i++) model.block(new Float32Array(1024));
  assert.equal(worker.terminated, true);
  model.check(event);
  assert.equal(results.at(-1), event);
  assert.deepEqual(states, ['loading', 'active', 'active', 'fallback']);
  model.close();
});
