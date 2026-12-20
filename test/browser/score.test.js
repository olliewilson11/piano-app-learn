import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const BLUE = '#1f6feb', RED = '#d1242f', GREY = '#8b949e', OTHER_HAND = '#c9d1d9';

/** Open the test page, load a fixture into a ScoreView kept as window.view, and return its steps. */
async function open(page, baseUrl, fixture) {
  await page.goto(baseUrl + '/test/fixtures/page.html');
  return page.evaluate(async (url) => {
    const { ScoreView } = await import('/js/score/view.js');
    window.view = new ScoreView(document.getElementById('score'));
    window.steps = await window.view.load(await (await fetch(url)).text());
    return window.steps;
  }, '/test/fixtures/' + fixture);
}

const onStaff = (step, staff) => step.notes.filter((n) => n.staff === staff).map((n) => n.midi).sort((a, b) => a - b);
const keyOf = (step, midi) => step.notes.find((n) => n.midi === midi).key;
/** The fill of every notehead drawn for a key. */
const headFills = (page, key) => page.evaluate((k) =>
  [...document.querySelectorAll(`[data-key="${k}"]`)].map((head) => head.getAttribute('fill')), key);
/** The fills of everything else drawn in the same note group: stem, flag, accidentals. */
const restFills = (page, key) => page.evaluate((k) => {
  const head = document.querySelector(`[data-key="${k}"]`);
  return [...head.closest('.vf-stavenote').querySelectorAll('path')].filter((p) => !p.dataset.key).map((p) => p.getAttribute('fill'));
}, key);

// Counted from the file itself: time in whole notes, right-hand notes, left-hand notes.
// The file has a nineteenth position, at 2.25, that holds only a rest. It is not a step.
const TWO_HANDS = [
  [0, [65, 71, 74], [49, 60]], [0.25, [71], [54]], [0.375, [74], []], [0.5, [], [55, 61, 67]], [0.75, [70], [52]],
  [1, [74], [56]], [1.25, [76], [50]], [1.5, [69], [52]], [1.75, [61], []], [2, [59], [55]], [2.125, [61], []],
  [2.375, [], [47]], [2.5, [71], [48, 52]], [2.625, [74], []], [2.75, [71], [54]], [3, [76], [50]],
  [3.375, [86], []], [3.5, [86], []],
];

test('a two-hand piece becomes one step for each moment a note is struck, with each hand on its own staff', async () => {
  await withPage(async (page, baseUrl, errors) => {
    const steps = await open(page, baseUrl, 'two-hands.musicxml');

    assert.deepEqual(steps.map((s) => [s.t, onStaff(s, 0), onStaff(s, 1)]), TWO_HANDS);
    assert.deepEqual(steps.map((s) => s.index), steps.map((_, i) => i));
    assert.deepEqual(steps[0].notes.map((n) => n.key), ['0:0', '0:1', '0:2', '0:3', '0:4']);
    assert.deepEqual(steps.map((s) => s.bar), [0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3]);
    assert.deepEqual(errors, []);
  });
});

test('a tied-on note, a rest and a grace note are not steps', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'tie-and-rest.musicxml');

    assert.deepEqual(steps.map((s) => s.notes.map((n) => n.midi)), [[60], [64]]);
    assert.deepEqual(steps.map((s) => s.bar), [0, 1]);
  });
});

test('a grace note is not asked for, and may sound with the note it leads to without being called wrong', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'tie-and-rest.musicxml');     // its second bar: a grace D before an E

    assert.deepEqual(steps.map((s) => [s.notes.map((n) => n.midi), s.sounding]), [[[60], []], [[64], [62]]]);
  });
});

test('notes that are in the file but not printed are never asked for', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'hidden-notes.musicxml');

    assert.deepEqual(steps.map((s) => [s.t, onStaff(s, 0), onStaff(s, 1)]),
      [[0, [72], [48]], [0.25, [], [52]], [0.5, [74], [55]], [0.75, [], [52]]]);
  });
});

