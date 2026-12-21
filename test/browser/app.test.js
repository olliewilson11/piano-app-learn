import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { withPage, ROOT } from '../helpers/browser.js';
import { toneWav } from '../helpers/tone.js';

const BLUE = '#1f6feb', RED = '#d1242f', GREY = '#8b949e', OTHER_HAND = '#c9d1d9';
const fixture = (name) => path.join(ROOT, 'test', 'fixtures', name);
const right = (unchecked = []) => ({ verdict: 'right', missing: [], wrong: [], unchecked });
const withTone = (fn) => withPage(fn, { fakeMicWav: toneWav() });

async function openApp(page, baseUrl) {
  await page.emulateMedia({ reducedMotion: 'reduce' });       // the marker jumps, so its place can be read at once
  await page.goto(baseUrl + '/index.html?test=1');
  await page.getByRole('button', { name: 'Library', exact:true }).waitFor();
}
async function openLibrary(page, baseUrl) {
  await openApp(page, baseUrl);
  await page.getByRole('button', { name: 'Library', exact:true }).click();
  await page.getByRole('heading', { name: /Song library|My music/ }).waitFor();
  await page.locator('.piece-open').first().waitFor();          // the list is drawn once the store has answered
}
async function waitForPlayer(page) {
  await page.waitForFunction(() => window.__test && document.querySelector('.score svg')
    && getComputedStyle(document.querySelector('.score-marker')).display !== 'none');
}
async function openStarter(page, baseUrl) {
  await openLibrary(page, baseUrl);
  await page.getByRole('button', { name: 'Start practice' }).click();
  await waitForPlayer(page);
}
const verdict = (page, v) => page.evaluate((x) => window.__test.verdict(x), v);
async function play(page, count) {
  for (let i = 0; i < count; i++) await verdict(page, right());
}
/** The key of the note of a step on one staff: 0 is the right hand. */
const keyAt = (page, step, staff) => page.evaluate(([s, st]) =>
  document.querySelector(`[data-key^="${s}:"][data-staff="${st}"]`).dataset.key, [step, staff]);
const fillOf = (page, key) => page.evaluate((k) => document.querySelector(`[data-key="${k}"]`).getAttribute('fill'), key);
const markerOn = (page, key) => page.evaluate((k) => {
  const marker = document.querySelector('.score-marker');
  if (getComputedStyle(marker).display === 'none') return false;
  const m = marker.getBoundingClientRect(), h = document.querySelector(`[data-key="${k}"]`).getBoundingClientRect();
  return m.left <= h.left && m.right >= h.right;
}, key);
const text = (page, selector) => page.locator(selector).textContent();
const pieceNames = (page) => page.locator('.piece-open').allTextContents();
/** Make the store on the device answer late on every later load of the page, as a busy phone can. */
const slowStore = (page, ms) => page.addInitScript((delay) => {
  const realOpen = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...args) {
    const request = realOpen.apply(this, args);
    let handler = null;
    Object.defineProperty(request, 'onsuccess', { get: () => handler, set: (fn) => { handler = fn; } });
    request.addEventListener('success', (event) => setTimeout(() => handler?.(event), delay));
    return request;
  };
}, ms);
const watchMic = (page) => page.evaluate(() => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  window.realGetUserMedia = real;
  window.streams = [];
  navigator.mediaDevices.getUserMedia = async (constraints) => {
    const stream = await real(constraints);
    window.streams.push(stream);
    return stream;
  };
});
const trackStates = (page) => page.evaluate(() => window.streams.map((s) => s.getTracks()[0].readyState));

test('home opens the library and links to practice and microphone check', async () => {
  await withPage(async (page, baseUrl, errors) => {
    await openApp(page, baseUrl);

    assert.equal(await page.getByRole('heading', { name: 'Piano practice' }).isVisible(), true);
    assert.equal(await page.getByRole('button', { name: 'Library', exact:true }).isEnabled(), true);
    assert.equal(await page.getByRole('button',{name:'Start practice'}).isEnabled(),true);
    assert.equal(await page.getByRole('button', { name: 'Microphone check' }).isVisible(), true);
    assert.deepEqual(errors, []);
  });
});

