import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const wrong = { verdict: 'wrong', missing: [64], wrong: [65], unchecked: [] };

test('coach corrects a miss, restarts after two, and releases after three clean passes', async () => {
  await withPage(async (page, url, errors) => {
    await page.goto(url + '/?test');
    await click(page, 'Songs');
    await click(page, 'Free play Ode to Joy');
    await page.waitForFunction(() => window.__test);
    await page.getByRole('radio', { name: 'Right' }).click();
    await click(page, 'Coach');
    await page.getByText('Repeat tricky bars').click();
    await page.getByText('Show next notes').click();
    await click(page, 'Done');
    const cue = page.locator('.cue');
    assert.equal(await cue.textContent(), 'Bar 1');
    const miss = () => page.evaluate((v) => window.__test.verdict(v), wrong);
    await miss();
    assert.match(await page.locator('.feedback').textContent(), /down 1 semitone to E4/);
    assert.match(await cue.textContent(), /Next E4/);
    await miss();
    assert.equal(await page.locator('.status-loop').textContent(), 'Loop: 0 of 3');
    await page.evaluate(() => {
      for (let i = 0; i < 12; i++)
        window.__test.verdict({ verdict: 'right', missing: [], wrong: [], unchecked: [] });
    });
    assert.equal(await cue.textContent(), 'Bar 2');
    assert.equal(await page.locator('.status-loop').textContent(), 'Loop: 3 of 3');
    assert.deepEqual(errors, []);
  });
});

test('touch chords wait for every key, settings persist and Hear note uses sampled audio', async () => {
  await withPage(async (page, url, errors) => {
    await page.goto(url + '/?test');
    page.setDefaultTimeout(8000);
    await click(page, 'Songs');
    await click(page, 'Practice Ode to Joy');
    await page.locator('.study-panel').locator('.chapter button').nth(3).click();
    await click(page, 'Start with screen keys');
    await page.waitForFunction(() => window.__test);
    await click(page, 'Controls');
    await click(page, 'Coach');
    assert.equal(await page.getByRole('checkbox', {name: /Practice keyboard/}).isChecked(), true);
    await page.getByText('Falling notes').click();
    await click(page, 'Done');
    await click(page, 'C3');
    assert.equal(await page.locator('.keyboard .pressed').textContent(), 'C3');
    await click(page, 'E4');
    assert.equal(await page.locator('.cue').textContent(), 'Bar 1 · Next E4');
    await page.evaluate(async () => {
      await (await import('/js/audio/playback.js')).loadPiano();
      window.buffers = 0;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.buffers++;
        return start.apply(this, args);
      };
    });
    await click(page, 'Hear note');
    await page.waitForFunction(() => window.buffers === 1, null, { timeout: 3000 });
    await click(page, 'Back');
    await page.reload();
    await click(page, 'Resume lesson');
    await click(page, 'Start with screen keys');
    await page.locator('.keyboard .target').first().waitFor();
    assert.equal(await page.locator('.keyboard .target').count(), 2);
    await page.getByLabel('Practice mode').selectOption('Follow along');
    await click(page, 'Start run');
    await page.locator('.fall').first().waitFor({ state: 'attached' });
    await click(page, 'End run');
    assert.deepEqual(errors, []);
  });
});

test('search ignores accents and favourites survive reload', async () => {
  await withPage(async (page, url) => {
    await page.goto(url + '/?test');
    await click(page, 'Songs');
    await page.getByRole('searchbox').fill('frere');
    await click(page, 'Favourite Frère Jacques');
    await page.reload();
    await click(page, 'Songs');
    await click(page, 'Favourites');
    await page.getByText('Frère Jacques', { exact: true }).waitFor();
    assert.equal(await page.locator('article').count(), 1);
    await click(page, 'Favourite Frère Jacques');
    assert.equal(await page.locator('article').count(), 0);
  });
});
