import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';
import { virtualPiano } from '../helpers/setup.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const tap = (page, name) => button(page, name).tap();
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('coach') || '{}'));
const tracks = page => page.evaluate(() => window.tracks.map(t => t.readyState));

test('first visit, optional setup, explicit save, manual controls and forget on mobile', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(15000);
    await virtualPiano(page, url + '/?test');
    await tap(page, 'Set up my piano');
    await button(page, 'Precision setup').waitFor();
    assert.deepEqual(await tracks(page), []);
    await tap(page, 'Quick setup');
    await tap(page, 'Start microphone');
    await page.getByText('Middle C', { exact: true }).waitFor();
    await page.evaluate(() => window.hit([67]));
    await page.getByText(/Heard G4/).waitFor();
    for (const [label, notes] of [
      ['Middle C', [60]], ['G above middle C', [67]], ['A above middle C', [69]],
      ['C major', [60, 64, 67]], ['F major', [65, 69, 72]], ['G major', [67, 71, 74]],
    ]) {
      await page.getByRole('heading', { name: label, exact: true }).waitFor();
      await page.evaluate(n => window.hit(n), notes);
    }
    await button(page, 'Save profile').waitFor();
    assert.deepEqual(await tracks(page), ['ended']);
    assert.equal((await stored(page)).pianoProfile, undefined);
    await tap(page, 'Save profile');
    const { tuning, pianoProfile, autoMic } = await stored(page);
    assert.equal(tuning, 432);
    assert.equal(pianoProfile.chords, 3);
    assert.equal(autoMic, undefined);
    await page.getByText(/Quick setup saved/).waitFor();
    await tap(page, 'Done');
    await page.locator('.setup-reminder').waitFor();
    await tap(page, 'Songs');
    assert.equal(await page.locator('.setup-reminder').isVisible(), false);
    await tap(page, 'Home');
    await tap(page, 'Remind me in a week');
    await page.reload();
    await button(page, 'Settings').waitFor();
    assert.equal(await page.locator('.setup-reminder').isVisible(), false);
    await page.evaluate(() => {
      const c = JSON.parse(localStorage.getItem('coach'));
      c.pianoProfile.remindAfter = Date.now() - 1;
      localStorage.setItem('coach', JSON.stringify(c));
    });
    await page.reload();
    await page.locator('.setup-reminder').waitFor();
    await tap(page, 'Precision setup');
    await page.getByText('Let’s hear both hands').waitFor();
    await tap(page, 'Close settings');
    await tap(page, 'Settings');
    await tap(page, 'Done');
    await page.reload();
    await tap(page, 'Settings');
    assert.equal(await page.locator('.setup-invite').isVisible(), false);
    await page.getByLabel('Strike sensitivity').selectOption('1.35');
    await page.getByLabel('Use piano profile').uncheck();
    assert.equal((await stored(page)).tuning, 440);
    await page.getByLabel('Use piano profile').check();
    assert.equal((await stored(page)).tuning, 432);
    await tap(page, 'Forget piano profile');
    await tap(page, 'Forget profile');
    const prefs = await stored(page);
    assert.equal(prefs.pianoProfile, null);
    assert.equal(prefs.tuning, 440);
    assert.equal(prefs.sensitivity, 1.35);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('skipping, refusal and cancellation are safe with an existing piano profile', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(12000);
    await page.goto(url + '/?test');
    await tap(page, 'Set up later');
    await page.reload();
    await button(page, 'Settings').waitFor();
    assert.equal(await page.locator('.setup-invite').isVisible(), false);
    await page.evaluate(() => {
      navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('denied', 'NotAllowedError'); };
      const pianoProfile = { version: 1, enabled: true, tuning: 435, previousTuning: 440,
        noteDb: -28, peakDb: -15, roomDb: -60, chords: 0, chordDb: null };
      localStorage.setItem('coach', JSON.stringify({ tuning: 435, pianoProfile }));
    });
    const original = await stored(page);
    await tap(page, 'Settings');
    await tap(page, 'Recalibrate');
    await tap(page, 'Quick setup');
    await tap(page, 'Start microphone');
    await page.getByText(/Microphone access is off/).waitFor();
    await tap(page, 'Set up later');
    await virtualPiano(page, url + '/?test');
    await tap(page, 'Settings');
    await tap(page, 'Recalibrate');
    await tap(page, 'Quick setup');
    await tap(page, 'Start microphone');
    await page.getByText('Middle C', { exact: true }).waitFor();
    await tap(page, 'Cancel');
    assert.deepEqual(await tracks(page), ['ended']);
    assert.deepEqual(await stored(page), original);
    await tap(page, 'Settings');
    await tap(page, 'Recalibrate');
    await tap(page, 'Quick setup');
    await tap(page, 'Start microphone');
    await page.getByText('Middle C', { exact: true }).waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.deepEqual(await tracks(page), ['ended', 'ended']);
    assert.equal(await page.locator('.piano-setup').isVisible(), false);
    assert.deepEqual(await stored(page), original);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('three notes suffice and the listening lab uses the saved settings', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(15000);
    await virtualPiano(page, url + '/?test');
    await tap(page, 'Set up my piano');
    await tap(page, 'Quick setup');
    await tap(page, 'Start microphone');
    for (const [target, midi] of [['C4', 60], ['G4', 67], ['A4', 69]]) {
      await page.locator('.setup-target').filter({ hasText: target }).waitFor();
      await page.evaluate(n => window.hit([n]), midi);
    }
    await tap(page, 'Finish without chords');
    assert.deepEqual(await tracks(page), ['ended']);
    await tap(page, 'Save profile');
    assert.equal((await stored(page)).pianoProfile.chords, 0);
    await page.goto(url + '/hearing-lab/index.html');
    await page.waitForFunction(() => document.querySelector('#tuning').textContent.includes('432 Hz · Piano profile on'));
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('extend an existing calibration, switch instruments and forget one without losing the other', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(12000);
    await virtualPiano(page, url + '/?test');
    await page.evaluate(() => localStorage.setItem('coach', JSON.stringify({ tuning: 432, autoMic: false,
      pianoProfile: { version: 1, enabled: true, tuning: 432, previousTuning: 440,
        noteDb: -28, peakDb: -15, roomDb: -60, chords: 0, chordDb: null } })));
    await tap(page, 'Settings');
    await tap(page, 'Rename');
    await page.getByLabel('Profile name').fill('Living room');
    await tap(page, 'Save name');
    await tap(page, 'Learn bass notes');
    await tap(page, 'Start microphone');
    const play = async (key, midi) => {
      await page.locator('.setup-target').filter({ hasText: key }).waitFor();
      await page.evaluate(n => window.hit([n]), midi);
    };
    await play('C3', 48);
    await page.locator('.setup-target').filter({ hasText: 'D3' }).waitFor();
    await tap(page, 'Skip this key');
    await play('E3', 52);
    await page.locator('.setup-target').filter({ hasText: 'F3' }).waitFor();
    await tap(page, 'Finish bass check');
    assert.equal((await stored(page)).pianoProfile.signatures, undefined);
    await tap(page, 'Save profile');
    assert.deepEqual(Object.keys((await stored(page)).pianoProfile.signatures), ['48', '52']);
    await page.getByLabel('Strike sensitivity').selectOption('1.35');
    await tap(page, 'Add piano');
    await tap(page, 'Quick setup');
    await tap(page, 'Start microphone');
    for (const [key, midi] of [['C4', 60], ['G4', 67], ['A4', 69]]) await play(key, midi);
    await tap(page, 'Finish without chords');
    await page.getByLabel('Profile name').fill('Living room');
    await tap(page, 'Save profile');
    assert.equal(await page.getByLabel('Profile name').isVisible(), true);
    await page.getByLabel('Profile name').fill('Studio');
    await tap(page, 'Save profile');
    await page.getByLabel('Piano tuning').selectOption('442');
    await page.getByLabel('Strike sensitivity').selectOption('0.75');
    await page.reload();
    await tap(page, 'Settings');
    const piano = page.getByRole('combobox', { name: 'Piano profile', exact: true });
    await piano.selectOption({ label: 'Living room' });
    const a = await stored(page);
    assert.equal(a.pianoProfile.name, 'Living room');
    assert.equal(a.tuning, 432);
    assert.equal(a.sensitivity, 1.35);
    await piano.selectOption({ label: 'Studio' });
    const b = await stored(page);
    assert.equal(b.tuning, 442);
    assert.equal(b.sensitivity, .75);
    assert.equal(b.pianoProfile.signatures, undefined);
    await tap(page, 'Forget piano profile');
    await tap(page, 'Forget profile');
    assert.deepEqual((await stored(page)).pianoProfile, a.pianoProfile);
    assert.equal((await stored(page)).otherPianos.length, 0);
    assert.equal((await stored(page)).autoMic, false);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});

test('Precision learns separate hands and dynamics, checks new combinations and stops reminders per piano', async () => {
  await withPage(async (page, url, errors) => {
    const { precisionPlan } = await import('../../js/listen/precision.js');
    const { noteNames } = await import('../../js/ui/note-names.js');
    page.setDefaultTimeout(7500);
    await virtualPiano(page, url + '/?test');
    await tap(page, 'Set up my piano');
    await tap(page, 'Precision setup');
    assert.deepEqual(await tracks(page), []);
    await tap(page, 'Start microphone');
    for (const [i, step] of precisionPlan.entries()) {
      await page.locator('.setup-kicker').filter({ hasText: ' · ' + (i + 1) + ' of ' + precisionPlan.length }).waitFor();
      assert.equal(await page.locator('.setup-target').innerText(), noteNames(step.keys));
      if (step.index === 3) {
        assert.equal(await page.locator('.setup-hand').count(), 2);
        await page.setViewportSize({ width: 844, height: 390 });
        assert.ok(await page.locator('.piano-setup').evaluate(p => p.scrollWidth <= p.clientWidth));
      }
      if (step.index === 6) await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(({ keys, stage }) => window.hit(keys, stage), step);
    }
    await button(page, 'Save profile').waitFor();
    assert.deepEqual(await tracks(page), ['ended']);
    assert.equal((await stored(page)).pianoProfile, undefined);
    await page.getByLabel('Profile name').fill('Main piano');
    await tap(page, 'Save profile');
    const { pianoProfile } = await stored(page);
    assert.equal(pianoProfile.precision.mixes.length, 12);
    assert.equal(Object.keys(pianoProfile.precision.treble).length, 10);
    assert.equal(pianoProfile.precision.results.length, 6);
    await tap(page, 'Done');
    await page.reload();
    await button(page, 'Settings').waitFor();
    assert.equal(await page.locator('.setup-reminder').isVisible(), false);
    await tap(page, 'Settings');
    await page.locator('.setup-score').waitFor();
    await tap(page, 'Recheck recognition');
    await tap(page, 'Start microphone');
    await tap(page, 'Cancel');
    assert.deepEqual((await stored(page)).pianoProfile, pianoProfile);
    await page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('coach'));
      const { precision, ...basic } = data.pianoProfile;
      data.otherPianos = [{ ...basic, enabled: false, name: 'Another piano' }];
      localStorage.setItem('coach', JSON.stringify(data));
    });
    await tap(page, 'Settings');
    const select = page.getByLabel('Piano profile', { exact: true });
    await select.selectOption({ label: 'Another piano' });
    await tap(page, 'Done');
    await page.locator('.setup-reminder').filter({ hasText: 'Another piano' }).waitFor();
    await tap(page, 'Settings');
    await select.selectOption({ label: 'Main piano' });
    await tap(page, 'Done');
    assert.equal(await page.locator('.setup-reminder').isVisible(), false);
    assert.deepEqual(errors, []);
  }, { mobile: true });
});
