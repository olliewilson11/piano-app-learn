import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

test('the optional lab waits for a tap, rejects invalid files and never opens the mic during a device test', async () => {
  await withPage(async (page, url, errors) => {
    const requests = [];
    await page.context().route('https://**/*', async route => {
      requests.push(route.request().url());
      await route.fulfill({
        contentType: 'application/octet-stream',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: Buffer.alloc(72799),
      });
    });
    await page.addInitScript(() => {
      window.micRequests = 0;
      navigator.mediaDevices.getUserMedia = () => { window.micRequests++; throw Error('Unexpected mic'); };
    });
    await page.goto(url + '/hearing-lab/index.html');
    assert.equal(await page.locator('#load').isVisible(), true);
    assert.equal(await page.locator('#mic').isVisible(), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(requests, []);
    await page.locator('#load').tap();
    await page.getByText(/test couldn’t run/).waitFor({ timeout: 10000 });
    assert.equal(requests.length, 1);
    assert.equal(await page.evaluate(() => window.micRequests), 0);
    assert.equal(await page.locator('#mic').isVisible(), false);
    assert.equal(await page.locator('#load').isVisible(), true);
    assert.deepEqual(errors, []);
  }, { mobile: true, prefix: '/piano-app-learn' });
});
