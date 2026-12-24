// Optional hardware-free integration exercise. The app runs unchanged.
// Supply private fixtures locally, never a real microphone or remote files.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { devices, webkit } from 'playwright-core';
import { assets, verify } from '../../hearing-lab/assets.js';
import { serve } from '../helpers/browser.js';

const [modelDir, chords, octave = 'lower', mode] = process.argv.slice(2);
if (!chords || !['lower', 'upper', 'complete'].includes(octave) || (mode && mode !== '--stall')) {
  throw Error('Usage: node test/integration/song-retry.mjs MODEL_DIR DISKLAVIER_DIR [lower|upper|complete] [--stall]');
}
const clip = await readFile(join(chords, 'excerpts', 'disk-021.pcm'));
assert.equal(createHash('sha256').update(clip).digest('hex'),
  'c38d6892814abbb55ad2c0ae35e982101235bfcf28e1b28de9c567ee873d9682');
const fixtures = new Map([['/upright', clip]]);
for (const asset of assets) {
  fixtures.set('/local/' + asset.name, await verify(asset, await readFile(join(modelDir, asset.name))));
}

const browser = await webkit.launch({ executablePath: process.env.WEBKIT_EXECUTABLE_PATH });
const server = await serve('', fixtures);
let page;
try {
  page = await browser.newPage(devices['iPhone 13']);
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.addInitScript(stall => {
    // Keep only inference times per worker session. The test can then
    // distinguish an active but late model from an on-time prediction.
    window.frameTimes = {};
    window.rechecks = 0;
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args);
        this.addEventListener('message', event => {
          const { type, id, timings } = event.data;
          if (type !== 'listening') return;
          (window.frameTimes[id] ??= []).push(...timings);
          // In the stall exercise delay only the last chord's replies.
          // The real worker still runs every inference.
          if (!stall || !window.lag) return;
          if (event.data.seq === 0) {
            window.rechecks++;
            window.lag = false;
            return;
          }
          event.stopImmediatePropagation();
          setTimeout(() => this.onmessage?.(event), 1200);
        });
      }
    };
  }, mode === '--stall');
  await page.context().route(/^https:\/\//, route => route.abort());
  await page.goto('http://127.0.0.1:' + server.address().port + '/?test');
  await page.evaluate(async assets => {
    const cache = await caches.open('piano-listener-v1');
    for (const asset of assets) await cache.put(asset.url, await fetch('/local/' + asset.name));
  }, assets);
  const tap = name => page.getByRole('button', { name, exact: true }).tap();
  await tap('Songs');
  await page.getByRole('searchbox').fill('Auld Lang Syne');
  await page.getByLabel('Arrangement for Auld Lang Syne').selectOption({ index: 1 });
  await tap('Free play Auld Lang Syne');
  await page.locator('.cue').waitFor();
  await page.evaluate(async () => {
    // Distinguish a missing attack from a late readout or a worker
    // recovery on a failed run. This test uses only the virtual input.
    window.songTrace = [];
    const start = performance.now();
    const observe = () => {
      const state = [document.querySelector('.coach-button')?.dataset.listener,
        ...['.cue', '.heard', '.feedback'].map(s => document.querySelector(s)?.textContent)].join(' | ');
      if (state !== window.songTrace.at(-1)?.state) {
        window.songTrace.push({ ms: Math.round(performance.now() - start), state });
      }
    };
    new MutationObserver(observe).observe(document.body, {
      subtree: true, attributeFilter: ['data-listener'], childList: true, characterData: true,
    });
    observe();
    const audio = new AudioContext();
    const input = audio.createMediaStreamDestination();
    window.track = input.stream.getAudioTracks()[0];
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: async () => { await audio.resume(); return input.stream; } },
    });
    const pcm = new Int16Array(await (await fetch('/upright')).arrayBuffer());
    const chord = audio.createBuffer(1, pcm.length / 2, 24000);
    chord.copyToChannel(Float32Array.from({ length: chord.length }, (_, i) => pcm[i * 2] / 32768), 0);
    const sample = async name => audio.decodeAudioData(await (await fetch('samples/' + name + '.mp3')).arrayBuffer());
    const [lower, upper, octave] = await Promise.all([sample('Fs3'), sample('Ds4'), sample('Fs4')]);
    const play = (buffer, at, shift = 0) => {
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = 2 ** (shift / 12);
      const gain = audio.createGain();
      source.connect(gain).connect(input);
      if (shift) {
        gain.gain.setValueAtTime(1, at + .37);
        gain.gain.linearRampToValueAtTime(0, at + .48);
      }
      source.start(at);
      if (shift) source.stop(at + .49);
    };
    window.extra = () => play(chord, audio.currentTime);
    window.retry = () => {
      const at = audio.currentTime + .12;
      play(lower, at, 1);
      play(upper, at + .16, -1);
    };
    window.checkOctave = keys => {
      const at = audio.currentTime + .12;
      if (keys !== 'upper') play(lower, at, 1);
      if (keys !== 'lower') play(octave, at, 1);
    };
  });
  await tap('Allow microphone');
  const quiet = page.getByText('Stay quiet for a moment');
  await quiet.waitFor();
  await quiet.waitFor({ state: 'hidden' });
  const active = ".coach-button[data-listener='active']";
  await page.waitForSelector(active, { timeout: 45000 });
  const cue = () => page.locator('.cue').textContent();
  const heard = () => page.locator('.heard').textContent();
  const start = await cue();
  assert.match(start, /G3 D4/);
  await page.evaluate(() => window.extra());
  // Leave the full recording and the last possible look on the mic clock.
  await page.waitForTimeout(2050);
  assert.equal(await cue(), start);
  assert.equal(await heard(), 'Heard G3 A♯3 D4');
  assert.equal(await page.locator(active).count(), 1);
  const feedback = await page.locator('.feedback').textContent();
  await page.evaluate(() => window.retry());
  await page.waitForFunction(start => document.querySelector('.cue').textContent !== start, start, { timeout: 3000 });
  assert.match(await cue(), /G3 G4/);
  assert.equal(await heard(), 'Heard G3 D4');
  assert.equal(await page.locator(active).count(), 1);
  // The next two steps have identical notes. Inspect the score marker
  // so a false advance cannot hide behind an unchanged text label.
  const marker = () => page.locator('.score-marker').evaluate(el => el.style.left);
  const beforeOctave = await marker();
  assert.ok(beforeOctave);
  await page.evaluate(keys => window.checkOctave(keys), octave);
  await page.waitForTimeout(1600);
  const afterOctave = await marker();
  if (octave === 'complete') {
    assert.notEqual(afterOctave, beforeOctave, 'the first complete octave did not advance');
    assert.match(await cue(), /G3 G4/);
    assert.equal(await heard(), 'Heard G3 G4');
  } else {
    assert.equal(afterOctave, beforeOctave, 'a single note advanced the G3 G4 step');
  }
  if (mode === '--stall') {
    await page.evaluate(() => { window.lag = true; });
    await page.waitForTimeout(220);
  }
  await page.evaluate(() => window.checkOctave('complete'));
  await page.waitForFunction(left => document.querySelector('.score-marker').style.left !== left,
    afterOctave, { timeout: 3000 });
  assert.equal(await heard(), 'Heard G3 G4');
  if (mode === '--stall') assert.equal(await page.evaluate(() => window.rechecks), 1);
  assert.equal(await page.locator(active).count(), 1);
  await tap('Back');
  await page.waitForFunction(() => window.track.readyState === 'ended');
  const extras = await page.evaluate(() => JSON.parse(localStorage.getItem('practice-v1'))[0].extra);
  assert.deepEqual(extras, feedback.includes('Leave out') ? { 58: 1 } : {});
  assert.deepEqual(errors, []);
  await reportTimings(page);
  console.log('Verified the extra key, retry,', octave, 'then complete octave, and microphone shutdown.', feedback);
} catch (error) {
  const trace = await page?.evaluate(() => window.songTrace).catch(() => null);
  if (trace?.length) console.table(trace.slice(-12));
  await reportTimings(page);
  throw error;
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}

async function reportTimings(page) {
  const times = await page?.evaluate(() => window.frameTimes).catch(() => null);
  if (times) console.table(Object.entries(times).filter(([, ms]) => ms.length).map(([session, ms]) => ({
    session, frames: ms.length,
    meanMsPer32: Math.round(ms.reduce((sum, t) => sum + t, 0) * 10 / ms.length) / 10,
    p95Ms: ms.sort((a, b) => a - b)[Math.ceil(ms.length * .95) - 1],
  })));
}
