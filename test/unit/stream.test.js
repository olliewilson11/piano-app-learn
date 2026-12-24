import test from 'node:test';
import assert from 'node:assert/strict';
import { StepListener } from '../../js/listen/stream.js';

const RATE = 48000;
const BLOCK = 1024;
const freq = (midi) => 440 * 2 ** ((midi - 69) / 12);

function noiseSource(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 - 0.5; };
}

/** Synthetic room: faint noise, optional hum, decaying piano-like notes and noise clicks. */
function room(seconds, { notes = [], clicks = [], hum = 0, noise = 0.001 } = {}) {
  const out = new Float32Array(Math.round(seconds * RATE));
  const rand = noiseSource(7);
  for (let i = 0; i < out.length; i++) out[i] = noise * rand() + hum * Math.sin(2 * Math.PI * 100 * i / RATE);
  for (const { midi, at, amp = 0.2, decay = 3 } of notes) {
    const start = Math.round(at * RATE);
    [1, 0.15, 0.1, 0.05].forEach((gain, h) => {
      const f = freq(midi) * (h + 1);
      for (let i = start; i < out.length; i++) {
        const t = (i - start) / RATE;
        out[i] += amp * gain * Math.min(1, t / 0.004) * Math.exp(-decay * t) * Math.sin(2 * Math.PI * f * t);
      }
    });
  }
  for (const { at, dur = 0.03, amp = 0.3 } of clicks) {
    const start = Math.round(at * RATE), end = start + Math.round(dur * RATE);
    for (let i = start; i < end && i < out.length; i++) out[i] += amp * 2 * rand();
  }
  return out;
}

/** Push the samples in blocks. `steps` plays the session's part: move to the next step on each 'right'. */
function listen(samples, steps) {
  const listener = new StepListener({ sampleRate: RATE });
  listener.calibrate(1.0);
  let index = 0;
  listener.expect(steps[0] ?? null);
  const strikes = [], verdicts = [], unclear = [], overlaps = [];
  for (let pos = 0; pos + BLOCK <= samples.length; pos += BLOCK) {
    for (const event of listener.push(samples.subarray(pos, pos + BLOCK))) {
      if (event.type === 'strike') strikes.push(event);
      if (event.type === 'unclear') unclear.push(event);
      if (event.type === 'overlap') overlaps.push(event);
      if (event.type === 'verdict') {
        verdicts.push(event);
        if (event.verdict === 'right') { index++; listener.expect(steps[index] ?? null); }
      }
    }
  }
  return { strikes, verdicts, unclear, overlaps };
}
const step = (notes, sounding = []) => ({ notes, sounding });
const chordAt = (midis, at) => midis.map((midi) => ({ midi, at }));

test('silence produces no events', () => {
  const { strikes, verdicts } = listen(room(3, { noise: 0 }), [step([60])]);

  assert.equal(strikes.length, 0);
  assert.equal(verdicts.length, 0);
});

test('a chord struck at 2.0 s is found within 30 ms and judged right within about a quarter of a second', () => {
  const { strikes, verdicts } = listen(room(3.5, { notes: chordAt([60, 64, 67], 2.0) }), [step([60, 64, 67])]);

  assert.equal(strikes.length, 1);
  assert.ok(Math.abs(strikes[0].t - 2.0) < 0.03, `strike at ${strikes[0].t}`);
  assert.equal(verdicts.length, 1);
  assert.equal(verdicts[0].verdict, 'right');
  assert.ok(verdicts[0].t < 2.26, `verdict at ${verdicts[0].t}`);
});

test('a rolled chord, its notes arriving over 150 ms, gets one verdict and it is right', () => {
  const notes = [{ midi: 60, at: 2.0 }, { midi: 64, at: 2.07 }, { midi: 67, at: 2.15 }];

  const { verdicts } = listen(room(3.5, { notes }), [step([60, 64, 67]), step([62])]);

  assert.deepEqual(verdicts.map((v) => v.verdict), ['right']);
});

test('the late note of a rolled chord does not also play the next step', () => {
  // G4 lands 130 ms after C4 and E4, and the next step is the same chord again.
  const notes = [...chordAt([60, 64], 2.0), { midi: 67, at: 2.13 }];

  const { strikes, verdicts } = listen(room(3.5, { notes }), [step([60, 64, 67]), step([60, 64, 67])]);

  assert.equal(strikes.length, 2);
  assert.deepEqual(verdicts.map((v) => v.verdict), ['right']);
});

