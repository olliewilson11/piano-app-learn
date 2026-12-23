import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const click = (page, name) => button(page, name).click();
const states = (page) => page.evaluate(() => streams.map(s => s.getAudioTracks()[0].readyState));
const auto = (page) => page.getByRole('checkbox', { name: /Use mic for new songs/ });

async function watch(page, url, firstWeek = false) {
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.streams = [];
    window.requests = 0;
    navigator.mediaDevices.getUserMedia = async (options) => {
      window.requests++;
      if (window.deny) throw new DOMException('refused', 'NotAllowedError');
      const stream = await real(options);
      streams.push(stream);
      return stream;
    };
  });
  await page.goto(url + (firstWeek ? '/?test#piano-year' : '/?test'));
  if (!firstWeek) await click(page, 'Songs');
}

test('Free play remembers the mic across songs and reloads, releases it on Back and respects Mic off', async () => {
  await withPage(async (page, url, errors) => {
    await watch(page, url);
    await click(page, 'Free play Ode to Joy');
    await click(page, 'Allow microphone');
    await page.locator('.heard').waitFor();
    await click(page, 'Coach');
    assert.equal(await auto(page).isChecked(), true);
    await click(page, 'Done');
    await click(page, 'Back');
    await button(page, 'Free play Neon Tide').waitFor();
    assert.deepEqual(await states(page), ['ended']);
    await click(page, 'Preview Neon Tide');
    await page.getByText('Stop', { exact: true }).first().waitFor();
    assert.equal(await page.evaluate(() => requests), 1);
    await click(page, 'Free play Neon Tide');
    await page.locator('.heard').waitFor();
    assert.deepEqual(await states(page), ['ended', 'live']);
    await click(page, 'Back');
    await button(page, 'Free play Ode to Joy').waitFor();
    assert.deepEqual(await states(page), ['ended', 'ended']);
    await page.reload();
    await click(page, 'Songs');
    assert.equal(await page.evaluate(() => requests), 0);
    await click(page, 'Free play Ode to Joy');
    await click(page, 'Mic off');
    assert.deepEqual(await states(page), ['ended']);
    await click(page, 'Back');
    await click(page, 'Free play Neon Tide');
    await page.waitForFunction(() => window.__test);
    assert.equal(await button(page, 'Allow microphone').isVisible(), true);
    assert.equal(await page.evaluate(() => requests), 1);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('lessons connect on Start, allow one silent start and do not listen during instruction or demonstration', async () => {
  await withPage(async (page, url, errors) => {
    await watch(page, url);
    const lesson = async () => {
      await click(page, 'Practice Ode to Joy');
      await click(page, 'Start lesson');
      await page.locator('.directions').waitFor();
    };
    await lesson();
    await click(page, 'Start with mic');
    await page.locator('.heard').waitFor();
    await click(page, 'Back');
    await click(page, 'Practice Ode to Joy');
    await click(page, 'Listen');
    await click(page, 'Stop');
    await button(page, 'Listen').waitFor();
    assert.equal(await page.evaluate(() => requests), 1);
    await click(page, 'Back');
    await lesson();
    await click(page, 'Start without mic');
    assert.equal(await button(page, 'Allow microphone').isVisible(), true);
    await click(page, 'Back');
    await lesson();
    assert.deepEqual(await states(page), ['ended']);
    await click(page, 'Start');
    await page.locator('.heard').waitFor();
    assert.deepEqual(await states(page), ['ended', 'live']);
    await click(page, 'Coach');
    await auto(page).uncheck();
    await click(page, 'Done');
    assert.deepEqual(await states(page), ['ended', 'live']);
    await click(page, 'Back');
    await lesson();
    await click(page, 'Start');
    assert.equal(await button(page, 'Allow microphone').isVisible(), true);
    assert.equal(await page.evaluate(() => requests), 2);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('revoked permission stops automatic requests until the learner explicitly enables the mic again', async () => {
  await withPage(async (page, url, errors) => {
    await watch(page, url);
    await click(page, 'Free play Ode to Joy');
    await click(page, 'Allow microphone');
    await button(page, 'Mic off').waitFor();
    await click(page, 'Back');
    await page.evaluate(() => { window.deny = true; });
    await click(page, 'Free play Ode to Joy');
    await page.getByText('Microphone access is off').waitFor();
    await button(page, 'Try again').waitFor();
    await click(page, 'Back');
    await click(page, 'Free play Ode to Joy');
    await page.waitForFunction(() => window.__test);
    assert.equal(await page.evaluate(() => requests), 2);
    await page.evaluate(() => { window.deny = false; });
    await click(page, 'Allow microphone');
    await page.locator('.heard').waitFor();
    assert.equal(await page.evaluate(() => requests), 3);
    assert.deepEqual(errors, []);
  });
});

test('the first week remembers the mic only on lesson entry and respects a switch back to screen keys', async () => {
  await withPage(async (page, url, errors) => {
    await watch(page, url, true);
    await page.getByText(/Frère Jacques · 40 BPM/).waitFor();
    const input = page.getByLabel('Piano input');
    await click(page, 'Start lesson');
    await input.selectOption('mic');
    await page.locator('.first-studio .heard').waitFor();
    await click(page, 'Save & exit');
    await button(page, 'Resume lesson').waitFor();
    assert.deepEqual(await states(page), ['ended']);
    await click(page, 'Resume lesson');
    await page.locator('.first-studio .heard').waitFor();
    assert.equal(await input.inputValue(), 'mic');
    await input.selectOption('touch');
    await click(page, 'Save & exit');
    await click(page, 'Resume lesson');
    assert.equal(await input.inputValue(), 'touch');
    assert.deepEqual(await states(page), ['ended', 'ended']);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('a late microphone grant after leaving a song is released and never sets the preference', async () => {
  await withPage(async (page, url, errors) => {
    await watch(page, url);
    await click(page, 'Free play Ode to Joy');
    await page.evaluate(() => {
      const open = navigator.mediaDevices.getUserMedia;
      navigator.mediaDevices.getUserMedia = (opts) => new Promise(resolve => {
        window.allow = () => resolve(open(opts));
      });
    });
    await click(page, 'Allow microphone');
    await page.waitForFunction(() => window.allow);
    await click(page, 'Back');
    await button(page, 'Free play Ode to Joy').waitFor();
    await page.evaluate(() => window.allow());
    await page.waitForFunction(() => streams[0]?.getAudioTracks()[0]?.readyState === 'ended');
    await click(page, 'Free play Ode to Joy');
    await page.waitForFunction(() => window.__test);
    assert.equal(await button(page, 'Allow microphone').isVisible(), true);
    assert.deepEqual(errors, []);
  });
});

test('a slow microphone stays in room measurement until it actually receives a second of sound', async () => {
  await withPage(async (page, url, errors) => {
    await watch(page, url);
    await page.evaluate(async () => {
      const { StepListener } = await import('./js/listen/stream.js');
      const push = StepListener.prototype.push;
      window.holdAudio = true;
      StepListener.prototype.push = function(block) {
        return window.holdAudio ? [] : push.call(this, block);
      };
    });
    await click(page, 'Free play Ode to Joy');
    await click(page, 'Allow microphone');
    const measuring = page.getByText('Stay quiet for a moment');
    await measuring.waitFor();
    await page.waitForTimeout(1500);
    assert.equal(await measuring.isVisible(), true);
    assert.equal(await page.locator('.heard').isVisible(), false);
    await page.evaluate(() => { window.holdAudio = false; });
    await page.locator('.heard').waitFor();
    assert.equal(await measuring.isVisible(), false);
    assert.deepEqual(errors, []);
  });
});

test('Combined listener is opt-in, saved per device and falls back safely when the model is unavailable', async () => {
  await withPage(async (page, url, errors) => {
    const requests = [];
    await page.context().route('https://**/*', async route => {
      requests.push(route.request().url());
      await route.abort();
    });
    await watch(page, url);
    await click(page, 'Free play Ode to Joy');
    await click(page, 'Coach');
    const option = page.getByRole('checkbox', { name: 'Combined listener' });
    assert.equal(await option.isChecked(), false);
    assert.equal(requests.length, 0);
    await option.check();
    await page.getByText(/Model unavailable/).waitFor();
    assert.equal(requests.length, 1);
    assert.equal(await page.evaluate(() => window.requests), 0);
    await click(page, 'Done');
    await click(page, 'Allow microphone');
    await page.locator('.heard').waitFor();
    await page.getByText('Usual mic').waitFor();
    await click(page, 'Mic off');
    await click(page, 'Back');
    await click(page, 'Free play Neon Tide');
    await click(page, 'Coach');
    assert.equal(await option.isChecked(), true);
    await option.uncheck();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('coach')).combined), false);
    assert.equal(await page.evaluate(() => window.requests), 1);
    assert.deepEqual(errors, []);
  }, { mobile: true, prefix: '/piano-app-learn' });
});