test('the microphone check opens from home and lets go of the microphone on the way back', async () => {
  await withTone(async (page, baseUrl) => {
    await openApp(page, baseUrl);
    await watchMic(page);

    await page.getByRole('button', { name: 'Microphone check' }).click();
    await page.getByRole('heading', { name: 'Microphone check' }).waitFor();
    await page.waitForFunction(() => document.querySelector('[data-fact="notes"]')?.textContent === 'A4', null, { timeout: 5000 });
    await page.getByRole('button', { name: 'Home' }).click();

    await page.getByRole('button', { name: 'Library', exact:true }).waitFor();
    assert.deepEqual(await trackStates(page), ['ended']);
  });
});

test('opening the built-in piece shows its music with the marker on the first step', async () => {
  await withPage(async (page, baseUrl, errors) => {
    await openStarter(page, baseUrl);

    assert.equal(await text(page, '.bar-title'), 'Ode to Joy');
    assert.equal(await markerOn(page, await keyAt(page, 0, 0)), true);
    assert.equal(await markerOn(page, await keyAt(page, 1, 0)), false);
    assert.equal(await page.getByRole('radio', { name: 'Both' }).getAttribute('aria-checked'), 'true');
    assert.equal(await text(page, '.status-clean'), 'Clean bars: 0 of 8');
    assert.deepEqual(errors, []);
  });
});

test('a right verdict turns the step blue and moves the marker on', async () => {
  await withPage(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    const [rightHand, leftHand, next] = [await keyAt(page, 0, 0), await keyAt(page, 0, 1), await keyAt(page, 1, 0)];

    await verdict(page, right());

    assert.deepEqual([await fillOf(page, rightHand), await fillOf(page, leftHand)], [BLUE, BLUE]);
    assert.equal(await markerOn(page, next), true);
    assert.equal(await markerOn(page, rightHand), false);
  });
});

test('a note taken on trust turns grey and the app says why', async () => {
  await withPage(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    const rightHand = await keyAt(page, 0, 0);

    await verdict(page, right([64]));

    assert.equal(await fillOf(page, rightHand), GREY);
    assert.match(await text(page, '.status-message'), /Grey notes/);
  });
});

test('a wrong verdict turns the missing note red, says what was heard and holds the marker', async () => {
  await withPage(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    const [rightHand, leftHand] = [await keyAt(page, 0, 0), await keyAt(page, 0, 1)];

    await verdict(page, { verdict: 'wrong', missing: [64], wrong: [66], unchecked: [] });
    assert.deepEqual([await fillOf(page, rightHand), await fillOf(page, leftHand)], [RED, null]);
    assert.equal(await text(page, '.status-message'), 'Heard: F\u266f4');
    assert.equal(await markerOn(page, rightHand), true);

    await verdict(page, { verdict: 'wrong', missing: [48], wrong: [], unchecked: [] });
    assert.deepEqual([await fillOf(page, rightHand), await fillOf(page, leftHand)], [null, RED]);
    assert.equal(await text(page, '.status-message'), 'Not heard: C3');

    await verdict(page, right());
    assert.equal(await text(page, '.status-message'), '');
  });
});

test('choosing Left greys the right hand, and the marker waits on the left hand', async () => {
  await withPage(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    await play(page, 1);

    await page.getByRole('radio', { name: 'Left' }).click();

    const rightHandFills = await page.evaluate(() =>
      [...new Set([...document.querySelectorAll('[data-staff="0"]')].map((head) => head.getAttribute('fill')))]);
    assert.deepEqual(rightHandFills, [OTHER_HAND]);
    assert.equal(await page.getByRole('radio', { name: 'Left' }).getAttribute('aria-checked'), 'true');
    assert.equal(await page.getByRole('radio', { name: 'Both' }).getAttribute('aria-checked'), 'false');
    assert.equal(await markerOn(page, await keyAt(page, 0, 1)), true);          // back to the start of the bar

    await verdict(page, right());
    assert.equal(await markerOn(page, await keyAt(page, 2, 1)), true);          // step 1 has no left-hand note
  });
});

