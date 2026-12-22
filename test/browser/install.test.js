import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';
import { toneWav } from '../helpers/tone.js';

test('the manifest names the app, opens it without browser chrome and has icons of the stated sizes', { timeout: 60000 }, async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + '/index.html?test=1');

    const result = await page.evaluate(async () => {
      const link = document.querySelector('link[rel="manifest"]');
      const manifest = await (await fetch(link.href)).json();
      const icons = [];
      for (const icon of manifest.icons) {
        const bitmap = await createImageBitmap(await (await fetch(new URL(icon.src, link.href))).blob());
        icons.push({ sizes: icon.sizes, type: icon.type, drawn: `${bitmap.width}x${bitmap.height}` });
      }
      const touch = document.querySelector('link[rel="apple-touch-icon"]');
      const touchIcon = await createImageBitmap(await (await fetch(touch.href)).blob());
      return {
        name: manifest.name, display: manifest.display, start: manifest.start_url, icons,
        capable: document.querySelector('meta[name="apple-mobile-web-app-capable"]').content,
        touchIcon: `${touchIcon.width}x${touchIcon.height}`,
      };
    });

    assert.deepEqual(result, {
      name: 'Piano practice', display: 'standalone', start: './',
      icons: [{ sizes: '180x180', type: 'image/png', drawn: '180x180' }, { sizes: '512x512', type: 'image/png', drawn: '512x512' }],
      capable: 'yes', touchIcon: '180x180',
    });
  });
});

test('after one visit with a connection, the app opens and plays a piece with no connection at all', { timeout: 90000 }, async () => {
  await withPage(async (page, baseUrl, errors, { stopServer }) => {
    await page.goto(baseUrl + '/index.html');
    await page.getByRole('button', { name: 'Songs', exact:true }).waitFor();
    await page.evaluate(() => Promise.race([
      (async () => {
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) {
          await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
        }
      })(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('no service worker took charge of the page within 10 s')), 10000)),
    ]));

    await stopServer();
    await page.reload();

    await page.getByRole('button', { name: 'Songs', exact:true }).waitFor({ timeout: 10000 });
    await page.getByRole('button', { name: 'Songs', exact:true }).click();
    await page.getByRole('button', { name: 'Free play Ode to Joy' }).click();
    await page.waitForFunction(() => document.querySelector('.score svg')
      && getComputedStyle(document.querySelector('.score-marker')).display !== 'none', null, { timeout: 10000 });
    await page.getByRole('button', { name: 'Allow microphone' }).click();
    await page.getByText('Stay quiet for a moment').waitFor({ timeout: 5000 });
    assert.deepEqual(errors, []);
  }, { fakeMicWav: toneWav() });
});

test('served from a folder of a site, as GitHub Pages does, the app still loads every file and works with no connection', { timeout: 90000 }, async () => {
  await withPage(async (page, baseUrl, errors, { stopServer }) => {
    const failed = [];
    page.on('response', (response) => { if (response.status() >= 400) failed.push(response.url()); });
    await page.goto(baseUrl + '/');
    await page.getByRole('button', { name: 'Songs', exact:true }).waitFor();
    const scope = await page.evaluate(() => Promise.race([
      navigator.serviceWorker.ready.then(async (registration) => {
        if (!navigator.serviceWorker.controller) {
          await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
        }
        return new URL(registration.scope).pathname;
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('no service worker took charge of the page within 10 s')), 10000)),
    ]));
    assert.equal(scope, '/piano-app-learn/');

    await stopServer();
    await page.reload();

    await page.getByRole('button', { name: 'Songs', exact:true }).click();
    await page.getByRole('button', { name: 'Free play Ode to Joy' }).click();
    await page.waitForFunction(() => document.querySelector('.score svg')
      && getComputedStyle(document.querySelector('.score-marker')).display !== 'none', null, { timeout: 10000 });
    await page.getByRole('button', { name: 'Allow microphone' }).click();
    await page.getByText('Stay quiet for a moment').waitFor({ timeout: 5000 });
    assert.deepEqual(failed, []);
    assert.deepEqual(errors, []);
  }, { fakeMicWav: toneWav(), prefix: '/piano-app-learn' });
});

test('with no connection the shelves of the library still show, a piece opened before opens again, and one never opened says why not', { timeout: 90000 }, async () => {
  await withPage(async (page, baseUrl, errors, { stopServer }) => {
    const ready = () => page.waitForFunction(() => document.querySelector('.score svg')
      && getComputedStyle(document.querySelector('.score-marker')).display !== 'none', null, { timeout: 10000 });
    await page.goto(baseUrl + '/');
    await page.getByRole('button', { name: 'Songs', exact:true }).waitFor();
    await page.evaluate(() => Promise.race([
      (async () => {
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) {
          await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
        }
      })(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('no service worker took charge of the page within 10 s')), 10000)),
    ]));
    await page.getByRole('button', { name: 'Songs', exact:true }).click();
    await page.getByLabel('Arrangement for Silent Night').selectOption({ label: 'Beginner' });
    await page.getByRole('button', { name: 'Free play Silent Night', exact: true }).click();           // opened once, with a connection
    await ready();

    await stopServer();
    await page.reload();

    await page.getByRole('button', { name: 'Songs', exact:true }).click();
    await page.locator('.shelf-piece').nth(30).waitFor({ timeout: 10000 });
    assert.equal(await page.locator('.shelf-piece').count(),171);
    await page.getByLabel('Arrangement for Silent Night').selectOption({ label: 'Easy' });
    await page.getByRole('button', { name: 'Free play Silent Night', exact: true }).click();      // never opened
    await page.getByText('This piece needs a connection the first time it is opened.').waitFor({ timeout: 10000 });
    await page.getByLabel('Arrangement for Silent Night').selectOption({ label: 'Beginner' });
    await page.getByRole('button', { name: 'Free play Silent Night', exact: true }).click();
    await ready();
    assert.equal(await page.locator('.bar-title').textContent(), 'Silent Night: Tune');
    assert.deepEqual(errors, []);
  }, { prefix: '/piano-app-learn' });
});
