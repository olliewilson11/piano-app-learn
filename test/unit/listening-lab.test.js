import test from 'node:test';
import assert from 'node:assert/strict';
import { createListener, resampler, FRAME, FRAME_MS } from '../../hearing-lab/model.js';
import { ChordListener, pitchPeaks, reviewChord } from '../../hearing-lab/review.js';
import { verify } from '../../hearing-lab/assets.js';
import { assist } from '../../js/listen/combined.js';

test('mic resampling stays on the 32 ms clock across uneven input blocks', () => {
  for (const rate of [44100, 48000]) {
    const pcm = Float32Array.from({ length: rate }, (_, i) => Math.sin(i * 2 * Math.PI * 440 / rate));
    const push = resampler(rate);
    const frames = [];
    for (let i = 0; i < pcm.length; i += 1024) frames.push(...push(pcm.subarray(i, i + 1024)));
    assert.equal(frames.length, Math.floor(1000 / FRAME_MS));
    assert.ok(frames.every(frame => frame.length === FRAME));
    assert.deepEqual(frames, resampler(rate)(pcm));
    assert.ok(Math.abs(frames[0][100] + 1) < 0.01);
  }
});

test('resampling suppresses out-of-band aliases that could look like piano keys', () => {
  const pcm = Float32Array.from({ length: 4800 }, (_, i) => Math.sin(i * 2 * Math.PI * 13000 / 48000));
  const [, frame] = resampler(48000)(pcm);
  assert.ok(frame.every(value => Math.abs(value) < 0.01));
});

test('repeated onsets count once, re-attacks count again, and trials reset the model', async () => {
  class Tensor {
    constructor(type, data) { this.data = data; }
    dispose() {}
  }
  const resets = [];
  const states = [3n, 3n, 2n, 4n, 4n];
  const session = {
    inputMetadata: [{ name: 'previous_output', type: 'int64', shape: [1, 1, 88] }],
    async run({ reset }) {
      resets.push(reset.data[0]);
      const keys = new BigInt64Array(88);
      keys[39] = states.shift();
      const weights = new Float32Array(440);
      weights.set([1, 0, 1, 5, 3], 39 * 5);
      return {
        scores: new Tensor('float32', weights), signal_active: new Tensor('bool', [1]),
        previous_output_out: new Tensor('int64', keys),
      };
    },
  };
  const ort = { Tensor, env: { wasm: {} }, InferenceSession: { create: async () => session } };
  const listener = await createListener(ort);
  const read = async () => {
    const { attacks, confidence } = await listener.run(new Float32Array(FRAME));
    assert.deepEqual(confidence, { 60: .8 });
    return attacks;
  };
  assert.deepEqual([await read(), await read(), await read(), await read()], [[60], [], [], [60]]);
  listener.reset();
  assert.deepEqual(await read(), [60]);
  assert.deepEqual(resets, [1, 0, 0, 0, 1]);
  assert.equal(ort.env.wasm.numThreads, 1);
});

