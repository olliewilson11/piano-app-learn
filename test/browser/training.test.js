import { toneWav } from '../helpers/tone.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
async function start(page, url) {
  page.setDefaultTimeout(6000);
  await page.goto(url + '/?test');
  await click(page, 'Songs');
  await click(page, 'Free play Ode to Joy');
  await page.waitForFunction(() => window.__test);
}

test('a MIDI lesson records mistakes and lets the player return to the problem bar', async () => {
  await withPage(async (page, url, errors) => {
    await start(page, url);
    await page.evaluate(() => {
      window.keyboard = { name: 'USB piano' };
      Object.defineProperty(navigator, 'requestMIDIAccess', {
        value: async () => ({ inputs: new Map([['usb', keyboard]]) }),
      });
    });
    await click(page, 'Connect MIDI');
    await page.evaluate(() => {
      for (const n of [61, 48, 64, 64])
        keyboard.onmidimessage({ data: [144, n, 85], timeStamp: performance.now() });
    });
    assert.match(await page.locator('.cue').textContent(), /F4/);
    assert.equal(await page.locator('.heard').textContent(), 'MIDI E4');
    await click(page, 'Back');
    assert.equal(await page.evaluate(() => keyboard.onmidimessage), null);
    await click(page, 'Progress');
    await page.getByText(/67% notes/).waitFor();
    await click(page, 'Home');
    await click(page, 'Practise bar');
    await page.getByText('Loop: 0 of 3').waitFor();
    assert.deepEqual(errors, []);
  });
});

test('timed performance finishes through silence and allows bar review', async () => {
  await withPage(async (page, url, errors) => {
    await start(page, url);
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'requestMIDIAccess', {
        value: async () => ({ inputs: new Map([['usb', { name: 'Silent piano' }]]) }),
      });
    });
    await click(page, 'Connect MIDI');
    await page.getByLabel('Playback tempo').selectOption('144');
    await page.getByLabel('Practice mode').selectOption('Performance');
    await click(page, 'Start run');
    assert.equal(await page.locator('.keyboard').count(), 0);
    await page.locator('.summary[open]').waitFor({ timeout: 26000 });
    assert.match(await page.locator('.summary').textContent(), /0%Notes/);
    await click(page, 'Bar 1');
    assert.equal(await page.getByLabel('Practice mode').inputValue(), 'Learn');
    assert.match(await page.locator('.status-loop').textContent(), /0 of 3/);
    assert.deepEqual(errors, []);
  });
});

test('echo demonstrates one bar, memory conceals the music and stopped runs are discarded', async () => {
  await withPage(async (page, url, errors) => {
    await start(page, url);
    const mode = page.getByLabel('Practice mode');
    await mode.selectOption('Echo');
    await click(page, 'Stop');
    await mode.selectOption('Memory');
    assert.equal(await page.locator('.score-sheet').isVisible(), false);
    await mode.selectOption('Follow along');
    await click(page, 'Start run');
    await click(page, 'End run');
    assert.equal(await page.locator('.score-sheet').isVisible(), true);
    assert.equal(await page.evaluate(() => localStorage.getItem('practice-v1')), null);
    assert.deepEqual(errors, []);
  });
});

test('advanced filters keep the arrangement and reset together', async () => {
  await withPage(async (page, url, errors) => {
    await page.goto(url + '/?test');
    await click(page, 'Songs');
    await click(page, 'More filters');
    await page.getByLabel('Technique', { exact: true }).selectOption('Melody only');
    await page.getByLabel('Length', { exact: true }).selectOption('9–16 bars');
    await page.getByLabel('Key signature', { exact: true }).selectOption('No sharps or flats');
    await page.getByRole('searchbox').fill('Silent Night');
    await page.getByText('Silent Night', { exact: true }).waitFor();
    assert.match(await page.locator('.level').innerText(), /Tune/);
    await click(page, 'Clear filters');
    assert.equal(await page.locator('article select option').count(), 3);
    assert.deepEqual(errors, []);
  });
});

