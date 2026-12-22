import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const right = { verdict: 'right', missing: [], wrong: [], unchecked: [] };

async function openLibrary(page, baseUrl) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(baseUrl + '/index.html?test=1');
  await page.getByRole('button', { name: 'Songs', exact:true }).click();
  await page.getByRole('heading', { name: /Song library|My music/ }).waitFor();
  await page.locator('.piece-open').first().waitFor();
}
/** The same, with the shelves of the library drawn. */
async function openShelves(page, baseUrl) {
  await openLibrary(page, baseUrl);
  await page.locator('.shelf-piece').nth(30).waitFor();
}
async function waitForPlayer(page) {
  await page.waitForFunction(() => window.__test && document.querySelector('.score svg')
    && getComputedStyle(document.querySelector('.score-marker')).display !== 'none');
}
const text = (page, selector) => page.locator(selector).textContent();
const play = (page, count) => page.evaluate(([n, v]) => { for (let i = 0; i < n; i++) window.__test.verdict(v); }, [count, right]);

test('library includes arrangements, classics and three versions of each carol', async () => {
  await withPage(async (page, baseUrl, errors) => {
    await openShelves(page, baseUrl);
    assert.equal(await page.locator('.shelf-piece').count(),171);
    // Jingle Bells also has four generated levels, separate from the 18 arranged carols.
    const carols = page.locator('.shelf-piece:has(select option:nth-child(3):last-child)');
    assert.equal(await carols.count(), 18);
    assert.equal(await carols.locator('.genre', { hasText: 'Christmas' }).count(), 18);
    assert.equal(await carols.locator('select option').count(), 54);
    assert.deepEqual(errors, []);
  });
});

test('a carol comes in three steps, and each step opens its own music', async () => {
  await withPage(async (page, baseUrl) => {
    await openShelves(page, baseUrl);
    const row = page.locator('.shelf-piece', { hasText: 'Silent Night' });
    assert.deepEqual(await row.locator('select option').allTextContents(), ['Beginner', 'Easy', 'Intermediate']);

    await page.getByLabel('Arrangement for Silent Night').selectOption({ label: 'Beginner' });
    await page.getByRole('button', { name: 'Free play Silent Night', exact: true }).click();
    await waitForPlayer(page);
    assert.equal(await text(page, '.bar-title'), 'Silent Night: Tune');
    assert.equal(await page.locator('[data-staff="1"]').count(), 0);          // the tune alone has no left hand
    assert.equal(await text(page, '.status-clean'), 'Clean bars: 0 of 12');

    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByLabel('Arrangement for Silent Night').selectOption({ label: 'Intermediate' });
    await page.getByRole('button', { name: 'Free play Silent Night', exact: true }).click();
    await waitForPlayer(page);
    assert.equal(await text(page, '.bar-title'), 'Silent Night: Full');
    assert.ok(await page.locator('[data-staff="1"]').count() > 40);
  });
});

test('a piece that comes in one version opens from its name, a compressed file included', async () => {
  await withPage(async (page, baseUrl) => {
    await openShelves(page, baseUrl);

    await page.getByRole('button', { name: 'Minuet in G', exact: true }).click();
    await waitForPlayer(page);

    assert.equal(await text(page, '.bar-title'), 'Minuet in G');
    assert.equal(await text(page, '.status-clean'), 'Clean bars: 0 of 32');
  });
});

test('clean bars in a library piece are kept for the next time it is opened', async () => {
  await withPage(async (page, baseUrl) => {
    await openShelves(page, baseUrl);
    await page.getByRole('button', { name: 'Free play Good King Wenceslas' }).click();
    await waitForPlayer(page);
    await play(page, 4);                                                       // the first bar: four notes
    assert.match(await text(page, '.status-clean'), /^Clean bars: 1 of /);

    await openShelves(page, baseUrl);                                          // a fresh load of the page
    await page.getByRole('button', { name: 'Free play Good King Wenceslas' }).click();
    await waitForPlayer(page);

    assert.match(await text(page, '.status-clean'), /^Clean bars: 1 of /);
  });
});

test('coming back from a library piece returns to the same place in the list', async () => {
  await withPage(async (page, baseUrl) => {
    await openShelves(page, baseUrl);
    const button = page.getByRole('button', { name: 'Silent Night', exact: true });
    await button.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => document.scrollingElement.scrollTop);
    assert.ok(before > 300, `the list is long enough to scroll: ${before}`);

    await button.click();
    await waitForPlayer(page);
    await page.getByRole('button', { name: 'Back' }).click();
    await page.locator('.shelf-piece').nth(30).waitFor();

    await page.waitForFunction((top) => Math.abs(document.scrollingElement.scrollTop - top) < 4, before, { timeout: 3000 });
  });
});

test('when the shelves arrive late, the list is not pulled back to the top under the player\'s finger', async () => {
  await withPage(async (page, baseUrl) => {
    await page.setViewportSize({ width: 844, height: 280 });
    await page.route('**/pieces/library/*.json', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 700));
      await route.continue();
    });
    await openLibrary(page, baseUrl);

    await page.evaluate(() => { document.scrollingElement.scrollTop = 60; });
    await page.locator('.shelf-piece').nth(30).waitFor();

    assert.ok(await page.evaluate(() => document.scrollingElement.scrollTop) >= 50);
  });
});

