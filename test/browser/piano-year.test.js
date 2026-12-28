import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
test(
  'every assigned score parses and has playable steps for the requested hand',
  { timeout: 150000 },
  async () => {
    await withPage(async (page, url, errors) => {
      await page.goto(url + '/test/fixtures/page.html');
      const report = await page.evaluate(async () => {
        const { yearTasks, yearStudy, concertPass } = await import('/js/practice/piano-year.js');
        const { readingPiece, readingScore } = await import('/js/score/theory.js');
        const { readScore, analyse } = await import('/js/ui/song-study.js');
        const { timeline, assess, strike } = await import('/js/practice/performance.js');
        const { Session } = await import('/js/practice/session.js');
        const { excerpts } = await import('/js/practice/year-excerpts.js');
        const cache = new Map();
        let tasks = 0,
          concerts = 0;
        for (const task of yearTasks.values()) {
          if (task.echo) continue;
          const key = task.file || task.pieceId;
          if (!cache.has(key)) {
            const score = task.file
              ? await readScore({ file: key }, { file: key }, true)
              : await analyse(yearStudy(key)?.source || readingScore(readingPiece(key)));
            if (task.file) {
              const rows = excerpts[key];
              if (rows?.length !== score.steps.length) throw Error('Stale practice line for ' + key);
              for (const [i, step] of score.steps.entries()) {
                const [bar, time, right, left] = rows[i];
                if (bar !== step.bar + 1 || time !== Math.round((step.at ?? step.t) * 192))
                  throw Error('Practice rhythm diverged from ' + key);
                for (const [staff, voice] of [right,left].entries()) {
                  const hand = step.notes.filter(n => n.staff === staff);
                  if (!hand.length && !voice) continue;
                  const outer = (staff ? Math.min : Math.max)(...hand.map(n => n.midi));
                  if (voice?.[0] !== outer || !hand.some(n => n.midi === outer && Math.round(n.duration * 192) === voice[1]))
                    throw Error('Practice pitches diverged from ' + key);
                }
              }
            }
            cache.set(key, score.steps);
          }
          const steps = cache.get(key).filter((s) => s.bar >= task.start - 1 && s.bar < task.end);
          const session = new Session(steps, { hand: task.hand });
          if (!session.current || session.bars !== task.end - task.start + 1)
            throw new Error('Missing played bars ' + task.id + ' ' + session.bars);
          const events = timeline(steps, task.hand, task.bpm);
          if (task.concert) {
            for (const event of events) strike(event, event.notes, event.time);
            const score = assess(events, task.bpm);
            if (!concertPass(task, task.hand, task.bpm, score)) throw new Error(task.id);
            concerts++;
          } else {
            let finished = false;
            for (const e of events)
              finished = session.onVerdict({ verdict: 'right', unchecked: [], wrong: [], missing: [] }).finished;
            if (!finished) throw new Error('No finish ' + task.id);
          }
          tasks++;
        }
        return { tasks, concerts };
      });
      assert.deepEqual(report, { tasks: 468, concerts: 52 });
      assert.deepEqual(errors, []);
    });
  },
);

