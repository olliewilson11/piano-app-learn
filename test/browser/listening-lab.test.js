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
    // Replay the real C sample for each prompt with a scripted worker. An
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
            send({ type: 'results', rows: [], timings: [10], optimized: true });
          }
          if (type !== 'block') return;
          const through = seq * 1024 / 44.1;
          const frames = [];
          if (seq === 69) frames.push({ at: 1600, notes: [48, 60, 64, 67], confidence: { 48: 1, 60: 1, 64: 1, 67: 1 } });
          if (seq === 92) frames.push({ at: 2112, notes: [48], confidence: { 48: .99 } });
          if (seq === 183) frames.push({ at: 4240, notes: [48, 60], confidence: { 48: 1, 60: 1 } });
          send({ type: 'listening', id, seq, through, frames, timings: [] });
        }
      };
    });
    await page.goto(url + '/hearing-lab/');
    await page.locator('#load').tap();
    await page.locator('#mic').tap();
    await page.waitForFunction(() => !!window.playClip);
    for (const [trial, right] of Object.entries({
      full: 'C4 E4 G4', top: 'C4 E4', middle: 'C4 G4', bottom: 'E4 G4', bass: 'C4 E4 G4',
    })) {
      await page.locator('#trial').selectOption(trial);
      assert.equal(await page.locator('#combined').textContent(), '—');
      assert.equal(await page.locator('#treble').textContent(), 'Right' + right);
      await page.evaluate(() => window.playClip());
      assert.equal(await page.locator('#combined').textContent(), 'All four notes verified');
      assert.equal(await page.locator('#model').textContent(), 'C3 C4 E4 G4');
    }
    // Reproduce WebKit's second verdict on the decay about 400 ms
    // after the initial strike, then try again after a real pause. A
    // later complete verdict must not overwrite an unclear retry either.
    await page.locator('#chords button').nth(1).tap();
    await page.locator('#chords button').nth(0).tap();
    await page.evaluate(async () => {
      const { ChordListener } = await import('./review.js');
      const update = ChordListener.prototype.update;
      ChordListener.prototype.update = function (frames, through) {
        const results = update.call(this, frames, through);
        if (results.length) this.tail = { at: results[0].at + 400, complete: !results[0].complete,
          unexpected: [], unresolved: [67] };
        if (this.tail && through >= this.tail.at + 500) {
          results.push(this.tail);
          this.tail = null;
        }
        return results;
      };
      window.playClip();
    });
    assert.equal(await page.locator('#combined').textContent(), 'All four notes verified');
    assert.equal(await page.locator('#model').textContent(), 'C3 C4 E4 G4');
    await page.evaluate(() => window.playClip());
    assert.match(await page.locator('#combined').textContent(), /^Unclear/);
    assert.equal(await page.locator('#model').textContent(), 'C3 C4');
    await page.locator('#chords button').nth(1).tap();
    assert.equal(await page.locator('#combined').textContent(), '—');
    assert.equal(await page.locator('#trial').inputValue(), 'full');
    await page.locator('#mic').tap();
    await page.locator('#copy').tap();
    const report = await page.evaluate(() => window.report);
    assert.match(report, /Spectrum · FFT/);
    assert.match(report, /Live · C major · Without G4/);
    assert.match(report, /A4 reference · 440 Hz · Sample rate · 44100 Hz/);
    assert.match(report, /Live · C major · Without C4/);
    assert.match(report, /Live · C major · Without E4/);
    assert.match(report, /Live · C major · Without C3/);
    assert.equal(report.match(/Combined · All four notes verified/g)?.length, 4);
    assert.match(report, /Live · C major · All four notes\nCombined · Unclear/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
  }, { mobile: true, prefix: '/piano-app-learn' });
});

