import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

test('beginner can hear the keys, correct a slip, leave and resume at the next turn', async () => {
  await withPage(
    async (page, url, errors) => {
      page.setDefaultTimeout(7000);
      await page.goto(url + '/?test#piano-year');
      await page.getByText(/Frère Jacques · 40 BPM/).waitFor();
      const studio = page.locator('.first-studio');
      const click = (name) => studio.getByRole('button', { name, exact: true }).click();
      await page.getByText('Start lesson', { exact: true }).click();
      await click('Try it');
      await click('D4');
      await studio.getByText(/1 white key left to C with your thumb/).waitFor();
      await click('C4');
      await click('Next turn');
      await click('Show me');
      await page.waitForFunction(() => !document.querySelector('.first-stage .year-row button').disabled);
      await click('C4');
      await click('D4');
      await click('C4');
      await click('Fix the pair');
      await click('C4');
      await click('C4');
      await click('Next turn');
      await click('Save & exit');
      await page.getByText('Resume lesson', { exact: true }).waitFor();
      await page.reload();
      await page.getByText('Continue session').click();
      await studio.getByText(/Turn 3 /).waitFor();
      await page.evaluate(() => {
        window.midiDevice = { name: 'Piano' };
        Object.defineProperty(navigator, 'requestMIDIAccess', {
          value: async () => ({ inputs: new Map([['m', midiDevice]]) }),
        });
      });
      await studio.getByLabel('Piano input').selectOption('midi');
      await studio.getByText('Connected to Piano.').waitFor();
      await page.evaluate(() => {
        for (const n of [60, 62])
          midiDevice.onmidimessage({ data: [144, n, 80], timeStamp: performance.now() });
      });
      await click('Hear my take');
      await click('Save & exit');
      await page.getByText('Resume lesson', { exact: true }).waitFor();
      await page.waitForFunction(() => midiDevice.onmidimessage === null);
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

test('every guided turn works at the written pulse, including entry, creation and extension work', async () => {
  await withPage(
    async (page, url, errors) => {
      await page.goto(url + '/?test#piano-year');
      await page.getByText(/Frère Jacques · 40 BPM/).waitFor();
      for (let day = 0; day < 5; day++) {
        await page.locator('.year-tab').nth(day).click();
        await page.getByText('Start lesson', { exact: true }).click();
        const result = await page.evaluate(async (day) => {
          const { days, pitches, extraRound, beatMs } = await import('/js/practice/first-week.js');
          const root = document.querySelector('.first-studio');
          const find = (name) => [...root.querySelectorAll('button')].find((b) => b.textContent === name);
          function click(name) {
            const btn = find(name);
            if (!btn || btn.disabled) throw new Error('Missing ' + name + ' at ' + root.innerText);
            btn.click();
          }
          const original = performance.now.bind(performance);
          const timer = window.setTimeout;
          let now = original();
          performance.now = () => now;
          try {
            for (const block of days[day].blocks) {
              click('Try it');
              for (const round of [...block.rounds, extraRound(block, 0)]) {
                const { mode, notes } = round;
                if (mode === 'entry') {
                  let beats = 0;
                  window.setTimeout = (callback, ms) => {
                    // Advance only the four count-in beats, leaving the audio watchdog on real time.
                    if (ms !== beatMs) return timer(callback, ms);
                    if (beats++ < 4) {
                      now += ms;
                      callback();
                    }
                  };
                  click('Count me in');
                  window.setTimeout = timer;
                } else if (['tap', 'memory', 'echo'].includes(mode)) click('Show notes');
                for (const n of notes) {
                  if (n !== '-') {
                    if (mode === 'tap') click('Tap beat');
                    else root.querySelector('.first-work [data-midi="' + (pitches[n] || 62) + '"]').click();
                  }
                  now += 1500;
                }
                if (find('Next turn')) click('Next turn');
                else {
                  click('Continue');
                  if (round !== block.rounds.at(-1)) click('Take skill check');
                }
              }
              click(block.answers[1]);
              if (!find(block.answers[1]).disabled) throw new Error(block.title);
              click(block.answers[0]);
              click(find('Next skill') ? 'Next skill' : 'Go to song checks');
            }
            return JSON.parse(localStorage.getItem('piano-tuition-v1'))['first-week-' + day];
          } finally {
            window.setTimeout = timer;
            performance.now = original;
          }
        }, day);
        assert.ok(result.passed);
        assert.ok(result.blocks.every((b) => b.done && b.round === 11));
        await page.getByText('Review lesson', { exact: true }).waitFor();
        assert.equal(await page.getByText('Session complete', { exact: true }).count(), 0);
      }
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

test('a screen key followed by a piano note keeps microphone access and ignores speaker feedback', async () => {
  await withPage(
    async (page, url, errors) => {
      page.setDefaultTimeout(8500);
      await page.goto(url + '/?test#piano-year');
      await page.getByText(/Frère Jacques · 40 BPM/).waitFor();
      const studio = page.locator('.first-studio');
      const click = (name) => studio.getByRole('button', { name, exact: true }).click();
      await page.getByText('Start lesson', { exact: true }).click();
      await click('Try it');
      await click('C4');
      await click('Next turn');
      await click('C4');
      await click('C4');
      await click('Next turn');
      await page.evaluate(() => {
        const audio = new AudioContext();
        const dest = audio.createMediaStreamDestination();
        navigator.mediaDevices.getUserMedia = async () => dest.stream;
        window.pianoSound = () => {
          const oscillator = audio.createOscillator();
          const gain = audio.createGain();
          const time = audio.currentTime;
          oscillator.frequency.value = 293.665;
          gain.gain.setValueAtTime(0.5, time);
          gain.gain.exponentialRampToValueAtTime(0.003, time + 0.45);
          oscillator.connect(gain).connect(dest);
          oscillator.start(time);
          oscillator.stop(time + 0.46);
        };
      });
      assert.equal(await studio.getByLabel('Piano input').inputValue(), 'mic');
      await click('Enable mic');
      await studio.getByText(/Listening for one piano/).waitFor();
      await click('C4');
      assert.equal(await studio.getByLabel('Piano input').inputValue(), 'mic');
      await page.evaluate(() => pianoSound());
      await page.waitForTimeout(980);
      assert.equal(await studio.getByText('Next turn', { exact: true }).count(), 0);
      await page.evaluate(() => pianoSound());
      await studio.getByText('Next turn', { exact: true }).waitFor();
      assert.equal(await studio.locator('.heard').textContent(), 'Heard D4');
      await click('Hide heard notes');
      assert.equal(await studio.locator('.heard').isVisible(), false);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('coach')).heard), false);
      await click('Show heard notes');
      assert.equal(await studio.locator('.heard').textContent(), 'Heard —');
      await click('Save & exit');
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

test('phone lessons keep the keys steady and resume the chosen skill before the first turn is complete', async () => {
  await withPage(
    async (page, url, errors) => {
      page.setDefaultTimeout(8000);
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(url + '/?test#piano-year');
      await page.getByText(/Frère Jacques · 40 BPM/).waitFor();
      const studio = page.locator('.first-studio');
      const tap = (name) => studio.getByRole('button', { name, exact: true }).tap();
      const fits = async () => {
        const overflow = await studio.evaluate((d) => [d.scrollWidth - d.clientWidth, d.scrollHeight - d.clientHeight]);
        assert.deepEqual(overflow, [0, 0]);
      };
      await page.getByText('Start lesson', { exact: true }).tap();
      const keys = studio.locator('.keyboard');
      const position = await keys.boundingBox();
      await tap('D4');
      assert.deepEqual(await keys.boundingBox(), position);
      await fits();
      await tap('Save & exit');
      await page.getByText('Resume lesson', { exact: true }).waitFor();
      await page.locator('.skill-choice').nth(2).tap();
      await tap('Try it');
      assert.ok(await studio.getByRole('button', { name: 'D4', exact: true }).isDisabled());
      await tap('Save & exit');
      await page.getByText('Resume lesson', { exact: true }).tap();
      await studio.getByText('Copy by ear').waitFor();
      await tap('Show notes');
      await tap('D4');
      await tap('E4');
      assert.equal(await studio.locator('progress').evaluate((meter) => meter.value), 1);
      await tap('Save & exit');
      await page.locator('.year-tab').nth(2).tap();
      await page.getByText('Start lesson', { exact: true }).tap();
      await tap('Try it');
      await page.setViewportSize({ width: 812, height: 320 });
      await studio.locator('.beat-strip svg').waitFor();
      await fits();
      await tap('C4');
      await tap('C4');
      await studio.getByText('Turn complete').waitFor();
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});
