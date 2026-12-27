import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();

// The sample's ended event runs on the output clock. The microphone
// worklet and the UI can still be processing the last few input blocks.
// Wait for the expected response without replaying or skipping a key.
async function expectResponse(node, text) {
  await node.filter({ hasText: text }).waitFor({ state: 'visible', timeout: 1500 });
  if (typeof text === 'string') assert.equal(await node.textContent(), text);
  else assert.match(await node.innerText(), text);
}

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
    function schedule(note, t) {
      const base = Math.round(note / 3) * 3;
      const source = audio.createBufferSource();
      source.buffer = samples[base];
      source.playbackRate.value = 2 ** ((note - base) / 12);
      const gain = audio.createGain();
      gain.gain.setValueAtTime(1, t + 0.37);
      gain.gain.linearRampToValueAtTime(0, t + 0.48);
      source.connect(gain).connect(input);
      const ended = new Promise((resolve) => { source.onended = () => resolve(); });
      source.start(t);
      source.stop(t + 0.49);
      return ended;
    }
    window.playSample = async (first, second) => {
      await audio.resume();
      // Schedule both hands against one future audio timestamp. Two
      // independent resume() calls can drift when the main thread stalls.
      const start = audio.currentTime + .1;
      const one = schedule(first, start);
      if (second == null) return one;
      await Promise.all([one, schedule(second, start + .24)]);
    };
  });
  const remembered = await page.getByRole('button', { name: 'Start without mic' }).isVisible();
  await click(page, guided ? (remembered ? 'Start' : 'Start with mic') : 'Allow microphone');
  await page.getByText('Stay quiet for a moment').waitFor();
  await page.getByText('Stay quiet for a moment').waitFor({ state: 'hidden' });
  return async (midi) => {
    await page.evaluate((n) => window.playSample(n), midi);
    // Leave a short gap before the next strike, even on fast machines.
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
    await expectResponse(heard, 'Heard E4');
    await play(68);
    await expectResponse(heard, 'Heard G♯4');
    assert.equal(await heard.getAttribute('data-state'), 'different');
    await expectResponse(cue, /Next E4/);
    await play(65);
    await expectResponse(heard, 'Heard F4');
    await expectResponse(cue, /Next G4/);
    await play(67);
    await expectResponse(heard, 'Heard G4');
    await expectResponse(cue, /Check E4/);
    assert.equal(await page.locator('.directions').isVisible(), false);
    await play(64);
    await expectResponse(page.locator('.directions'), /Lesson complete · 80%/);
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
    await expectResponse(page.locator('.cue'), /Next E4/);
    await click(page, 'Coach');
    assert.equal(await toggle(/Follow my playing/).isChecked(), false);
    await toggle(/Show heard notes/).check();
    await click(page, 'Done');
    assert.equal(await page.locator('.heard').textContent(), 'Heard —');
    await play(64);
    await expectResponse(page.locator('.heard'), 'Heard E4');
    await expectResponse(page.locator('.cue'), /Next F4/);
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
    await expectResponse(cue, /Bar 2 · Next G4/);
    for (const midi of [67, 65]) await play(midi);
    await expectResponse(cue, /Bar 2 · Next E4/);
    // Restart at F G in the first bar, taking us back to the second G.
    for (const midi of [65, 67]) await play(midi);
    await expectResponse(page.locator('.feedback'), 'Following your restart.');
    await expectResponse(cue, /Bar 2 · Next G4/);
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
      await page.evaluate(([a, b]) => window.playSample(a, b), [first, second]);
      await page.waitForTimeout(280);
    }
    await expectResponse(cue, /Next C3 E4/);
    await spread(48, 64);
    await expectResponse(page.locator('.heard'), 'Heard C3 E4');
    await expectResponse(cue, /Next E4/);
    await play(64);
    await expectResponse(cue, /Next E3 F4/);
    await spread(65, 52);
    await expectResponse(page.locator('.heard'), 'Heard E3 F4');
    await expectResponse(cue, /Next G4/);
    await play(67);
    await expectResponse(cue, /Bar 2 · Next D3 G4/);
    await click(page, 'Back');
    const report = await page.evaluate(() => JSON.parse(localStorage.getItem('practice-v1'))[0]);
    assert.deepEqual(report.errors, {});
    assert.deepEqual(report.extra, {});
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('a partial chord can be retried or followed, without counting it as correct or wrong', async () => {
  await withPage(async (page, url, errors) => {
    // Supply the disputed reading at the microphone boundary. The score,
    // player, preferences and practice history are the real mobile app.
    await page.route('**/js/listen/combined.js', route => route.fulfill({
      contentType: 'text/javascript',
      body: `export function combinedInput(status, deliver) {
        window.readChord = deliver;
        return { attach() {}, enable() {}, close() {}, reset() {}, block() {}, check() {} };
      }`,
    }));
    await song(page, url, false, true);
    const cue = page.locator('.cue');
    const heard = page.locator('.heard');
    const feedback = page.locator('.feedback');
    const feed = e => page.evaluate(event => window.readChord(event), e);
    const clear = (heard, strike) => feed({ type: 'verdict', strike, heard, verdict: 'right', missing: [], wrong: [], unchecked: [] });
    await feed({ type: 'overlap', strike: 2, heard: [48] });
    await expectResponse(cue, /Next C3 E4/);
    await clear([48, 64], 2.5);
    await clear([64], 3);
    await feed({ type: 'overlap', strike: 3.5, heard: [52] });
    await expectResponse(cue, /Next E3 F4/);
    await expectResponse(heard, 'Heard E3');
    await expectResponse(feedback, /Couldn’t confirm F4/);
    await feed({ type: 'verdict', strike: 4.1, verdict: 'wrong', heard: [67], wrong: [67], missing: [52, 65], unchecked: [] });
    await expectResponse(cue, /Bar 2 · Next D3 G4/);
    await expectResponse(feedback, /Unclear chord left grey/);
    await expectResponse(heard, 'Heard G4');
    await click(page, 'Back');
    const report = await page.evaluate(() => JSON.parse(localStorage.getItem('practice-v1'))[0]);
    assert.equal(report.attempts, 3);
    assert.equal(report.correct, 3);
    assert.equal(report.longest, 2);
    assert.equal(report.uncertain, 2);
    assert.deepEqual(report.unclearBars, [0]);
    assert.equal(report.clean, 0);
    assert.deepEqual(report.errors, {});
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('a distinctive phrase in the next bar moves the score and removes stale corrections from results', async () => {
  await withPage(async (page, url, errors) => {
    await page.route('**/js/listen/combined.js', route => route.fulfill({
      contentType: 'text/javascript',
      body: `export function combinedInput(status, deliver) {
        window.readPhrase = deliver;
        return { attach() {}, enable() {}, close() {}, reset() {}, block() {}, check() {} };
      }`,
    }));
    await song(page, url, false, true);
    const strike = (heard, time) => page.evaluate(([heard, strike]) => window.readPhrase({
      strike, heard, type: 'verdict', verdict: 'wrong', wrong: heard, missing: [48, 64], unchecked: [],
    }), [heard, time]);
    await strike([67], 1);
    await strike([50, 67], 1.5);
    await expectResponse(page.locator('.cue'), /Bar 1 · Next C3 E4/);
    await expectResponse(page.locator('.feedback'), /Listening for your place/);
    await strike([65], 2);
    await expectResponse(page.locator('.cue'), /Bar 2 · Next G3 E4/);
    await expectResponse(page.locator('.feedback'), /Back in sync at bar 2/);
    await click(page, 'Back');
    const report = await page.evaluate(() => JSON.parse(localStorage.getItem('practice-v1'))[0]);
    assert.equal(report.attempts, 1);
    assert.equal(report.correct, 1);
    assert.deepEqual(report.extra, {});
    assert.deepEqual(report.missed, {});
    assert.deepEqual(report.errors, {});
    assert.deepEqual(report.unclearBars, [0, 1]);
    assert.equal(report.uncertain, 8);
    assert.equal(report.clean, 0);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});