test('lab drains a brief backlog without grading old notes and stops on repeated or stalled delays', async () => {
  await withPage(async (page, url, errors) => {
    await page.route('**/js/listen/mic.js', route => route.fulfill({
      contentType: 'text/javascript',
      body: `export async function openMic() {
        window.opens++;
        return {
          sampleRate: 44100, onEnded() {}, async close() { window.closes++; },
          onBlock(cb) { window.pump = n => {
            for (let i = 0; i < n; i++) cb(new Float32Array(1024));
          }; },
        };
      }`,
    }));
    await page.addInitScript(() => {
      localStorage.setItem('coach', JSON.stringify({ tuning: 432 }));
      window.opens = window.closes = window.starts = 0;
      window.Worker = class {
        postMessage({ type, id, seq, sampleRate }) {
          const send = data => this.onmessage({ target: this, data });
          if (type === 'load') send({ type: 'ready' });
          if (type === 'benchmark') send({ type: 'results', rows: [], timings: [10] });
          if (type === 'start') { window.starts++; window.modelRate = sampleRate; }
          if (type !== 'block') return;
          const through = seq * 1024 / 44.1;
          const ack = frames => send({ type: 'listening', id, seq, through, frames, timings: [] });
          if (window.delayed) {
            window.lastSent = seq;
            window.drain = () => ack([{ at: through, notes: [60], confidence: { 60: 1 } }]);
          } else ack([]);
        }
      };
    });
    await page.goto(url + '/hearing-lab/');
    await page.locator('#load').tap();
    await page.locator('#mic').tap();
    await page.waitForFunction(() => !!window.pump);
    assert.match(await page.locator('#tuning').textContent(), /432 Hz/);
    assert.ok(Math.abs(await page.evaluate(() => window.modelRate) - 44100 * 440 / 432) < 1e-6);
    const status = () => page.locator('#mic-status').textContent();
    const counts = () => page.evaluate(() => [window.opens, window.closes, window.starts]);
    const delay = () => page.evaluate(() => {
      window.delayed = false;
      window.pump(48);
      window.delayed = true;
      window.pump(60);
    });
    for (let n = 1; n <= 2; n++) {
      await delay();
      assert.match(await status(), /Catching up/);
      assert.equal(await page.evaluate(() => window.lastSent), 48 + 4);
      assert.deepEqual(await counts(), [1, 0, n]);
      await page.evaluate(() => { window.drain(); window.drain(); });
      assert.deepEqual(await counts(), [1, 0, n + 1]);
      assert.match(await status(), /Stay quiet/);
      assert.equal(await page.locator('#model').textContent(), '—');
      assert.equal(await page.locator('#combined').textContent(), '—');
    }
    await delay();
    assert.match(await status(), /fell behind/);
    assert.deepEqual(await counts(), [1, 1, 3]);
    await page.locator('#mic').tap();
    await delay();
    assert.match(await status(), /Catching up/);
    await page.locator('#chords button').nth(1).tap();
    await page.evaluate(() => window.drain());
    assert.match(await status(), /Stay quiet/);
    await delay();
    assert.match(await status(), /Catching up/);
    await page.getByText(/fell behind/).waitFor({ timeout: 6000 });
    await page.evaluate(() => window.drain());
    assert.deepEqual(await counts(), [2, 2, 5]);
    assert.deepEqual(errors, []);
  }, { mobile: true, prefix: '/piano-app-learn' });
});

test('A4 calibration uses the open mic, pauses grading and changes Coach tuning only on confirmation', async () => {
  await withPage(async (page, url, errors) => {
    await page.route('**/js/listen/mic.js', route => route.fulfill({
      contentType: 'text/javascript',
      body: `export async function openMic() {
        window.opens++;
        const handlers = new Set();
        window.input = block => handlers.forEach(cb => cb(block));
        return {
          sampleRate: 44100, onEnded() {}, async close() { handlers.clear(); },
          onBlock(cb) { handlers.add(cb); return () => handlers.delete(cb); },
        };
      }`,
    }));
    await page.addInitScript(() => {
      localStorage.setItem('coach', JSON.stringify({ tuning: 440, feedback: false }));
      window.opens = window.blocks = 0;
      window.Worker = class {
        postMessage({ type, sampleRate }) {
          const send = data => this.onmessage({ target: this, data });
          if (type === 'load') send({ type: 'ready' });
          if (type === 'benchmark') send({ type: 'results', rows: [], timings: [10] });
          if (type === 'start') window.modelRate = sampleRate;
          if (type === 'block') window.blocks++;
        }
      };
    });
    await page.goto(url + '/hearing-lab/');
    await page.locator('#load').tap();
    await page.locator('#tuning').tap();
    assert.equal(await page.locator('#measure').isDisabled(), true);
    await page.locator('#mic').tap();
    await page.waitForFunction(() => !!window.input);
    await page.evaluate(async () => {
      const ctx = new OfflineAudioContext(1, 44100, 44100);
      async function sample(name) {
        const bytes = await (await fetch('../samples/' + name + '.mp3')).arrayBuffer();
        return (await ctx.decodeAudioData(bytes)).getChannelData(0);
      }
      const piano = await sample('A4');
      window.lower = await sample('A3');
      window.reference = Float32Array.from({ length: 44100 * 3 }, (_, i) =>
        piano[Math.floor(i * 432 / 440)] || 0);
    });
    const settings = () => page.evaluate(() => JSON.parse(localStorage.getItem('coach')));
    const measure = page.locator('#measure');
    await measure.tap();
    await page.evaluate(() => window.input(window.lower));
    assert.match(await page.locator('#measurement').textContent(), /No stable A4/);
    assert.equal(await page.locator('#apply').isVisible(), false);
    await measure.tap();
    await page.evaluate(() => window.input(window.reference));
    await page.locator('#apply').waitFor();
    assert.equal(await page.evaluate(() => window.blocks), 0);
    assert.equal((await settings()).tuning, 440);
    assert.equal(await page.locator('#combined').textContent(), '—');
    await page.locator('#apply').tap();
    const saved = await settings();
    assert.ok(Math.abs(saved.tuning - 432) <= 2);
    assert.equal(saved.feedback, false);
    assert.ok(Math.abs(await page.evaluate(() => window.modelRate) - 44100 * 440 / saved.tuning) < 1e-6);
    assert.equal(await page.evaluate(() => window.opens), 1);
    await measure.tap();
    await page.evaluate(() => window.input(new Float32Array(44100 * 3)));
    assert.match(await page.locator('#measurement').textContent(), /No stable A4/);
    assert.equal(await page.locator('#apply').isVisible(), false);
    await measure.tap();
    await page.locator('#mic').tap();
    assert.equal(await page.locator('#mic').textContent(), 'Start microphone');
    assert.equal(await measure.isDisabled(), true);
    assert.deepEqual(await settings(), saved);
    assert.deepEqual(errors, []);
  }, { mobile: true, prefix: '/piano-app-learn' });
});