test('a right hand that lands 180 ms after the left does not also play the next step', () => {
  const notes = [{ midi: 48, at: 2.0 }, ...chordAt([64, 67], 2.18)];

  const { strikes, verdicts } = listen(room(3.5, { notes }), [step([48, 64, 67]), step([64, 67])]);

  assert.equal(strikes.length, 2);
  assert.deepEqual(verdicts.map((v) => v.verdict), ['right']);
});

test('a note held from the previous step is not called wrong when the next note is struck', () => {
  const notes = [{ midi: 60, at: 2.0, decay: 0.5 }, { midi: 64, at: 2.6 }];

  const { verdicts } = listen(room(3.8, { notes }), [step([60]), step([64])]);

  assert.deepEqual(verdicts.map((v) => v.verdict), ['right', 'right']);
  assert.deepEqual(verdicts[1].wrong, []);
});

test('a note the score says is still held is not called wrong either', () => {
  const notes = [{ midi: 60, at: 2.0, decay: 0.5 }, { midi: 64, at: 2.6 }];

  const { verdicts } = listen(room(3.8, { notes }), [step([60]), step([64], [60])]);

  assert.deepEqual(verdicts.map((v) => v.verdict), ['right', 'right']);
  assert.deepEqual(verdicts[1].wrong, []);
});

test('the same note struck again after it has died away is a new strike', () => {
  const notes = [{ midi: 60, at: 2.0 }, { midi: 60, at: 2.8 }];

  const { verdicts } = listen(room(4, { notes }), [step([60]), step([60])]);

  assert.deepEqual(verdicts.map((v) => v.verdict), ['right', 'right']);
});

test('two notes played 200 ms apart are both judged', () => {
  const notes = [{ midi: 60, at: 2.0 }, { midi: 62, at: 2.2 }];

  const { verdicts } = listen(room(3.5, { notes }), [step([60]), step([62])]);

  assert.deepEqual(verdicts.map((v) => v.verdict), ['right', 'right']);
});

test('a chord that rings on with a faint swell is not taken for the next step', () => {
  // 130 ms after the strike three faint high overtones swell in: a second burst of new sound, but no new note.
  const swell = [96, 100, 103].map((midi) => ({ midi, at: 2.13, amp: 0.02 }));
  const notes = [...chordAt([60, 64, 67], 2.0), ...swell];

  const { strikes, verdicts } = listen(room(3.5, { notes }), [step([60, 64, 67]), step([60, 64, 67])]);

  assert.equal(strikes.length, 2);
  assert.deepEqual(verdicts.map((v) => v.verdict), ['right']);
});

test('a knock while a chord rings on does not play the same chord again', () => {
  const knock = { midi: 65, at: 2.6, amp: 0.6, decay: 15 };
  const notes = [...chordAt([60, 64, 67], 2.0).map((n) => ({ ...n, decay: 0.5 })), knock];

  const { strikes, verdicts } = listen(room(3.8, { notes }), [step([60, 64, 67]), step([60, 64, 67])]);

  assert.equal(strikes.length, 2);
  assert.deepEqual(verdicts.map((v) => v.verdict), ['right']);
});

test('a wrong note is reported with the note that was heard, within about a third of a second', () => {
  const { verdicts } = listen(room(3.5, { notes: chordAt([62], 2.0) }), [step([60])]);

  assert.equal(verdicts.length, 1);
  assert.equal(verdicts[0].verdict, 'wrong');
  assert.deepEqual(verdicts[0].missing, [60]);
  assert.deepEqual(verdicts[0].wrong, [62]);
  assert.ok(verdicts[0].t < 2.40, `verdict at ${verdicts[0].t}`);
});

test('a click of noise gets no verdict', () => {
  const { verdicts } = listen(room(3.5, { clicks: [{ at: 2.0 }] }), [step([60])]);

  assert.equal(verdicts.length, 0);
});

test('steady hum gets no strike and no verdict', () => {
  const { strikes, verdicts } = listen(room(3.5, { hum: 0.05 }), [step([60])]);

  assert.equal(strikes.length, 0);
  assert.equal(verdicts.length, 0);
});

test('nothing is judged while no step is expected', () => {
  const { verdicts } = listen(room(3.5, { notes: chordAt([60, 64, 67], 2.0) }), []);

  assert.equal(verdicts.length, 0);
});