// repeat.musicxml: a repeat with a first and a second ending. Played: bar 1, bar 2, bar 1 again, bar 3, bar 4.
test('a repeat is walked the way it is played: back to its start, then on past the first ending', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'repeat.musicxml');

    assert.deepEqual(steps.map((s) => s.bar), [0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 2, 3]);
    assert.deepEqual(steps.map((s) => s.t), [0, 0.25, 0.5, 0.75, 1, 1.5, 0, 0.25, 0.5, 0.75, 2, 3]);
    assert.deepEqual(steps.map((s) => onStaff(s, 0)), [[72], [74], [76], [77], [79], [79], [72], [74], [76], [77], [81], [84]]);
  });
});

test('every step has its time in the order of playing, which keeps counting through a repeat', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'repeat.musicxml');
    // Bar 1, bar 2, bar 1 again, then the second ending and the last bar: five bars of four quarters.
    assert.deepEqual(steps.map((step) => step.at), [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 2.25, 2.5, 2.75, 3, 4]);
  });
});

test('a short first bar takes only its own length in the order of playing', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + '/test/fixtures/page.html');
    const steps = await page.evaluate(async () => {
      const { ScoreView } = await import('/js/score/view.js');
      const view = new ScoreView(document.getElementById('score'));
      return view.load(await (await fetch('/pieces/library/christmas/away-in-a-manger-1-tune.musicxml')).text());
    });
    // An upbeat of one quarter, then a bar of two quarters and two eighths, then the next bar.
    assert.deepEqual(steps.slice(0, 6).map((step) => step.at), [0, 0.25, 0.5, 0.75, 0.875, 1]);
  });
});

test('notes held before a repeat do not count as sounding once the music has gone back', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'repeat.musicxml');

    assert.deepEqual(steps.map((s) => s.sounding), [[], [48], [48], [48], [], [52], [], [48], [48], [48], [], []]);
  });
});

test('in a repeated passage a note shows its mark the first time through and again the second', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'repeat.musicxml');
    const first = steps[1].notes[0].key, second = steps[7].notes[0].key;      // the same printed D, played twice
    const fill = () => page.evaluate((k) =>
      [...document.querySelectorAll(`[data-keys~="${k}"]`)].map((head) => head.getAttribute('fill')), second);

    await page.evaluate((k) => window.view.mark(k, 'right'), first);
    assert.deepEqual(await fill(), [BLUE]);

    await page.evaluate(() => window.view.clearBar(0));
    assert.deepEqual(await fill(), [null]);

    await page.evaluate((k) => window.view.mark(k, 'wrong'), second);
    assert.deepEqual(await fill(), [RED]);
    await page.evaluate((k) => window.view.mark(k, 'right'), second);
    assert.deepEqual(await fill(), [BLUE]);
  });
});

test('a note held under later notes, also through a tie, is listed as sounding', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'held.musicxml');

    assert.deepEqual(steps.map((s) => [s.t, onStaff(s, 0), onStaff(s, 1), s.sounding]), [
      [0, [72], [48], []],
      [0.25, [74], [], [48]],
      [0.5, [76], [], [48]],
      [0.75, [77], [], [48]],
      [1, [79], [], [48]],
      [1.25, [81], [], [48]],
      [1.5, [83], [52], []],
    ]);
  });
});

test('marking a note colours all of it, and marking it none puts the original colour back', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'two-hands.musicxml');
    const key = keyOf(steps[1], 54);                       // a single note with a stem
    const before = [await headFills(page, key), await restFills(page, key)];
    assert.equal(before[0].length, 1);
    assert.ok(before[1].length >= 1);

    for (const [state, colour] of [['right', BLUE], ['wrong', RED], ['unchecked', GREY]]) {
      await page.evaluate(([k, s]) => window.view.mark(k, s), [key, state]);
      assert.deepEqual(await headFills(page, key), [colour]);
      assert.ok((await restFills(page, key)).every((fill) => fill === colour), state);
    }

    await page.evaluate((k) => window.view.mark(k, 'none'), key);
    assert.deepEqual([await headFills(page, key), await restFills(page, key)], before);
  });
});

