import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { withPage } from '../helpers/browser.js';
import { writeWav } from '../helpers/wav.js';

const PAGE = '/test/fixtures/page.html';

// Chrome plays this file as the microphone: two seconds of A4, which loops without a click.
const TONE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mic-')), 'tone.wav');
{
  const tone = new Float32Array(96000);
  for (let i = 0; i < tone.length; i++) tone[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / 48000);
  writeWav(TONE, tone, 48000);
}
const withTone = (fn) => withPage(fn, { fakeMicWav: TONE });

/** Keep the stream and the constraints of every getUserMedia call where the test can see them. */
const watchMic = (page) => page.evaluate(() => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  window.realGetUserMedia = real;
  navigator.mediaDevices.getUserMedia = async (constraints) => {
    window.asked = constraints;
    return (window.stream = await real(constraints));
  };
});
const refuseMic = (page, name) => page.evaluate((errorName) => {
  window.realGetUserMedia ??= navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('refused', errorName));
}, name);
const fact = (page, name) => page.evaluate((n) => document.querySelector(`[data-fact="${n}"]`).textContent, name);
const mount = (page) => page.evaluate(async () => {
  const { mountDiagnostics } = await import('/js/ui/diagnostics.js');
  window.diagnostics = mountDiagnostics(document.getElementById('score'));
});

test('the microphone delivers blocks of 1024 samples of what it hears, with speech processing off', async () => {
  await withTone(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await watchMic(page);

    const result = await page.evaluate(async () => {
      const { openMic } = await import('/js/listen/mic.js');
      const mic = await openMic();
      const blocks = [];
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`only ${blocks.length} blocks in 2 s`)), 2000);
        mic.onBlock((block) => {
          let squares = 0, crossings = 0;
          for (let i = 0; i < block.length; i++) {
            squares += block[i] * block[i];
            if (i > 0 && (block[i - 1] < 0) !== (block[i] < 0)) crossings++;
          }
          blocks.push({ length: block.length, float32: block instanceof Float32Array, rms: Math.sqrt(squares / block.length), crossings });
          if (blocks.length === 24) { clearTimeout(timer); resolve(); }
        });
      });
      return { sampleRate: mic.sampleRate, settings: mic.settings, asked: window.asked, blocks };
    });

    assert.ok([44100, 48000].includes(result.sampleRate), `rate ${result.sampleRate}`);
    assert.deepEqual(result.asked, { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    assert.equal(typeof result.settings, 'object');
    assert.ok(result.blocks.every((b) => b.length === 1024 && b.float32));
    // Chrome's stand-in microphone starts with a moment of silence, so the first four blocks are left out.
    const settled = result.blocks.slice(4);
    assert.equal(settled.length, 20);
    assert.ok(settled.every((b) => b.rms > 0.01), JSON.stringify(settled.map((b) => b.rms)));
    const expected = 880 * 1024 / result.sampleRate;          // A4 crosses zero 880 times a second
    assert.ok(settled.every((b) => Math.abs(b.crossings - expected) <= 2), JSON.stringify(settled.map((b) => b.crossings)));
  });
});

test('closing the microphone stops the blocks and ends every track', async () => {
  await withTone(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await watchMic(page);

    const result = await page.evaluate(async () => {
      const { openMic } = await import('/js/listen/mic.js');
      const mic = await openMic();
      let count = 0;
      mic.onBlock(() => count++);
      await new Promise((resolve) => setTimeout(resolve, 400));
      await mic.close();
      const atClose = count;
      await new Promise((resolve) => setTimeout(resolve, 400));
      return { before: atClose, after: count - atClose, states: window.stream.getTracks().map((t) => t.readyState) };
    });

    assert.ok(result.before >= 5, `blocks before closing: ${result.before}`);
    assert.equal(result.after, 0);
    assert.deepEqual(result.states, ['ended']);
  });
});

test('a refused microphone is reported as mic-denied and a missing one as mic-unavailable', async () => {
  await withTone(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    const attempt = () => page.evaluate(async () => {
      const { openMic } = await import('/js/listen/mic.js');
      try { await openMic(); return 'opened'; } catch (error) { return error.message; }
    });

    await refuseMic(page, 'NotAllowedError');
    assert.equal(await attempt(), 'mic-denied');
    await refuseMic(page, 'NotFoundError');
    assert.equal(await attempt(), 'mic-unavailable');
  });
});

