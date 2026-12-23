import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { withPage, ROOT } from '../helpers/browser.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { writeWav } from '../helpers/wav.js';
import { performances } from '../helpers/piano-script.js';

const BLUE = '#1f6feb', GREY = '#8b949e';

// Exercise the entire 20-chord score through Chrome's microphone pipeline.
// Always run a short sample performance, with an optional local recording as a separate case.
for (const {label, file, audio} of performances('rec3.wav', true)) {
  test(label + ' · twenty chords advance the score with no red notes', {timeout:150000}, async t => {
    let rec3 = file;
    if (!rec3) {
      const dir = mkdtempSync(path.join(tmpdir(), 'piano-script-'));
      t.after(() => rmSync(dir, {recursive:true, force:true}));
      rec3 = path.join(dir, 'sample-performance.wav');
      const { samples, sampleRate } = audio();
      writeWav(rec3, samples, sampleRate);
    }
    await withPage(async (page, baseUrl, errors) => {
      // This baseline counts the usual listener's six unchecked notes.
      await page.addInitScript(() => localStorage.setItem('coach', JSON.stringify({combined:false})));
      await page.goto(baseUrl + '/index.html?test');
      await page.getByRole('button', { name: 'Songs', exact:true }).click();
      await page.locator('input[type="file"]').setInputFiles(path.join(ROOT, 'test', 'fixtures', 'chord-script.musicxml'));
      await page.getByRole('button', { name: 'chord-script', exact: true }).click();
      await page.locator('.score svg').waitFor();

      if (!file) {
        // Chrome's fake file microphone runs on a separate clock. Under
        // load it drops chunks mid-chord, creating spurious new attacks.
        // Schedule the scripted input on the worklet's own audio clock.
        await page.route('**/sample-performance.wav', route => route.fulfill({path:rec3,contentType:'audio/wav'}));
        await page.evaluate(async () => {
          const bytes = await (await fetch('./sample-performance.wav')).arrayBuffer();
          const decoder = new OfflineAudioContext(1, 1, 44100);
          const audio = await decoder.decodeAudioData(bytes);
          AudioContext.prototype.createMediaStreamSource = function () {
            const source = this.createBufferSource();
            source.buffer = audio;
            source.start();
            return source;
          };
        });
      }
      await page.getByRole('button', { name: 'Allow microphone' }).click();
      await page.getByText('That is the whole piece').waitFor({ timeout: file ? 95000 : 45000 });

      const fills = await page.evaluate(() => [...document.querySelectorAll('[data-key]')].map((head) => head.getAttribute('fill')));
      const count = (colour) => fills.filter((fill) => fill === colour).length;
      // Six notes can be masked by a lower note. In the sample mix the
      // independently struck upper keys may be independently verifiable.
      assert.equal(fills.length, 64);
      assert.equal(count(BLUE) + count(GREY), 64);
      assert.ok(count(BLUE) >= 58);
      if (file) assert.equal(count(GREY), 6);
      assert.equal(await page.locator('.status-clean').textContent(), 'Clean bars: 11 of 11');
      assert.deepEqual(errors, []);
    }, { fakeMicWav: file });
  });
}