test('a beamed note takes its stem with it, and the other hand takes its beams too', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'two-hands.musicxml');
    const key = keyOf(steps[1], 71);                       // the first of two beamed quavers in the right hand
    const stemAndBeam = () => page.evaluate((k) => {
      const id = document.querySelector(`[data-key="${k}"]`).closest('.vf-stavenote').id;
      return [document.getElementById(`${id}-stem`).getAttribute('stroke'), document.getElementById(`${id}-beam0`).getAttribute('fill')];
    }, key);
    const [stemBefore, beamBefore] = await stemAndBeam();

    await page.evaluate((k) => window.view.mark(k, 'right'), key);
    assert.deepEqual(await stemAndBeam(), [BLUE, beamBefore]);

    await page.evaluate(() => window.view.setHand('left'));
    assert.deepEqual(await stemAndBeam(), [OTHER_HAND, OTHER_HAND]);

    await page.evaluate(() => window.view.setHand('both'));
    assert.deepEqual(await stemAndBeam(), [stemBefore, beamBefore]);
  });
});

test('in a chord only the marked notehead changes colour, until the whole chord shares one mark', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'two-hands.musicxml');
    const [low, middle, high] = [65, 71, 74].map((midi) => keyOf(steps[0], midi));

    const stemBefore = await restFills(page, middle);
    assert.ok(stemBefore.length >= 1);

    await page.evaluate((k) => window.view.mark(k, 'wrong'), middle);
    assert.deepEqual(await headFills(page, middle), [RED]);
    assert.deepEqual(await headFills(page, low), [null]);
    assert.deepEqual(await headFills(page, high), [null]);
    assert.deepEqual(await restFills(page, middle), stemBefore);

    await page.evaluate((keys) => keys.forEach((k) => window.view.mark(k, 'right')), [low, middle, high]);
    assert.deepEqual([await headFills(page, low), await headFills(page, middle), await headFills(page, high)], [[BLUE], [BLUE], [BLUE]]);
    assert.ok((await restFills(page, middle)).every((fill) => fill === BLUE));
  });
});

test('a tied-on notehead is coloured together with the note it continues', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'tie-and-rest.musicxml');

    await page.evaluate((k) => window.view.mark(k, 'right'), steps[0].notes[0].key);

    assert.deepEqual(await headFills(page, steps[0].notes[0].key), [BLUE, BLUE]);
  });
});

test('the marker moves right with the steps, is kept in view, and can be hidden', async () => {
  await withPage(async (page, baseUrl) => {
    await open(page, baseUrl, 'two-hands.musicxml');
    const markerBox = () => page.evaluate(() => {
      const m = document.querySelector('.score-marker').getBoundingClientRect();
      const c = document.getElementById('score').getBoundingClientRect();
      const shown = getComputedStyle(document.querySelector('.score-marker')).display !== 'none';
      return { left: m.left + document.getElementById('score').scrollLeft, width: m.width, height: m.height, shown,
               inView: m.left >= c.left && m.right <= c.right };
    });

    await page.evaluate(() => window.view.showStep(0));
    const first = await markerBox();
    await page.evaluate(() => window.view.showStep(5));
    const sixth = await markerBox();

    assert.ok(first.shown && first.width > 8 && first.height > 100, JSON.stringify(first));
    assert.ok(sixth.left > first.left, `${sixth.left} > ${first.left}`);

    await page.evaluate(() => window.view.showStep(17));
    await page.waitForFunction(() => {
      const m = document.querySelector('.score-marker').getBoundingClientRect();
      const c = document.getElementById('score').getBoundingClientRect();
      return m.left >= c.left && m.right <= c.right && document.getElementById('score').scrollLeft > 300;
    }, null, { timeout: 5000 });

    await page.evaluate(() => window.view.showStep(null));
    assert.equal((await markerBox()).shown, false);
  });
});

