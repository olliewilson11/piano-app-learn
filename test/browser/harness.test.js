import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

test('withPage serves the app shell from the repository root', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + '/index.html');
    await page.getByRole('navigation', { name: 'Main' }).waitFor();
    assert.equal(await page.title(), 'Home · Piano Practice');
  });
});
