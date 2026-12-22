import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const click = (page, name) => button(page, name).click();

test('phone navigation preserves filters and the current weekly exercise across Back', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(9000);
    await page.goto(url + '/?test');
    await click(page, 'Free play');
    await page.getByRole('searchbox').fill('Neon Tide');
    await page.getByLabel('Difficulty', { exact: true }).selectOption('Advanced');
    await click(page, 'Neon Tide');
    await page.locator('.score svg').first().waitFor();
    await page.goBack();
    await button(page, 'Preview Neon Tide').waitFor();
    assert.equal(await page.getByRole('searchbox').inputValue(), 'Neon Tide');
    assert.equal(await page.getByLabel('Difficulty', { exact: true }).inputValue(), 'Advanced');
    await click(page, 'Clear filters');
    assert.equal(await page.getByLabel('Difficulty', { exact: true }).inputValue(), '');
    assert.equal(await page.getByRole('searchbox').inputValue(), 'Neon Tide');
    await click(page, 'Courses');
    await click(page, 'Start piano year');
    await page.locator('.year-map > summary').click();
    await page.locator('.week-choice').nth(1).click();
    await page.locator('.year-tab').nth(2).click();
    await page.locator('.year-plan summary').last().click();
    await click(page, 'Open related lesson');
    assert.equal(await page.locator('nav [aria-current]').innerText(), 'Courses');
    await click(page, 'Back to session');
    assert.equal(await page.locator('.year-tab').nth(2).getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('.year-week h2').textContent(), /^Week 2/);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('correct pitches get temporary accents, mistakes and reduced motion stay still', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(8500);
    await page.goto(url + '/?test');
    await click(page, 'Theory');
    await page.locator('.theory .keyboard').scrollIntoViewIfNeeded();
    const strike = (midi) => page.evaluate((n) => {
      document.querySelector('[data-midi="' + n + '"]').click();
      return document.querySelectorAll('.note-accent').length;
    }, midi);
    assert.equal(await strike(62), 0);
    assert.equal(await strike(60), 1);
    await page.locator('.note-accent').waitFor({ state: 'detached' });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await click(page, 'Next question');
    assert.equal(await strike(64), 0);
    await click(page, 'Home');
    await click(page, 'Start practice');
    await page.waitForFunction(() => window.__test);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const count = await page.evaluate(() => {
      window.__test.verdict({ verdict: 'right', missing: [], wrong: [], unchecked: [] });
      return document.querySelectorAll('.note-accent').length;
    });
    assert.equal(count, 1);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});
