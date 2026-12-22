import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();

// Feed the actual piano samples through a MediaStream so detection, room
// measurement and scoring all run just as they do with a microphone.
async function song(page, url, guided = true, both = false) {
  page.setDefaultTimeout(10000);
  await page.goto(url + '/?test');
  await click(page, 'Songs');
  if (guided) {
    await click(page, 'Practice Ode to Joy');
    await click(page, 'Start lesson');
    await page.locator('.directions').waitFor();
  } else {
    await click(page, 'Free play Ode to Joy');
    await page.waitForFunction(() => window.__test);
    if (!both) await page.getByRole('radio', { name: 'Right' }).click();
  }
  await page.evaluate(async () => {
    const audio = new AudioContext();
    const input = audio.createMediaStreamDestination();
    const samples = {};
    for (const [midi, name] of [[48, 'C3'], [51, 'Ds3'], [63, 'Ds4'], [66, 'Fs4'], [69, 'A4']]) {
      const data = await (await fetch('samples/' + name + '.mp3')).arrayBuffer();
      samples[midi] = await audio.decodeAudioData(data);
    }
    navigator.mediaDevices.getUserMedia = async () => {
      await audio.resume();
      return input.stream;
    };
    window.playSample = async (note, offset = 0) => {
      await audio.resume();
      const base = Math.round(note / 3) * 3;
      const source = audio.createBufferSource();
      source.buffer = samples[base];
      source.playbackRate.value = 2 ** ((note - base) / 12);
      const gain = audio.createGain();
      const t = audio.currentTime + offset;
      gain.gain.setValueAtTime(1, t + 0.37);
      gain.gain.linearRampToValueAtTime(0, t + 0.48);
      source.connect(gain).connect(input);
      const ended = new Promise((resolve) => { source.onended = () => resolve(); });
      source.start(t);
      source.stop(t + 0.49);
      await ended;
    };
  });
  const remembered = await page.getByRole('button', { name: 'Start without mic' }).isVisible();
  await click(page, guided ? (remembered ? 'Start' : 'Start with mic') : 'Allow microphone');
  await page.getByText('Stay quiet for a moment').waitFor();
  await page.getByText('Stay quiet for a moment').waitFor({ state: 'hidden' });
  return async (midi) => {
    await page.evaluate((n) => window.playSample(n), midi);
    // Let the worklet drain after the audio clock reaches the release.
    await page.waitForTimeout(280);
  };
}

test('a phone hears the actual pitches, follows a miss and checks it before completing the lesson', async () => {
  await withPage(async (page, url, errors) => {
    const play = await song(page, url);
    const heard = page.locator('.heard');
    const cue = page.locator('.cue');
    assert.equal(await heard.textContent(), 'Heard —');
    await play(64);
    assert.equal(await heard.textContent(), 'Heard E4');
    await play(68);
    assert.equal(await heard.textContent(), 'Heard G♯4');
    assert.equal(await heard.getAttribute('data-state'), 'different');
    assert.match(await cue.innerText(), /Next E4/);
    await play(65);
    assert.equal(await heard.textContent(), 'Heard F4');
    assert.match(await cue.innerText(), /Next G4/);
    await play(67);
    assert.match(await cue.innerText(), /Check E4/);
    assert.equal(await page.locator('.directions').isVisible(), false);
    await play(64);
    assert.match(await page.locator('.directions').innerText(), /Lesson complete · 80%/);
    const report = await page.evaluate(() => JSON.parse(localStorage.getItem('practice-v1'))[0]);
    assert.deepEqual(report.errors, { 0: 1 });
    assert.equal(report.clean, 0);
    assert.equal(report.lessonPassed, true);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('the display and automatic following can be disabled independently, including on a later visit', async () => {
  await withPage(async (page, url, errors) => {
    await song(page, url);
    await click(page, 'Coach');
    const toggle = (name) => page.getByRole('checkbox', { name });
    await toggle(/Show heard notes/).uncheck();
    await toggle(/Follow my playing/).uncheck();
    await click(page, 'Done');
    await page.reload();
    const play = await song(page, url);
    assert.equal(await page.locator('.heard').isVisible(), false);
    await play(64);
    await play(68);
    await play(65);
    assert.match(await page.locator('.cue').innerText(), /Next E4/);
    await click(page, 'Coach');
    assert.equal(await toggle(/Follow my playing/).isChecked(), false);
    await toggle(/Show heard notes/).check();
    await click(page, 'Done');
    assert.equal(await page.locator('.heard').textContent(), 'Heard —');
    await play(64);
    assert.equal(await page.locator('.heard').textContent(), 'Heard E4');
    assert.match(await page.locator('.cue').innerText(), /Next F4/);
    await click(page, 'Mic off');
    assert.equal(await page.locator('.heard').isVisible(), false);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('the microphone can catch up after a silent step and recognise a two-note restart', async () => {
  await withPage(async (page, url, errors) => {
    const play = await song(page, url, false);
    const cue = page.locator('.cue');
    // The opening is E E F G | G F E D. No attack reaches the mic on the second E.
    for (const midi of [64, 65, 67]) await play(midi);
    assert.match(await cue.innerText(), /Bar 2 · Next G4/);
    for (const midi of [67, 65]) await play(midi);
    assert.match(await cue.innerText(), /Bar 2 · Next E4/);
    // Restart at F G in the first bar, taking us back to the second G.
    for (const midi of [65, 67]) await play(midi);
    assert.equal(await page.locator('.feedback').innerText(), 'Following your restart.');
    assert.match(await cue.innerText(), /Bar 2 · Next G4/);
    await click(page, 'Back');
    const report = await page.evaluate(() => JSON.parse(localStorage.getItem('practice-v1'))[0]);
    assert.deepEqual(report.extra, {});
    assert.deepEqual(report.errors, { 0: 1, 1: 1 });
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('both hands can lead in the same bar without skipping the repeated E or logging a miss', async () => {
  await withPage(async (page, url, errors) => {
    const play = await song(page, url, false, true);
    const cue = page.locator('.cue');
    async function spread(first, second) {
      await page.evaluate(([a, b]) => Promise.all([window.playSample(a), window.playSample(b, 0.24)]), [first, second]);
      await page.waitForTimeout(280);
    }
    assert.match(await cue.innerText(), /Next C3 E4/);
    await spread(48, 64);
    assert.equal(await page.locator('.heard').textContent(), 'Heard C3 E4');
    assert.match(await cue.innerText(), /Next E4/);
    await play(64);
    assert.match(await cue.innerText(), /Next E3 F4/);
    await spread(65, 52);
    assert.equal(await page.locator('.heard').textContent(), 'Heard E3 F4');
    assert.match(await cue.innerText(), /Next G4/);
    await play(67);
    assert.match(await cue.innerText(), /Bar 2 · Next D3 G4/);
    await click(page, 'Back');
    const report = await page.evaluate(() => JSON.parse(localStorage.getItem('practice-v1'))[0]);
    assert.deepEqual(report.errors, {});
    assert.deepEqual(report.extra, {});
    assert.deepEqual(errors, []);
  }, { mobile: true });
});