test('a file that is not sheet music is refused, the page is left clean, and a good file still loads', async () => {
  await withPage(async (page, baseUrl, errors) => {
    await page.goto(baseUrl + '/test/fixtures/page.html');
    const result = await page.evaluate(async () => {
      const { ScoreView } = await import('/js/score/view.js');
      const view = new ScoreView(document.getElementById('score'));
      const attempt = async (source) => {
        try { await view.load(source); return 'loaded'; } catch (error) { return error.message; }
      };
      const text = async (name) => (await fetch('/test/fixtures/' + name)).text();
      const restsOnly = (await text('tie-and-rest.musicxml')).replace(/<pitch>.*?<\/pitch>/g, '<rest/>').replace(/<grace[^>]*>/g, '')
        .replace(/<tie [^>]*>|<notations>.*?<\/notations>/g, '');
      const outcomes = {
        truncated: await attempt(await text('broken.musicxml')),
        letter: await attempt('<?xml version="1.0"?><letter>Dear pianist</letter>'),
        notXml: await attempt('just some words'),
        restsOnly: await attempt(restsOnly),
      };
      outcomes.leftBehind = document.querySelectorAll('#score svg').length;
      outcomes.good = (await view.load(await text('two-hands.musicxml'))).length;
      return outcomes;
    });

    assert.deepEqual(result, { truncated: 'unreadable', letter: 'unreadable', notXml: 'unreadable', restsOnly: 'unreadable',
                               leftBehind: 0, good: 18 });
    assert.deepEqual(errors, []);
  });
});

test('a compressed .mxl file and a plain file both load from a Blob', async () => {
  await withPage(async (page, baseUrl) => {
    const plain = await open(page, baseUrl, 'two-hands.musicxml');

    const fromBlobs = await page.evaluate(async () => {
      const compressed = await (await fetch('/test/fixtures/two-hands.mxl')).blob();
      const uncompressed = await (await fetch('/test/fixtures/two-hands.musicxml')).blob();
      return [await window.view.load(compressed), await window.view.load(uncompressed)];
    });

    assert.deepEqual(fromBlobs[0], plain);
    assert.deepEqual(fromBlobs[1], plain);
  });
});

test('choosing a hand greys the other hand and forgets earlier marks', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'two-hands.musicxml');
    const fillsOnStaff = (staff) => page.evaluate((s) =>
      [...new Set([...document.querySelectorAll(`[data-staff="${s}"]`)].map((head) => head.getAttribute('fill')))], staff);
    await page.evaluate((k) => window.view.mark(k, 'right'), keyOf(steps[0], 49));

    await page.evaluate(() => window.view.setHand('left'));
    assert.deepEqual(await fillsOnStaff(0), [OTHER_HAND]);
    assert.deepEqual(await fillsOnStaff(1), [null]);

    await page.evaluate(() => window.view.setHand('right'));
    assert.deepEqual(await fillsOnStaff(0), [null]);
    assert.deepEqual(await fillsOnStaff(1), [OTHER_HAND]);

    await page.evaluate(() => window.view.setHand('both'));
    assert.deepEqual([await fillsOnStaff(0), await fillsOnStaff(1)], [[null], [null]]);
  });
});

test('the chosen hand is kept when another piece is loaded', async () => {
  await withPage(async (page, baseUrl) => {
    await open(page, baseUrl, 'two-hands.musicxml');

    const fills = await page.evaluate(async () => {
      window.view.setHand('left');
      await window.view.load(await (await fetch('/test/fixtures/held.musicxml')).text());
      return [...new Set([...document.querySelectorAll('[data-staff="0"]')].map((head) => head.getAttribute('fill')))];
    });

    assert.deepEqual(fills, [OTHER_HAND]);
  });
});

test('clearing a bar removes the marks in that bar only', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'held.musicxml');
    const inBar0 = steps[1].notes[0].key, inBar1 = steps[5].notes[0].key;
    await page.evaluate((keys) => keys.forEach((k) => window.view.mark(k, 'right')), [inBar0, inBar1]);

    await page.evaluate(() => window.view.clearBar(0));

    assert.deepEqual(await headFills(page, inBar0), [null]);
    assert.deepEqual(await headFills(page, inBar1), [BLUE]);
  });
});

test('a tap is mapped to the bar under it, and a tap off the music to nothing', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'held.musicxml');

    const bars = await page.evaluate(([k0, k1]) => {
      const centre = (key) => {
        const r = document.querySelector(`[data-key="${key}"]`).getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
      };
      const svg = document.querySelector('#score svg').getBoundingClientRect();
      return {
        first: window.view.barAt(...centre(k0)),
        second: window.view.barAt(...centre(k1)),
        below: window.view.barAt(centre(k0)[0], svg.bottom + 50),
        leftOfMusic: window.view.barAt(svg.left + 2, centre(k0)[1]),
      };
    }, [steps[2].notes[0].key, steps[5].notes[0].key]);

    assert.deepEqual(bars, { first: 0, second: 1, below: null, leftOfMusic: null });
  });
});