test('tapping a bar loops it, and three clean passes clear the loop', async () => {
  await withPage(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    const [first, afterLoop] = [await keyAt(page, 4, 0), await keyAt(page, 8, 0)];     // bar 2 starts at step 4, bar 3 at step 8
    const loopShown = () => page.evaluate(() => getComputedStyle(document.querySelector('.score-loop')).display !== 'none');

    const centre = await page.evaluate((k) => {
      const box = document.querySelector(`[data-key="${k}"]`).getBoundingClientRect();
      return [box.left + box.width / 2, box.top + box.height / 2];
    }, first);
    await page.mouse.click(...centre);

    assert.equal(await text(page, '.status-loop'), 'Loop: 0 of 3');
    assert.equal(await markerOn(page, first), true);
    assert.equal(await loopShown(), true);
    assert.equal(await page.getByRole('button', { name: 'Stop loop' }).isVisible(), true);

    await play(page, 4);
    assert.equal(await text(page, '.status-loop'), 'Loop: 1 of 3');
    assert.equal(await markerOn(page, first), true);
    assert.equal(await fillOf(page, first), null);                               // the bar starts again unmarked

    await play(page, 8);
    assert.equal(await text(page, '.status-loop'), 'Loop: 3 of 3');
    assert.equal(await loopShown(), false);
    assert.equal(await markerOn(page, afterLoop), true);
    assert.equal(await page.getByRole('button', { name: 'Stop loop' }).isVisible(), false);

    await play(page, 1);
    assert.equal(await text(page, '.status-loop'), '');
  });
});

test('Stop loop lets the player carry on past the looped bar', async () => {
  await withPage(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    const centre = await page.evaluate((k) => {
      const box = document.querySelector(`[data-key="${k}"]`).getBoundingClientRect();
      return [box.left + box.width / 2, box.top + box.height / 2];
    }, await keyAt(page, 0, 0));
    await page.mouse.click(...centre);
    assert.equal(await text(page, '.status-loop'), 'Loop: 0 of 3');

    await page.getByRole('button', { name: 'Stop loop' }).click();
    await play(page, 4);

    assert.equal(await text(page, '.status-loop'), '');
    assert.equal(await markerOn(page, await keyAt(page, 4, 0)), true);
  });
});

test('playing to the end says so, leaves the piece blue and puts the marker back on the first note', async () => {
  await withPage(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    const [first, second, last] = [await keyAt(page, 0, 0), await keyAt(page, 1, 0), await keyAt(page, 29, 0)];

    await play(page, 30);

    assert.match(await text(page, '.status-message'), /whole piece/);
    assert.equal(await text(page, '.status-clean'), 'Clean bars: 8 of 8');
    assert.equal(await markerOn(page, first), true);
    assert.deepEqual([await fillOf(page, first), await fillOf(page, second), await fillOf(page, last)], [BLUE, BLUE, BLUE]);
  });
});

test('after the end, the next right note starts the piece again with a clean sheet', async () => {
  await withPage(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    const [first, second, last] = [await keyAt(page, 0, 0), await keyAt(page, 1, 0), await keyAt(page, 29, 0)];
    await play(page, 30);

    await verdict(page, right());

    assert.deepEqual([await fillOf(page, first), await fillOf(page, second), await fillOf(page, last)], [BLUE, null, null]);
    assert.equal(await markerOn(page, second), true);
    assert.equal(await text(page, '.status-message'), '');
    assert.equal(await text(page, '.status-loop'), '');
    assert.equal(await text(page, '.status-clean'), 'Clean bars: 8 of 8');
  });
});

test('a stray wrong note while the finished piece waits at the top changes nothing', async () => {
  await withPage(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    const [first, last] = [await keyAt(page, 0, 0), await keyAt(page, 29, 0)];
    await play(page, 30);

    await verdict(page, { verdict: 'wrong', missing: [64], wrong: [70], unchecked: [] });

    assert.deepEqual([await fillOf(page, first), await fillOf(page, last)], [BLUE, BLUE]);
    assert.match(await text(page, '.status-message'), /whole piece/);
    assert.equal(await markerOn(page, first), true);
  });
});

test('a file that is not sheet music is refused and the list stays as it was', async () => {
  await withPage(async (page, baseUrl) => {
    await openLibrary(page, baseUrl);

    await page.getByRole('button',{name:/Add a piece/}).click();
    await page.getByRole('button',{name:'Try Premium locally'}).click();
    await page.locator('input[type="file"]').setInputFiles(fixture('broken.musicxml'));
    await page.getByText('This file could not be read as sheet music').waitFor();

    assert.deepEqual(await pieceNames(page), []);
    assert.equal(await page.locator('input[type="file"]').getAttribute('accept'), '.musicxml,.xml,.mxl,.mid,.midi');
  });
});