test('a strike heard just before the listener is told to idle is not judged when listening starts again', () => {
  const samples = room(4, { notes: chordAt([60, 64, 67], 2.0) });
  const listener = new StepListener({ sampleRate: RATE });
  listener.calibrate(1.0);
  listener.expect(step([60, 64, 67]));
  const verdicts = [];
  for (let pos = 0; pos + BLOCK <= samples.length; pos += BLOCK) {
    const t = pos / RATE;
    if (t >= 2.05 && t < 2.05 + BLOCK / RATE) listener.expect(null);                  // the microphone is about to close
    if (t >= 2.10 && t < 2.10 + BLOCK / RATE) listener.expect(step([60, 64, 67]));    // and listening starts again
    for (const event of listener.push(samples.subarray(pos, pos + BLOCK))) if (event.type === 'verdict') verdicts.push(event);
  }

  assert.equal(verdicts.length, 0);
});

test('a hidden note is reported as unchecked in the verdict', () => {
  const { verdicts } = listen(room(3.5, { notes: chordAt([48, 64], 2.0) }), [step([48, 60, 64])]);

  assert.equal(verdicts[0].verdict, 'right');
  assert.deepEqual(verdicts[0].unchecked, [60]);
});

test('timed listening judges the target at the strike even when the marker has moved',()=>{
  const listener=new StepListener({sampleRate:RATE});
  const samples=room(2,{notes:chordAt([64],1.2)});
  listener.calibrate(1);
  listener.targetAt=t=>t<1.3?step([64]):step([72]);
  const heard=[];
  for(let i=0;i<samples.length;i+=BLOCK){
    heard.push(...listener.push(samples.subarray(i,i+BLOCK)).filter(e=>e.type==='verdict'));
  }
  assert.equal(heard[0].verdict,'right');
  assert.ok(heard[0].t>1.3);
});

test('a right-hand melody can be checked above silent accompaniment, including repeated E4s', () => {
  const melody = [64, 64, 64, 64, 64, 64, 64, 67, 60, 62];
  const notes = melody.map((midi, i) => ({ midi, at: 1.6 + i * 0.62, decay: 5 }));
  const steps = melody.map((midi, i) => step([midi], i === 9 ? [48] : [36]));
  const { verdicts } = listen(room(8, { notes }), steps);
  assert.deepEqual(verdicts.map(v => [v.verdict, v.unchecked]), melody.map(() => ['right', []]));
});

test('a sharp release of G4 does not count as a strike before C4', () => {
  const samples = room(3.5, { notes: [{ midi: 67, at: 2, decay: 1 }], noise: 0 });
  samples.fill(0, Math.round(2.49 * RATE));
  const next = room(3.5, { notes: [{ midi: 60, at: 2.62 }], noise: 0 });
  const { strikes, verdicts } = listen(samples.map((s, i) => s + next[i]), [step([67]), step([60])]);
  assert.ok(!strikes.some(s => s.t > 2.45 && s.t < 2.53));
  assert.deepEqual(verdicts.map(v => v.verdict), ['right', 'right']);
});

test('a quick retry after an incorrect key remains a separate attack', () => {
  const notes = [{ midi: 62, at: 1.6 }, { midi: 60, at: 1.88 }];
  const { verdicts } = listen(room(2.7, { notes }), [step([60])]);
  assert.deepEqual(verdicts.map((v) => [v.verdict, v.heard]), [['wrong', [62]], ['right', [60]]]);
});

test('heard notes include a late chord member and exclude an old ringing note', () => {
  const notes = [{ midi: 50, at: 1.6, decay: 0.6 }, { midi: 64, at: 2.2 }, { midi: 67, at: 2.37 }];
  const { verdicts } = listen(room(3.1, { notes }), [step([50]), step([64, 67])]);
  assert.deepEqual(verdicts.map((v) => v.heard), [[50], [64, 67]]);
});

test('a pitchless release preserves the last note, a later knock says unclear without scoring a mistake', () => {
  const notes = [{ midi: 64, at: 1.5, decay: 5 }];
  const clicks = [{ at: 1.84 }, { at: 2.7 }];
  const { verdicts, unclear } = listen(room(3.4, { notes, clicks }), [step([64]), step([65])]);
  assert.deepEqual(verdicts.map(v => v.heard), [[64]]);
  assert.equal(unclear.length, 1);
  assert.ok(Math.abs(unclear[0].strike - 2.7) < 0.04);
});

const both = (bass, upper) => ({ notes: [bass, ...upper], hands: [[bass], upper] });