/** Give the score's box a fixed size, as the player screen does, then load a fixture. */
async function openInBox(page, baseUrl, fixture, width, height) {
  await page.goto(baseUrl + '/test/fixtures/page.html');
  await page.evaluate(([w, h]) => {
    Object.assign(document.getElementById('score').style, { width: `${w}px`, height: `${h}px`, overflowY: 'hidden' });
  }, [width, height]);
  return page.evaluate(async (url) => {
    const { ScoreView } = await import('/js/score/view.js');
    window.view = new ScoreView(document.getElementById('score'));
    window.steps = await window.view.load(await (await fetch(url)).text());
    return window.steps;
  }, '/test/fixtures/' + fixture);
}
const musicSize = (page) => page.evaluate(() => {
  const box = document.querySelector('#score svg').getBoundingClientRect();
  return { width: box.width, height: box.height };
});

test('the music is drawn larger to fill a tall box, but never so large that fewer than two bars show', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await openInBox(page, baseUrl, 'two-hands.musicxml', 844, 320);

    // Natural size is 971 x 195.5. The height would allow 1.6 times, the width of 844 allows 844 / 640 = 1.32 times.
    const size = await musicSize(page);
    assert.ok(Math.abs(size.height - 195.5 * 844 / 640) < 2, JSON.stringify(size));
    assert.ok(Math.abs(size.width / size.height - 970.94 / 195.5) < 0.01, JSON.stringify(size));

    const bar = await page.evaluate((key) => {
      const head = document.querySelector(`[data-key="${key}"]`).getBoundingClientRect();
      return window.view.barAt(head.left + head.width / 2, head.top + head.height / 2);
    }, steps[6].notes[0].key);
    assert.equal(bar, 1);
  });
});

/** How the noteheads and the marker sit in the box, top to bottom. */
const upright = (page) => page.evaluate(() => {
  const box = document.getElementById('score').getBoundingClientRect();
  const heads = [...document.querySelectorAll('[data-key]')].map((head) => head.getBoundingClientRect());
  const marker = document.querySelector('.score-marker').getBoundingClientRect();
  const svg = document.querySelector('#score svg');
  return {
    headsCut: heads.filter((head) => head.top < box.top - 0.5 || head.bottom > box.bottom + 0.5).length,
    markerCut: marker.top < box.top - 0.5 || marker.bottom > box.bottom + 0.5,
    scale: svg.getBoundingClientRect().height / svg.height.baseVal.value,
    scrolls: document.getElementById('score').style.overflowY,
  };
});

// tall.musicxml reaches from the lowest note of the piano to the highest: its one line is 327.5 px tall at natural size.
test('in a short box the whole height of the music is shown, drawn smaller rather than cut off', async () => {
  await withPage(async (page, baseUrl) => {
    await openInBox(page, baseUrl, 'tall.musicxml', 844, 240);

    const fit = await upright(page);
    assert.equal(fit.headsCut, 0);
    assert.ok(Math.abs(fit.scale - 234 / 327.5) < 0.01, JSON.stringify(fit));      // 0.71: the box height, less a little air
    assert.equal(fit.scrolls, 'hidden');
  });
});

test('when the music cannot be drawn small enough to fit, the box scrolls up and down and keeps the staves in view', async () => {
  await withPage(async (page, baseUrl) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });         // scroll in one jump, so the place can be read at once
    await openInBox(page, baseUrl, 'tall.musicxml', 844, 150);
    await page.evaluate(() => window.view.showStep(0));

    const fit = await upright(page);
    assert.ok(Math.abs(fit.scale - 0.6) < 0.01, JSON.stringify(fit));               // never smaller than this
    assert.equal(fit.scrolls, 'auto');
    assert.equal(fit.markerCut, false);
  });
});

test('a box with no fixed height leaves the music at its natural size', async () => {
  await withPage(async (page, baseUrl) => {
    await open(page, baseUrl, 'two-hands.musicxml');

    assert.ok(Math.abs((await musicSize(page)).height - 195.5) < 0.5);
  });
});