test('a notation file from the device joins the list, opens, survives a reload and can be removed', async () => {
  await withPage(async (page, baseUrl) => {
    await openLibrary(page, baseUrl);

    await page.getByRole('button',{name:/Add a piece/}).click();
    await page.getByRole('button',{name:'Try Premium locally'}).click();
    await page.locator('input[type="file"]').setInputFiles(fixture('two-hands.musicxml'));
    await page.getByRole('button', { name: 'two-hands', exact: true }).waitFor();
    await page.locator('input[type="file"]').setInputFiles(fixture('two-hands.mxl'));
    await page.waitForFunction(() => document.querySelectorAll('.piece-open').length === 2);
    assert.deepEqual(await pieceNames(page), ['two-hands', 'two-hands']);

    await page.getByRole('button', { name: 'two-hands', exact: true }).last().click();       // the compressed one
    await waitForPlayer(page);
    assert.equal(await text(page, '.bar-title'), 'two-hands');
    assert.equal(await page.locator('[data-key="17:0"]').count(), 1);

    await openLibrary(page, baseUrl);                                             // a fresh load of the page
    await page.getByRole('button',{name:'My music'}).click();
    await page.locator('.piece-open').nth(1).waitFor();
    assert.deepEqual(await pieceNames(page), ['two-hands', 'two-hands']);

    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Remove two-hands' }).first().click();
    await page.waitForFunction(() => document.querySelectorAll('.piece-open').length === 1);
    assert.deepEqual(await pieceNames(page), ['two-hands']);
  });
});

test('a piece is named after its file, with the underscores of a downloaded file turned into spaces', async () => {
  await withPage(async (page, baseUrl) => {
    await openLibrary(page, baseUrl);
    const bytes = fs.readFileSync(fixture('two-hands.musicxml'));

    await page.getByRole('button',{name:/Add a piece/}).click();
    await page.getByRole('button',{name:'Try Premium locally'}).click();
    await page.locator('input[type="file"]').setInputFiles({ name: 'Minuet_in_G_Major__Bach.musicxml', mimeType: '', buffer: bytes });
    await page.getByText('Added Minuet in G Major Bach').waitFor();

    assert.deepEqual(await pieceNames(page), ['Minuet in G Major Bach']);
  });
});

test('the list of pieces is complete when the store on the device answers late', async () => {
  await withPage(async (page, baseUrl) => {
    await openLibrary(page, baseUrl);
    await page.getByRole('button',{name:/Add a piece/}).click();
    await page.getByRole('button',{name:'Try Premium locally'}).click();
    await page.locator('input[type="file"]').setInputFiles(fixture('two-hands.musicxml'));
    await page.getByRole('button', { name: 'two-hands', exact: true }).waitFor();

    await slowStore(page, 400);
    await openLibrary(page, baseUrl);
    await page.getByRole('button',{name:'My music'}).click();
    await page.getByText('two-hands',{exact:true}).waitFor();
    assert.deepEqual(await pieceNames(page), ['two-hands']);
  });
});

test('in a repeat the notes turn blue the first time through, are wiped when the music goes back, and turn blue again', async () => {
  await withPage(async (page, baseUrl) => {
    await openLibrary(page, baseUrl);
    await page.getByRole('button',{name:/Add a piece/}).click();
    await page.getByRole('button',{name:'Try Premium locally'}).click();
    await page.locator('input[type="file"]').setInputFiles(fixture('repeat.musicxml'));
    await page.getByRole('button', { name: 'repeat', exact: true }).click();
    await waitForPlayer(page);
    // Played: bar 1, bar 2 (the first ending), bar 1 again, bar 3 (the second ending), bar 4.
    const fill = (key) => page.evaluate((k) => document.querySelector(`[data-keys~="${k}"]`).getAttribute('fill'), key);
    const firstNote = await keyAt(page, 0, 0);

    await play(page, 4);                                    // bar 1, the first time
    assert.equal(await fill('1:0'), BLUE);

    await play(page, 2);                                    // the first ending: its repeat sign sends the music back
    assert.equal(await markerOn(page, firstNote), true);
    assert.deepEqual([await fill('1:0'), await fill('5:0')], [null, BLUE]);     // bar 1 is clean again, the ending keeps its marks

    await play(page, 4);                                    // bar 1 again: the same printed notes, a later step
    assert.equal(await fill('7:0'), BLUE);

    await play(page, 2);                                    // the second ending, then the last bar
    assert.match(await text(page, '.status-message'), /whole piece/);
    assert.equal(await text(page, '.status-clean'), 'Clean bars: 4 of 4');
  });
});

