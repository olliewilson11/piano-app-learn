import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';
import { checkpoints } from '../../js/ui/syllabus-data.js';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
test('a theory round leads to the matching bars, previews and resumes the same skill', async () => {
  await withPage(
    async (page, url, errors) => {
      page.setDefaultTimeout(9000);
      await page.goto(url + '/?test');
      await click(page, 'Learn');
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
      await click(page, 'Start with screen keys');
      await page.waitForFunction(() => window.__test);
      await page.evaluate(() =>
        window.__test.verdict({ verdict: 'right', unchecked: [], missing: [], wrong: [] }),
      );
      await click(page, 'Exercise');
      await click(page, 'Back to theory');
      assert.equal(await page.getByLabel('Theory topic').inputValue(), 'Intervals');
      await page.reload();
      await click(page, 'Resume lesson');
      await page.getByText(/Skip to My Lou · Bars 1–3 · Right hand/).waitFor();
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

// Keep all three stages of every skill together. A separate browser per
// level isolates saved progress and identifies which set of scores failed.
for (const [level, drills] of Object.entries(Object.groupBy(checkpoints, l => l.level))) {
  const name = `standalone skill drills open the intended bars and save all ${drills.length} ${level} checkpoints`;
  test(name, { timeout: 200000 }, async () => {
    await withPage(async (page, url, errors) => {
      page.setDefaultTimeout(9000);
      await page.goto(url + '/?test');
      for (const l of drills) {
        if (l.stage === 'Guided') {
          await page.evaluate((topic) => {
            const state = { library: { ...history.state.library, page: 'Skill', topic } };
            history.replaceState(state, '');
            dispatchEvent(new PopStateEvent('popstate', { state }));
          }, l.slug);
          await page.getByRole('heading', { name: l.question, exact: true }).waitFor();
          await click(page, l.options[0]);
        }
        await page.locator('.syllabus-stages [aria-pressed="true"]').filter({ hasText: l.stage }).waitFor();
        if (l.independent) assert.equal(await page.getByRole('button', { name: 'Hear passage' }).count(), 0);
        await click(page, 'Play passage');
        await page.getByRole('dialog', { name: 'Lesson instructions' }).waitFor();
        await click(page, 'Start with screen keys');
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
        else {
          await click(page, 'Finish exercise');
          await page.getByText('Lesson complete ✓', { exact: true }).waitFor();
        }
      }
      assert.deepEqual(errors, []);
    });
  });
}

test('old bookmarks open Piano year and every Theory topic links to a real passage', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(7000);
    await page.goto(url + '/?test#syllabus');
    await page.getByText(/All 52 weeks/).waitFor();
    for (const section of ['Learn', 'Progress']) {
      await click(page, section);
      assert.doesNotMatch(await page.locator('body').innerText(), /syllabus|48 lessons|144 playing/i);
      await page.getByText(/260 sessions/).first().waitFor();
    }
    await click(page, 'Learn');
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

test('a saved independent attempt stays open after reload and ends at its own exercise', async () => {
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
        await click(page, 'Start with screen keys');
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
      await click(page, 'Learn');
      await click(page, 'Theory');
      await click(page, 'Open lesson');
      const failed = await attempt(true);
      assert.doesNotMatch(failed.cue + failed.hint, /C4|Next/);
      assert.equal(failed.result.lessonPassed, false);
      assert.equal(failed.result.lesson, solo.id);
      await page.getByText(/89% accuracy.*Focus on bar 1/).waitFor();
      await page.reload();
      await click(page, 'Learn');
      await click(page, 'Theory');
      await click(page, 'Open lesson');
      await page.getByText('Playing checkpoints · 2 / 3').waitFor();
      assert.equal((await attempt(false)).result.lessonPassed, true);
      await click(page, 'Finish exercise');
      await page.getByText('Lesson complete ✓', { exact: true }).waitFor();
      assert.equal(await page.getByText('Next lesson', { exact: true }).count(), 0);
      await click(page, 'Back to theory');
      await page.getByLabel('Theory topic').waitFor();
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});