test('a beginner can use the onscreen piano, resume a session and practise an ear pattern', async () => {
  await withPage(
    async (page, url, errors) => {
      page.setDefaultTimeout(9000);
      await page.goto(url + '/?test');
      await click(page, 'Learn');
      await page.getByText(/C4 · Right hand · Thumb/).waitFor();
      await click(page, 'Show me');
      await page.getByText(/D4 · Right hand · Index/).waitFor();
      await click(page, 'Stop study');
      await page.locator('.year-task.current').getByRole('button', { name: 'Practise' }).click();
      await click(page, 'Start with screen keys');
      await page.getByRole('button', { name: 'C4', exact: true }).waitFor();
      assert.equal(await page.locator('.keyboard .white').count(), 8);
      for (const name of 'C4 D4 E4 D4 C4 C4 E4 C4'.split(' ')) await click(page, name);
      await click(page, 'Back to session');
      await page
        .locator('.year-task.current h4')
        .getByText(/Frère Jacques/)
        .waitFor();
      await page.reload();
      await click(page, 'Learn');
      await page.locator('.year-task.current').getByRole('button', { name: 'Hear passage' }).click();
      await click(page, 'Stop');
      await page.locator('.year-task.current').getByRole('button', { name: 'Practise' }).click();
      await click(page, 'Start with screen keys');
      for (const name of 'C4 D4 E4 C4'.split(' ')) await click(page, name);
      await click(page, 'Back to session');
      await page.getByText(/Finish guided practice above/).waitFor();
      await click(page, 'Next session');
      await page.locator('.year-tab').nth(2).click();
      await click(page, 'Hear pattern');
      await click(page, 'D4');
      await page.getByText(/lower key for note 1/).waitFor();
      for (const name of ['C4', 'D4', 'E4']) await click(page, name);
      await page.getByText('Echo complete').waitFor();
      await page.locator('.year-task.current').getByRole('button', { name: 'Practise' }).click();
      await click(page, 'Start with screen keys');
      assert.equal(await page.getByLabel('Practice mode').inputValue(), 'Learn');
      assert.equal(await page.getByRole('button', { name: 'Listen' }).count(), 0);
      await click(page, 'Piano year');
      await click(page, 'Progress');
      await page.getByText('0 / 260 sessions', { exact: true }).waitFor();
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

test('the final recital rejects silence and a slow take, then saves an accurate complete timed performance', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(9000);
    await page.goto(url + '/?test#piano-year');
    await page.getByText('All 52 weeks', { exact: false }).click();
    await page.locator('.year-map summary').filter({ hasText: 'Term 4' }).click();
    await page.locator('.week-choice').filter({ hasText: '52.' }).first().click();
    await page.locator('.year-tab').last().click();
    await page.locator('.year-task h4').getByText(/Spa/).waitFor();
    await page.evaluate(async () => {
      const { readScore } = await import('/js/ui/song-study.js');
      const { timeline } = await import('/js/practice/performance.js');
      const piece = { file: 'library/repertoire/the-spa.musicxml' };
      const { steps } = await readScore(piece, piece, true);
      window.events = (bpm) => timeline(steps, 'both', bpm);
      window.keyboard = { name: 'Test MIDI' };
      Object.defineProperty(navigator, 'requestMIDIAccess', {
        value: async () => ({ inputs: new Map([['m', keyboard]]) }),
      });
    });
    await click(page, 'Open performance');
    await click(page, 'Start with MIDI');
    await page.getByText(/MIDI · Test MIDI/).waitFor();
    const perform = async (bpm, silent) => {
      if (!(await page.getByLabel('Playback tempo').isVisible())) await click(page, 'Controls');
      await page.getByLabel('Playback tempo').selectOption(String(bpm));
      await page.evaluate(
        ({ bpm, silent }) => {
          let clock = 1000;
          const now = performance.now.bind(performance);
          performance.now = () => clock;
          document.querySelector('.guide .primary').click();
          if (!silent)
            for (const e of window.events(bpm))
              for (const n of e.notes)
                window.keyboard.onmidimessage({
                  data: [144, n, 80],
                  timeStamp: clock + (4 * 60000) / bpm + e.time,
                });
          clock += 200000;
          requestAnimationFrame(() => {
            performance.now = now;
          });
        },
        { bpm, silent },
      );
      await page.locator('.lesson-panel[open]').waitFor();
    };
    await perform(72, true);
    await page.getByText(/0% pitch · 0% on time/).waitFor();
    await click(page, 'Retry');
    await perform(60, false);
    await page.getByText(/Return to the target tempo/).waitFor();
    await click(page, 'Retry');
    await perform(72, false);
    await page.getByText(/Performance passed · 100% pitch · 100% on time/).waitFor();
    await click(page, 'Back to session');
    await page
      .locator('.year-earned')
      .getByText(/100% pitch · 100% on time · 72 BPM/)
      .waitFor();
    await page.reload();
    await click(page, 'Progress');
    // A concert earns its own pass. The five workshop skills still remain.
    await page.getByText('0 / 260 sessions', { exact: true }).waitFor();
    await page.locator('.year-report summary').click();
    await page.getByText(/1 \/ 52 performances passed/).waitFor();
    assert.deepEqual(errors, []);
  });
});

test('rhythm replay and three clean bar repairs do not award a performance', async () => {
  await withPage(async (page, url, errors) => {
    page.setDefaultTimeout(8000);
    await page.goto(url + '/?test#piano-year');
    await page.getByText(/Frère Jacques · 40 BPM/).waitFor();
    await page.locator('.year-tab').nth(1).click();
    await page.getByText(/Tap the rhythm · Frère/).click();
    await click(page, 'Hear rhythm');
    await page.locator('.rhythm-dots i').first().waitFor();
    assert.equal(await page.locator('.rhythm-dots i').count(), 8);
    await click(page, 'Reset');
    for (let i = 0; i < 8; i++) await click(page, 'Tap rhythm');
    await page.getByText(/Tap 2 came early/).waitFor();
    await page.locator('.year-tab').nth(4).click();
    await click(page, 'Open performance');
    await click(page, 'Start with screen keys');
    await page.evaluate(() => {
      const original = performance.now.bind(performance);
      let ms = 0;
      performance.now = () => ms;
      document.querySelector('.guide .primary').click();
      ms += 60000;
      requestAnimationFrame(() => {
        performance.now = original;
      });
    });
    await click(page, 'Practise bar 1');
    await click(page, 'Start with screen keys');
    await page.waitForFunction(() => window.__test);
    await page.evaluate(() => {
      for (let i = 0; i < 12; i++)
        window.__test.verdict({ verdict: 'right', wrong: [], missing: [], unchecked: [] });
    });
    await page.getByText(/Three clean repeats/).waitFor();
    await click(page, 'Back to session');
    await page.getByText(/Last try · 0% pitch/).waitFor();
    assert.equal(await page.locator('.year-earned').count(), 0);
    assert.deepEqual(errors, []);
  });
});

test('all sessions display their actual pieces and let the learner revisit every task', async () => {
  await withPage(async (page, url, errors) => {
    await page.goto(url + '/test/fixtures/page.html');
    const rendered = await page.evaluate(async () => {
      const { sessions } = await import('/js/practice/piano-year.js');
      const { pianoYear } = await import('/js/ui/year-view.js');
      const pieces = [{ file: 'starter.musicxml', title: 'Ode to Joy' }];
      for (const name of ['melodies', 'pop', 'repertoire']) {
        const library = await (await fetch('/pieces/library/' + name + '.json')).json();
        pieces.push(...library.pieces);
      }
      let total = 0;
      for (const session of sessions) {
        const targets = [];
        const view = pianoYear(
          session.id,
          pieces,
          (...args) => targets.push(args[7]),
          () => {},
          null,
        );
        if (view.textContent.includes('Waiting for the library')) throw new Error('Unmapped piece ' + session.id);
        if (view.querySelectorAll('.year-task:not(.rhythm-lab)').length !== session.items.length)
          throw new Error(session.id);
        for (const task of view.querySelectorAll('.year-task:not(.rhythm-lab)')) {
          const play = [...task.querySelectorAll('button')].find((b) =>
            ['Practise', 'Open performance'].includes(b.textContent),
          );
          play?.click();
        }
        if (
          targets.length !== session.items.filter((t) => !t.echo).length ||
          targets.some((t) => t.yearWeek !== session.week.number || t.day !== session.day)
        )
          throw new Error(session.id);
        total++;
      }
      return total;
    });
    assert.equal(rendered, 260);
    assert.deepEqual(errors, []);
  });
});