test('lab rejects substituted and incomplete assets before loading code', async () => {
  const asset = { name: 'fixture', bytes: 3, hash: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' };
  const bytes = new TextEncoder().encode('abc');
  assert.equal(await verify(asset, bytes), bytes);
  await assert.rejects(verify(asset, new Uint8Array(3)), /File check failed/);
  await assert.rejects(verify(asset, bytes.slice(1)), /File check failed/);
});

const chord = [48, 60, 64, 67];
const hands = [[48], [60, 64, 67]];
const hit = (at, notes, confidence = {}) => ({
  at, notes, confidence: { ...Object.fromEntries(notes.map(key => [key, .99])), ...confidence },
});
const overlap = { at: 250, type: 'overlap', heard: [48, 64] };

test('the lab can verify an overlapping chord, including hands arriving 288 ms apart', () => {
  for (const gap of [-288, 0, 288]) {
    const frames = [hit(410 + Math.max(0, -gap), [48]), hit(410 + Math.max(0, gap), [60, 64, 67])];
    frames.sort((a, b) => a.at - b.at);
    assert.equal(reviewChord(chord, overlap, frames, null, hands).complete, true);
  }
});

test('a held bass cannot borrow the next attempt, even inside the model window', () => {
  const keys = [55, 59, 62], hands = [[55], [59, 62]];
  const start = { at: 393, type: 'verdict', verdict: 'wrong', heard: [55], missing: [59, 62] };
  const frames = [hit(544, [55]), hit(864, [59, 62])];
  const check = reading => reviewChord(keys, reading, frames, null, hands);
  assert.equal(check(start).complete, true); // no independently detected second strike
  assert.deepEqual(check({ ...start, nextStrike: .723 }).unresolved, [59, 62]);
  const retry = { ...overlap, at: 723, heard: [59, 62] };
  assert.equal(check(retry).complete, false);
  frames.push(hit(896, [55]));
  assert.equal(check(retry).complete, true);
});

test('a weak late pitch, a previous attempt or a later retry cannot fill a missing key', () => {
  // An A minor chord over C gives E4 an independent A4 anchor.
  const chord = [48, 60, 64, 69];
  const hands = [[48], [60, 64, 69]];
  const reading = { at: 250, heard: [48, 60, 69], unchecked: [64] };
  const group = hit(410, reading.heard);
  for (const frame of [hit(270, [64]), hit(442, [64], { 64: .57 }), hit(780, [64])]) {
    const frames = [frame, group].sort((a, b) => a.at - b.at);
    const result = reviewChord(chord, reading, frames, null, hands);
    assert.equal(result.complete, false);
    assert.deepEqual(result.unresolved, [64]);
  }
  const simultaneous = hit(410, chord, { 64: .57 });
  assert.equal(reviewChord(chord, reading, [simultaneous], null, hands).complete, true);
  assert.equal(reviewChord(chord, { ...reading, missing: [64] }, [simultaneous], null, hands).complete, false);
});

test('a strong independent extra pitch reported by either listener vetoes the chord', () => {
  for (const [reading, notes] of [[overlap, [...chord, 66]], [{ ...overlap, wrong: [66] }, chord]]) {
    const result = reviewChord(chord, reading, [hit(410, notes)], null, hands);
    assert.equal(result.complete, false);
    assert.deepEqual(result.unexpected, [66]);
  }
  // C5 is also a partial of the bass. Seeing it alone is inconclusive.
  assert.equal(reviewChord(chord, overlap, [hit(410, [...chord, 72])], null, hands).complete, true);
});

test('weak evidence of an upper octave needs independent harmonics and a right-hand anchor', () => {
  const reading = { at: 250, heard: [48, 64, 67], unchecked: [60] };
  let inspected = 0;
  const peaks = () => { inspected++; return { spec: {}, peaks: [] }; };
  const result = reviewChord(chord, reading, [hit(410, reading.heard, { 60: .08 })], peaks, hands);
  assert.equal(result.complete, false);
  assert.equal(inspected, 1);
  assert.equal(reviewChord(chord, reading, [hit(410, [48], { 60: .08 })], peaks, hands).complete, false);
  assert.equal(inspected, 1);
});

test('a distinct upper partial can corroborate a quiet octave when the lower partials are shared', () => {
  const reading = { at: 250, heard: [48, 64, 67], unchecked: [60] };
  const frames = [hit(410, reading.heard, { 60: .08 })];
  const rate = 44100;
  for (const partials of [[1, 2, 4], [1, 2, 4, 7]]) {
    const waves = Float32Array.from({ length: Math.round(.14 * rate) }, (_, i) =>
      partials.reduce((s, h) => s + Math.sin(2 * Math.PI * h * 261.626 * i / rate) / h, 0));
    const result = reviewChord(chord, reading, frames, () => pitchPeaks(waves, rate), hands);
    assert.equal(result.complete, partials.includes(7));
  }
});

test('a simultaneous, single-frame upper octave needs more than the bass overtone', () => {
  const keys = [48, 52, 55, 60];
  const reading = { at: 250, heard: keys };
  const peaks = [{ f: 131, a: 1 }, { f: 262, a: .8 }];
  const listen = frames => reviewChord(keys, reading, frames, () => ({ peaks }));
  const attack = hit(416, keys, { 60: .72 });
  assert.deepEqual(listen([attack]).unresolved, [60]);
  assert.deepEqual(listen([hit(416, keys.slice(0, 3))]).unresolved, [60]);
  assert.equal(listen([attack, hit(448, [], { 60: .12 })]).complete, true);
  assert.equal(listen([hit(416, keys)]).complete, true);
  assert.equal(listen([hit(416, keys.slice(0, 3)), hit(448, [60], { 60: .72 })]).complete, true);
  peaks.push({ f: 523.25, a: .4 });
  assert.equal(listen([attack]).complete, true);
});

test('a weak bass estimate cannot borrow all its evidence from the upper notes', () => {
  const keys = [48, 60, 63, 67];
  const reading = { at: 250, heard: keys };
  const peaks = [{ f: 262, a: 1 }, { f: 392, a: .3 }, { f: 523, a: .46 }];
  const listen = () => reviewChord(keys, reading, [hit(416, keys, { 48: .74 })], () => ({ peaks }));
  assert.deepEqual(listen().unresolved, [48]);
  peaks.push({ f: 131, a: .08 });
  assert.equal(listen().complete, true);
  peaks.pop();
  peaks[1].a = .7;
  assert.equal(listen().complete, true);
});

test('a triad cannot verify its missing bass using shared harmonics alone', () => {
  const notes = [48, 60, 64, 67];
  const event = { type: 'verdict', verdict: 'right', strike: .25, heard: notes, unchecked: [] };
  const body = [{ f: 262, a: .28 }, { f: 392, a: 1 }, { f: 523, a: .97 }, { f: 659, a: .56 }];
  const onset = hit(416, [60, 64, 67], { 48: .065 });
  const tail = hit(448, [], { 48: .024 });
  const play = (frame, peaks = body, later = peaks) => assist(event, { notes, hands }, [frame, tail],
    t => ({ peaks: t < 500 ? peaks : later }), reviewChord);
  const result = play(onset);
  assert.equal(result.type, 'overlap');
  assert.equal(result.verdict, undefined);
  assert.deepEqual(result.heard, [60, 64, 67]);
  // Preserve a real bass onset, its fundamental or its own odd partial.
  assert.equal(play(hit(416, notes, { 48: .74 })).verdict, 'right');
  assert.equal(play(onset, [...body, { f: 131, a: .08 }]).verdict, 'right');
  assert.equal(play(onset, [...body, { f: 916, a: .08 }]).verdict, 'right');
  assert.equal(play(onset, body, []).verdict, 'right');
  assert.equal(play(onset, body, [...body, { f: 131, a: .08 }]).verdict, 'right');
});

test('a ringing upper triad cannot recover an omitted bass during decay', () => {
  const keys = [41, 53, 57, 60];
  const upper = keys.slice(1);
  const reading = { at: 250, recovered: true, heard: [] };
  const frames = [
    hit(224, upper), { ...hit(416, upper), active: upper },
    { ...hit(544, [], { 41: .14 }), active: upper },
    { ...hit(576, [], { 41: .03 }), active: upper },
  ];
  const body = [{ f: 175, a: .8 }, { f: 262, a: .26 }, { f: 349, a: 1 }, { f: 439, a: .44 }];
  const onset = [...body, { f: 87.3, a: .08 }];
  const listen = tail => reviewChord(keys, reading, frames,
    t => ({ peaks: t < 300 ? [] : t < 500 ? onset : tail }));
  assert.deepEqual(listen(body).unresolved, [41]);
  assert.equal(listen(onset).complete, true);
  frames[1] = { ...hit(416, keys), active: keys };
  assert.equal(listen(body).complete, true);
});

test('a middle octave can have its own attack even when all its partials are shared', () => {
  const keys = [48, 60, 72];
  const notes = { at: 250, heard: keys };
  const sound = () => ({ peaks: [{ f: 131, a: 1 }, { f: 262, a: .5 }, { f: 523, a: .8 }] });
  const first = hit(416, [72]);
  const second = hit(448, [48], { 60: .14 });
  const listen = tail => reviewChord(keys, notes, [first, second, tail], sound);
  assert.equal(listen(hit(480, [], { 60: .12 })).complete, true);
  assert.deepEqual(listen(hit(480, [])).unresolved, [60]);
  assert.deepEqual(listen(hit(544, [], { 60: .12 })).unresolved, [60]);
  const together = hit(416, keys, { 60: .85 });
  const ringing = at => ({ ...hit(at, []), active: keys });
  assert.deepEqual(reviewChord(keys, notes, [together, ringing(448)], sound).unresolved, [60]);
  assert.equal(reviewChord(keys, notes, [together, ringing(448), ringing(480)], sound).complete, true);
});

test('a phrase needs corroboration for an octave that has a single weak frame and no sustain', () => {
  const prior = { ...hit(288, []), active: [55] };
  const peak = hit(416, [48], { 60: .25 });
  const inspect = tail => reviewChord([48, 60], overlap, [prior, peak, tail], () => ({ peaks: [] }));
  assert.deepEqual(inspect(hit(448, [])).unresolved, [60]);
  assert.equal(inspect(hit(448, [], { 60: .15 })).complete, true);
  assert.equal(inspect({ ...hit(448, []), active: [60] }).complete, true);
});

test('repeated traces of the bass overtone do not verify a second key without stronger evidence', () => {
  const prior = { ...hit(288, []), active: [55] };
  const attack = hit(416, [48], { 60: .03 });
  const peaks = [{ f: 131, a: 1 }, { f: 262, a: .14 }, { f: 523, a: .24 }];
  const inspect = tail => reviewChord([48, 60], overlap, [prior, attack, tail],
    t => ({ peaks: t < 300 ? [] : peaks }));
  const faint = hit(448, [], { 60: .02 });
  assert.deepEqual(inspect(faint).unresolved, [60]);
  assert.equal(inspect(hit(448, [], { 60: .06 })).complete, true);
  assert.equal(inspect({ ...faint, active: [60] }).complete, true);
  peaks.push({ f: 785, a: .11 });
  assert.equal(inspect(faint).complete, true);
  peaks.splice(1, 3, { f: 262, a: .6 });
  assert.equal(inspect(faint).complete, true);
  peaks.splice(1, 1, { f: 785, a: .42 });
  assert.equal(inspect(faint).complete, true);
});

test('a bare octave cannot advance on a bass-only onset even with strong overtone scores', () => {
  const prior = { ...hit(288, []), active: [55, 62] };
  const peaks = [{ f: 196, a: 1 }, { f: 392, a: .9 }, { f: 784, a: .6 }];
  const notes = [55, 67];
  const onset = { ...hit(416, [55], { 67: .34 }), active: [55] };
  const tail = { ...hit(448, [], { 67: .21 }), active: [55] };
  for (const start of [[], [prior]]) {
    const result = reviewChord(notes, { at: 250, heard: notes }, [...start, onset, tail],
      t => ({ peaks: t < 300 ? [] : peaks }), [[55], [67]]);
    assert.deepEqual(result.unresolved, [67]);
  }
});

test('a loud second harmonic can sustain a phantom octave in a phrase', () => {
  const notes = [55, 67];
  const reading = { at: 250, type: 'overlap', heard: [55] };
  const frames = [
    { ...hit(256, []), active: [62] },
    { ...hit(416, notes, { 67: .71 }), active: notes },
    ...[448, 480, 512].map(at => ({ ...hit(at, []), active: notes })),
  ];
  const check = (fourth, eighth, ninth = .08) => reviewChord(notes, reading, frames, t => ({
    peaks: [.64, 1, .27, fourth, .26, .16, .51, t >= 512 ? eighth : 0, ninth]
      .map((a, i) => ({ f: 196 * (i + 1), a })).filter(p => p.a),
  }), [[55], [67]]);
  assert.deepEqual(check(.23, 0).unresolved, [67]);
  assert.equal(check(.23, .09).complete, true);
  assert.equal(check(.45, 0).complete, true);
  assert.equal(check(.23, 0, 0).complete, true);
  frames[1].confidence[67] = .97;
  assert.equal(check(.23, 0).complete, true);
});

test('an isolated octave can have a distinct upper peak below the hard attack threshold', () => {
  const reading = { at: 250, type: 'overlap', heard: [55] };
  const bass = { ...hit(416, [55], { 67: .08 }), active: [55] };
  const tail = { ...hit(448, [], { 67: .45 }), active: [55] };
  const levels = [.2, 1, .18, .54, .12];
  const check = (later, event = reading, frames = [bass, tail]) =>
    reviewChord([55, 67], event, frames, at => ({
      peaks: (at === 416 ? levels : later).map((a, i) => ({ f: 196 * (i + 1), a })),
    }), [[55], [67]]).complete;
  assert.equal(check(levels), true);
  assert.equal(check([1, .4, .3, .2, .1]), false);
  assert.equal(check([.2, 1, 0, .54, .12]), false); // no third harmonic of the bass
  assert.equal(check([]), false);
  assert.equal(check(levels, { ...reading, missing: [67] }), false);
  assert.equal(check(levels, { ...reading, verdict: 'wrong' }), false);
  assert.equal(check(levels, reading, [bass, { ...tail, active: [] }]), false);
  assert.equal(check(levels, reading, [bass, { ...tail, at: 480 }]), false);
  assert.equal(check(levels, reading, [{ ...bass, confidence: { 55: .99 } }, tail]), false);
  const early = { ...bass, confidence: { 55: .99, 67: .41 } };
  const follow = score => ({ ...tail, confidence: { 67: score } });
  assert.equal(check(levels, reading, [early, follow(.22)]), true);
  assert.equal(check(levels, reading, [early, follow(.01)]), false);
  assert.equal(check(levels, reading, [early]), false);
});

test('after a short rest, a soft upper octave needs a quiet gap in both listeners', () => {
  const reading = { at: 650, type: 'overlap', heard: [55] };
  const bass = { ...hit(800, [55], { 67: .39 }), active: [55] };
  const next = { ...hit(832, [], { 67: .46 }), active: [55] };
  const sound = { peaks: [.08, 1, .2, .54, .1].map((a, i) => ({ f: 196 * (i + 1), a })) };
  const quiet = { peaks: [] };
  const check = ({ gap = quiet, last = 512, tail = sound, frames = [bass, next], event = reading } = {}) =>
    reviewChord([55, 67], event, [{ ...hit(last, []), active: [55, 62] }, ...frames],
      at => at < 800 ? gap : at === 800 ? sound : tail, [[55], [67]]);
  assert.equal(check().phrase, true);
  assert.equal(check().complete, true);
  assert.equal(check({ last: 704 }).complete, false);
  assert.equal(check({ gap: sound }).complete, false);
  assert.equal(check({ gap: {} }).complete, false);
  assert.equal(check({ tail: quiet }).complete, false);
  assert.equal(check({ frames: [bass] }).complete, false);
  assert.equal(check({ event: { ...reading, missing: [67] } }).complete, false);
});

test('a weaker upper series than the last bass alone can dispute an apparent octave', () => {
  const notes = [55, 67];
  const reading = { at: 750, type: 'overlap', heard: [55] };
  const spectrum = a => ({ peaks: a.map((level, i) => ({ f: 196 * (i + 1), a: level })) });
  function review(delay, { prior = [55], strength = .61, sustain = .24 } = {}) {
    const frames = [hit(160, prior), { ...hit(608, []), active: [62] }];
    for (let i = 0; i < 5; i++) {
      const keys = [...(i ? [] : [55]), ...(i === delay ? [67] : [])];
      frames.push({ ...hit(896 + i * 32, keys, i === delay ? { 67: strength } : {}),
        active: i < delay ? [55] : notes });
    }
    return reviewChord(notes, reading, frames, t => t < 500 ? spectrum([.2, 1, .5, .44]) :
      spectrum([.8, 1, .23, t === 896 ? .24 : sustain]), [[55], [67]]);
  }
  assert.deepEqual(review(0).unresolved, [67]);
  assert.deepEqual(review(2).unresolved, [67]);
  assert.equal(review(2, { prior: notes }).complete, true);
  assert.equal(review(2, { strength: .98 }).complete, true);
  assert.equal(review(2, { sustain: .95 }).complete, true);
  assert.equal(review(3).complete, true);
});

test('a ringing bass can trigger a spurious sustained octave with weak upper harmonics', () => {
  const prior = { ...hit(320, []), active: [55, 62] };
  const onset = { ...hit(416, [55, 67], { 67: .65 }), active: [55, 67] };
  const frames = [prior, onset, ...[448, 480].map(at => ({ ...hit(at, []), active: [55, 67] }))];
  const read = (sustain = .2) => reviewChord([55, 67], { at: 250, type: 'overlap', heard: [55] },
    frames, at => ({ peaks: [1, .5, .35, at === 512 ? sustain : .2].map((a, i) => ({ f: 196 * (i + 1), a })) }));
  assert.deepEqual(read().unresolved, [67]);
  assert.equal(read(.5).complete, true);
  onset.confidence[67] = .96;
  assert.equal(read().complete, true);
});

test('a sustained upper attack can verify a bare octave split between the hands', () => {
  const keys = [55, 67];
  const attack = { ...hit(416, keys, { 67: .62 }), active: keys };
  const tail = { ...hit(448, []), active: keys };
  const check = (active, missing) => reviewChord(keys, { at: 250, heard: [55], missing },
    [attack, tail, { ...hit(480, []), active }],
    () => ({ peaks: [{ f: 196, a: 1 }] }), [[55], [67]]);
  assert.deepEqual(check([55]).unresolved, [67]);
  assert.equal(check(keys).complete, true);
  assert.deepEqual(check(keys, [67]).unresolved, [67]);
  const prior = { ...hit(288, []), active: [55, 62] };
  const phrase = active => reviewChord(keys, { at: 250, heard: [55] },
    [prior, attack, tail, { ...hit(480, []), active }], () => ({ peaks: [] }), [[55], [67]]);
  assert.deepEqual(phrase([55]).unresolved, [67]);
  assert.equal(phrase(keys).complete, true);
});

test('a sustained octave can straddle one model frame without borrowing the next beat', () => {
  const keys = [55, 67];
  const check = gap => reviewChord(keys, { at: 250, heard: [55] }, [
    hit(396, [55], { 67: .31 }),
    hit(396 + gap, [67], { 67: .58 }),
    { ...hit(428 + gap, []), active: keys },
    { ...hit(460 + gap, []), active: keys },
  ], () => ({ peaks: [{ f: 392, a: 1 }] }), [[55], [67]]);
  assert.equal(check(32).complete, true);
  assert.deepEqual(check(64).unresolved, [67]);
});

test('a stronger late bass detection cannot displace the initial sustained octave or lend it a later key', () => {
  const keys = [55, 67];
  const opening = hit(403, keys, { 55: .999, 67: .72 });
  const tail = at => ({ ...hit(at, []), active: keys });
  const later = hit(627, [55], { 55: .9997, 67: .033 });
  const check = frames => reviewChord(keys, { at: 250, type: 'overlap', heard: [55] }, frames,
    () => ({ peaks: [] }), [[55], [67]]);
  assert.equal(check([opening, tail(435), tail(467), later]).complete, true);
  assert.deepEqual(check([hit(403, [55]), hit(627, keys, { 67: .72 }), tail(659), tail(691)]).unresolved, [67]);
});

test('a strong third attack prevents a disputed octave from earning credit on sustain alone', () => {
  const keys = [36, 48];
  const tail = at => ({ ...hit(at, []), active: [36, 48, 60] });
  const review = extra => reviewChord(keys, { at: 250, heard: [36] }, [
    hit(396, extra ? [48, 60] : [48], { 48: .56 }),
    { ...hit(428, [36]), active: extra ? [36, 48, 60] : keys },
    tail(460), tail(492),
  ], () => ({ peaks: [{ f: 65, a: 1 }] }), [[36], [48]]);
  assert.equal(review(false).complete, true);
  assert.deepEqual(review(true).unresolved, [48]);
});

test('an octave trace with a third harmonic already ringing cannot borrow its attack', () => {
  const prior = { ...hit(288, []), active: [55] };
  const frames = [prior, hit(416, [48], { 60: .03 }), hit(448, [], { 60: .02 })];
  const third = { f: 785, a: .15 };
  const peaks = [{ f: 131, a: 1 }, { f: 262, a: .14 }, { f: 523, a: .24 }, { f: 1047, a: .09 }, third];
  const review = reviewChord([48, 60], overlap, frames, t => ({ peaks: t < 300 ? [third] : peaks }));
  assert.deepEqual(review.unresolved, [60]);
});

test('an extra octave needs separate attacks, continued sound and rising harmonics', () => {
  const prior = { ...hit(288, []), active: [55] };
  const peaks = [{ f: 262, a: .5 }, { f: 523, a: .2 }];
  const inspect = (overlapScore, active = [60]) => reviewChord([48, 64], overlap,
    [prior, hit(416, [48, 64], { 60: overlapScore }), hit(448, [60], { 60: .77 }),
      { ...hit(480, []), active }], t => ({ peaks: t < 300 ? [] : peaks }));
  assert.deepEqual(inspect(.01).unexpected, [60]);
  assert.equal(inspect(.46).complete, true);
  assert.equal(inspect(.01, []).complete, true);
  peaks.pop();
  assert.equal(inspect(.01).complete, true);
});

test('a short model-only pitch can clear when the entire target rings and its own sound disappears', () => {
  const keys = [48, 64];
  const prior = { ...hit(288, []), active: [55] };
  const onset = { ...hit(416, [48, 57, 64], { 57: .67 }), active: [48, 57, 64] };
  const ringing = at => ({ ...hit(at, []), active: keys });
  const frames = [prior, onset, ringing(448), ringing(480), ringing(512)];
  const body = [{ f: 131, a: 1 }, { f: 330, a: .8 }, { f: 660, a: .4 }];
  const transient = [...body, { f: 220, a: .14 }];
  const listen = (tail, reading = overlap) => reviewChord(keys, reading, frames,
    t => ({ peaks: t < 300 ? [] : t < 500 ? transient : tail }));
  // 660 Hz also belongs to E4. It cannot establish an extra A3.
  assert.equal(listen(body).complete, true);
  assert.deepEqual(listen([]).unexpected, [57]);
  assert.deepEqual(listen(transient).unexpected, [57]);
  assert.deepEqual(listen(body, { ...overlap, wrong: [57] }).unexpected, [57]);
  assert.deepEqual(listen(body, { ...overlap, heard: [48, 57, 64] }).unexpected, [57]);
  onset.confidence[57] = .95;
  assert.deepEqual(listen(body).unexpected, [57]);
  onset.confidence[57] = .67;
  frames[2].active = frames[3].active = [48, 57, 64];
  assert.deepEqual(listen(body).unexpected, [57]);
  // The extra must still count in a staccato chord.
  frames[2].active = frames[3].active = [];
  assert.deepEqual(listen(body).unexpected, [57]);
});

test('combined checks wait for the worker clock, emit once and discard stale frames', () => {
  const current = new ChordListener(44100, chord, hands);
  current.reviews.push(overlap);
  assert.deepEqual(current.update([hit(410, chord)], 736), []);
  assert.equal(current.update([], 768)[0].complete, true);
  assert.deepEqual(current.update([], 800), []);
  current.update([], 1800);
  assert.deepEqual(current.frames, []);
});

test('a spurious acoustic bass needs more than one faint model frame', () => {
  const reading = { at: 250, heard: [48, 64], unchecked: [60, 67] };
  const rightOnly = hit(416, [60, 64, 67], { 48: .1 });
  const missingBass = reviewChord(chord, reading, [rightOnly], null, hands);
  assert.equal(missingBass.complete, false);
  assert.deepEqual(missingBass.unresolved, [48]);
  const weakBass = hit(448, [], { 48: .05 });
  assert.equal(reviewChord(chord, reading, [rightOnly, weakBass], null, hands).complete, true);
  assert.equal(reviewChord(chord, reading, [rightOnly, hit(832, [48])], null, hands).complete, false);
});

test('an uncorroborated middle key stays unclear even if the acoustic listener credited it', () => {
  const keys = [43, 55, 59, 62];
  const reading = { at: 273, heard: [43, 59, 62], unchecked: [55] };
  const frames = [hit(416, [43]), hit(576, [55, 62])];
  const result = reviewChord(keys, reading, frames, null, [[43], [55, 59, 62]]);
  assert.equal(result.complete, false);
  assert.deepEqual(result.unresolved, [59]);
});

test('a held fifth needs a fresh strike even when its bass harmonic swells', () => {
  const sequence = [
    { ...hit(288, []), active: [67] },
    hit(416, chord, { 67: .71 }),
  ];
  const spectrumAt = t => ({ peaks: t < 300 ? [{ f: 392, a: .01 }] :
    [{ f: 130.81, a: 1 }, { f: 392, a: .8 }] });
  const old = reviewChord(chord, { ...overlap, heard: chord }, sequence, spectrumAt, hands);
  assert.equal(old.complete, false);
  assert.deepEqual(old.unresolved, [67]);
  sequence[1] = hit(416, chord);
  assert.equal(reviewChord(chord, overlap, sequence, spectrumAt, hands).complete, true);
});

test('an isolated model extra must persist beyond the attack noise', () => {
  const frames = [hit(416, [...chord, 66])];
  const peaks = [{ f: 130.81, a: 1 }, { f: 392, a: .5 }];
  const listen = () => reviewChord(chord, overlap, frames, () => ({ peaks }), hands);
  assert.equal(listen().complete, true);
  peaks.push({ f: 369.99, a: .4 });
  assert.deepEqual(listen().unexpected, [66]);
});

test('a covered attack needs acoustic evidence, cannot predate the target and is processed once', async () => {
  const { AttackHistory } = await import('../../hearing-lab/attack.js');
  const source = { flux: [], sensitivity: 1, fluxFloor: 2 };
  const frames = [hit(416, chord), hit(448, chord)];
  const history = new AttackHistory();
  assert.deepEqual(new AttackHistory().missed(source, frames, 864), []);
  source.flux = [{ t: .24, v: 1 }, { t: .25, v: 5 }, { t: .26, v: 1 }];
  assert.deepEqual(new AttackHistory().missed(source, frames, 864, 300), []);
  assert.deepEqual(history.missed(source, frames, 800), []);
  assert.deepEqual(history.missed(source, frames, 832), [250]);
  assert.deepEqual(history.missed(source, frames, 864), []);
  assert.deepEqual(history.missed(source, [hit(928, [48])], 1408), []);
  const reviewed = new AttackHistory();
  reviewed.mark(255);
  assert.deepEqual(reviewed.missed(source, frames, 864), []);
  assert.equal(new AttackHistory().align(source, frames, 150), 250);
  assert.equal(new AttackHistory().align(source, [hit(310, [48]), ...frames], 150), 150);
  const replayed = { ...source, isReplay: seconds => seconds === .25 };
  assert.deepEqual(new AttackHistory().missed(replayed, frames, 864), []);
  assert.equal(new AttackHistory().align(replayed, frames, 150), 150);
});

test('old activity need not suppress the top key when a new fifth has acoustic support', () => {
  const last = { ...hit(96, []), active: [67] };
  const frames = [last, hit(416, [48, 60, 64], { 67: .21 }), hit(448, [], { 67: .08 })];
  const peaks = [1, 2, 3].map(h => ({ f: h * 392, a: .4 }));
  const read = () => reviewChord(chord, overlap, frames, t => ({ peaks: t < 300 ? [] : peaks }), hands);
  assert.equal(read().complete, true);
  peaks.pop(); // the fundamental and octave alone could both come from C3
  assert.deepEqual(read().unresolved, [67]);
  peaks.push({ f: 1176, a: .4 });
  last.at = 320; // still ringing, so the same weak onset is insufficient
  assert.deepEqual(read().unresolved, [67]);
});

test('one uncovered note needs both a local transient and new pitch energy', async () => {
  const { AttackHistory } = await import('../../hearing-lab/attack.js');
  const src = { expected: { notes: [69] }, flux: [{ t: .24, v: .1 }, { t: .25, v: 5 },
    { t: .26, v: .2 }], fluxFloor: 1, sensitivity: 1 };
  const recover = (prior, strength = .95) => new AttackHistory().missed(src, [hit(416, [69], { 69: strength })],
    864, 0, t => ({ peaks: [{ f: 440, a: t < 300 ? prior : 1 }] }));
  assert.deepEqual(recover(.1), [250]);
  assert.deepEqual(recover(1.2), []);
  assert.deepEqual(recover(.1, .6), []);
  src.expected.notes = [57, 69];
  assert.deepEqual(recover(.1), []);
  src.expected.notes = [69];
  src.fluxFloor = 9;
  assert.deepEqual(recover(.1), []);
});

test('a quiet held bass cannot borrow two rising harmonics from the higher octave', () => {
  const keys = [48, 60];
  const frames = [{ ...hit(288, []), active: [48] }, hit(416, [60], { 48: .24 })];
  const held = { f: 130.81, a: .3 };
  const peaks = [held, { f: 261.63, a: 1 }, { f: 523.25, a: .5 }];
  const listen = () => reviewChord(keys, overlap, frames, t => ({ peaks: t < 300 ? [held] : peaks }));
  assert.deepEqual(listen().unresolved, [48]);
  peaks.push({ f: 392.43, a: .2 });
  assert.equal(listen().complete, true);
  peaks.pop();
  frames[1] = hit(416, keys);
  assert.equal(listen().complete, true);
});

test('a held C cannot borrow two overtones from fresh E and G strikes', () => {
  const frames = [{ ...hit(288, []), active: [48] }, hit(416, [52, 55], { 48: .18 })];
  const held = { f: 130.81, a: .3 };
  // The third and fifth partials of C3 coincide with harmonics of G3 and E3.
  const peaks = [held, { f: 392, a: 1 }, { f: 655, a: .4 }];
  const listen = () => reviewChord([48, 52, 55], overlap, frames,
    t => ({ peaks: t < 300 ? [held] : peaks }));
  assert.deepEqual(listen().unresolved, [48]);
  peaks.push({ f: 261.63, a: .3 });
  assert.equal(listen().complete, true);
});

function ringingKey(key) {
  return Array.from({ length: 10 }, (_, i) => ({ ...hit(64 + i * 32, []), active: [key] }));
}

test('a long-held upper C needs a fresh attack when bass overtones swell around it', () => {
  const keys = [48, 60, 64];
  const history = ringingKey(60);
  const c = { f: 261.63, a: .4 };
  const peaks = [c, { f: 523.25, a: 1 }, { f: 784.88, a: .3 }];
  const listen = (early, strike = hit(416, [48, 64], { 60: .20 }), heard = [48, 64]) =>
    reviewChord(keys, { ...overlap, heard }, [...history, strike],
      t => ({ peaks: t < 150 ? early : t < 300 ? [c] : peaks }));
  assert.deepEqual(listen([c]).unresolved, [60]);
  assert.equal(listen([c], hit(416, keys)).complete, true);
  assert.equal(listen([c], undefined, keys).complete, true);
  assert.equal(listen([]).complete, true);
  assert.equal(listen([{ f: 264, a: .4 }]).complete, true);
  history[4].active = []; // the earlier C ended before this one
  assert.equal(listen([c]).complete, true);
  history.splice(4, 1); // a silent frame may be absent from the worker reply
  assert.equal(listen([c]).complete, true);
});

test('a weak repeat over sustained E needs independent growth beyond the first window', () => {
  const frames = [...ringingKey(64), hit(416, [60], { 64: .19 })];
  const c = { f: 261.63, a: 1 }, e = { f: 329.63, a: .2 };
  const listen = tail => reviewChord([60, 64], { ...overlap, heard: [60] }, frames, t => ({
    peaks: t < 300 ? [{ ...e, a: .04 }] : t === 416 ? [c, e, { f: 659.25, a: .15 }] : tail,
  }));
  assert.deepEqual(listen([c]).unresolved, [64]);
  assert.equal(listen([c, e]).complete, true);
  assert.equal(listen(undefined).complete, true); // unavailable spectrum
});

test('a quiet repeat needs its own rising fundamental, two onset frames and clear neighbours', () => {
  const frames = [
    { ...hit(288, []), active: [48] },
    hit(416, [60, 64], { 48: .09 }),
    hit(448, [], { 48: .05 }),
  ];
  const peaks = [{ f: 130.81, a: .25 }, { f: 261.63, a: 1 }, { f: 523.25, a: .5 }];
  const listen = (before = .05) => reviewChord([48, 60, 64], overlap, frames,
    t => ({ peaks: t < 300 ? [{ f: 130.81, a: before }] : peaks }));
  assert.equal(listen().complete, true);
  assert.deepEqual(listen(.25).unresolved, [48]);
  frames[2] = hit(448, [], { 48: .03 });
  assert.deepEqual(listen().unresolved, [48]);
  frames[2] = hit(448, [], { 48: .09 });
  frames[1] = hit(416, [60, 64], { 48: .05 });
  assert.deepEqual(listen().unresolved, [48]);
  frames[1] = hit(416, [60], { 48: .09, 64: .4 });
  assert.deepEqual(listen().unresolved, [48]);
});

test('a faint model estimate needs a stable independent pitch or acoustic confirmation', () => {
  const frames = [
    { ...hit(320, []), active: [57] },
    { ...hit(416, [60], { 64: .08 }), active: [60] },
    { ...hit(448, [], { 64: .01 }), active: [60] },
  ];
  const c = { f: 261.63, a: 1 };
  const e = { f: 329.63, a: .2 };
  const listen = (tail, heard = [60]) => reviewChord([60, 64], { at: 250, heard }, frames,
    at => ({ peaks: at < 300 ? [] : at === 416 ? [c, e] : [c, ...tail] }));
  assert.deepEqual(listen([]).unresolved, [64]);
  assert.deepEqual(listen([{ f: 334, a: .2 }]).unresolved, [64]); // a different peak
  assert.equal(listen([e]).complete, true);
  assert.equal(listen([], [60, 64]).complete, true);
  // A truncated capture has no tail spectrum to contradict the attack.
  assert.equal(reviewChord([60, 64], { at: 250, heard: [60] }, frames,
    at => at > 416 ? {} : { peaks: at === 416 ? [c, e] : [] }).complete, true);
  frames[2].active.push(64);
  assert.equal(listen([]).complete, true);
});

test('a softer repeated extra needs two growing partials and activity after its attack', () => {
  const frames = [
    { ...hit(320, []), active: [62] },
    { ...hit(416, [60, 62, 64], { 62: .58 }), active: [60, 62, 64] },
    ...[448, 480].map(at => ({ ...hit(at, []), active: [60, 62, 64] })),
  ];
  const d = [{ f: 293.66, a: .25 }, { f: 587.33, a: .17 }];
  const listen = (prior = [], tail = d) => reviewChord([60, 64], overlap, frames,
    at => ({ peaks: at < 300 ? prior : [{ f: 261.63, a: 1 }, ...(at === 416 ? d : tail)] }));
  assert.deepEqual(listen().unexpected, [62]);
  assert.equal(listen(d).complete, true);
  assert.equal(listen([], [d[0]]).complete, true);
  // D5 explains the second partial of D4. Only one independent peak remains.
  const octave = frames.map(f => f.at === 416 ? { ...f, notes: [...f.notes, 74],
    confidence: { ...f.confidence, 74: .99 } } : f);
  assert.equal(reviewChord([60, 64, 74], overlap, octave,
    at => ({ peaks: at < 300 ? [] : d })).complete, true);
  frames[3].active = [60, 64];
  assert.equal(listen().complete, true);
  frames.splice(1, 0, { ...hit(384, []), active: [62] });
  assert.equal(listen().complete, true);
});

test('an extra re-strike needs a strong onset and continued activity even over a loud sustain', () => {
  const frames = [
    { ...hit(288, []), active: [57] },
    { ...hit(416, [48, 57, 64], { 57: .88 }), active: [57] },
    { ...hit(448, []), active: [57] },
  ];
  const listen = () => reviewChord([48, 64], overlap, frames, () => ({ peaks: [{ f: 220, a: 1 }] }));
  assert.deepEqual(listen().unexpected, [57]);
  frames[2].active = [];
  frames.splice(1, 0, { ...hit(384, []), active: [57] });
  assert.equal(listen().complete, true);
  frames[3].active = [57];
  frames[2].notes = [48, 64];
  assert.equal(listen().complete, true);
});

test('a neighbouring semitone still needs acoustic evidence to veto a correct chord', () => {
  const frames = [
    { ...hit(288, []), active: [53] },
    { ...hit(416, [52, 53, 62], { 53: .86 }), active: [53] },
    { ...hit(448, []), active: [53] },
  ];
  const peaks = [{ f: 174.6, a: .8 }, { f: 349.2, a: .3 }];
  const listen = before => reviewChord([52, 62], overlap, frames,
    t => ({ peaks: t < 300 ? before : peaks }));
  assert.equal(listen(peaks).complete, true);
  assert.deepEqual(listen([]).unexpected, [53]);
});

test('a transient extra can clear only with an exact model attack and a clean note body', () => {
  const reading = { ...overlap, wrong: [66] };
  const peaks = [{ f: 130.81, a: 1 }, { f: 392, a: .7 }];
  const listen = (frame, get = () => ({ peaks })) => reviewChord(chord, reading, [frame], get, hands);
  const full = hit(416, chord);
  assert.equal(listen(full).complete, true);
  assert.deepEqual(listen(full, () => ({})).unexpected, [66]);
  assert.deepEqual(listen({ ...full, active: [66] }).unexpected, [66]);
  assert.deepEqual(listen(hit(416, chord, { 66: .04 })).unexpected, [66]);
  assert.deepEqual(listen(hit(416, [48, 60, 64])).unexpected, [66]);
  assert.deepEqual(listen(hit(416, [...chord, 73])).unexpected, [66]);
  peaks.push({ f: 369.99, a: .12 });
  assert.deepEqual(listen(full).unexpected, [66]);
  peaks.pop();
  peaks.push({ f: 739.98, a: .1 }, { f: 1109.97, a: .15 });
  assert.deepEqual(listen(full).unexpected, [66]);
});

test('recovering a rejected chord that is still ringing requires new acoustic energy', async () => {
  const { AttackHistory } = await import('../../hearing-lab/attack.js');
  const source = { flux: [{ t: .24, v: 1 }, { t: .25, v: 5 }, { t: .26, v: 1 }], sensitivity: 1, fluxFloor: 2 };
  const pitches = [48, 55];
  const frames = [{ ...hit(288, []), active: pitches }, hit(416, pitches)];
  function recover(level, previous = pitches) {
    const spectrum = at => ({ peaks: [{ f: 130.81, a: at < 300 ? 1 : level }, { f: 196, a: .45 }] });
    return new AttackHistory().missed(source, frames, 864, 0, spectrum, previous);
  }
  assert.deepEqual(recover(.6), []);
  assert.deepEqual(recover(2), [250]);
  assert.deepEqual(recover(.6, [48, 60]), [250]);
  assert.deepEqual(recover(.6, null), [250]);
  frames[0].active = [48];
  assert.deepEqual(recover(.6), [250]);
});

test('a repeated upper fifth can lead the bass only with a new strike and rising energy', () => {
  const previous = { ...hit(320, []), active: [67] };
  const upper = hit(416, [67], { 67: .65 });
  const lower = hit(448, [48, 60, 64]);
  const read = (attacks, prior) => reviewChord(chord, overlap, [previous, ...attacks],
    t => ({ peaks: [{ f: 392, a: t < 300 ? prior : 1 }] }), hands);
  assert.equal(read([upper, lower], .1).complete, true);
  assert.deepEqual(read([upper, lower], 1).unresolved, [67]);
  assert.deepEqual(read([hit(416, [], { 67: .65 }), lower], .1).unresolved, [67]);
  const together = hit(416, chord, { 67: .65 });
  assert.deepEqual(read([together], .1).unresolved, [67]);
});

test('a faint upper fifth that peaks with the bass needs independent acoustic support', () => {
  const previous = { ...hit(320, []), active: [57] };
  const group = [previous, hit(416, [48, 60, 64], { 67: .38 }), hit(448, [], { 67: .05 })];
  const read = harmonics => reviewChord(chord, overlap, group, t => ({
    peaks: t < 300 ? [] : harmonics.map(h => ({ f: 392 * h, a: .4 })),
  }), hands);
  assert.deepEqual(read([1, 2]).unresolved, [67]);
  assert.equal(read([1, 2, 3]).complete, true);
});

test('a cold G4 estimate split across frames can overcome a G3 overtone', () => {
  const reading = { at: 273, heard: [48, 60, 64], unchecked: [67] };
  const peaks = [{ f: 130.81, a: 1 }, { f: 392, a: .66 }, { f: 784, a: .36 }, { f: 1176, a: .09 }];
  const read = (first, next, anchor = .70, bass = .88) => reviewChord(chord, reading, [
    hit(416, [48, 55, 60, 64], { 48: bass, 55: .52, 60: .79, 64: anchor, 67: first }),
    hit(448, [], { 67: next }),
  ], t => ({ peaks: t < 500 ? [] : peaks }), hands);
  assert.equal(read(.25, .335).complete, true);
  assert.deepEqual(read(.25, 0).unresolved, [67]);
  assert.deepEqual(read(.25, .335, .70, .55).unresolved, [67]);
  // Increasing model confidence must not disable acoustic corroboration.
  for (const score of [.03, .10, .35, .6, .89]) {
    assert.equal(read(score, 0, .95).complete, true);
  }
  peaks.pop();
  assert.deepEqual(read(.25, .335).unresolved, [67]);
});

test('a single faint fifth estimate needs persistent evidence above the bass harmonics', () => {
  const reading = { at: 270, heard: [48, 60, 64], unchecked: [67] };
  const mag = new Float32Array(6001);
  mag[2744] = .06;
  const peaks = [1, 2, 3, 4, 7].map((h, i) => ({ f: 392 * h, a: [.72, .44, .09, .08, .06][i] }));
  const clear = { spec: { mag, binHz: 1 }, peaks: [
    { f: 131, a: 1 }, { f: 262, a: .82 }, { f: 330, a: .42 }, { f: 523, a: .86 }, ...peaks,
  ] };
  const read = (tail, anchor = .72, event = reading) => reviewChord(chord, event,
    [hit(416, [48, 55, 60, 64], { 48: .94, 55: .88, 60: .79, 64: anchor, 67: .015 })],
    t => t < 500 ? clear : tail, hands);
  assert.equal(read(clear).complete, true);
  assert.deepEqual(read({ ...clear, peaks: clear.peaks.slice(0, -1) }).unresolved, [67]);
  assert.deepEqual(read(clear, .55).unresolved, [67]);
  assert.deepEqual(read(clear, .72, { ...reading, missing: [67] }).unresolved, [67]);
});

test('a fading G4 needs three matching partials at attack and sustain', () => {
  const reading = { at: 250, heard: [48, 60, 64], unchecked: [67] };
  const sound = (fundamental, second, third) => ({ peaks: [{ f: 130.8, a: 1 },
    { f: 392, a: fundamental }, { f: 784, a: second }, { f: 1176, a: third }] });
  const clear = sound(.63, .35, .07), tail = sound(.45, .18, .05);
  const play = (start, end, score = .2) => reviewChord(chord, reading,
    [hit(416, [48, 60, 64], { 67: score })], t => t < 500 ? start : end, hands);
  assert.equal(play(clear, tail).complete, true);
  assert.deepEqual(play(tail, tail).unresolved, [67]);
  assert.deepEqual(play(clear, sound(.45, .18, 0)).unresolved, [67]);
  assert.deepEqual(play(clear, tail, .02).unresolved, [67]);
});

test('an octave arriving one frame after the right hand needs an attack and continued activity', () => {
  const reading = { at: 250, heard: [48, 64, 67], unchecked: [60] };
  const play = (delay, count, attack = true, extra = false) => {
    const frames = [hit(416, reading.heard)];
    for (let i = 0; i < count; i++) {
      const notes = i === 0 && attack ? [60] : [];
      if (i === 1 && extra) notes.push(65);
      frames.push({ ...hit(416 + delay + 32 * i, notes, i ? {} : { 60: .59 }), active: [60] });
    }
    return reviewChord(chord, reading, frames, () => ({ peaks: [{ f: 130.81, a: 1 }] }), hands);
  };
  assert.equal(play(32, 4).complete, true);
  assert.deepEqual(play(32, 3).unresolved, [60]);
  assert.deepEqual(play(32, 4, false).unresolved, [60]);
  assert.deepEqual(play(64, 4).unresolved, [60]);
  assert.deepEqual(play(32, 4, true, true).unresolved, [60]);
});

test('a brief major tenth needs sound independent of the bass in two windows', () => {
  for (const low of [41, 43, 48]) {
    const key = low + 16;
    const notes = [low, low + 12, key, low + 19];
    const reading = { at: 250, heard: [low, key] };
    const freq = n => 440 * 2 ** ((n - 69) / 12);
    const shared = [1, 2, 3, 5, 10].map(h => ({ f: freq(low) * h, a: 1 / h }));
    const sound = (...orders) => ({ peaks: [...shared, ...orders.map(h => ({ f: freq(key) * h, a: .05 }))] });
    const play = (attack, sustain, score = .51, count = 2) => {
      const frames = Array.from({ length: count }, (_, i) => ({
        ...hit(416 + i * 32, i ? [] : notes, i ? {} : { [key]: score }), active: notes,
      }));
      return reviewChord(notes, reading, frames, t => t < 500 ? attack : sustain, [[low], notes.slice(1)]);
    };
    assert.deepEqual(play(sound(), sound()).unresolved, [key]);
    assert.deepEqual(play(sound(1, 3), sound()).unresolved, [key]);
    assert.deepEqual(play(sound(), sound(5)).unresolved, [key]);
    assert.equal(play(sound(3), sound(1)).complete, true);
    assert.equal(play(sound(), sound(), .97).complete, true);
    assert.equal(play(sound(), sound(), .51, 3).complete, true);
    assert.equal(play(sound(), {}).complete, true);
  }
});

test('a dip between clear bass partials can dispute a simultaneous model-only C4 over F2', () => {
  const keys = [41, 53, 57, 60];
  const reading = { at: 270, heard: [41, 53, 57], unchecked: [60] };
  function body(left, centre, right) {
    const mag = new Float32Array(6001);
    mag[1744] = left;
    mag[1831] = centre;
    mag[1919] = right;
    return { spec: { mag, binHz: 1 }, peaks: [{ f: 87.31, a: 1 }, { f: 261.63, a: .47 }] };
  }
  const dip = body(.09, .005, .1), clear = body(.09, .1, .1);
  const read = (score, start, later = start) => reviewChord(keys, reading,
    [hit(416, keys, { 60: score })], t => t < 500 ? start : later, [[41], [53, 57, 60]]);
  assert.deepEqual(read(.68, dip).unresolved, [60]);
  assert.deepEqual(read(.91, clear, dip).unresolved, [60]);
  const supported = { ...dip, peaks: [dip.peaks[0], { f: 262, a: .66 }, { f: 523, a: .36 }, { f: 785, a: .09 }] };
  assert.equal(read(.91, clear, supported).complete, true);
  assert.equal(read(.91, dip, clear).complete, true);
  assert.equal(read(.99, dip).complete, true);
  assert.equal(read(.68, clear).complete, true);
  assert.equal(read(.68, body(.09, 0, 0)).complete, true);
  assert.equal(read(.68, body(0, 0, 0)).complete, true);
  const apart = [hit(384, [41]), hit(480, [53, 57, 60], { 60: .68 })];
  assert.equal(reviewChord(keys, reading, apart, () => dip, [[41], [53, 57, 60]]).complete, true);
});

test('two bass strings can mimic a confident fifth even on a recovered song attack', () => {
  const notes = [41, 53, 57, 60], hands = [[41], [53, 57, 60]];
  const strike = hit(416, notes);
  const reading = { type: 'verdict', strike: .27, verdict: 'right', heard: [41, 57], unchecked: [53, 60] };
  const mag = new Float32Array(6001);
  mag[1744] = mag[1919] = .08;
  const peaks = [{ f: 87.31, a: 1 }, { f: 174.6, a: .75 }, { f: 261.63, a: .47 }];
  const dip = { spec: { mag, binHz: 1 }, peaks };
  const read = (event, frames, tail = dip) =>
    assist(event, { notes, hands }, frames, t => t < 500 ? dip : tail, reviewChord);
  for (const event of [reading, { type: 'overlap', strike: .27, heard: [41, 57, 60] },
    { ...reading, recovered: true, heard: notes, unchecked: [] }]) {
    const result = read(event, [strike]);
    assert.equal(result.type, 'overlap');
    assert.equal(result.verdict, undefined);
    assert.deepEqual(result.heard.toSorted(), [41, 53, 57]);
  }
  // One dropout, a distinct upper strike or a clear three-part upper
  // spectrum should not turn a complete chord into a retry.
  assert.equal(read(reading, [strike], { peaks }).verdict, 'right');
  assert.equal(read(reading, [hit(416, [41, 53, 57]), hit(480, [60])]).verdict, 'right');
  const supported = { ...dip, peaks: [...peaks, { f: 262, a: .8 }, { f: 523, a: .35 }, { f: 785, a: .12 }] };
  assert.equal(read(reading, [strike], supported).verdict, 'right');
});

test('a simultaneous octave with a quieter third needs sustained activity and two clear spectra', () => {
  const onset = { ...hit(416, [48, 60, 64], { 48: .88, 60: .89, 64: .58 }), active: [48, 60, 64] };
  const frames = [onset, ...[448, 480, 512].map(t => ({ ...hit(t, t === 448 ? [67] : []), active: chord }))];
  const spectrum = { peaks: [1, .66, .45, .69, .42].map((a, i) => ({ f: (i + 1) * 130.81, a })) };
  const read = (group, tail = spectrum, reading = overlap) =>
    reviewChord(chord, reading, group, t => t < 500 ? spectrum : tail, hands);
  assert.equal(read(frames).complete, true);
  assert.deepEqual(read(frames.slice(0, 3)).unresolved, [60]);
  const incomplete = [...frames.slice(0, 3), { ...frames[3], active: [48, 60, 64] }];
  assert.deepEqual(read(incomplete).unresolved, [60]);
  assert.deepEqual(read(frames, { peaks: spectrum.peaks.slice(0, 3) }).unresolved, [60]);
  assert.deepEqual(read(frames, spectrum, { ...overlap, missing: [60] }).unresolved, [60]);
});

test('an extra upper voice can arrive before its bass or ring from an earlier step', () => {
  const previous = { ...hit(288, []), active: [67] };
  const bass = hit(448, [48, 64]);
  const read = (frames, prior) => reviewChord([48, 64], overlap, [previous, ...frames],
    t => ({ peaks: [{ f: 392, a: t < 300 ? prior : 1 }] }));
  const leading = [hit(416, [67], { 67: .58 }), bass];
  assert.deepEqual(read(leading, .1).unexpected, [67]);
  assert.equal(read(leading, 1).complete, true);
  assert.equal(read([hit(416, [48, 64, 67], { 67: .58 })], .1).complete, true);
  assert.deepEqual(read([hit(416, [72], { 72: .7 }), bass], .1).unexpected, []);
});

test('an overtone may precede a second bass key if a lower string already explains it', () => {
  const frames = [{ ...hit(320, []), active: [58] }, hit(416, [41, 60, 72], { 72: .55 }), hit(448, [53, 57])];
  const check = () => reviewChord([41, 53, 57, 60], { at: 250, heard: [41, 60] }, frames,
    t => ({ peaks: t < 300 ? [] : [{ f: 523.25, a: 1 }] }));
  assert.equal(check().complete, true);
  frames[1] = hit(416, [72], { 72: .55 });
  frames[2] = hit(448, [41, 53, 57, 60]);
  assert.deepEqual(check().unexpected, [72]);
});

test('a loud ringing pitch can share the third harmonic of the bass and the octave of another key', () => {
  const previous = { ...hit(320, []), active: [57] };
  const sound = t => ({ peaks: t < 300 ? [] : [{ f: 220, a: 1 }, { f: 440, a: .6 }] });
  function review(keys) {
    const frames = [previous, hit(416, [...keys, 57], { 57: .93 })];
    return reviewChord(keys, { at: 250, heard: keys }, frames, sound);
  }
  assert.equal(review([38, 45, 54, 62]).complete, true);
  assert.deepEqual(review([38, 54, 62]).unexpected, [57]);
});

test('an early bass estimate with only higher harmonics does not veto a correct chord', () => {
  const keys = [48, 64, 67, 72];
  const frames = [{ ...hit(320, []), active: [60] }, hit(416, [36], { 36: .7 }), hit(448, keys)];
  const read = includeBass => reviewChord(keys, { at: 250, heard: keys }, frames, t => ({
    peaks: t < 300 ? [] : (includeBass ? [1, 2, 4] : [2, 4]).map(h => ({ f: 65.41 * h, a: .6 })),
  }));
  assert.equal(read(false).complete, true);
  assert.deepEqual(read(true).unexpected, [36]);
});

test('a quieter extra needs a sustained attack and independent harmonics on an isolated chord', () => {
  const expected = [55, 62];
  const full = [55, 58, 62];
  const onset = { ...hit(410, full, { 58: .67 }), active: full };
  const sustain = [442, 474, 506].map(at => ({ ...hit(at, []), active: full }));
  const peaks = [196, 233, 466, 699].map((f, i) => ({ f, a: [1, .17, .76, .54][i] }));
  const check = (frames, sound = peaks) => reviewChord(expected, { at: 250, heard: expected }, frames,
    at => ({ peaks: at === 510 ? sound : [] })).unexpected;
  assert.deepEqual(check([onset, ...sustain]), [58]);
  assert.deepEqual(check([onset, ...sustain.slice(1)]), []);
  assert.deepEqual(check([onset, ...sustain], peaks.slice(0, 3)), []);
  const staggered = { ...hit(410, [55, 58], { 58: .67 }), active: full };
  assert.deepEqual(check([staggered, ...sustain, hit(538, [62])]), []);
});

test('a repeated bass can reveal a quiet octave without crediting its overtones', () => {
  const low = 55, high = 67, keys = [low, high];
  const reading = { at: 950, heard: [low] };
  const prior = hit(430, [low]);
  const tail = { ...hit(780, []), active: [low] };
  const peaks = (second, fourth) => ({ peaks: [1, second, .4, fourth].map((a, i) => ({ f: 196 * (i + 1), a })) });
  const bass = peaks(.4, .2), octave = peaks(.65, .32);
  const listen = (score, attack, sustain, first = prior) => {
    const notes = score >= .5 ? keys : [low];
    const onset = { ...hit(1110, notes, { [high]: score }), active: notes };
    const frames = [first, tail, onset, ...[1142, 1174].map(at => ({ ...hit(at, []), active: notes }))];
    return reviewChord(keys, reading, frames, at => at < 1000 ? bass : at < 1150 ? attack : sustain).complete;
  };
  assert.equal(listen(.13, octave, octave), true);
  assert.equal(listen(.13, octave, bass), false);
  assert.equal(listen(.13, peaks(.9, .2), peaks(.9, .2)), false);
  assert.equal(listen(.13, octave, octave, hit(430, keys)), false);
  assert.equal(listen(.13, octave, octave, hit(430, [low], { [low]: .45 })), false);
  assert.equal(listen(0, octave, octave), false);
  assert.equal(listen(.73, bass, bass), false);
  assert.equal(listen(.73, bass, octave), true);
  assert.equal(listen(.96, bass, bass), true);
});

test('two gaps in the upper octave need neighbouring sound, a common attack and a clear sustain window', () => {
  const bass = 440 * 2 ** ((48 - 69) / 12);
  const reading = { at: 250, heard: [48, 64, 67], unchecked: [60] };
  const sound = (eighth = 0, ninth = .1) => ({
    peaks: [1, .6, .45, .12, .35, .34, .08, eighth, ninth]
      .map((a, i) => ({ f: (i + 1) * bass, a })).filter(p => p.a),
  });
  const disputed = hit(410, chord, { 60: .91 });
  const listen = (frames, onset, tail) => reviewChord(chord, reading, frames,
    at => at === 410 ? onset : at === 506 ? tail : {}, hands);
  assert.deepEqual(listen([disputed], sound(.03), sound()).unresolved, [60]);
  assert.equal(listen([disputed], sound(), sound(.03)).complete, true);
  assert.equal(listen([disputed], sound(0, 0), sound()).complete, true);
  assert.equal(listen([disputed], sound(), {}).complete, true);
  assert.equal(listen([hit(410, chord)], sound(), sound()).complete, true);
  assert.equal(listen([hit(350, [60], { 60: .8 }), disputed], sound(), sound()).complete, true);
});

test('a bass re-trigger after an interruption cannot supply the other hand', () => {
  const sound = levels => ({
    peaks: levels.map((a, i) => ({ f: 130.813 * (i + 1), a })).filter(p => p.a),
  });
  const bass = sound([1, .64, .46, .12, .43, .35, .06, 0, .08]);
  const split = sound([1, 0, .46, .12, .43, .35, .06, 0, .08]);
  const full = sound([1, .66, .45, .69, .42, .28, .05, .09, .07]);
  const first = hit(416, chord, { 48: .90, 60: .63 });
  const second = hit(544, [48, 64, 67]);
  const read = (samples, frames = [first, second]) => reviewChord(chord, overlap, frames,
    t => samples.get(t) ?? {}, hands);
  const peaks = new Map([[416, split], [512, bass]]);
  assert.deepEqual(read(peaks).unresolved, [60]);
  peaks.set(576, full);
  assert.equal(read(peaks).complete, true);
  peaks.delete(576);
  peaks.set(512, full);
  assert.equal(read(peaks).complete, true);
  peaks.set(576, bass);
  assert.deepEqual(read(peaks).unresolved, [60]);
  assert.equal(read(new Map([[416, split], [512, split]])).complete, true);
  assert.equal(read(peaks, [first, hit(544, [60], { 60: .74 }), second]).complete, true);
  assert.equal(read(peaks, [first, hit(544, chord)]).complete, true);
});

test('disputing a strong octave requires two deep dips with audible neighbours', () => {
  const key = hit(416, chord, { 60: .97 });
  const read = (fourth, eighth, seventh = .08) => reviewChord(chord, overlap, [key], () => ({
    peaks: [1, .64, .46, fourth, .43, .35, seventh, eighth, .08]
      .map((a, i) => ({ f: 130.813 * (i + 1), a })).filter(p => p.a),
  }), hands);
  assert.deepEqual(read(.12, 0).unresolved, [60]);
  assert.equal(read(.12, .03).complete, true);
  assert.equal(read(.36, 0).complete, true);
  assert.equal(read(.12, 0, 0).complete, true);
});

test('a quiet fifth over two weak hand attacks needs upper partials and two onset estimates', () => {
  const frames = [
    hit(448, [48, 64], { 48: .66, 64: .54, 60: .43, 67: .09 }),
    hit(480, [60], { 67: .23 }),
  ];
  const peaks = [1, .66, .53, .69, .42, .31, .05, .09, .08, 0, 0, .11]
    .map((a, i) => ({ f: 130.813 * (i + 1), a })).filter(p => p.a);
  peaks.push({ f: 329.63, a: .31 }, { f: 2744, a: .1 });
  const spec = { mag: new Float32Array(6001), binHz: 1 };
  spec.mag[2744] = .1;
  const reading = { at: 302, heard: [48, 60, 64], unchecked: [67] };
  const read = (tail = true) => reviewChord(chord, reading, frames,
    t => tail || t === 480 ? { peaks, spec } : {}, hands);
  assert.equal(read().complete, true);
  assert.deepEqual(read(false).unresolved, [67]);
  delete frames[0].confidence[67];
  assert.deepEqual(read().unresolved, [67]);
  frames[0].confidence[67] = .09;
  peaks.pop();
  assert.deepEqual(read().unresolved, [67]);
});

test('the phase check tracks both quadratures without keeping samples in the result', () => {
  const rate = 44100, hz = 1031.25;
  for (const phase of [0, .67, -1.2]) {
    const samples = Float32Array.from({ length: 6174 }, (_, i) =>
      .3 * Math.cos(2 * Math.PI * hz * i / rate + phase));
    const sound = pitchPeaks(samples, rate);
    const result = sound.component(hz);
    assert.equal(sound.component(rate - hz), undefined);
    assert.deepEqual(Object.keys(result), ['re', 'im']);
    assert.ok(Math.abs(result.re - .3 * Math.cos(phase)) < 1e-6);
    assert.ok(Math.abs(result.im - .3 * Math.sin(phase)) < 1e-6);
  }
});

test('a ringing upper octave needs a new strike, with room for quiet repeats', () => {
  const peaks = chord.flatMap(k => [1, 2, 3, 4, 5, 6].map(h =>
    ({ f: 440 * 2 ** ((k - 69) / 12) * h, a: 1 / h })));
  const frames = [
    hit(416, [60]),
    ...Array.from({ length: 12 }, (_, i) => ({ ...hit(448 + 32 * i, []), active: [60] })),
    hit(832, chord, { 60: .73 }),
  ];
  const read = (last, first = 1) => reviewChord(chord, { ...overlap, at: 662 }, frames, t => ({
    peaks, component: () => ({ 542: { re: first, im: 0 }, 662: { re: 0, im: .85 }, 782: last })[t],
  }), hands);
  // Each step rotates a quarter turn and retains 85% of its amplitude.
  const ringing = { re: -(.85 ** 2), im: 0 };
  const held = read(ringing);
  assert.equal(held.disputed, true);
  assert.deepEqual(held.unresolved, [60]);
  assert.deepEqual(held.heard, [48, 64, 67]);
  assert.equal(read({ re: -.5, im: -.5 }).complete, true);
  assert.equal(read({ re: -1.1, im: 0 }).complete, true);
  assert.equal(read(ringing, .05).complete, true);
  assert.equal(read(undefined).complete, true);
  frames.at(-1).confidence[60] = .97;
  assert.equal(read(ringing).complete, true);
  frames.at(-1).confidence[60] = .73;
  frames.splice(0, 4, hit(544, [60]));
  assert.equal(read(ringing).complete, true);
});

test('a quiet G4 can separate from C3 without crediting a missing, held or substituted key', async () => {
  const { mixNote, rate } = await import('../../tools/chord-fixtures.mjs');
  const keys = [48, 60, 64, 67];
  const reading = { type: 'overlap', at: 263, heard: [48, 60, 64] };
  const hands = [[48], [60, 64, 67]];
  // Hold the model output constant. Only the sampled piano changes.
  const attacks = [{ at: 416, notes: [48, 60, 64], active: [48, 60, 64],
    confidence: { 48: .99, 60: .99, 64: .99 } }];
  function check(upper, options = {}) {
    const pcm = new Float32Array(rate);
    for (const key of reading.heard) mixNote(pcm, key, .25, .25);
    if (upper) mixNote(pcm, upper, .25, .25 * 10 ** (-9 / 20));
    const inspect = t => {
      if (options.dropTail && t > reading.at + 200) return {};
      return pitchPeaks(pcm.subarray(Math.round((t - 120) * rate / 1000), Math.round((t + 20) * rate / 1000)), rate);
    };
    return reviewChord(keys, { ...reading, ...options.reading }, options.frames || attacks, inspect, hands);
  }
  assert.deepEqual(check(67).heard, keys);
  assert.equal(check(67).complete, true);
  assert.equal(check(null).complete, false);
  assert.equal(check(66).complete, false);
  assert.equal(check(68).complete, false);
  assert.equal(check(67, { dropTail: true }).complete, false);
  assert.equal(check(67, { reading: { wrong: [68] } }).complete, false);
  assert.equal(check(67, { frames: [{ at: 300, active: [67], notes: [], confidence: {} }, ...attacks] }).complete, false);
});