test('a library piece that cannot be fetched says it needs a connection, and the list stays', async () => {
  await withPage(async (page, baseUrl) => {
    await page.route('**/library/christmas/joy-to-the-world-1-tune.musicxml', (route) => route.abort());
    await openShelves(page, baseUrl);

    await page.getByLabel('Arrangement for Joy to the World').selectOption({ label: 'Beginner' });
    await page.getByRole('button', { name: 'Free play Joy to the World', exact: true }).click();
    await page.getByText('This piece needs a connection the first time it is opened.').waitFor();

    assert.equal(await page.getByRole('heading', { name: 'Song library' }).isVisible(), true);
  });
});

test('when the library cannot be loaded the screen says so, and the player\'s own pieces still open', async () => {
  await withPage(async (page, baseUrl) => {
    await page.route('**/pieces/library/*.json', (route) => route.abort());
    await openLibrary(page, baseUrl);
    await page.getByText('The library could not be loaded.').waitFor();
    assert.equal(await page.locator('.shelf-piece').count(), 1);

    await page.getByRole('button', { name: 'Free play Ode to Joy' }).click();
    await waitForPlayer(page);
    assert.equal(await text(page, '.bar-title'), 'Ode to Joy');
  });
});

test('every piece in the library can be read and has notes to play', { timeout: 600000 }, async () => {
  await withPage(async (page, baseUrl, errors) => {
    await page.goto(baseUrl + '/test/fixtures/page.html');
    const result = await page.evaluate(async () => {
      const box = document.getElementById('score');
      Object.assign(box.style, { width: '844px', height: '262px' });
      const { ScoreView } = await import('/js/score/view.js');
      const view = new ScoreView(box);
      const files = [];
      for (const shelf of ['christmas', 'classics', 'melodies', 'repertoire']) {
        const { pieces } = await (await fetch(`/pieces/library/${shelf}.json`)).json();
        for (const piece of pieces) for (const version of piece.versions ?? [piece]) files.push(version.file);
      }
      const failed = [];
      for (const file of files) {
        try {
          const steps = await view.load(await (await fetch('/pieces/' + file)).blob());
          if (steps.length < (file.includes('/repertoire/') ? 16 : file.includes('/melodies/') ? 12 : 20)) failed.push(`${file}: only ${steps.length} steps`);
        } catch (error) {
          failed.push(`${file}: ${error.cause ?? error}`);
        }
      }
      return { count: files.length, failed };
    });

    assert.equal(result.count, 18 * 3 + 3 + 22 + 110);
    assert.deepEqual(result.failed, []);
    assert.deepEqual(errors, []);
  });
});

test('difficulty and genre combine with search and select the matching arrangement', async () => {
  await withPage(async (page, baseUrl, errors) => {
    await openShelves(page, baseUrl);
    const level = page.getByRole('combobox', { name: 'Difficulty' });
    const genre = page.getByRole('combobox', { name: 'Genre / type' });
    const titles = page.locator('.shelf-name');
    await level.selectOption('Intermediate');
    assert.ok((await titles.allTextContents()).includes('Für Elise · Theme'));
    await genre.selectOption('Ragtime');
    assert.deepEqual(await titles.allTextContents(), ['The Entertainer']);
    await level.selectOption('Easy');
    assert.deepEqual(await titles.allTextContents(), ['The Entertainer']);
    await genre.selectOption('Classical');
    assert.ok((await titles.allTextContents()).includes('Minuet in G'));
    await genre.selectOption('Traditional');
    assert.ok((await titles.allTextContents()).includes('Sakura Sakura'));
    await genre.selectOption('Christmas');
    await page.getByRole('searchbox').fill('silent');
    assert.match(await page.locator('.level').innerText(), /With bass/);
    await page.getByRole('button', { name: 'Silent Night', exact: true }).click();
    await waitForPlayer(page);
    assert.equal(await text(page, '.bar-title'), 'Silent Night: With bass');
    await page.getByRole('button', { name: 'Back' }).click();
    await page.locator('.level').waitFor();
    assert.equal(await level.inputValue(), 'Easy');
    assert.equal(await genre.inputValue(), 'Christmas');
    await level.selectOption('Beginner');
    assert.match(await page.locator('.level').innerText(), /Tune/);
    await page.getByRole('button', { name: 'Clear filters' }).click();
    assert.equal(await page.getByRole('searchbox').inputValue(), 'silent');
    assert.equal(await page.locator('article select option').count(), 3);
    await page.getByRole('searchbox').fill('');
    assert.equal(await page.locator('article').count(), 171);
    assert.deepEqual(errors, []);
  });
});

test('both filters fit on a narrow phone and every displayed tag can be selected', async () => {
  await withPage(async (page, baseUrl) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await openShelves(page, baseUrl);
    await page.evaluate(() => document.fonts.ready);
    for (const field of ['Difficulty', 'Genre / type']) {
      const select = page.getByRole('combobox', { name: field });
      const rect = await select.boundingBox();
      assert.ok(rect.x >= 0 && rect.x + rect.width <= 360);
    }
    const tags = await page.locator('.level').evaluateAll(nodes =>
      nodes.map(node => [node.dataset.level, node.querySelector('.genre').textContent]));
    const options = await page.locator('.categories option').allTextContents();
    assert.equal(tags.length, 171);
    assert.ok(tags.flat().every(tag => options.includes(tag)));
  });
});
