import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const PAGE = '/test/fixtures/page.html';

const note = (midi, staff) => ({ midi, staff, key: `${midi}` });
// Two steps a quarter note apart: both hands, then the right hand alone.
const STEPS = [
  { index: 0, bar: 0, t: 0, notes: [note(72, 0), note(76, 0), note(48, 1)], sounding: [] },
  { index: 1, bar: 0, t: 0.25, notes: [note(74, 0)], sounding: [48] },
];

/** Count every oscillator the page starts, and listen in on what reaches the speaker. */
const instrument = (page) => page.evaluate(() => {
  window.started = [];
  window.startTimes = [];
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (...args) {
    window.startTimes.push(args[0]);
    window.started.push(Math.round(this.frequency.value * 10) / 10);
    return start.apply(this, args);
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target === this.context.destination) {
      window.tap = this.context.createAnalyser();
      window.tap.fftSize = 256;                 // the last 6 ms: a longer look would reach back into the fade
      connect.call(this, window.tap);
    }
    return connect.call(this, target, ...rest);
  };
  window.loudness = () => {
    const samples = new Float32Array(window.tap.fftSize);
    window.tap.getFloatTimeDomainData(samples);
    return Math.max(...samples.map(Math.abs));
  };
});

const freq = (midi) => Math.round(440 * 2 ** ((midi - 69) / 12) * 10) / 10;

test('steps are played at their times, the last note rings for a beat, and nothing sounds once playing is done', { timeout: 15000 }, async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await instrument(page);

    const result = await page.evaluate(async (steps) => {
      const { playSteps } = await import('/js/audio/playback.js');
      const playing = playSteps(steps, { bpm: 120 });
      await new Promise((resolve) => setTimeout(resolve, 300));
      const during = window.loudness();
      await playing;
      // Compare timestamps from the clock that actually renders the notes.
      // Browser startup and suspended wall time are not part of the music.
      const seconds = window.tap.context.currentTime - window.startTimes[0];
      const offsets = window.startTimes.map(t => Math.round((t - window.startTimes[0]) * 1000));
      return { seconds, offsets, during, after: window.loudness(), started: window.started };
    }, STEPS);

    // The second step starts 0.5 s in and rings for one beat, another 0.5 s.
    assert.deepEqual(result.offsets, [0, 0, 0, 500]);
    assert.ok(result.seconds > 0.95 && result.seconds < 1.3, `took ${result.seconds} s`);
    assert.ok(result.during > 0.02, `level while playing ${result.during}`);
    assert.ok(result.after < 0.001, `level when done ${result.after}`);
    assert.deepEqual([...result.started].sort((a, b) => a - b), [48, 72, 74, 76].map(freq));
  });
});

test('one hand plays only the notes on its own staff', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await instrument(page);

    const started = await page.evaluate(async (steps) => {
      const { playSteps } = await import('/js/audio/playback.js');
      await playSteps(steps, { hand: 'right', bpm: 240 });
      const right = [...window.started];
      window.started.length = 0;
      await playSteps(steps, { hand: 'left', bpm: 240 });
      return { right, left: [...window.started] };
    }, STEPS);

    assert.deepEqual(started.right.sort((a, b) => a - b), [72, 74, 76].map(freq));
    assert.deepEqual(started.left, [freq(48)]);
  });
});

test('stopping ends the sound and settles the promise within a tenth of a second', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await instrument(page);

    const result = await page.evaluate(async (steps) => {
      const { playSteps, stopPlayback } = await import('/js/audio/playback.js');
      const playing = playSteps(steps, { bpm: 30 });          // would take over four seconds
      await new Promise((resolve) => setTimeout(resolve, 200));
      const stopAt = performance.now();
      stopPlayback();
      await playing;
      const ms = performance.now() - stopAt;
      await new Promise((resolve) => setTimeout(resolve, 100));
      return { ms, after: window.loudness() };
    }, STEPS);

    assert.ok(result.ms < 100, `took ${result.ms} ms to stop`);
    assert.ok(result.after < 0.001, `level after stopping ${result.after}`);
  });
});

test('starting to play again stops what was playing, and playing nothing is done at once', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await instrument(page);

    const result = await page.evaluate(async (steps) => {
      const { playSteps, stopPlayback } = await import('/js/audio/playback.js');
      stopPlayback();                                         // nothing playing: no error
      const began = performance.now();
      await playSteps([], { bpm: 60 });
      const emptyMs = performance.now() - began;
      await playSteps(steps, { hand: 'left', bpm: 60 });
      const leftSeconds = window.tap.context.currentTime - window.startTimes[0];
      let firstSettled = false;
      const first = playSteps(steps, { bpm: 20 }).then(() => { firstSettled = true; });
      await new Promise((resolve) => setTimeout(resolve, 100));
      const second = playSteps(steps.slice(1), { bpm: 240 });
      await new Promise((resolve) => setTimeout(resolve, 100));
      const settledByRestart = firstSettled;
      await Promise.all([first, second]);
      return { emptyMs, leftSeconds, settledByRestart };
    }, STEPS);

    assert.ok(result.emptyMs < 100, `empty score took ${result.emptyMs} ms`);
    assert.ok(result.leftSeconds > .95 && result.leftSeconds < 1.3, `left note took ${result.leftSeconds} s`);
    assert.equal(result.settledByRestart, true);
  });
});