test('a late treble or bass completes one chord and cannot play the next beat too', () => {
  for (const [first, last, gap] of [[[48], [64, 67], 0.235], [[64, 67], [48], 0.285]]) {
    const notes = [...chordAt(first, 1.5), ...chordAt(last, 1.5 + gap)];
    const { verdicts } = listen(room(2.6, { notes }), [both(48, [64, 67]), step(last)]);
    assert.deepEqual(verdicts.map(v => [v.verdict, v.heard]), [['right', [48, 64, 67]]]);
    assert.ok(verdicts[0].t >= 1.5 + gap);
  }
});

test('the harmonics of a right-hand triad alone cannot supply its missing bass', () => {
  for (const bass of [41, 43, 48]) {
    const upper = [bass + 12, bass + 16, bass + 19];
    const { verdicts } = listen(room(2.6, { notes: chordAt(upper, 1.5) }), [both(bass, upper)]);
    assert.deepEqual(verdicts.map(v => v.missing), [[bass]]);
    assert.equal(verdicts[0].verdict, 'wrong');
  }
});

test('a wrong third in a rolled C major chord still counts as a mistake', () => {
  const notes = [...chordAt([48], 1.5), ...chordAt([60, 63, 67], 1.74)];
  const { verdicts } = listen(room(2.6, { notes }), [both(48, [60, 64, 67])]);
  assert.deepEqual(verdicts.map(v => [v.verdict, v.missing, v.wrong]), [['wrong', [64], [63]]]);
});

test('an octave masked by the bass alone prompts a retry without awarding or deducting credit', () => {
  const { verdicts, overlaps } = listen(room(2.6, { notes: chordAt([48], 1.5) }), [both(48, [60])]);
  assert.equal(verdicts.length, 0);
  assert.deepEqual(overlaps.map(v => v.heard), [[48]]);
});

test('a bass sustained from the previous beat cannot play itself again', () => {
  const notes = [{ midi: 48, at: 1.4, decay: 0.6 }, ...chordAt([64, 67], 2.1)];
  const { verdicts } = listen(room(3, { notes }), [step([48]), both(48, [64, 67])]);
  assert.deepEqual(verdicts.map(v => [v.verdict, v.missing]), [['right', []], ['wrong', [48]]]);
});

test('a timed chord cannot borrow the next beat to fill a missing note', () => {
  const listener = new StepListener({ sampleRate: RATE });
  const a = step([48, 64]), b = step([64], [48]);
  listener.targetAt = t => t < 1.66 ? a : b;
  const samples = room(2.6, { notes: [...chordAt([48], 1.5), ...chordAt([64], 1.75)] });
  listener.calibrate(1);
  const verdicts = [];
  for (let i = 0; i < samples.length; i += BLOCK) {
    verdicts.push(...listener.push(samples.subarray(i, i + BLOCK)).filter(e => e.type === 'verdict'));
  }
  assert.deepEqual(verdicts.map(v => [v.verdict, v.missing]), [['wrong', [64]], ['right', []]]);
});

test('a fresh upper octave over a fading bass can be verified without guessing from the bass', () => {
  const notes = [...chordAt([48], 1.5), ...chordAt([60], 1.74)];
  const { verdicts } = listen(room(2.6, { notes }), [both(48, [60])]);
  assert.deepEqual(verdicts.map(v => [v.verdict, v.heard, v.unchecked]), [['right', [48, 60], []]]);
});

test('a later retry is scored separately from the incomplete chord', () => {
  const notes = [...chordAt([48], 1.5), ...chordAt([48, 64], 1.88)];
  const { verdicts } = listen(room(2.8, { notes }), [both(48, [64]), step([64])]);
  assert.deepEqual(verdicts.map(v => [v.verdict, v.missing]), [['wrong', [64]], ['right', []]]);
  assert.equal(verdicts[0].nextStrike, verdicts[1].strike);
  assert.equal(verdicts[1].nextStrike, undefined);
});

test('a bass below the microphone range stays grey without asking for an impossible retry', () => {
  const { verdicts } = listen(room(2.6, { notes: chordAt([64], 1.5) }), [both(33, [64])]);
  assert.deepEqual(verdicts.map(v => [v.verdict, v.unchecked]), [['right', [33]]]);
});

test('a late hand releasing its key does not erase the chord readout', () => {
  const notes = [{ midi: 48, at: 1.5, decay: 6 }, { midi: 64, at: 1.74, decay: 6 }];
  const clicks = [{ at: 2.18 }, { at: 2.7 }];
  const { verdicts, unclear } = listen(room(3.2, { notes, clicks }), [both(48, [64]), step([67])]);
  assert.deepEqual(verdicts.map(v => v.heard), [[48, 64]]);
  assert.equal(unclear.length, 1);
  assert.ok(Math.abs(unclear[0].strike - 2.7) < 0.04);
});

