import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

test('mobile workshop turns, hand changes, ear practice, checks and progress across all terms', { timeout: 1200000 }, async () => {
  await withPage(async (page,url,errors) => {
    // Use a deterministic performance clock. Playback is covered separately.
    await page.route('**/js/audio/playback.js', route => route.fulfill({
      contentType: 'text/javascript',
      body: `export const mediaSelected = () => false, selectMedia = () => {}, tapPiano = () => {}, loadPiano = async () => {}, stopPlayback = () => {},
        primePlayback = () => {}, playSteps = async (steps,{onStep}) => steps.forEach(s=>onStep?.(s));`,
    }));
    await page.goto(url + '/test/fixtures/page.html');
    await page.addStyleTag({url:url+'/css/app.css'});
    if (process.env.TEST_EVERY_WORKSHOP) page.on('console', m => console.log(m.text()));
    const stats = await page.evaluate(async all => {
      const { sessions, yearProgress, workshopKey } = await import('/js/practice/piano-year.js');
      const { workshops, makeTurn, comparePair, checkpoint } = await import('/js/practice/workshops.js');
      const { yearStudio } = await import('/js/ui/year-studio.js');
      const subset = all ? sessions.slice(5) : sessions.filter(s => ['2-0','14-1','28-2','39-3','52-4'].includes(s.id));
      let clock = 200, count = 0, skills = 0, overflows = 0;
      const original = performance.now;
      performance.now = () => clock;
      for (const session of subset) {
        const { week, day } = session;
        const { blocks } = workshops(session);
        const panel = yearStudio(session, [], yearProgress(), () => {}, () => {});
        document.body.replaceChildren(panel);
        const dlg = panel.querySelector('dialog');
        const find = name => [...dlg.querySelectorAll('button')].find(b => b.textContent === name);
        const click = name => {
          const key = find(name);
          if (!key || key.disabled) throw Error(session.id + ' · ' + count + ' · no ' + name + ' · ' + dlg.innerText.slice(0,240));
          key.click();
        };
        panel.startSession();
        for (const b of blocks) {
          click('Begin practice');
          for (let i=0; i<10; i++) {
            const item = makeTurn(b,i);
            if (dlg.scrollWidth > dlg.clientWidth + 1) overflows++;
            if (item.mode === 'listen') {
              for (const label of ['Hear A','Hear B']) {
                click(label);
                await Promise.resolve();
              }
              const pair = comparePair(item);
              click(pair.answers[pair.correct]);
            } else {
              if (item.mode === 'echo') {
                click('Hear call');
                await Promise.resolve();
              }
              if (item.mode === 'memory') click('Hide & play');
              for (const n of item.notes) {
                const control = dlg.querySelector(n.pitches ? '[data-hand-pad="' + n.key + '"]' : item.mode === 'tap' ? '.first-pad' : '[data-midi="' + n.key + '"]');
                if (!control || control.closest('[hidden]')) throw Error('Key unavailable at ' + session.id + ' ' + n.key);
                control.click();
                clock += n.gap * 60000 / item.bpm;
              }
            }
            click(i === 9 ? 'Take skill check' : 'Next turn');
            count++;
          }
          if (checkpoint(b).audio) {
            click('Hear question');
            await Promise.resolve();
          }
          click(checkpoint(b).answers[0]);
          if (!dlg.innerText.includes('Skill complete')) throw Error('Skill check ' + session.id);
          if (b.i < 4) click('Next skill');
          skills++;
        }
        if (!yearProgress()[workshopKey(day, week.number)]?.passed) throw Error('No workshop record ' + session.id);
        panel.dispose();
        dlg.close();
        if (all) console.log('Passed ' + session.id);
      }
      performance.now = original;
      return { count, skills, overflows };
    }, !!process.env.TEST_EVERY_WORKSHOP);
    const n = process.env.TEST_EVERY_WORKSHOP ? 255 : 5;
    assert.deepEqual(stats, {count:n*50, skills:n*5, overflows:0});
    assert.deepEqual(errors, []);
  }, {mobile:true});
});