test('the count of clean bars is out of the bars the chosen hand plays', async () => {
  await withPage(async (page, baseUrl) => {
    await openLibrary(page, baseUrl);
    await page.getByRole('button',{name:/Add a piece/}).click();
    await page.getByRole('button',{name:'Try Premium locally'}).click();
    await page.locator('input[type="file"]').setInputFiles(fixture('left-rests.musicxml'));
    await page.getByRole('button', { name: 'left-rests', exact: true }).click();
    await waitForPlayer(page);
    assert.equal(await text(page, '.status-clean'), 'Clean bars: 0 of 2');

    await page.getByRole('radio', { name: 'Left' }).click();
    assert.equal(await text(page, '.status-clean'), 'Clean bars: 0 of 1');
    await play(page, 1);

    assert.equal(await text(page, '.status-clean'), 'Clean bars: 1 of 1');
  });
});

test('clean bars and the chosen hand are kept when the page is loaded again', async () => {
  await withPage(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    await page.getByRole('radio', { name: 'Right' }).click();
    await play(page, 4);
    assert.equal(await text(page, '.status-clean'), 'Clean bars: 1 of 8');

    await openStarter(page, baseUrl);

    assert.equal(await text(page, '.status-clean'), 'Clean bars: 1 of 8');
    assert.equal(await page.getByRole('radio', { name: 'Right' }).getAttribute('aria-checked'), 'true');
    const leftHandFills = await page.evaluate(() =>
      [...new Set([...document.querySelectorAll('[data-staff="1"]')].map((head) => head.getAttribute('fill')))]);
    assert.deepEqual(leftHandFills, [OTHER_HAND]);
  });
});

test('allowing the microphone measures the room first, and the room can be measured again', async () => {
  await withTone(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    const allow = page.getByRole('button', { name: 'Allow microphone' });
    assert.equal(await allow.isVisible(), true);

    await allow.click();
    await page.getByText('Stay quiet for a moment').waitFor({ timeout: 3000 });
    await page.waitForFunction(() => document.querySelector('.status-message').textContent === '', null, { timeout: 4000 });
    assert.equal(await allow.isVisible(), false);

    await page.getByRole('button', { name: 'Re-measure room' }).click();
    await page.getByText('Stay quiet for a moment').waitFor({ timeout: 3000 });
    await page.waitForFunction(() => document.querySelector('.status-message').textContent === '', null, { timeout: 4000 });
  });
});

test('with microphone access off, the player says so and offers to try again', async () => {
  await withTone(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    await page.evaluate(() => {
      window.realGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('refused', 'NotAllowedError'));
    });

    await page.getByRole('button', { name: 'Allow microphone' }).click();
    await page.getByText('Microphone access is off').waitFor({ timeout: 3000 });
    const retry = page.getByRole('button', { name: 'Try again' });
    assert.equal(await retry.isVisible(), true);

    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = window.realGetUserMedia; });
    await retry.click();
    await page.getByText('Stay quiet for a moment').waitFor({ timeout: 3000 });
  });
});