test('fitting again after the box changes size rescales the music and keeps the marker on its step', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await openInBox(page, baseUrl, 'two-hands.musicxml', 844, 320);
    await page.evaluate(() => window.view.showStep(2));

    const result = await page.evaluate((key) => {
      Object.assign(document.getElementById('score').style, { width: '500px', height: '200px' });
      window.view.fit();
      const head = document.querySelector(`[data-key="${key}"]`).getBoundingClientRect();
      const marker = document.querySelector('.score-marker').getBoundingClientRect();
      return { height: document.querySelector('#score svg').getBoundingClientRect().height,
               covers: marker.left <= head.left && marker.right >= head.right };
    }, steps[2].notes[0].key);

    assert.ok(Math.abs(result.height - 195.5 * 0.9) < 1, `height ${result.height}`);     // small boxes stop at 0.9 times
    assert.equal(result.covers, true);
  });
});

test('a looped bar is shown by a band that covers that bar and no other', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'held.musicxml');
    const band = (keys) => page.evaluate((list) => {
      const loop = document.querySelector('.score-loop');
      const box = loop.getBoundingClientRect();
      const inside = (key) => {
        const head = document.querySelector(`[data-key="${key}"]`).getBoundingClientRect();
        return head.left >= box.left && head.right <= box.right;
      };
      return { shown: getComputedStyle(loop).display !== 'none', inside: list.map(inside) };
    }, keys);
    const keys = [steps[0].notes[0].key, steps[3].notes[0].key, steps[4].notes[0].key, steps[6].notes[0].key];

    await page.evaluate(() => window.view.showLoop(1));
    assert.deepEqual(await band(keys), { shown: true, inside: [false, false, true, true] });

    await page.evaluate(() => window.view.showLoop(0));
    assert.deepEqual(await band(keys), { shown: true, inside: [true, true, false, false] });

    await page.evaluate(() => window.view.showLoop(null));
    assert.equal((await band(keys)).shown, false);
  });
});

test('with reduced motion asked for, the music jumps to the marker instead of sliding', async () => {
  await withPage(async (page, baseUrl) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, baseUrl, 'two-hands.musicxml');

    const scrolled = await page.evaluate(() => {
      window.view.showStep(17);
      return document.getElementById('score').scrollLeft;
    });

    assert.ok(scrolled > 300, `scrolled ${scrolled}`);
  });
});

/** What the test needs to know about where things are drawn, in page px. */
const drawn = (page, keys) => page.evaluate((list) => {
  const box = (el) => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, height: b.height, width: b.width }; };
  const score = document.getElementById('score');
  return {
    lines: score.dataset.lines, scrollTop: score.scrollTop, box: box(score), music: box(document.querySelector('#score svg')),
    marker: box(document.querySelector('.score-marker')), loop: box(document.querySelector('.score-loop')),
    heads: Object.fromEntries(list.map((key) => [key, box(document.querySelector(`[data-key="${key}"]`))])),
  };
}, keys);
/** Inside, give or take a pixel of rounding. */
const within = (inner, outer) => inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1 && inner.left >= outer.left - 1 && inner.right <= outer.right + 1;

test('in a tall box the music runs over several lines, each as wide as the box', async () => {
  await withPage(async (page, baseUrl, errors) => {
    const steps = await openInBox(page, baseUrl, 'two-hands.musicxml', 500, 700);
    const [first, later] = [steps[0].notes[0].key, steps[9].notes[0].key];        // bar 1 and bar 3

    const d = await drawn(page, [first, later]);

    assert.equal(d.lines, 'many');
    assert.ok(d.music.width <= 501 && d.music.width > 440, `music is ${d.music.width} wide`);
    assert.ok(d.heads[later].top > d.heads[first].bottom + 100, 'bar 3 is on a lower line');
    assert.ok(d.heads[later].left < 250, 'and starts again at the left');
    assert.deepEqual(steps.map((s) => [s.t, onStaff(s, 0), onStaff(s, 1)]), TWO_HANDS);
    assert.deepEqual(errors, []);
  });
});