test('playback can be made ready inside a tap, so sound may start after a wait', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await instrument(page);

    const result = await page.evaluate(async (steps) => {
      let made = 0;
      const Real = window.AudioContext;
      window.AudioContext = class extends Real { constructor(...args) { super(...args); made++; } };
      const { primePlayback, playSteps } = await import('/js/audio/playback.js');
      primePlayback();
      const afterPriming = made;
      await playSteps(steps, { bpm: 240 });
      return { afterPriming, afterPlaying: made, started: window.started.length };
    }, STEPS);

    assert.deepEqual(result, { afterPriming: 1, afterPlaying: 1, started: 4 });
  });
});

// A passage played twice: the written place (t) goes back, the time in the order of playing (at) carries on.
const single = (index, t, at, midi) => ({ index, bar: 0, t, at, notes: [note(midi, 0)], sounding: [] });
const REPEATED = [single(0, 0, 0, 60), single(1, 0.25, 0.25, 62), single(2, 0, 0.5, 60), single(3, 0.5, 0.75, 64)];
// A minute of music at 240 quarter notes a minute: 240 steps a quarter note apart.
const LONG = Array.from({ length: 240 }, (_, i) => single(i, i / 4, i / 4, 60 + (i % 12)));

/** Note every oscillator start: its pitch, when it was asked to start, and how far ahead of the clock that was. */
const watchStarts = (page) => page.evaluate(() => {
  window.starts = [];
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (when = 0) {
    window.starts.push({ freq: Math.round(this.frequency.value * 10) / 10, when, lead: when - this.context.currentTime });
    return start.call(this, when);
  };
});

test('a passage played twice is heard twice, in the order of playing', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await watchStarts(page);

    const starts = await page.evaluate(async (steps) => {
      const { playSteps } = await import('/js/audio/playback.js');
      await playSteps(steps, { bpm: 240 });                   // a quarter note lasts a quarter of a second
      return window.starts;
    }, REPEATED);

    assert.deepEqual(starts.map((s) => s.freq), [60, 62, 60, 64].map(freq));
    assert.deepEqual(starts.map((s) => Math.round((s.when - starts[0].when) * 100) / 100), [0, 0.25, 0.5, 0.75]);
  });
});

test('the caller is told of each step as it sounds', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);

    const told = await page.evaluate(async (steps) => {
      const { playSteps } = await import('/js/audio/playback.js');
      const heard = [];
      const began = performance.now();
      await playSteps(steps, { bpm: 240, onStep: (step) => heard.push([step.index, performance.now() - began]) });
      return heard;
    }, REPEATED);

    assert.deepEqual(told.map(([index]) => index), [0, 1, 2, 3]);
    for (let i = 1; i < told.length; i++) {
      const gap = told[i][1] - told[i - 1][1];
      assert.ok(gap > 170 && gap < 330, `step ${i} came ${gap} ms after the one before`);
    }
  });
});

test('a long piece is handed to the speaker a little at a time, and stopping ends the telling', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await watchStarts(page);

    const result = await page.evaluate(async (steps) => {
      const { playSteps, stopPlayback } = await import('/js/audio/playback.js');
      const told = [];
      const playing = playSteps(steps, { bpm: 240, onStep: (step) => told.push(step.index) });
      await new Promise((resolve) => setTimeout(resolve, 600));
      const startedEarly = window.starts.length;
      stopPlayback();
      await playing;
      const toldAtStop = told.length;
      await new Promise((resolve) => setTimeout(resolve, 600));
      return { startedEarly, toldAtStop, toldLater: told.length, startedLater: window.starts.length };
    }, LONG);

    assert.ok(result.startedEarly >= 3 && result.startedEarly <= 12, `${result.startedEarly} notes handed over in the first 0.6 s`);
    assert.ok(result.toldAtStop >= 2 && result.toldAtStop <= 4, `told of ${result.toldAtStop} steps in 0.6 s`);
    assert.equal(result.toldLater, result.toldAtStop);
    assert.equal(result.startedLater, result.startedEarly);
  });
});

test('notes whose time passed while the phone was busy are left out, not sounded all at once', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await watchStarts(page);

    const result = await page.evaluate(async (steps) => {
      const { playSteps, stopPlayback } = await import('/js/audio/playback.js');
      const told = [];
      const playing = playSteps(steps, { bpm: 240, onStep: (step) => told.push(step.index) });
      await new Promise((resolve) => setTimeout(resolve, 100));
      const until = performance.now() + 2500;
      while (performance.now() < until) { /* the page is stuck for two and a half seconds */ }
      await new Promise((resolve) => setTimeout(resolve, 500));
      stopPlayback();
      await playing;
      return { starts: window.starts, told };
    }, LONG);

    const late = result.starts.filter((s) => s.lead < -0.15);
    assert.deepEqual(late, []);
    assert.ok(result.starts.length < 12, `${result.starts.length} notes started`);       // about twelve were due: some were skipped
    assert.ok(result.starts.some((s) => s.when - result.starts[0].when > 2.4), 'the music carries on after the stall');
    assert.deepEqual(result.told, result.told.map((_, i) => i));                     // the marker is still told of every step, in order
    assert.ok(result.told.length >= 11, `told of ${result.told.length} steps`);
  });
});
