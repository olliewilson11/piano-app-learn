import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
test('song courses limit the score, require a complete pass and persist across visits', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(7000);
    await page.goto(url + '/?test');
    await click(page, 'Songs');
    await click(page, 'Practice Ode to Joy');

    await click(page, 'Start lesson');
    await click(page, 'Start with screen keys');
    await page.waitForFunction(() => window.__test);
    await page.evaluate(() => {
      for (let i = 0; i < 4; i++)
        window.__test.verdict({ verdict: 'right', wrong: [], missing: [], unchecked: [] });
    });
    assert.match(await page.locator('.directions').innerText(), /Lesson complete/);
    await click(page, 'Back to Songs');
    await click(page, 'In progress');
    await click(page, 'Practice Ode to Joy');
    await page.locator('.study-panel').getByText(/1 \/ 6 complete/).waitFor();
    await click(page, 'Start lesson');
    await page.waitForFunction(() => window.__test && document.querySelector('.score svg'));
    assert.match(await page.locator('.directions').innerText(), /Walk back down/);
    await click(page, 'Back to Songs');
    await click(page, 'Progress');
    await page.getByText('Best correct run').waitFor();
    await page.getByLabel('All hands').selectOption('left');
    await page.getByText('No sessions match these filters.').waitFor();
    assert.deepEqual(errors, []);
  });
});
test('a local MIDI file becomes a playable score and pop is filterable', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(7000);
    await page.goto(url + '/?test');
    await click(page, 'Songs');
    await page.getByLabel('Genre / type').selectOption('Pop');
    await page.locator('article').nth(4).waitFor();
    assert.equal(await page.locator('article').count(), 17);
    await page.getByText('City Lights', { exact: true }).click();
    await page.waitForFunction(() => window.__test);
    await click(page, 'Back');
    await page.locator('input[type=file]').setInputFiles({
      name: 'local_song.mid',
      mimeType: 'audio/midi',
      buffer: Buffer.from('4d546864000000060000000100604d54726b0000000c00903c5060803c0000ff2f00', 'hex'),
    });
    await page.getByText('local song', { exact: true }).click();
    await page.locator('.score svg').first().waitFor();
    assert.deepEqual(errors, []);
  });
});
test('Free play opens scores, Practice opens song lessons and Daily workout keeps the goals', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(7000);
    await page.goto(url + '/?test');
    await page.setViewportSize({ width: 390, height: 755 });
    await click(page, 'Songs');
    await page.getByRole('heading', { name: 'Song library' }).waitFor();
    const library = page.getByRole('button', { name: 'Songs', exact: true });
    assert.equal(await library.getAttribute('aria-pressed'), 'true');
    await page.getByRole('searchbox').fill('Neon Tide');
    await page.getByRole('button', { name: 'Preview Neon Tide' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Keyboard', exact: true }).count(), 0);
    await click(page, 'Neon Tide');
    await page.waitForFunction(() => window.__test);
    assert.equal(await page.locator('.keyboard').count(), 0);
    await click(page, 'Back');
    await click(page, 'Practice Neon Tide');
    await click(page, 'Start lesson');
    await click(page, 'Start with screen keys');
    await page.locator('.keyboard .white').first().waitFor();
    await click(page, 'Back');
    assert.equal(await page.getByRole('searchbox').inputValue(), 'Neon Tide');
    await click(page, 'Learn');
    await click(page, 'Theory');
    await page.getByLabel('Theory topic').selectOption('Chords');
    for (const chord of [
      [60, 64, 67],
      [57, 60, 64],
      [53, 57, 60],
      [55, 59, 62],
      [62, 65, 69],
    ]) {
      for (const n of chord) await page.locator('[data-midi="' + n + '"]').click();
      if (chord[0] !== 62) await click(page, 'Next question');
    }
    await page.getByText(/5 \/ 5 first try/).waitFor();
    await click(page, 'Progress');
    await page.getByText('Theory results').waitFor();
    await click(page, 'Home');
    await page.getByText('Today’s goal').waitFor();
    assert.deepEqual(errors, []);
  });
});

test('all 27 guided sections can be completed in sequence', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(7000);
    await page.goto(url + '/?test');
    const click = (name) => page.getByRole('button', { name, exact: true }).click();
    await click('Songs');
    for (const name of ['Ode to Joy', 'Twinkle, Twinkle, Little Star', 'Sakura Sakura', 'Silent Night', 'Für Elise · Theme']) {
      await page.getByRole('searchbox').fill(name);
      if (name === 'Silent Night') await page.getByLabel('Arrangement for Silent Night').selectOption({ label: 'Easy' });
      await click('Practice ' + name);
      const course = page.locator('.study-panel');
      await course.locator('.chapter').first().waitFor();
      const count = await course.locator('.chapter').count();
      await course.locator('.chapter button').first().click();
      for (let j = 0; j < count; j++) {
        await click('Start with screen keys');
        await page.waitForFunction(() => window.__test);
        const msg = await page.evaluate(() => {
          const node = document.querySelector('.directions');
          const before = node.textContent;
          for (let k = 0; k < 500 && node.textContent === before; k++)
            window.__test.verdict({ verdict: 'right', missing: [], wrong: [], unchecked: [] });
          return node.textContent;
        });
        assert.match(msg, /Lesson complete/);
        if (j < count - 1) await click('Next lesson');
      }

      await click('Back to Songs');
    }
    assert.equal(
      await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('song-lessons-v1'))).length),
      27,
    );
    assert.deepEqual(errors, []);
  });
});

test('Jingle Bells opens with instructions and keeps the current note when they reopen in landscape', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(10000);
    await page.setViewportSize({ width: 844, height: 321 });
    await page.goto(url + '/?test');
    const tap = (name) => page.getByRole('button', { name, exact: true }).tap();
    await tap('Songs');
    await page.getByRole('searchbox').fill('Jingle Bells');
    await page.getByLabel('Arrangement for Jingle Bells', { exact: true }).selectOption({ label: 'Advanced' });
    await tap('Practice Jingle Bells');
    await tap('Start lesson');
    const dialog = page.getByRole('dialog', { name: 'Lesson instructions' });
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /Bars 1–3 · Right hand/);
    await tap('Score only');
    assert.equal(await dialog.isVisible(), false);
    const scoreHeight = () => page.locator('.score').evaluate((node) => node.clientHeight);
    const height = await scoreHeight();
    assert.ok(height >= 220, 'leave the score at least 220px of a 321px screen');
    await tap('Controls');
    assert.ok(await scoreHeight() < height);
    await tap('Hide controls');
    const play = () => page.evaluate(() =>
      window.__test.verdict({ verdict: 'right', missing: [], wrong: [], unchecked: [] }));
    for (let n = 0; n < 3; n++) await play();
    const blue = page.locator('[data-key][fill="#1f6feb"]');
    assert.equal(await blue.count(), 3);
    await tap('Lesson');
    await play();
    await tap('Resume');
    assert.equal(await blue.count(), 3);
    assert.match(await page.locator('.cue').textContent(), /Bar 2/);
    assert.equal(await scoreHeight(), height);
    await page.setViewportSize({ width: 390, height: 750 });
    await page.getByRole('button', { name: 'Coach' }).waitFor();
    await tap('Lesson');
    await tap('Resume');
    assert.equal(await blue.count(), 3);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});
