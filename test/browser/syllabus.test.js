import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';
import { syllabus, checkpoints } from '../../js/ui/syllabus-data.js';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
test('a theory round leads to the matching bars, previews and resumes the same skill', async () => {
  await withPage(
    async (page, url, errors) => {
      page.setDefaultTimeout(9000);
      await page.goto(url + '/?test');
      await click(page, 'Theory');
      await page.getByLabel('Theory topic').selectOption('Intervals');
      for (const [i, midi] of [62, 65, 65, 63, 60, 64, 72].entries()) {
        if (i) await click(page, 'Next question');
        await page.locator('[data-midi="' + midi + '"]').click();
      }
      await page.getByText(/7 \/ 7 first try/).waitFor();
      await page
        .locator('.song-transfer')
        .getByText(/Skip to My Lou · Bars 1–3/)
        .waitFor();
      await click(page, 'Open lesson');
      const start = page.getByRole('button', { name: 'Play passage' });
      assert.ok(await start.isDisabled());
      await click(page, 'Play D–G');
      assert.ok(await start.isDisabled());
      await click(page, 'Play D–F');
      await click(page, 'Hear passage');
      await click(page, 'Stop');
      await start.click();
      await page.getByText(/Skip to My Lou · Bars 1–3 · Right hand/).waitFor();
      await click(page, 'Start');
      await page.waitForFunction(() => window.__test);
      await page.evaluate(() =>
        window.__test.verdict({ verdict: 'right', unchecked: [], missing: [], wrong: [] }),
      );
      await click(page, 'Syllabus');
      await page.reload();
      await click(page, 'Continue practice');
      await page.getByText(/Skip to My Lou · Bars 1–3 · Right hand/).waitFor();
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

test('the full syllabus opens the intended bars and saves all 144 checkpoints', { timeout: 200000 }, async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(9000);
    await page.goto(url + '/?test');
    await click(page, 'Courses');
    await click(page, 'Start syllabus');
    for (const l of checkpoints) {
      if (l.stage === 'Guided') {
        await page.getByRole('heading', { name: l.question, exact: true }).waitFor();
        await click(page, l.options[0]);
      }
      await page.locator('.syllabus-stages [aria-pressed="true"]').filter({ hasText: l.stage }).waitFor();
      if (l.independent) assert.equal(await page.getByRole('button', { name: 'Hear passage' }).count(), 0);
      await click(page, 'Play passage');
      await page.getByRole('dialog', { name: 'Lesson instructions' }).waitFor();
      await click(page, 'Start');
      await page.waitForFunction(() => window.__test);
      assert.equal(await page.getByLabel('Playback tempo').inputValue(), String(l.bpm));
      if (l.independent) {
        assert.equal(await page.getByRole('button', { name: 'Hear note' }).count(), 0);
        assert.equal(await page.getByRole('button', { name: 'Listen', exact: true }).count(), 0);
        assert.doesNotMatch(await page.locator('.cue').textContent(), /Next/);
      }
      const result = await page.evaluate(() => {
        const dialog = document.querySelector('.lesson-panel');
        for (let i = 0; i < 800 && !dialog.open; i++)
          window.__test.verdict({ verdict: 'right', unchecked: [], missing: [], wrong: [] });
        return JSON.parse(localStorage.getItem('practice-v1') || '[]')[0];
      });
      assert.equal(result?.lesson, l.id, l.title);
      assert.equal(result.lessonPassed, true, l.title);
      assert.equal(result.hand, l.hand, l.title);
      assert.equal(result.id, l.file === 'starter.musicxml' ? 'starter' : 'library:' + l.file);
      assert.equal(result.bars, l.end - l.start + 1, l.title);
      if (l.stage === 'Guided') await click(page, 'New song');
      else if (!l.independent) await click(page, 'Independent check');
      else if (l.number < syllabus.length) await click(page, 'Next lesson');
    }
    await click(page, 'Review syllabus');
    await page.getByText('All lessons · 48 / 48').waitFor();
    await click(page, 'Courses');
    await page.getByText('Syllabus complete').waitFor();
    assert.deepEqual(errors, []);
  });
});

test('every Theory topic and reading skill links to a real passage, and a direct syllabus link resumes', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(7000);
    await page.goto(url + '/?test#syllabus');
    await page.getByText('All lessons · 0 / 48').click();
    await page.locator('.syllabus-outline summary').filter({ hasText: 'Advanced' }).click();
    await click(page, '48. Perform Neon Tide');
    await page
      .locator('.syllabus-song')
      .getByText(/Neon Tide · Bars 1–16/)
      .waitFor();
    await page.reload();
    await click(page, 'Courses');
    await click(page, 'Continue syllabus');
    await page.getByRole('heading', { name: '48. Perform Neon Tide' }).waitFor();
    await click(page, 'Theory');
    const transfer = page.locator('.song-transfer');
    const topic = page.getByLabel('Theory topic');
    for (const name of await topic.locator('option').allTextContents()) {
      await topic.selectOption(name);
      await transfer.getByText(/ · Bars? \d/).waitFor();
      if (name === 'Scales' || name === 'Arpeggios') {
        const type = page.getByLabel('Scale type');
        for (const form of await type.locator('option').allTextContents()) {
          await type.selectOption(form);
          await transfer.getByText(/ · Bars? \d/).waitFor();
        }
      }
      if (name === 'Sight-reading') {
        const level = page.getByLabel('Practice level');
        for (const value of await level.locator('option').allTextContents()) {
          await level.selectOption(value);
          const skill = page.getByLabel('Reading skill');
          for (const part of await skill.locator('option').allTextContents()) {
            await skill.selectOption(part);
            await transfer.getByText(/ · Bars? \d/).waitFor();
          }
        }
      }
    }
    assert.deepEqual(errors, []);
  });
});