test('a fast melody after a chord with a masked octave still plays its own step', () => {
  const notes = [...chordAt([48, 60, 64], 1.5), ...chordAt([65], 1.75)];
  const { verdicts } = listen(room(2.6, { notes }), [both(48, [60, 64]), step([65], [48, 60, 64])]);
  assert.deepEqual(verdicts.map(v => v.verdict), ['right', 'right']);
  assert.deepEqual(verdicts[1].heard, [65]);
});

test('a short release click cannot cancel a second hand that already landed', () => {
  const notes = [...chordAt([65], 1.5), ...chordAt([52], 1.74)];
  const clicks = [{ at: 1.88, dur: 0.009, amp: 0.08 }];
  const { verdicts } = listen(room(2.8, { notes, clicks }), [both(52, [65]), step([67])]);
  assert.deepEqual(verdicts.map(v => [v.verdict, v.heard]), [['right', [52, 65]]]);
});

test('a brief gap can hide the leading hand but cannot supply a missing key', () => {
  function play(high, low) {
    const notes = [{ midi: high, at: 1.5 }];
    if (low) notes.push({ midi: low, at: 1.74 });
    const samples = room(2.2, { notes });
    // Lose half a cycle during the first look. The octave survives
    // this discontinuity even when the fundamental is split.
    const gap = Math.round(1.62 * RATE);
    samples.copyWithin(gap, gap + Math.round(.5 * RATE / freq(65)));
    return listen(samples, [both(52, [65])]).verdicts.map(v => [v.verdict, v.heard]);
  }
  assert.deepEqual(play(65, 52), [['right', [52, 65]]]);
  for (const [high, low] of [[65, 53], [65, null], [77, 52]]) {
    const verdicts = play(high, low);
    assert.ok(verdicts.length && verdicts.every(([verdict]) => verdict === 'wrong'));
  }
});

test('exact microphone copies cannot count as fresh strikes, even between block boundaries', () => {
  for (const rate of [44100, 48000]) {
    for (const length of [128, 256, 512, 1024]) {
      const listener = new StepListener({ sampleRate: rate });
      const random = noiseSource(17);
      const samples = Float32Array.from({ length: 11264 }, () => random() * .01);
      const cut = 5181;
      samples.copyWithin(cut, cut - length, cut);
      for (let i = 0; i < samples.length; i += BLOCK) listener.push(samples.subarray(i, i + BLOCK));
      assert.equal(listener.isReplay(cut / rate), true);
      assert.equal(listener.isReplay((cut + length) / rate), true);
      assert.equal(listener.isReplay((cut - 1200) / rate), false);
      assert.equal(listener.isReplay((cut + length + 1200) / rate), false);
      // Even slightly different values could be a real new attack.
      for (let j = cut; j < cut + length; j += 64) listener.ring[j] += .000001;
      assert.equal(listener.isReplay(cut / rate), false);
    }
  }
});

test('digital silence and flat steps alone never prove a copied attack', () => {
  const listener = new StepListener({ sampleRate: RATE });
  const samples = new Float32Array(8192);
  samples.fill(.01, 3840, 4096);
  samples.fill(.01, 4864, 5120);
  listener.push(samples);
  assert.equal(listener.isReplay(4096 / RATE), false);
});

test('a copied packet between transients adds no strike and the next transient still counts', () => {
  for (const rate of [44100, 48000]) {
    const random = noiseSource(17);
    const input = Float32Array.from({ length: Math.round(rate * 1.4) }, (_, i) => {
      const floor = random() * .000001;
      return i < .32 * rate ? floor : floor * 3 + (i % 470 / 470 - .5) * .02;
    });
    const cut = Math.round(rate * .768);
    input.copyWithin(cut, cut - 1024, cut);
    for (let i = rate; i < rate + 512; i++) input[i] += random() * .02;
    const listener = new StepListener({ sampleRate: rate });
    const strikes = [];
    for (let i = 0; i < input.length; i += BLOCK) {
      const events = listener.push(input.subarray(i, i + BLOCK));
      for (const event of events) if (event.type === 'strike') strikes.push(event.t);
    }
    assert.equal(strikes.length, 2);
    assert.ok(Math.abs(strikes[0] - .32) < .02);
    assert.ok(Math.abs(strikes[1] - 1) < .02);
  }
});
