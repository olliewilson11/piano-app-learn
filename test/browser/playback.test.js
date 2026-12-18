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
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (...args) {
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

test('steps are played at their times, the last note rings for a beat, and nothing sounds once playing is done', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await instrument(page);

    const result = await page.evaluate(async (steps) => {
      const { playSteps } = await import('/js/audio/playback.js');
      const began = performance.now();
      const playing = playSteps(steps, { bpm: 120 });
      await new Promise((resolve) => setTimeout(resolve, 300));
      const during = window.loudness();
      await playing;
      const seconds = (performance.now() - began) / 1000;
      return { seconds, during, after: window.loudness(), started: window.started };
    }, STEPS);

    // The second step starts 0.5 s in and rings for one beat, another 0.5 s.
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
      await playSteps(steps, { hand: 'left', bpm: 60 }).then(() => 0);
      const emptyAndLeft = performance.now() - began;
      let firstSettled = false;
      const first = playSteps(steps, { bpm: 20 }).then(() => { firstSettled = true; });
      await new Promise((resolve) => setTimeout(resolve, 100));
      const second = playSteps(steps.slice(1), { bpm: 240 });
      await new Promise((resolve) => setTimeout(resolve, 100));
      const settledByRestart = firstSettled;
      await Promise.all([first, second]);
      return { emptyAndLeft, settledByRestart };
    }, STEPS);

    assert.ok(result.emptyAndLeft < 1300, `took ${result.emptyAndLeft} ms`);   // one left-hand note at 60 bpm rings one second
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
