import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const click = (page, name) => button(page, name).click();

test('phone navigation preserves filters and the current weekly exercise across Back', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(9000);
    await page.goto(url + '/?test');
    await click(page, 'Songs');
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
    await click(page, 'Learn');
    await page.locator('.year-map > summary').click();
    await page.locator('.week-choice').nth(1).click();
    await page.locator('.year-tab').nth(2).click();
    await page.locator('.year-plan summary').last().click();
    await click(page, 'Open related lesson');
    assert.equal(await page.locator('nav [aria-current]').innerText(), 'Learn');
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
    await click(page, 'Learn');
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
    await click(page, 'Songs');
    await click(page, 'Free play Ode to Joy');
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

test('each tab owns one destination and Home starts actual activities on a phone', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(9000);
    await page.goto(url + '/?test');
    const main = page.getByRole('navigation', { name: 'Main' });
    const active = async (name) => {
      await main.getByRole('button', { name, exact: true }).waitFor();
      assert.deepEqual(await main.locator('[aria-current="page"]').allTextContents(), [name]);
      assert.deepEqual(await main.locator('button').allTextContents(), ['Home', 'Learn', 'Songs', 'Progress']);
    };
    await active('Home');
    const home = page.locator('.overview');
    assert.equal(await home.getByRole('button', {
      name: /^(Home|Learn|Courses|Songs|Progress|Favourites|My music|Practice|Free play|Theory|Keyboard)$/,
    }).count(), 0);
    await click(page, 'Start session');
    await page.locator('.first-studio[open]').waitFor();
    await click(page, 'Save & exit');
    await active('Learn');
    await click(page, 'Theory');
    await page.getByLabel('Theory topic').selectOption('Intervals');
    await click(page, 'Songs');
    await active('Songs');
    await click(page, 'Favourite Neon Tide');
    await click(page, 'Favourites');
    await page.getByRole('searchbox').fill('Neon Tide');
    const edition = page.getByLabel('Arrangement for Neon Tide');
    await edition.selectOption({ label: 'Easy' });
    await click(page, 'Progress');
    await active('Progress');
    await click(page, 'Learn');
    await active('Learn');
    assert.equal(await page.getByLabel('Theory topic').inputValue(), 'Intervals');
    await click(page, 'Songs');
    await active('Songs');
    assert.equal(await button(page, 'Favourites').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByRole('searchbox').inputValue(), 'Neon Tide');
    assert.equal(await edition.locator(':checked').innerText(), 'Easy');
    await click(page, 'Neon Tide');
    await page.locator('.score svg').first().waitFor();
    assert.equal(await page.locator('.lesson-panel').count(), 0);
    assert.equal(await page.getByLabel('Practice mode').locator(':checked').innerText(), 'Note by note');
    await click(page, 'Back');
    await active('Songs');
    await click(page, 'Practice Neon Tide');
    await page.getByRole('dialog', { name: 'Song course' }).getByText(/Easy ·/).first().waitFor();
    await click(page, 'Close');
    await click(page, 'Home');
    await active('Home');
    await click(page, 'Start lesson');
    await page.getByRole('heading', { name: 'Find your five notes' }).waitFor();
    await click(page, 'Back to Home');
    await active('Home');
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('old generated song lessons and written lessons retain separate checks in one Practice dialog', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(8500);
    await page.addInitScript(() => {
      localStorage.setItem('song-lessons-v1', JSON.stringify({ 'starter#auto0': 1, 'starter#0': 2 }));
      localStorage.setItem('practice-v1', JSON.stringify([{
        id: 'starter', title: 'Ode to Joy', date: Date.now(), mode: 'Learn', hand: 'right', bpm: 52,
        lesson: 'starter#auto0', lessonPassed: true, clean: 4, errors: {},
        section: { id: 'starter#auto0', hand: 'right', number: 1, total: 7, start: 1, end: 4 },
      }]));
    });
    await page.goto(url + '/?test');
    await click(page, 'Songs');
    await click(page, 'In progress');
    await click(page, 'Practice Ode to Joy');
    const plan = page.getByLabel('Lesson plan');
    await plan.waitFor();
    assert.equal(await plan.inputValue(), 'auto');
    const chapter = page.locator('.chapter:has(button.primary) strong');
    assert.match(await chapter.textContent(), /^2\. Place the bass/);
    await plan.selectOption('written');
    assert.match(await chapter.textContent(), /^2\. Walk back down/);
    await click(page, 'Start lesson');
    await page.getByRole('heading', { name: 'Walk back down' }).waitFor();
    assert.deepEqual(errors, []);
  });
});

test('on slow loads, starting a Home lesson shows progress above the phone bar', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(9000);
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    await page.route('**/pieces/starter.musicxml', async (route) => {
      await pending;
      await route.continue();
    });
    await page.goto(url + '/?test');
    await button(page, 'Play song').waitFor();
    await click(page, 'Start lesson');
    try {
      const status = page.getByText('Opening Ode to Joy', { exact: true });
      await status.waitFor();
      const rect = await status.boundingBox();
      const bar = await page.getByRole('navigation', { name: 'Main' }).boundingBox();
      assert.ok(rect.y + rect.height <= bar.y + 1);
      assert.equal(await button(page, 'Start with screen keys').count(), 0);
    } finally {
      release();
    }
    const dialog = page.getByRole('dialog', { name: 'Lesson instructions' });
    await dialog.getByRole('button', { name: 'Start with screen keys', exact: true }).click();
    await page.locator('.keyboard .white').first().waitFor();
    assert.deepEqual(errors, []);
  }, { mobile: true });
});