test('mobile lessons stop real playback, isolate a missed beat, and resume at the saved check', async () => {
  await withPage(async (page,url,errors) => {
    page.setDefaultTimeout(10000);
    await page.goto(url + '/?test#piano-year');
    await page.locator('.year-map > summary').tap();
    await page.locator('.week-choice').nth(1).tap();
    const dialog = page.locator('dialog.year-studio');
    const press = name => dialog.getByRole('button',{name,exact:true}).tap();
    await page.locator('.skill-choice').nth(2).tap();
    await press('Begin practice');
    await press('Hear example');
    await dialog.locator('.note-line [data-hit="1"].sounding').waitFor();
    await press('Stop');
    await dialog.getByRole('button',{name:'Hear example'}).waitFor();
    await dialog.evaluate(async d => {
      const {sessions} = await import('/js/practice/piano-year.js');
      const {workshops,makeTurn} = await import('/js/practice/workshops.js');
      const t = makeTurn(workshops(sessions[5]).blocks[2],0);
      let clock = 500;
      const now = performance.now;
      performance.now = () => clock;
      const click = label => [...d.querySelectorAll('button')].find(b=>b.textContent === label).click();
      for (const n of t.notes) click('Tap here');
      if (!d.textContent.includes('Repair the join')) throw Error('Missing correction');
      click('Fix the pair');
      click('Tap here');
      clock += t.notes[0].gap * 60000 / t.bpm;
      click('Tap here');
      click('Retry whole turn');
      for (const n of t.notes) {
        click('Tap here');
        clock += n.gap * 60000 / t.bpm;
      }
      performance.now = now;
    });
    await press('Save & exit');
    const resume = page.getByRole('button',{name:'Resume lesson'});
    await resume.tap();
    await dialog.getByText(/Turn 2 · Rhythm/).waitFor();
    await press('Save & exit');
    await resume.waitFor();
    await page.evaluate(async () => {
      const {saveWorkshop} = await import('/js/practice/piano-year.js');
      saveWorkshop(0,0,{round:10,ms:90000,misses:2,trouble:{},started:true},2);
    });
    await page.reload();
    await page.getByRole('button',{name:'Continue session',exact:true}).tap();
    await press('Take skill check');
    await press('On beat four');
    await dialog.getByText(/Try again\./).waitFor();
    await press('Save & exit');
    await resume.tap();
    await press('After beat four');
    await dialog.getByText('Skill complete').waitFor();
    await press('Save & exit');
    await page.locator('.skill-choice.complete').waitFor();
    const record = await page.evaluate(() => JSON.parse(localStorage.getItem('piano-tuition-v1'))['workshop-2-0']);
    assert.equal(record.blocks[0].misses,3);
    assert.equal(record.blocks[2].misses,1);
    assert.deepEqual(record.blocks[2].trouble,{});
    assert.deepEqual(errors,[]);
  }, {mobile:true});
});

test('a mobile learner can rate a first completion and download only lesson timings',async () => {
  await withPage(async (page,url,errors) => {
    page.setDefaultTimeout(12000);
    await page.goto(url + '/test/fixtures/page.html');
    await page.evaluate(async () => {
      const {saveWorkshop,saveYear,checkClock,sessions} = await import('/js/practice/piano-year.js');
      for (let i=0;i<5;i++) saveWorkshop(0,i,{ms:204000,done:true,round:10,misses:0},2);
      for (const task of sessions[5].items) {
        const clock = checkClock(task);
        clock.play(1000);
        clock.play(7000);
        clock.flush();
        saveYear(task,true);
      }
    });
    await page.goto(url + '/?test#piano-year');
    await page.locator('.year-map > summary').tap();
    await page.locator('.week-choice').nth(1).tap();
    await page.locator('.year-tab').first().tap();
    await page.locator('.pace-card').getByText('17m 12s active').waitFor();
    const vote = page.getByRole('button',{name:'Too short',exact:true});
    await vote.tap();
    assert.equal(await vote.getAttribute('aria-pressed'),'true');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.getByRole('button',{name:'Progress',exact:true}).tap();
    await page.locator('.pace-report > summary').tap();
    await page.getByText(/17m 12s median/).waitFor();
    const ready = page.waitForEvent('download');
    await page.getByRole('button',{name:'Download lesson timings'}).tap();
    const download = await ready;
    const {readFile} = await import('node:fs/promises');
    assert.deepEqual(JSON.parse(await readFile(await download.path(),'utf8')),[
      {week:2,day:1,targetMinutes:20,guidedSeconds:1020,checkSeconds:12,activeSeconds:1032,feedback:'Too short'},
    ]);
    assert.deepEqual(errors,[]);
  },{mobile:true});
});