/** Ask again and again until the answer is yes, or give up after `ms`. */
async function until(check, ms = 5000) {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (await check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return false;
}
const countStarts = (page) => page.evaluate(() => {
  window.started = 0;
  for (const source of [OscillatorNode, AudioBufferSourceNode]) {
    const start = source.prototype.start;
    source.prototype.start = function (...args) { window.started++; return start.apply(this, args); };
  }
});

test('Listen plays on from the bar the marker is in with the microphone closed, the marker follows the music, and Stop puts it back', async () => {
  await withTone(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    await watchMic(page);
    await countStarts(page);
    await page.getByRole('button', { name: 'Allow microphone' }).click();
    await page.getByText('Stay quiet for a moment').waitFor({ timeout: 3000 });
    await page.waitForFunction(() => document.querySelector('.status-message').textContent === '', null, { timeout: 4000 });
    await play(page, 5);                                                          // into the second bar
    const [barTwo, waiting, barThree] = [await keyAt(page, 4, 0), await keyAt(page, 5, 0), await keyAt(page, 8, 0)];
    assert.equal(await markerOn(page, waiting), true);

    await page.getByRole('button', { name: 'Listen' }).click();
    await page.getByText('Playing from this bar').waitFor({ timeout: 3000 });
    assert.deepEqual(await trackStates(page), ['ended']);
    assert.equal(await until(() => markerOn(page, barTwo), 2000), true, 'the marker goes to the start of the bar');
    assert.equal(await until(() => markerOn(page, barThree), 8000), true, 'the marker follows the music into the next bar');
    assert.ok(await page.evaluate(() => window.started) > 6, 'more than the six notes of the second bar are played');

    await page.getByRole('button', { name: 'Stop' }).click();
    await page.waitForFunction(() => window.streams.length === 2 && document.querySelector('.status-message').textContent === '',
      null, { timeout: 10000 });
    assert.deepEqual(await trackStates(page), ['ended', 'live']);
    assert.equal(await markerOn(page, waiting), true);
    assert.equal(await page.getByRole('button', { name: 'Listen' }).isVisible(), true);
    assert.equal(await page.getByRole('button', { name: 'Allow microphone' }).isVisible(), false);

    await page.getByRole('button', { name: 'Pieces' }).click();
    await page.getByRole('heading', { name: /Song library|My music/ }).waitFor();
    assert.deepEqual(await trackStates(page), ['ended', 'ended']);
  });
});

test('with a bar looped, Listen plays that bar alone', async () => {
  await withPage(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    await countStarts(page);
    const first = await keyAt(page, 4, 0);                                         // the second bar starts at step 4
    const centre = await page.evaluate((k) => {
      const box = document.querySelector(`[data-key="${k}"]`).getBoundingClientRect();
      return [box.left + box.width / 2, box.top + box.height / 2];
    }, first);
    await page.mouse.click(...centre);
    assert.equal(await text(page, '.status-loop'), 'Loop: 0 of 3');

    await page.getByRole('button', { name: 'Listen' }).click();
    await page.getByText('Playing the bar').waitFor({ timeout: 3000 });
    await page.getByRole('button', { name: 'Listen' }).waitFor({ timeout: 10000 });    // the bar ends and the button is Listen again

    assert.equal(await page.evaluate(() => window.started), 6);                    // G F E D over D and G
    assert.equal(await markerOn(page, first), true);
    assert.equal(await text(page, '.status-loop'), 'Loop: 0 of 3');
  });
});

test('from the first bar Listen plays the piece and says so', async () => {
  await withPage(async (page, baseUrl) => {
    await openStarter(page, baseUrl);
    const first = await keyAt(page, 0, 0);

    await page.getByRole('button', { name: 'Listen' }).click();
    await page.getByText('Playing the piece').waitFor({ timeout: 3000 });
    assert.equal(await until(async () => !(await markerOn(page, first)), 4000), true, 'the marker moves off the first note');

    await page.getByRole('button', { name: 'Stop' }).click();
    await page.getByRole('button', { name: 'Listen' }).waitFor({ timeout: 3000 });
    assert.equal(await markerOn(page, first), true);
  });
});

test('the screen is kept awake while the player is open', async () => {
  await withPage(async (page, baseUrl) => {
    await page.addInitScript(() => {
      window.wake = { asked: [], released: 0 };
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: {
        request: async (kind) => {
          window.wake.asked.push(kind);
          return { release: async () => { window.wake.released++; }, addEventListener() {} };
        },
      } });
    });
    await openStarter(page, baseUrl);
    assert.deepEqual(await page.evaluate(() => window.wake), { asked: ['screen'], released: 0 });

    await page.getByRole('button', { name: 'Pieces' }).click();
    await page.getByRole('heading', { name: /Song library|My music/ }).waitFor();
    assert.equal(await page.evaluate(() => window.wake.released), 1);
  });
});

