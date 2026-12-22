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
test('old daily sessions reopen as regular practice and leave song courses available', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(10000);
    await page.addInitScript(() => {
      const entry = {
        id: 'starter',
        title: 'Ode to Joy',
        lesson: 'year#0',
        lessonPassed: true,
        section: { id: 'year#0', day: 1, number: 1, total: 365, hand: 'right', start: 1, end: 1 },
        date: Date.now(),
        mode: 'Learn',
        hand: 'right',
        bpm: 52,
        clean: 1,
        errors: {},
        accuracy: 100,
      };
      localStorage.setItem('practice-v1', JSON.stringify([entry]));
      localStorage.setItem('song-lessons-v1', JSON.stringify({ 'year#0': true }));
    });
    await page.goto(url + '/?test');
    await click(page, 'Continue practice');
    await page.waitForFunction(() => window.__test && document.querySelector('.score svg'));
    assert.equal(await page.locator('.lesson-button, .lesson-panel[open]').count(), 0);
    await click(page, 'Pieces');
    await click(page, 'Courses');
    await page.locator('.course[open]').waitFor();
    assert.doesNotMatch(await page.locator('body').innerText(), /daily path|day 1/i);
    await click(page, 'Browse songs');
    await page.getByRole('heading', { name: 'Song library' }).waitFor();
    assert.deepEqual(errors, []);
  });
});
// Serve each packaged edition without writing to the user's release folder.
async function serveEdition(page, url, edition) {
  await page.route(url + '/?test', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: (await response.text()).replace('content="lab"', 'content="' + edition + '"'),
    });
  });
  await page.goto(url + '/?test');
  await click(page, 'Library');
}
test('Pages lab has direct imports without a commercial prompt', async () => {
  await withPage(
    async (page, url) => {
      await page.goto(url + '/?test');
      await click(page, 'Library');
      await click(page, 'My music');
      assert.doesNotMatch(await page.locator('body').innerText(), /Premium|upgrade/i);
      const picker = page.waitForEvent('filechooser', { timeout: 5000 });
      await click(page, 'Add a piece');
      assert.ok(await picker);
    },
    { prefix: '/piano-app-learn' },
  );
});
test('private checkout can be cancelled, upgraded and reset without losing imports', async () => {
  await withPage(
    async (page, url, errors) => {
      page.setDefaultTimeout(7000);
      await serveEdition(page, url, 'preview');
      await click(page, 'Add a piece');
      await click(page, 'Continue to checkout');
      await click(page, 'Cancel');
      await click(page, 'My music');
      await click(page, 'Choose from all files');
      await click(page, 'Continue to checkout');
      await click(page, 'Confirm test upgrade');
      await page.reload();
      await click(page, 'Library');
      const picker = page.waitForEvent('filechooser');
      await click(page, 'Add a piece');
      await (
        await picker
      ).setFiles({
        name: 'saved.mid',
        mimeType: 'audio/midi',
        buffer: Buffer.from('4d546864000000060000000100604d54726b0000000c00903c5060803c0000ff2f00', 'hex'),
      });
      await click(page, 'Teach me saved');
      await page.keyboard.press('Escape');
      await click(page, 'Manage Premium');
      await click(page, 'Switch to Free');
      await click(page, 'Add a piece');
      await click(page, 'Stay on Free');
      await click(page, 'saved');
      await page.locator('.score svg').first().waitFor();
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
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
    await page.addInitScript(() => sessionStorage.setItem('preview-premium', 'active'));
    await serveEdition(page, url, 'public');
    await page.locator('.add').click();
    assert.equal(await page.getByText('Continue to checkout').count(), 0);
    await page.getByText('Have an AI coach invite?').click();
    await page.getByLabel('Private coach invite').fill('test');
    await click(page, 'Check invite');
    await page.getByRole('checkbox', { name: /Use AI/ }).check();
    await page.locator('input[type=file]').setInputFiles({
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

test('an opted-in learner can start before the model replies and keep playing through a coach outage', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(9000);
    let respond;
    const hold = new Promise((resolve) => {
      respond = resolve;
    });
    await page.route('**/api/coach', async (route) => {
      if (route.request().postDataJSON().check) return route.fulfill({ json: { active: true } });
      await hold;
      await route.fulfill({ status: 503, json: {} });
    });
    await serveEdition(page, url, 'preview');
    await click(page, 'Add a piece');
    await page.getByText('Have an AI coach invite?').click();
    await page.getByLabel('Private coach invite').fill('test');
    await click(page, 'Check invite');
    await page.getByRole('checkbox', { name: /Use AI/ }).check();
    try {
      await page.locator('input[type=file]').setInputFiles('pieces/starter.musicxml');
      await click(page, 'Teach me starter');
      await click(page, 'Start lesson');
      await click(page, 'Start');
      await page.waitForFunction(() => window.__test);
      assert.equal(await page.evaluate(() => performance.getEntriesByName('piano.import.local-ready').length), 1);
    } finally {
      respond();
    }
    await page.waitForFunction(() => performance.getEntriesByName('piano.coach.fallback').length);
    await page.evaluate(() => window.__test.verdict({ verdict: 'right', unchecked: [], wrong: [], missing: [] }));
    await click(page, 'Lesson');
    await click(page, 'Pieces');
    await click(page, 'Teach me starter');
    await page.getByRole('button', { name: 'Start lesson' }).waitFor();
    assert.deepEqual(errors, []);
  });
});
