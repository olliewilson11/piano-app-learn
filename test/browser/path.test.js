import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
test('preview follows the selected edition and Teach me prepares a playable passage', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(12000);
    await page.goto(url + '/?test');
    await click(page, 'Library');
    await page.getByRole('searchbox').fill('Neon Tide');
    await page.evaluate(() => {
      window.started = 0;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.started++;
        return start.apply(this, args);
      };
    });
    await click(page, 'Preview Neon Tide');
    await page.waitForFunction(() => window.started > 0);
    const preview = page.getByRole('button', { name: 'Preview Neon Tide' });
    assert.equal(await preview.textContent(), 'Stop');
    await page.getByLabel('Arrangement for Neon Tide').selectOption({ label: 'Beginner' });
    assert.equal(await preview.textContent(), 'Preview');
    await click(page, 'Teach me Neon Tide');
    await click(page, 'Start lesson');
    await click(page, 'Start');
    await page.waitForFunction(() => window.__test);
    assert.match(await page.locator('.bar-title').textContent(), /Beginner/);
    assert.equal(await page.locator('[data-staff="1"]').count(), 0);
    await page.evaluate(() => {
      for (
        let n = 0;
        n < 80 && !document.querySelector('.directions').textContent.includes('Lesson complete');
        n++
      )
        window.__test.verdict({ verdict: 'right', unchecked: [], missing: [], wrong: [] });
    });
    await click(page, 'Pieces');
    await click(page, 'Home');
    await click(page, 'Continue practice');
    await page.waitForFunction(() => window.__test);
    assert.match(await page.locator('.directions').textContent(), /^2\//);
    assert.deepEqual(errors, []);
  });
});
test('year path requires a correct theory answer and a successful performance to advance', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(10000);
    await page.goto(url + '/?test');
    await click(page, 'Courses');
    await click(page, 'Daily path');
    const play = page.getByRole('button', { name: 'Play the lesson' });
    await click(page, 'E');
    assert.ok(await play.isDisabled());
    await click(page, 'C');
    await play.click();
    await click(page, 'Start');
    await page.waitForFunction(() => window.__test);
    await page.evaluate(() => {
      for (let n = 0; n < 4; n++)
        window.__test.verdict({ verdict: 'right', unchecked: [], missing: [], wrong: [] });
    });
    await click(page, 'Daily path');
    await page.getByText('1 / 365 complete').waitFor();
    await page.getByText(/Day 2 · Answer/).waitFor();
    await page.getByLabel('Week', { exact: true }).selectOption('52');
    await page.locator('.day-content').getByText('Day 365 · Graduation').waitFor();
    assert.deepEqual(errors, []);
  });
});
test('each day has three distinct quiz answers and a playable section of the right edition', async () => {
  await withPage(async (page, url, errors) => {
    await page.goto(url + '/test/fixtures/page.html');
    const result = await page.evaluate(async () => {
      const { challenge, daySpec } = await import('/js/ui/path.js');
      const { readScore } = await import('/js/ui/song-study.js');
      const pieces = [{ id: 'starter', file: 'starter.musicxml', title: 'Ode to Joy', level: 'Beginner' }];
      for (const name of ['modern', 'melodies', 'pop', 'classics'])
        pieces.push(...(await (await fetch('/pieces/library/' + name + '.json')).json()).pieces);
      const cache = new Map(),
        fail = [];
      for (let d = 1; d <= 365; d++) {
        const spec = daySpec(d, pieces);
        if (!spec) {
          fail.push(d);
          continue;
        }
        const key = spec.p.title + spec.v.level;
        if (!cache.has(key)) cache.set(key, await readScore(spec.p, spec.v, true));
        const score = cache.get(key);
        const { card, lesson } = challenge(spec, score, d);
        if (
          new Set(card.slice(2)).size !== 3 ||
          !score.steps.some(
            (s) =>
              s.bar >= lesson.start - 1 &&
              s.bar < lesson.end &&
              s.notes.some((n) => lesson.hand === 'both' || n.staff === (lesson.hand === 'left' ? 1 : 0)),
          )
        )
          fail.push(d);
      }
      return fail;
    });
    assert.deepEqual(result, []);
    assert.deepEqual(errors, []);
  });
});
test('Premium coach receives numerical summaries only with an invite and consent', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(10000);
    const payloads = [];
    await page.route('**/api/coach', async (route) => {
      const payload = route.request().postDataJSON();
      payloads.push(payload);
      const info = {
        span: 2,
        cues: payload.bars?.map(() => 'Practise the leaps slowly.'),
        patterns: [],
        simple: [],
      };
      await route.fulfill({ json: payload.check ? { active: true } : info });
    });
    await page.goto(url + '/?test');
    await click(page, 'Library');
    await page.locator('.add').click();
    await page.getByLabel('Private coach invite').fill('test');
    await click(page, 'Check invite');
    await page.getByRole('checkbox', { name: /Use AI/ }).check();
    await page
      .locator('input[type=file]')
      .setInputFiles({
        name: 'private.mid',
        mimeType: 'audio/midi',
        buffer: Buffer.from('4d546864000000060000000100604d54726b0000000c00903c5060803c0000ff2f00', 'hex'),
      });
    await click(page, 'Teach me private');
    await page
      .getByText(/Practise the leaps slowly/)
      .first()
      .waitFor();
    assert.deepEqual(payloads, [{ check: true }, { bars: [[1, 1, 0, 0, 16]] }]);
    assert.deepEqual(errors, []);
  });
});
