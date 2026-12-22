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

test('live checks keep matching readings together and never tell the listener which note to omit', async () => {
  await withPage(async (page, url, errors) => {
    // Replay the real C sample three times with a scripted worker. An
    // isolated late bass partial must not erase a completed check.
    await page.route('**/js/listen/mic.js', route => route.fulfill({
      contentType: 'text/javascript',
      body: `export async function openMic() {
        return {
          sampleRate: 44100, onEnded() {}, async close() {},
          onBlock(cb) { window.playClip = () => {
            for (let i = 0; i < 50; i++) cb(new Float32Array(1024));
            const clip = window.clip;
            for (let i = 0; i < clip.length; i += 1024) cb(clip.slice(i, i + 1024));
            for (let i = 0; i < 20; i++) cb(new Float32Array(1024));
          }; },
        };
      }`,
    }));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.report = text; } } });
      window.Worker = class {
        terminate() {}
        postMessage({ type, examples, id, seq }) {
          const send = data => this.onmessage({ target: this, data });
          if (type === 'load') send({ type: 'ready' });
          if (type === 'benchmark') {
            window.clip = examples[0].samples;
            send({ type: 'results', rows: [], timings: [10] });
          }
          if (type !== 'block') return;
          const through = seq * 1024 / 44.1;
          const frames = [];
          if (seq === 69) frames.push({ at: 1600, notes: [48, 60, 64, 67], confidence: { 48: 1, 60: 1, 64: 1, 67: 1 } });
          if (seq === 92) frames.push({ at: 2112, notes: [48], confidence: { 48: .99 } });
          send({ type: 'listening', id, seq, through, frames, timings: [] });
        }
      };
    });
    await page.goto(url + '/hearing-lab/');
    await page.locator('#load').tap();
    await page.locator('#mic').tap();
    await page.waitForFunction(() => !!window.playClip);
    for (const trial of ['full', 'middle', 'bass']) {
      await page.locator('#trial').selectOption(trial);
      assert.equal(await page.locator('#combined').textContent(), '—');
      await page.evaluate(() => window.playClip());
      assert.equal(await page.locator('#combined').textContent(), 'All four notes verified');
      assert.equal(await page.locator('#model').textContent(), 'C3 C4 E4 G4');
    }
    await page.locator('#chords button').nth(1).tap();
    assert.equal(await page.locator('#combined').textContent(), '—');
    assert.equal(await page.locator('#trial').inputValue(), 'full');
    await page.locator('#mic').tap();
    await page.locator('#copy').tap();
    const report = await page.evaluate(() => window.report);
    assert.match(report, /Live · C major · Without E4/);
    assert.match(report, /Live · C major · Without C3/);
    assert.equal(report.match(/Combined · All four notes verified/g)?.length, 3);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
  }, { mobile: true, prefix: '/piano-app-learn' });
});
