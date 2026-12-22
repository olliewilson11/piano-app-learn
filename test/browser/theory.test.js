import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const topic = (page, name) => page.getByLabel('Theory topic').selectOption(name);
test('Theory explains naming, teaches minor forms and saves a completed drill', async () => {
  await withPage(
    async (page, url, errors) => {
      page.setDefaultTimeout(9000);
      await page.goto(url + '/?test');
      await click(page, 'Learn');
      await click(page, 'Theory');
      await page.getByText('Explore with sound').click();
      await page.getByText(/Its first C is C1/).waitFor();
      await topic(page, 'Intervals');
      await page.getByText(/A minor third spans three semitones/).waitFor();
      await page.getByText('Explore with sound').click();
      await click(page, 'Minor · C–E♭');
      await click(page, 'Scales');
      await page.getByLabel('Scale type').selectOption('melodic minor');
      await page.getByLabel('Tonic', { exact: true }).selectOption('A');
      await page.getByText(/F♯ · G♯ · A · G · F/).waitFor();
      await click(page, 'Arpeggios');
      await page.getByLabel('Scale type').selectOption('minor');
      await click(page, 'D3');
      await page.getByText(/Move down 2 semitones/).waitFor();
      for (const note of ['C3', 'E♭3', 'G3', 'C4', 'G3', 'E♭3', 'C3']) await click(page, note);
      await page.getByText('6 / 7 notes correct first try').waitFor();
      await click(page, 'Progress');
      await page.locator('.task strong').filter({ hasText: 'Arpeggios' }).waitFor();
      await click(page, 'Retry topic');
      assert.equal(await page.getByLabel('Scale type').inputValue(), 'minor');
      await page.getByLabel('Scale type').selectOption('major');
      await click(page, 'Practise with score');
      await page.locator('.score svg').first().waitFor();
      assert.match(await page.locator('.bar-title').innerText(), /C major arpeggio/);
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});
test('level guide opens sight-reading in Performance and scores a timed run', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(10000);
    await page.goto(url + '/?test');
    await click(page, 'Learn');
    await click(page, 'Theory');
    await click(page, 'Level guide');
    await page.getByLabel('Practice level').selectOption('Easy');
    await page.getByLabel('Reading skill').selectOption('Two sharps');
    await click(page, 'F♯ and C♯');
    await page.getByText(/Correct. F♯/).waitFor();
    const start = page.getByRole('button', { name: 'Start sight-reading test' });
    assert.notEqual(
      ...(await start.evaluate((b) => [getComputedStyle(b).color, getComputedStyle(b).backgroundColor])),
    );
    await page.getByLabel('Reading hand').selectOption('Both hands');
    await click(page, 'Start sight-reading test');
    await page.waitForFunction(() => window.__test);
    assert.equal(await page.getByLabel('Practice mode').inputValue(), 'Performance');
    assert.equal(await page.getByLabel('Playback tempo').inputValue(), '60');
    assert.doesNotMatch(await page.locator('.cue').textContent(), /Next/);
    await click(page, 'Back');
    await click(page, 'Sight-reading');
    await page.getByLabel('Practice level').selectOption('Beginner');
    await page.getByLabel('Reading skill').selectOption('Skips');
    await page.getByLabel('Reading hand').selectOption('Left hand');
    await click(page, 'Start sight-reading test');
    await page.waitForFunction(() => window.__test);
    await page.getByLabel('Playback tempo').selectOption('144');
    await click(page, 'Start run');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('practice-v1') || '[]')[0]?.finished);
    const record = await page.evaluate(() => JSON.parse(localStorage.getItem('practice-v1'))[0]);
    assert.equal(record.mode, 'Performance');
    assert.equal(record.hand, 'left');
    assert.equal(record.accuracy, 0);
    await page.reload();
    await click(page, 'Continue');
    await page.waitForFunction(() => window.__test);
    assert.match(await page.locator('.bar-title').innerText(), /Sight-reading · Beginner · Skips/);
    assert.deepEqual(errors, []);
  });
});

test('old reading targets carry over to the new levels and lead into the next skill', async () => {
  await withPage(
    async (page, url, errors) => {
      page.setDefaultTimeout(8000);
      await page.addInitScript(() => {
        localStorage.setItem('reading-level', JSON.stringify({ grade: 3, hand: 1 }));
        localStorage.setItem(
          'practice-v1',
          JSON.stringify(
            [1, 2, 3].map((seed) => ({
              id: 'reading1:3:left:' + seed,
              title: 'Sight-reading · Grade 3',
              mode: 'Performance',
              hand: 'left',
              finished: true,
              bpm: 60,
              accuracy: 95,
              rhythm: 90,
              errors: {},
              date: Date.now(),
              clean: 3,
            })),
          ),
        );
      });
      await page.goto(url + '/?test');
      await page.getByRole('heading', { name: 'Sight-reading · Easy · Two sharps' }).waitFor();
      await click(page, 'Learn');
      await click(page, 'Theory');
      await click(page, 'Level guide');
      const level = page.getByLabel('Practice level');
      const skill = page.getByLabel('Reading skill');
      assert.deepEqual(await level.locator('option').allTextContents(), [
        'Beginner',
        'Easy',
        'Intermediate',
        'Advanced',
      ]);
      assert.equal(await level.inputValue(), 'Easy');
      assert.equal(await skill.inputValue(), 'Two sharps');
      assert.equal(await page.getByLabel('Reading hand').inputValue(), 'Left hand');
      await page.getByText('3 / 3 scores at target').waitFor();
      await click(page, 'Next · Intermediate · Dotted rhythms');
      assert.equal(await level.inputValue(), 'Intermediate');
      assert.equal(await skill.inputValue(), 'Dotted rhythms');
      await page.getByText('0 / 3 scores at target').waitFor();
      await level.selectOption('Advanced');
      await skill.selectOption('Mixed rhythms');
      await click(page, 'Sight-reading');
      assert.equal(await skill.inputValue(), 'Mixed rhythms');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});
