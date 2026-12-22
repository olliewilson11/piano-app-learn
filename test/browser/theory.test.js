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
test('grade guide opens sight-reading in Performance and scores a timed run', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(10000);
    await page.goto(url + '/?test');
    await click(page, 'Theory');
    await click(page, 'Grade guide');
    await page.getByLabel('Practice level').selectOption('Grade 3');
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
    await click(page, 'Pieces');
    await click(page, 'Sight-reading');
    await page.getByLabel('Practice level').selectOption('Grade 1');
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
    await click(page, 'Continue practice');
    await page.waitForFunction(() => window.__test);
    assert.match(await page.locator('.bar-title').innerText(), /Sight-reading · Grade 1/);
    assert.deepEqual(errors, []);
  });
});
