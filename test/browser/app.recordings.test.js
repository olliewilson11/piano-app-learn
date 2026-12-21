import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { withPage, ROOT } from '../helpers/browser.js';
import { localRecording } from '../helpers/wav.js';

const BLUE = '#1f6feb', GREY = '#8b949e';
const rec3 = localRecording('rec3.wav');

// The whole app, end to end: Chrome plays the owner's recording as the microphone while the app shows the
// same twenty chords as sheet music. It takes as long as the recording: about a minute and a half.
test('the recording of twenty chords, heard through the microphone, turns every note blue or grey and none red',
  { skip: !rec3, timeout: 150000 }, async () => {
    await withPage(async (page, baseUrl, errors) => {
      await page.goto(baseUrl + '/index.html');
      await page.getByRole('button', { name: 'Library', exact:true }).click();
    await page.getByRole('button',{name:/Add a piece/}).click();
    await page.getByRole('button',{name:'Try Premium locally'}).click();
      await page.locator('input[type="file"]').setInputFiles(path.join(ROOT, 'test', 'fixtures', 'chord-script.musicxml'));
      await page.getByRole('button', { name: 'chord-script', exact: true }).click();
      await page.locator('.score svg').waitFor();

      await page.getByRole('button', { name: 'Allow microphone' }).click();       // the recording starts to play here
      await page.getByText('That is the whole piece').waitFor({ timeout: 95000 });

      const fills = await page.evaluate(() => [...document.querySelectorAll('[data-key]')].map((head) => head.getAttribute('fill')));
      const count = (colour) => fills.filter((fill) => fill === colour).length;
      // 64 notes in the twenty chords. Six sit an octave or a twelfth above a lower note and are taken on trust.
      assert.deepEqual({ notes: fills.length, blue: count(BLUE), grey: count(GREY) }, { notes: 64, blue: 58, grey: 6 });
      assert.equal(await page.locator('.status-clean').textContent(), 'Clean bars: 11 of 11');
      assert.deepEqual(errors, []);
    }, { fakeMicWav: rec3 });
  });