test('free play preserves score aids and ignores keyboard settings from lessons', async () => {
  await withPage(async (page, url, errors) => {
    await page.addInitScript(() => localStorage.setItem('coach', JSON.stringify({keys:true, falling:true})));
    await start(page, url);
    await click(page, 'Coach');
    assert.equal(await page.getByText('Falling notes').count(), 0);
    assert.equal(await page.getByText('Practice keyboard').count(), 0);
    for (const label of ['Finger numbers', 'Names on the score', 'Colour by hand'])
      await page.getByRole('checkbox', { name: new RegExp(label) }).check();
    await page.getByLabel('Score size', { exact: true }).selectOption('1.25');
    await click(page, 'Done');
    assert.match(await page.locator('.cue').textContent(), /L5 R3/);
    await page.locator('.note-caption').waitFor();
    await page.evaluate(() => {
      for (let i = 0; i < 5; i++)
        window.__test.verdict({ verdict: 'right', wrong: [], missing: [], unchecked: [] });
    });
    await click(page, 'Back');
    await click(page, 'Home');
    await click(page, 'Continue');
    await page.waitForFunction(() => window.__test);
    assert.match(await page.locator('.cue').textContent(), /^Bar 2/);
    await page.getByLabel('Practice mode').selectOption('Follow along');
    await click(page, 'Start run');
    await page.getByText(/This run is unscored/).waitFor();
    assert.equal(await page.locator('.keyboard, .fall').count(), 0);
    await click(page, 'End run');
    assert.deepEqual(errors, []);
  });
});

test('Coach measures A4 from a microphone and releases the temporary stream', async () => {
  await withPage(
    async (page, url, errors) => {
      await start(page, url);
      await page.evaluate(() => {
        const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async (c) => (window.temporary = await get(c));
      });
      await click(page, 'Coach');
      await click(page, 'Measure A4 with microphone');
      await page.getByText(/A4 set to 440 Hz/).waitFor({ timeout: 9000 });
      assert.equal(await page.evaluate(() => temporary.getTracks()[0].readyState), 'ended');
      assert.deepEqual(errors, []);
    },
    { fakeMicWav: toneWav() },
  );
});

test('a precise MIDI performance grades every attack and a repeat compares with the last run', async () => {
  await withPage(async (page, url, errors) => {
    await start(page, url);
    await page.evaluate(() => {
      window.keyboard = { name: 'Stage piano' };
      Object.defineProperty(navigator, 'requestMIDIAccess', {
        value: async () => ({ inputs: new Map([['usb', keyboard]]) }),
      });
    });
    await click(page, 'Connect MIDI');
    await page.getByRole('radio', { name: 'Right' }).click();
    await page.getByLabel('Practice mode').selectOption('Performance');
    await page.getByLabel('Playback tempo').selectOption('60');
    const complete = async () => {
      await page.evaluate(() => {
        let clock = 1000;
        performance.now = () => clock;
        document.querySelector('.guide .primary').click();
        const melody = [
          64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62, 64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62,
          64, 62, 60, 60,
        ];
        const offsets = [
          0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13.5, 14, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28,
          29.5, 30,
        ];
        melody.forEach((n, i) =>
          keyboard.onmidimessage({ data: [144, n, 85], timeStamp: 5000 + offsets[i] * 1000 }),
        );
        clock += 40000;
      });
      await page.locator('.summary[open]').waitFor();
    };
    await complete();
    assert.deepEqual(await page.locator('.metrics strong').allTextContents(), ['100%', '8 / 8', '100%', '100%']);
    await click(page, 'Back to score');
    await complete();
    await page.getByText(/0 percentage points/).waitFor();
    assert.deepEqual(errors, []);
  });
});

test('a complete Free play run without a connected piano never records a zero score', async () => {
  await withPage(async (page, url, errors) => {
    await start(page, url);
    await page.getByLabel('Practice mode').selectOption('Performance');
    await page.evaluate(() => {
      let clock = performance.now();
      performance.now = () => clock;
      document.querySelector('.guide .primary').click();
      clock += 120000;
    });
    await page.getByText(/Run complete. Connect a microphone/).waitFor();
    assert.equal(await page.locator('.keyboard, .summary[open]').count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('practice-v1')), null);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});
