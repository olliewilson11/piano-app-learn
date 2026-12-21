import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const tap = (page, name) => page.getByRole('button', { name, exact: true }).tap();

async function openOnPhone(page, baseUrl) {
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } });
    // The live context never starts, even after a tap.
    window.AudioContext = class extends AudioContext {
      get state() {
        return 'suspended';
      }
      resume() {
        return new Promise(() => {});
      }
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      window.audio = this;
      if (window.blockNext) {
        window.blockNext = false;
        return Promise.reject(new DOMException('Tap required', 'NotAllowedError'));
      }
      return play.call(this);
    };
  });
  await page.goto(baseUrl + '/?test');
  await tap(page, 'Library');
}

async function checkMusic(page) {
  await page.waitForFunction(() => window.audio?.currentTime > 0.15 && !audio.paused);
  const peak = await page.evaluate(async () => {
    const bytes = await (await fetch(audio.src)).arrayBuffer();
    const pcm = new Int16Array(bytes, 44);
    return Math.max(...pcm.subarray(0, 20000).map(Math.abs));
  });
  assert.ok(peak > 100, 'the recording contains notes beyond the silent unlock tap');
  assert.equal(await page.evaluate(() => navigator.audioSession.type), 'playback');
}

test('Preview and both Listen buttons play on a phone with stalled Web Audio and missing samples', async () => {
  await withPage(
    async (page, baseUrl, errors) => {
      await page.route('**/samples/*.mp3', () => {});
      await openOnPhone(page, baseUrl);
      await tap(page, 'Preview Neon Tide');
      await checkMusic(page);
      await tap(page, 'Preview Neon Tide');
      await page.waitForFunction(() => audio.paused && !audio.src);
      await tap(page, 'Listen');
      await checkMusic(page);
      await tap(page, 'Stop');
      await page.waitForFunction(() => audio.paused && !audio.src);
      await tap(page, 'Listen');
      await checkMusic(page);
      await tap(page, 'Stop');
      await page.waitForFunction(() => audio.paused && !audio.src);
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

test('after Safari blocks a new source, the user can cancel or start the piano with a fresh tap', async () => {
  await withPage(
    async (page, baseUrl, errors) => {
      await openOnPhone(page, baseUrl);
      await tap(page, 'Preview Neon Tide');
      await checkMusic(page);
      await tap(page, 'Preview Neon Tide');
      await page.evaluate(() => {
        window.blockNext = true;
      });
      await tap(page, 'Listen');
      await tap(page, 'Cancel');
      await page.waitForFunction(() => audio.paused && !audio.src);
      await page.evaluate(() => {
        window.blockNext = true;
      });
      await tap(page, 'Listen');
      await tap(page, 'Play sound');
      await checkMusic(page);
      await tap(page, 'Stop');
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

test('the score follows the media clock across a long piece and returns to rest at the end', async () => {
  await withPage(
    async (page, baseUrl, errors) => {
      await openOnPhone(page, baseUrl);
      await page.evaluate(async () => {
        const { primePlayback, playSteps } = await import('/js/audio/playback.js');
        primePlayback({ song: true });
        const steps = [0, 89, 90, 90.5].map((t) => ({ t: t / 4, notes: [{ midi: 60, duration: 0.25 }] }));
        window.markers = [];
        playSteps(steps, { song: true, bpm: 60, onStep: (step) => markers.push(step.t * 4) }).then(() => {
          window.finished = true;
        });
      });
      await checkMusic(page);
      assert.deepEqual(await page.evaluate(() => markers), [0]);
      await page.evaluate(() => {
        audio.currentTime = 89.8;
      });
      await page.waitForFunction(() => window.finished);
      assert.deepEqual(await page.evaluate(() => markers), [0, 89, 90, 90.5]);
      assert.equal(await page.evaluate(() => audio.paused && !audio.src), true);
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});
