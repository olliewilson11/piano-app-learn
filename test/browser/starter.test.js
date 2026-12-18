import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';
import { hiddenNotes } from '../../js/listen/check.js';

const E = 64, F = 65, G = 67, D = 62, C = 60;
const MELODY = [E, E, F, G, G, F, E, D, C, C, D, E, E, D, D, E, E, F, G, G, F, E, D, C, C, D, E, D, C, C];
const BASS = [48, 52, 50, 55, 52, 55, 48, 55, 48, 52, 50, 55, 52, 55, 55, 48];

test('the built-in piece is the Ode to Joy melody over a left hand of half notes, eight bars, five notes to a hand', async () => {
  await withPage(async (page, baseUrl, errors) => {
    await page.goto(baseUrl + '/test/fixtures/page.html');
    const steps = await page.evaluate(async () => {
      const { ScoreView } = await import('/js/score/view.js');
      const view = new ScoreView(document.getElementById('score'));
      return view.load(await (await fetch('/pieces/starter.musicxml')).text());
    });

    const right = steps.flatMap((s) => s.notes.filter((n) => n.staff === 0).map((n) => n.midi));
    const left = steps.flatMap((s) => s.notes.filter((n) => n.staff === 1).map((n) => ({ midi: n.midi, t: s.t })));
    assert.equal(Math.max(...steps.map((s) => s.bar)) + 1, 8);
    assert.deepEqual(right, MELODY);
    assert.ok(right.every((midi) => midi >= 60 && midi <= 67));
    assert.deepEqual(left.map((n) => n.midi), BASS);
    assert.ok(left.every((n) => n.midi >= 48 && n.midi <= 55));
    assert.deepEqual(left.map((n) => n.t), BASS.map((_, i) => i * 0.5));          // one half note at a time
    assert.deepEqual(errors, []);

    // Every note can be checked by the microphone except the last: the closing C over the left hand's C.
    const hidden = steps.flatMap((s) => [...hiddenNotes(s.notes.map((n) => n.midi), s.sounding)].map((midi) => [s.index, midi]));
    assert.deepEqual(hidden, [[steps.length - 1, C]]);
  });
});