test('on a phone held sideways the player fits the screen and the music is drawn large', async () => {
  await withPage(async (page, baseUrl) => {
    await openStarter(page, baseUrl);                                             // the test window is 844 by 390

    const layout = await page.evaluate(() => {
      const inView = (el) => { const b = el.getBoundingClientRect(); return b.top >= 0 && b.left >= 0 && b.bottom <= innerHeight && b.right <= innerWidth && b.width > 0; };
      return {
        pageScrolls: document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth,
        controls: [...document.querySelectorAll('.player button')].filter((b) => b.getClientRects().length).map((b) => [b.textContent, inView(b), Math.round(b.getBoundingClientRect().height)]),
        musicHeight: document.querySelector('.score svg').getBoundingClientRect().height,
        boxHeight: document.querySelector('.score').clientHeight,
      };
    });

    assert.equal(layout.pageScrolls, false);
    assert.deepEqual(layout.controls.map(([label]) => label), ['Pieces', 'Right', 'Left', 'Both', 'Listen', 'Coach', 'Hear note', 'Hide controls', 'Allow microphone', 'Connect MIDI']);
    assert.ok(layout.controls.every(([, visible, height]) => visible && height >= 40), JSON.stringify(layout.controls));
    assert.ok(layout.boxHeight >= 250, `score box ${layout.boxHeight}`);
    assert.ok(layout.musicHeight >= 200 && layout.musicHeight <= layout.boxHeight, `music ${layout.musicHeight} in ${layout.boxHeight}`);
  });
});

test('held upright, the phone still shows every control without the page scrolling sideways', async () => {
  await withPage(async (page, baseUrl) => {
    await page.setViewportSize({ width: 390, height: 760 });
    await openStarter(page, baseUrl);

    const layout = await page.evaluate(() => ({
      sideways: document.documentElement.scrollWidth > innerWidth,
      hidden: [...document.querySelectorAll('.player button')].filter((b) => b.getClientRects().length)
        .filter((b) => { const box = b.getBoundingClientRect(); return box.right > innerWidth || box.left < 0 || box.bottom > innerHeight; })
        .map((b) => b.textContent),
    }));

    assert.deepEqual(layout, { sideways: false, hidden: [] });
  });
});

test('turning the phone lays the music out again, keeps the marks and brings the marker back into view', async () => {
  await withPage(async (page, baseUrl) => {
    await page.setViewportSize({ width: 390, height: 760 });
    await openStarter(page, baseUrl);
    await play(page, 20);
    const [played, next] = [await keyAt(page, 19, 0), await keyAt(page, 20, 0)];
    assert.equal(await page.evaluate(() => document.querySelector('.score').dataset.lines), 'many');

    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForFunction(() => document.querySelector('.score').dataset.lines === 'one');

    assert.equal(await fillOf(page, played), BLUE);
    assert.equal(await markerOn(page, next), true);
    const inView = await page.evaluate(() => {
      const marker = document.querySelector('.score-marker').getBoundingClientRect();
      const box = document.querySelector('.score').getBoundingClientRect();
      return marker.left >= box.left && marker.right <= box.right;
    });
    assert.equal(inView, true);
  });
});

test('a file the chooser greys out can be picked from all files instead', async () => {
  await withPage(async (page, baseUrl) => {
    await openLibrary(page, baseUrl);

    await page.getByRole('button',{name:/Add a piece/}).click();
    await page.getByRole('button',{name:'Try Premium locally'}).click();
    const unfiltered = page.waitForEvent('filechooser');
    await page.getByRole('button',{name:'My music'}).click();
    await page.getByRole('button', { name: /all files/ }).click();
    const chooser = await unfiltered;
    assert.equal(await chooser.element().getAttribute('accept'), null);
    await chooser.setFiles(fixture('two-hands.musicxml'));
    await page.getByRole('button', { name: 'two-hands', exact: true }).waitFor();

    const filtered = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add a piece' }).click();
    assert.equal(await (await filtered).element().getAttribute('accept'), '.musicxml,.xml,.mxl,.mid,.midi');
  });
});

test('the microphone cannot be asked for until the music is on the screen', async () => {
  await withPage(async (page, baseUrl) => {
    await page.route('**/vendor/opensheetmusicdisplay.min.js', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await route.continue();
    });
    await openLibrary(page, baseUrl);
    await page.getByRole('button', { name: 'Start practice' }).click();

    const allow = page.getByRole('button', { name: 'Allow microphone' });
    await allow.waitFor();
    assert.equal(await allow.isDisabled(), true);

    await waitForPlayer(page);
    assert.equal(await allow.isEnabled(), true);
  });
});