test('a short box keeps the music on one long line', async () => {
  await withPage(async (page, baseUrl) => {
    await openInBox(page, baseUrl, 'two-hands.musicxml', 844, 320);

    assert.equal((await drawn(page, [])).lines, 'one');
  });
});

test('on several lines the marker and the loop band stay on their own line, and a tap finds the bar on its line', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await openInBox(page, baseUrl, 'two-hands.musicxml', 500, 700);
    const [first, later] = [steps[0].notes[0].key, steps[9].notes[0].key];

    await page.evaluate(() => { window.view.showStep(0); window.view.showLoop(0); });
    const top = await drawn(page, [first, later]);
    assert.ok(top.marker.top < top.heads[first].top && top.marker.bottom > top.heads[first].bottom, 'the marker covers its note');
    assert.ok(top.marker.bottom < top.heads[later].top, 'and stops above the next line');
    assert.ok(top.loop.bottom < top.heads[later].top && top.loop.left <= top.heads[first].left && top.loop.right >= top.heads[first].right);

    await page.evaluate(() => { window.view.showStep(9); window.view.showLoop(2); });
    const lower = await drawn(page, [first, later]);
    assert.ok(lower.marker.top > top.marker.bottom, 'the marker has moved down a line');
    assert.ok(lower.marker.top < lower.heads[later].top && lower.marker.bottom > lower.heads[later].bottom);
    assert.ok(lower.loop.top > top.loop.bottom && lower.loop.left <= lower.heads[later].left && lower.loop.right >= lower.heads[later].right);

    const bars = await page.evaluate(([a, b]) => [a, b].map((key) => {
      const head = document.querySelector(`[data-key="${key}"]`).getBoundingClientRect();
      return window.view.barAt(head.left + head.width / 2, head.top + head.height / 2);
    }), [first, later]);
    assert.deepEqual(bars, [0, 2]);
  });
});

test('on several lines, moving to a line that is out of view scrolls down to it', async () => {
  await withPage(async (page, baseUrl) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(baseUrl + '/test/fixtures/page.html');
    await page.evaluate(() => Object.assign(document.getElementById('score').style, { width: '500px', height: '380px' }));
    const steps = await page.evaluate(async () => {
      const { ScoreView } = await import('/js/score/view.js');
      window.view = new ScoreView(document.getElementById('score'));
      return window.view.load(await (await fetch('/pieces/starter.musicxml')).text());
    });

    await page.evaluate(() => window.view.showStep(0));
    const before = await drawn(page, []);
    await page.evaluate((last) => window.view.showStep(last), steps.length - 1);
    const after = await drawn(page, []);

    assert.equal(before.lines, 'many');
    assert.ok(before.music.height > 450, `the piece is ${before.music.height} tall`);      // three lines in a box of 380
    assert.equal(before.scrollTop, 0);
    assert.ok(after.scrollTop > 100, `scrolled ${after.scrollTop}`);
    assert.ok(within(after.marker, after.box), JSON.stringify([after.marker, after.box]));
  });
});

test('marks and the marker stay on their notes when the box changes shape and the music is laid out again', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await openInBox(page, baseUrl, 'two-hands.musicxml', 844, 320);
    const [marked, shown] = [steps[1].notes[0].key, steps[9].notes[0].key];
    await page.evaluate(([k]) => { window.view.mark(k, 'right'); window.view.showStep(9); }, [marked]);
    const reshape = (width, height) => page.evaluate(([w, h]) => {
      Object.assign(document.getElementById('score').style, { width: `${w}px`, height: `${h}px` });
      window.view.fit();
    }, [width, height]);

    await reshape(500, 700);
    const tall = await drawn(page, [marked, shown]);
    assert.equal(tall.lines, 'many');
    assert.deepEqual(await headFills(page, marked), [BLUE]);
    assert.ok(tall.marker.left <= tall.heads[shown].left && tall.marker.right >= tall.heads[shown].right
      && tall.marker.top < tall.heads[shown].top && tall.marker.bottom > tall.heads[shown].bottom);

    await reshape(844, 320);
    const wide = await drawn(page, [marked, shown]);
    assert.equal(wide.lines, 'one');
    assert.deepEqual(await headFills(page, marked), [BLUE]);
    assert.ok(wide.marker.left <= wide.heads[shown].left && wide.marker.right >= wide.heads[shown].right);
  });
});

