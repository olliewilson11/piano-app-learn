import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';
import { virtualPiano } from '../helpers/setup.js';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const piano = page => page.getByLabel('Piano input');
async function openTheory(page) {
  await click(page, 'Learn');
  await click(page, 'Theory');
  await page.getByText('Find C4', { exact: true }).waitFor();
}

test('the first visit requires acknowledgement once and never activates the mic', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(10000);
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        sessionStorage.setItem('requested', 'yes');
        throw new DOMException('Denied', 'NotAllowedError');
      };
    });
    await page.goto(url + '/?test');
    const welcome = page.getByRole('dialog', { name: 'Playing on a real piano' });
    await welcome.waitFor();
    assert.equal(await welcome.getByRole('button').count(), 1);
    await page.keyboard.press('Escape');
    await page.mouse.click(4, 4);
    assert.ok(await welcome.isVisible());
    await page.reload();
    await welcome.waitFor();
    await click(page, 'I acknowledge');
    await page.locator('.setup-invite').waitFor();
    await page.reload();
    await page.locator('.setup-invite').waitFor({ state: 'attached' });
    assert.equal(await welcome.count(), 0);
    await openTheory(page);
    assert.equal(await piano(page).inputValue(), 'mic');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('requested')), null);
    await click(page, 'Enable mic');
    await page.getByText(/Microphone access is off/).waitFor();
    assert.equal(await piano(page).inputValue(), 'touch');
    assert.ok(await page.locator('.theory .piano-reminder').isVisible());
    await click(page, 'C4');
    await page.getByText('Correct · C4', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
  }, { mobile: true, firstVisit: true, prefix: '/piano-app-learn' });
});

test('Theory microphone scores a sampled key and releases it on screen switch', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(10000);
    // This helper plays at A432 to exercise the tuning adjustment.
    await page.addInitScript(() => localStorage.setItem('coach', JSON.stringify({ tuning: 432 })));
    await virtualPiano(page, url + '/?test');
    await openTheory(page);
    await click(page, 'Enable mic');
    await page.getByText(/Listening for one piano/).waitFor();
    await page.evaluate(() => hit([60]));
    await page.getByText('Correct · C4', { exact: true }).waitFor();
    assert.equal(await page.locator('.theory .heard').textContent(), 'Heard C4');
    await piano(page).selectOption('touch');
    await page.waitForFunction(() => tracks.length === 1 && tracks[0].readyState === 'ended');
    await click(page, 'Next question');
    await click(page, 'E4');
    await page.getByText('Correct · E4', { exact: true }).waitFor();
    await click(page, 'Songs');
    await click(page, 'Practice Ode to Joy');
    await click(page, 'Start lesson');
    await page.locator('.lesson-actions').waitFor();
    assert.equal(await page.locator('.lesson-actions .primary').textContent(), 'Start with screen keys');
    await click(page, 'Start with screen keys');
    await page.locator('.player .piano-reminder').waitFor();
    assert.equal(await page.evaluate(() => tracks.length), 1);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('MIDI drives Theory, suppresses demos and is detached on navigation', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(10000);
    await page.goto(url + '/?test');
    await page.evaluate(() => {
      window.controller = { name: 'Test piano' };
      Object.defineProperty(navigator, 'requestMIDIAccess', {
        value: async () => ({ inputs: new Map([['p', controller]]) }),
      });
      window.press = n => controller.onmidimessage({ data: [144, n, 80], timeStamp: performance.now() });
    });
    await openTheory(page);
    await piano(page).selectOption('midi');
    await page.getByText('Connected to Test piano.').waitFor();
    await page.evaluate(() => press(62));
    await page.getByText(/D4 · Try a lower key/).waitFor();
    await page.evaluate(() => press(60));
    await page.getByText('Correct · C4', { exact: true }).waitFor();
    await page.getByLabel('Theory topic').selectOption('Chords');
    await page.evaluate(() => [60, 64, 67].forEach(press));
    await page.getByText('Correct · C4 E4 G4', { exact: true }).waitFor();
    await click(page, 'Arpeggios');
    await click(page, 'Hear pattern');
    await page.evaluate(() => press(48));
    const progress = page.getByLabel('Notes completed');
    assert.equal(await progress.evaluate(p => p.value), 0);
    await click(page, 'Try again');
    await page.evaluate(() => [48, 52, 55, 60, 55, 52, 48].forEach(press));
    await page.getByText('7 / 7 notes correct first try').waitFor();
    await click(page, 'Scales');
    await page.evaluate(() => press(48));
    assert.equal(await progress.evaluate(p => p.value), 1);
    await click(page, 'Sight-reading');
    assert.equal(await page.evaluate(() => controller.onmidimessage), null);
    await click(page, 'Songs');
    await click(page, 'Practice Ode to Joy');
    await click(page, 'Start lesson');
    await page.locator('.lesson-actions').waitFor();
    assert.equal(await page.locator('.lesson-actions .primary').textContent(), 'Start with MIDI');
    assert.deepEqual(errors, []);
  }, { mobile: true });
});