test('an independent attempt below 90% stays open after reload and a later review preserves the current lesson', async () => {
  await withPage(
    async (page, url, errors) => {
      page.setDefaultTimeout(8000);
      await page.goto(url + '/?test');
      const [first, second, solo] = checkpoints;
      await page.evaluate(
        ([a, b]) =>
          localStorage.setItem('song-lessons-v1', JSON.stringify({ [a.id]: Date.now(), [b.id]: Date.now() })),
        [first, second],
      );
      const attempt = async (wrong) => {
        await click(page, 'Play passage');
        await click(page, 'Start');
        await page.waitForFunction(() => window.__test);
        return page.evaluate((wrong) => {
          if (wrong) window.__test.verdict({ verdict: 'wrong', missing: [60], wrong: [64], unchecked: [] });
          const cue = document.querySelector('.cue').textContent;
          const hint = document.querySelector('.feedback').textContent;
          for (let i = 0; i < 8; i++)
            window.__test.verdict({ verdict: 'right', wrong: [], missing: [], unchecked: [] });
          const result = JSON.parse(localStorage.getItem('practice-v1'))[0];
          return { cue, hint, result };
        }, wrong);
      };
      await click(page, 'Courses');
      await click(page, 'Start syllabus');
      const failed = await attempt(true);
      assert.doesNotMatch(failed.cue + failed.hint, /C4|Next/);
      assert.equal(failed.result.lessonPassed, false);
      assert.equal(failed.result.lesson, solo.id);
      await page.getByText(/89% accuracy.*Focus on bar 1/).waitFor();
      await page.reload();
      await click(page, 'Courses');
      await click(page, 'Continue syllabus');
      await page.getByText('Playing checkpoints · 2 / 3').waitFor();
      assert.equal((await attempt(false)).result.lessonPassed, true);
      await click(page, 'Next lesson');
      await page.getByRole('heading', { name: '2. Keep four steady beats' }).waitFor();
      await page.evaluate((id) => {
        const key = 'song-lessons-v1';
        const done = JSON.parse(localStorage.getItem(key));
        done[id] -= 8 * 86400000;
        localStorage.setItem(key, JSON.stringify(done));
      }, solo.id);
      await click(page, 'Courses');
      await page.locator('.syllabus-review button').click();
      await page.locator('.syllabus-stages [aria-pressed=true]').filter({ hasText: 'Independent' }).waitFor();
      await click(page, 'Courses');
      await click(page, 'Continue syllabus');
      await page.getByRole('heading', { name: '2. Keep four steady beats' }).waitFor();
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});