test('the audio session is set for playing and recording while the microphone is open', async () => {
  await withTone(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);

    const types = await page.evaluate(async () => {
      Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });
      const { openMic } = await import('/js/listen/mic.js');
      const mic = await openMic();
      const open = navigator.audioSession.type;
      await mic.close();
      return { open, closed: navigator.audioSession.type };
    });

    assert.deepEqual(types, { open: 'play-and-record', closed: 'playback' });
  });
});

test('the app is told when the microphone stops by itself', async () => {
  await withTone(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await watchMic(page);

    const calls = await page.evaluate(async () => {
      const { openMic } = await import('/js/listen/mic.js');
      const mic = await openMic();
      let ended = 0;
      mic.onEnded(() => ended++);
      window.stream.getAudioTracks()[0].dispatchEvent(new Event('ended'));
      await mic.close();
      return ended;
    });

    assert.equal(calls, 1);
  });
});

test('the diagnostics screen shows the sample rate, the settings, the level and the note it hears', async () => {
  await withTone(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await watchMic(page);

    await mount(page);
    await page.waitForFunction(() => document.querySelector('[data-fact="notes"]')?.textContent === 'A4', null, { timeout: 5000 });

    assert.match(await fact(page, 'rate'), /^(44100|48000) Hz$/);
    assert.match(await fact(page, 'settings'), /echoCancellation: false/);
    const level = await fact(page, 'level');
    assert.match(level, /^\u2212\d+ dB$/);
    const decibels = -Number(level.match(/\d+/)[0]);
    assert.ok(decibels > -20 && decibels < -3, level);          // the test tone is 9 dB below full scale

    await page.evaluate(() => window.diagnostics.close());
    assert.deepEqual(await page.evaluate(() => window.stream.getTracks().map((t) => t.readyState)), ['ended']);
  });
});

test('with microphone access off, the diagnostics screen says so and offers to try again', async () => {
  await withTone(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await refuseMic(page, 'NotAllowedError');

    await mount(page);
    await page.getByText('Microphone access is off').waitFor({ timeout: 5000 });
    const retry = page.getByRole('button', { name: 'Try again' });
    assert.equal(await retry.isVisible(), true);

    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = window.realGetUserMedia; });
    await retry.click();
    await page.waitForFunction(() => document.querySelector('[data-fact="notes"]')?.textContent === 'A4', null, { timeout: 5000 });
    assert.equal(await retry.isVisible(), false);
  });
});

test('the diagnostics screen records ten seconds and offers them as mic-test.wav', async () => {
  await withTone(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await mount(page);
    await page.waitForFunction(() => document.querySelector('[data-fact="notes"]')?.textContent === 'A4', null, { timeout: 5000 });

    await page.getByRole('button', { name: 'Record 10 seconds' }).click();
    const link = page.locator('a[download="mic-test.wav"]');
    await link.waitFor({ timeout: 20000 });

    const clip = await page.evaluate(async () => {
      const bytes = await (await fetch(document.querySelector('a[download="mic-test.wav"]').href)).arrayBuffer();
      const view = new DataView(bytes);
      const tag = (at) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
      const frames = view.getUint32(40, true) / 2;
      let squares = 0;
      for (let i = 0; i < frames; i++) squares += (view.getInt16(44 + 2 * i, true) / 32768) ** 2;
      return { riff: tag(0), wave: tag(8), format: view.getUint16(20, true), channels: view.getUint16(22, true), bits: view.getUint16(34, true),
               rate: view.getUint32(24, true), seconds: frames / view.getUint32(24, true), size: bytes.byteLength, dataBytes: view.getUint32(40, true),
               rms: Math.sqrt(squares / frames), micRate: Number(document.querySelector('[data-fact="rate"]').textContent.split(' ')[0]) };
    });

    assert.deepEqual({ riff: clip.riff, wave: clip.wave, format: clip.format, channels: clip.channels, bits: clip.bits },
      { riff: 'RIFF', wave: 'WAVE', format: 1, channels: 1, bits: 16 });
    assert.equal(clip.rate, clip.micRate);
    assert.equal(clip.size, 44 + clip.dataBytes);
    assert.ok(Math.abs(clip.seconds - 10) <= 0.5, `clip is ${clip.seconds} s`);
    assert.ok(clip.rms > 0.1, `clip level ${clip.rms}`);
    assert.equal(await page.getByRole('button', { name: 'Record 10 seconds' }).isEnabled(), true);
  });
});