test('a long piece on one line keeps its natural spacing instead of being squeezed', async () => {
  await withPage(async (page, baseUrl, errors) => {
    await page.goto(baseUrl + '/test/fixtures/page.html');
    await page.evaluate(() => Object.assign(document.getElementById('score').style, { width: '844px', height: '279px' }));

    const result = await page.evaluate(async () => {
      // The built-in piece thirty times over: 240 bars.
      const starter = await (await fetch('/pieces/starter.musicxml')).text();
      const bars = starter.match(/    <measure number="\d+">[\s\S]*?    <\/measure>\n/g);
      const attributes = bars[0].match(/      <attributes>[\s\S]*?<\/attributes>\n/)[0];
      const plain = bars.map((bar) => bar.replace(attributes, '').replace(/      <barline[\s\S]*?<\/barline>\n/, ''));
      let long = starter.slice(0, starter.indexOf(bars[0])) + bars[0].replace(/      <barline[\s\S]*?<\/barline>\n/, '');
      for (let i = 1; i < 240; i++) long += plain[i % 8].replace(/number="\d+"/, `number="${i + 1}"`);
      long += '  </part>\n</score-partwise>\n';

      const { ScoreView } = await import('/js/score/view.js');
      const view = new ScoreView(document.getElementById('score'));
      const steps = await view.load(long);
      const svg = document.querySelector('#score svg');
      const last = document.querySelector(`[data-key="${steps.length - 1}:0"]`).getBoundingClientRect();
      return { lines: document.getElementById('score').dataset.lines, bars: steps[steps.length - 1].bar + 1,
               widthPerBar: svg.width.baseVal.value / 240, lastInside: last.right <= svg.getBoundingClientRect().right };
    });

    assert.equal(result.lines, 'one');
    assert.equal(result.bars, 240);
    // Drawn freely, these bars are 156 px wide. Squeezed into the library's usual limit they would be 136 px.
    assert.ok(result.widthPerBar > 150, `each bar gets ${result.widthPerBar} px`);
    assert.equal(result.lastInside, true);
    assert.deepEqual(errors, []);
  });
});

test('a MusicXML file saved as UTF-16 loads from a Blob', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + '/test/fixtures/page.html');

    const loaded = await page.evaluate(async () => {
      const text = await (await fetch('/test/fixtures/tie-and-rest.musicxml')).text();
      const encode = (littleEndian) => {
        const bytes = new Uint8Array(2 + 2 * text.length);
        const view = new DataView(bytes.buffer);
        view.setUint16(0, 0xfeff, littleEndian);                 // the byte order mark
        for (let i = 0; i < text.length; i++) view.setUint16(2 + 2 * i, text.charCodeAt(i), littleEndian);
        return new Blob([bytes]);
      };
      const { ScoreView } = await import('/js/score/view.js');
      const view = new ScoreView(document.getElementById('score'));
      const midis = (steps) => steps.map((step) => step.notes.map((n) => n.midi));
      return [midis(await view.load(encode(true))), midis(await view.load(encode(false)))];
    });

    assert.deepEqual(loaded, [[[60], [64]], [[60], [64]]]);
  });
});

test('all the marks can be taken away at once, and the other hand stays grey', async () => {
  await withPage(async (page, baseUrl) => {
    const steps = await open(page, baseUrl, 'held.musicxml');
    const [inBar0, inBar1, leftHand] = [steps[1].notes[0].key, steps[5].notes[0].key, keyOf(steps[0], 48)];
    await page.evaluate(([a, b, c]) => {
      window.view.setHand('right');
      window.view.mark(a, 'right');
      window.view.mark(b, 'wrong');
    }, [inBar0, inBar1, leftHand]);
    assert.deepEqual([await headFills(page, inBar0), await headFills(page, inBar1)], [[BLUE], [RED]]);

    await page.evaluate(() => window.view.clearAll());

    assert.deepEqual([await headFills(page, inBar0), await headFills(page, inBar1)], [[null], [null]]);
    assert.deepEqual(await headFills(page, leftHand), [OTHER_HAND, OTHER_HAND]);     // the tied C3 has two noteheads
  });
});
