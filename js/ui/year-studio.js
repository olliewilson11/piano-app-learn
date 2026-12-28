import { el } from './dom.js';
import { keyAccent } from './notes.js';
import { noteName } from './note-names.js';
import { soundButton } from './sound.js';
import { pianoInput } from './first-input.js';
import { pitchStaff, playKeys, strip } from './workshop-music.js';
import { workshops, makeTurn, checkpoint, comparePair, targets, playback, names, beats, moveAdvice, timingFault } from '../practice/workshops.js';
import { workshopKey, saveWorkshop } from '../practice/piano-year.js';
import { loadPiano, primePlayback, playSteps, stopPlayback, tapPiano } from '../audio/playback.js';

const text = (tag, textContent, className = '') => el(tag, { textContent, className });
const box = (className, ...children) => el('div', { className }, children);
const button = (textContent, onclick, className = 'bar-button') => el('button', { textContent, onclick, className });
const main = (label, action) => button(label, action, 'primary');
const row = (...children) => box('year-row', ...children);
const clock = ms => Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');

export function yearStudio(session, pieces, progress, reload, stop) {
  const { day, week } = session;
  const { blocks, goal } = workshops(session, pieces);
  const course = progress[workshopKey(day, week.number)];
  const saved = course?.blocks || [];
  const next = () => blocks.findIndex((_, i) => !saved[i]?.done);
  const resume = saved[course?.resume] && !saved[course.resume].done ? course.resume : next();
  const total = saved.reduce((sum, b) => sum + (b?.ms || 0), 0);
  const done = next() === -1;
  const panel = box('year-plan first-plan' + (done ? ' skills-complete' : ''),
    text('div', 'Day ' + (day + 1) + ' · About ' + week.minutes + ' min', 'eyebrow'),
    text('h3', session.name + ' · ' + blocks[0].title), text('p', goal));
  const list = el('details', { open: !done }, [
    text('summary', 'Skills · ' + saved.filter(s => s?.done).length + ' / 5 · ' + clock(total) + ' active'),
  ]);
  const jump = () => document.querySelector('.year-task.current, .session-complete, .first-checks')?.scrollIntoView({ block:'start' });
  panel.startSession = done ? jump : () => start(resume);
  for (const [i,b] of blocks.entries()) {
    const choice = button('', () => start(i), 'skill-choice');
    const s = saved[i];
    choice.classList.toggle('complete', !!s?.done);
    if (i === resume) choice.setAttribute('aria-current', 'step');
    choice.append(text('b', s?.done ? '✓' : i + 1), text('span', b.title),
      text('small', s?.done ? 'Review' : s?.checking ? 'Check' : s?.started ? 'Resume' : week.minutes / 5 + ' min'));
    list.append(choice);
  }
  list.append(text('small', 'Ten turns per skill. Continue with variations or take the check early after ten. Save whenever you need a break. Stop if your hands feel strained.'));
  const dialog = el('dialog', { className:'first-studio year-studio', attrs:{'aria-label':week.title} });
  panel.append(row(main(done ? 'Continue to song checks' : saved.some(Boolean) ? 'Resume lesson' : 'Start lesson',
    panel.startSession), text('strong', 'Mic, MIDI or screen keys')), list, dialog);

  const status = el('div', { className:'studio-status', attrs:{role:'status'} });
  const meta = box('first-meta');
  const meter = el('progress', { max:10, attrs:{ 'aria-label':'Practice turns completed' } });
  const guide = box('first-guide'), desk = box('first-desk');
  const stage = box('first-stage', guide, desk);
  let block, state, receive, interruptDemo, active = false, playing = false, last, token = 0;
  const input = pianoInput((n,t) => receive?.(n,t), msg => status.textContent = msg);
  const header = box('first-head', button('Save & exit', () => dialog.close(), 'text-link'),
    soundButton(() => {
      interruptDemo?.();
      if (input.select.value === 'mic') {
        input.close();
        status.textContent = 'Microphone paused for sound check. Tap Enable mic to resume.';
      }
    }), box('studio-choice', input.connection, input.select));
  dialog.append(box('studio-header', header, meta, meter), box('input-line', status, input.monitor), stage);

  function save() {
    saved[block.i] = state;
    if (!saveWorkshop(day, block.i, state, week.number)) status.textContent = 'Could not save on this device.';
  }
  function engage() {
    const now = performance.now();
    if (last != null && now - last <= 25000 && !document.hidden) state.ms += Math.max(0, now - last);
    last = document.hidden ? null : now;
    if (meta.lastChild) meta.lastChild.textContent = clock(state.ms) + ' active';
  }
  function cancelSound() {
    token++;
    interruptDemo = null;
    playing = false;
    stopPlayback();
  }
  function cancel() {
    cancelSound();
    receive = null;
    input.expect(null);
  }
  function hide() {
    if (!document.hidden || !active) return;
    cancel();
    last = null;
    input.close();
    save();
    frame('Paused', 'Take a break', 'Your last completed turn is saved.');
    desk.append(main('Resume', () => { start(block.i); input.restore(); }));
  }
  function dispose() {
    if (!active) return;
    active = false;
    cancel();
    input.close();
    document.removeEventListener('visibilitychange', hide);
  }
  panel.dispose = dispose;
  dialog.onclose = () => {
    if (!active) return;
    engage();
    save();
    dispose();
    reload();
    if (next() < 0) jump();
  };

  function start(index) {
    stop();
    cancel();
    block = blocks[index];
    state = saved[index] || { round:0, ms:0, misses:0, trouble:{} };
    const opening = !dialog.open;
    if (opening) {
      loadPiano();
      dialog.showModal();
      active = true;
      document.addEventListener('visibilitychange', hide);
    }
    if (state.done) state = { ...state, round:0, started:false, checking:false };
    last = performance.now();
    save();
    if (state.checking) quiz();
    else if (state.round >= 10) {
      frame('Ready to check', block.title, state.round + ' turns saved. Continue practising or take the check.', 'result');
      nextSteps();
    } else if (state.started) turn();
    else intro();
    if (opening) input.restore();
  }

  function frame(title, eyebrow, description, style = 'intro') {
    cancel();
    stage.className = 'first-stage ' + style;
    meta.replaceChildren(text('span', 'Day ' + (day + 1) + ' · Skill ' + (block.i + 1) + ' / 5'),
      text('span', clock(state.ms) + ' active'));
    meter.value = Math.min(10, state.round);
    const heading = text('h2', title);
    heading.tabIndex = -1;
    guide.replaceChildren(text('div', eyebrow, 'eyebrow'), heading, text('p', description, 'first-cue'), input.reminder);
    desk.replaceChildren();
    dialog.scrollTop = 0;
    heading.focus({ preventScroll:true });
  }

  // Each transition invalidates pending playback and input callbacks.
  function demo(label, notes, bpm, { paint, after, reset, pad = false } = {}) {
    const control = button(label, async () => {
      if (playing) {
        const same = control.textContent === 'Stop';
        interruptDemo?.();
        if (same) return;
      }
      engage();
      primePlayback();
      playing = true;
      input.expect(null);
      const request = ++token;
      const previous = control.textContent;
      control.textContent = 'Stop';
      interruptDemo = () => {
        cancelSound();
        control.textContent = previous;
        input.ignoreSpeaker();
        paint?.(-1);
        reset?.();
      };
      let success = false;
      try {
        await playSteps(playback(notes, pad), { bpm, onStep: s => {
          if (request === token) paint?.(s.index);
        } });
        success = true;
      } catch {
        if (request === token) status.textContent = 'Use Sound to test playback or choose the visual clue.';
      } finally {
        if (request === token) {
          interruptDemo = null;
          control.textContent = previous;
          playing = false;
          input.ignoreSpeaker();
          engage();
          if (success) after?.();
          else reset?.();
        }
      }
    });
    return control;
  }

  function intro() {
    frame(block.title, 'Guided practice · ' + week.minutes / 5 + ' min', block.lesson);
    if (block.connection !== block.lesson) guide.append(text('p', block.connection, 'workshop-link'));
    const part = block.part;
    const notes = part.notes.slice(0, 8);
    const line = strip(notes);
    desk.append(text('strong', part.label + ' · ' + part.hand + ' hand', 'first-phase'), line,
      text('small', 'Numbers show beats to the next sound. Keep counting through the spaces.'),
      row(demo('Hear example', notes, block.bpm, {
        paint: j => mark(line,j), after: () => mark(line,-1),
      }), main('Begin practice', () => {
        engage();
        state.started = true;
        save();
        turn();
      })));
  }
  function mark(node, index) {
    for (const el of node.querySelectorAll('[data-hit]')) el.classList.toggle('sounding', +el.dataset.hit === index);
  }
  function miss(key) {
    state.misses++;
    if (key) state.trouble[key] = (state.trouble[key] || 0) + 1;
    save();
  }
  function feedback() {
    return el('p', { className:'first-feedback', attrs:{role:'status'} });
  }

  function quiz() {
    state.checking = true;
    save();
    const { question, answers, why, audio } = checkpoint(block);
    frame('Skill check', block.title, question, 'quiz');
    const message = feedback();
    const options = box('check-choices');
    let heard = false, clue;
    if (audio) {
      clue = el('details', {}, [text('summary', 'Visual clue'), strip(audio)]);
      desk.append(demo('Hear question', audio, block.bpm, {after: () => { heard = true; }}), clue);
    }
    for (let j=0; j<3; j++) {
      const k = (j + week.number + day + block.i) % 3;
      const choice = button(answers[k], () => {
        engage();
        if (audio && !heard && !clue.open) {
          message.textContent = 'Hear the question or open the visual clue first.';
          return;
        }
        if (k !== 0) {
          miss();
          choice.disabled = true;
          message.textContent = why + ' Try again.';
          return;
        }
        cancel();
        state.done = true;
        state.checking = false;
        save();
        const i = next();
        frame('Skill complete', block.title, why, 'result');
        meter.value = 10;
        desk.append(text('strong', saved.filter(s => s?.done).length + ' of 5 skills complete', 'first-phase'),
          text('p', clock(state.ms) + ' active · ' + state.round + ' turns · ' + state.misses + ' corrections'),
          main(i < 0 ? 'Continue to song checks' : 'Next skill', () => i < 0 ? dialog.close() : start(i)));
      });
      options.append(choice);
    }
    desk.append(options, message, button('Practise another variation', () => {
      state.checking = false;
      save();
      turn();
    }, 'text-link'));
  }

  function finish(item, played, times, assisted = false) {
    engage();
    const { notes, mode, bpm } = item;
    const tap = mode === 'tap';
    const duet = mode === 'duet' || mode === 'interlock';
    const fault = (tap || mode === 'timed' || mode === 'interlock') && timingFault(notes, times, bpm);
    if (fault) {
      miss(duet || tap ? null : notes[fault.index].key);
      const pair = notes.slice(fault.index - 1, fault.index + 1);
      frame('Repair the join', 'Attack ' + (fault.index + 1) + ' · ' + fault.ms + ' ms ' +
        (fault.early ? 'early' : 'late'), 'Leave ' + beats(fault.gap) +
        (fault.gap === 1 ? ' beat' : ' beats') + ' between these starts. ' +
        (fault.early ? 'Finish counting the gap.' : 'Prepare the second key sooner.'), 'result');
      desk.append(strip(pair, tap),
        demo('Hear the pair', pair, bpm, { pad:tap }),
        main('Fix the pair', () => play({ ...item, notes: pair }, true)),
        button('Retry whole turn', turn));
      return;
    }
    const round = ++state.round;
    save();
    const summary = mode === 'listen' ? comparePair(item).why : tap || mode === 'timed' || mode === 'interlock'
      ? 'All ' + (notes.length - 1) + ' gaps were in time at ' + bpm + ' BPM.'
      : duet ? 'You separated the bass, melody and shared attacks. Try tapping the two parts on your knees.'
      : mode === 'create' ? 'You returned to the root. Listen to your answer and sing it back.'
      : assisted ? 'You used a clue. Try the phrase from memory once more.'
      : 'You found all ' + notes.length + ' notes. Say where the hand moved furthest.';
    frame(round === 10 ? 'Ten turns complete' : 'Turn complete', block.title, summary, 'result');
    meter.value = Math.min(10, round);
    if (played.length) {
      const take = played.map((key, j) => {
        const gap = j + 1 === times.length ? 1 : Math.max(.08, Math.min(4, (times[j+1]-times[j]) * bpm / 60000));
        return { key, gap, hold:Math.min(gap,.85), pitches: notes[j].pitches };
      });
      desk.append(strip(take, tap), row(demo('Hear my take', take, bpm, { pad:tap }),
        demo('Hear model', notes, bpm, { pad:tap })));
    }
    if (round >= 10) nextSteps();
    else desk.append(main('Next turn', turn));
    desk.append(button('Try again', () => {
      state.round = round - 1;
      save();
      turn();
    }, 'text-link'));
  }

  function nextSteps() {
    const met = state.ms >= block.targetMs;
    desk.append(text('small', met ? 'Ready for the check.' : 'Aim for ' + week.minutes / 5 +
      ' active minutes. Continue with variations or take the check now.'),
      main(met ? 'Take skill check' : 'Continue', met ? quiz : turn),
      button(met ? 'More practice' : 'Take skill check', met ? turn : quiz));
  }

  function listen(item) {
    const pair = comparePair(item);
    frame('Listen for a change', item.label, pair.cue || 'Hear A, then B. Did one pitch change in B? The spacing stays the same.', 'quiz');
    const heard = new Set(), message = feedback();
    const visual = el('details', {}, [text('summary', 'Compare visually'), strip(item.notes), strip(pair.second)]);
    const buttons = [item.notes, pair.second].map((notes,j) => demo('Hear ' + 'AB'[j], notes, item.bpm, {
      after: () => {
        heard.add(j);
        buttons[j].textContent = 'Replay ' + 'AB'[j];
        message.textContent = heard.size === 1 ? 'Now hear ' + 'AB'[1-j] + '.' : 'Compare B with A.';
      },
    }));
    desk.append(row(...buttons), visual, message);
    for (const [j, label] of pair.answers.entries()) {
      const choice = button(label, () => {
        if (playing) return;
        if (heard.size < 2 && !visual.open) {
          message.textContent = 'Listen to both examples or open the visual comparison first.';
          return;
        }
        if (j !== pair.correct) {
          miss();
          choice.disabled = true;
          message.textContent = pair.hint || 'Listen to note ' + (2 + item.seed % (item.notes.length - 2)) + ' again.';
        } else finish(item, [], []);
      });
      desk.append(choice);
    }
  }

  function turn() {
    const item = makeTurn(block, state.round, state.trouble);
    if (item.mode === 'listen') listen(item);
    else play(item);
  }

  function play(item, repairing = false) {
    const { mode, notes, hand, bpm } = item;
    const pad = mode === 'tap', creative = mode === 'create';
    const duet = mode === 'duet' || mode === 'interlock';
    const timed = pad || mode === 'timed' || mode === 'interlock';
    const cues = {
      guide:'Follow the highlighted keys with your ' + hand + ' hand. The marker waits.',
      letters:'Read one key ahead. Play left to right at your own pace.',
      read:'Say each note on the staff, then play the line in even beats.',
      staff:'Read without letters. Follow the contour before checking key names.',
      duet:'Use the pads. L is a new left-hand sound, R a right-hand sound. Tap Both once for L+R. Keep holding notes out of the count.',
      interlock:'Use Left, Both or Right in time. L+R means a single tap on Both. The first attack starts the clock.',
      timed:'Hear the spacing, then play in time. Your first key starts the clock.',
      tap:'Tap once for each start. Numbers below the steps show beats until the next tap.',
      memory:'Study the pattern, then hide it and play from memory.',
      echo:'Listen first. Sing the shape, then find it on the piano.',
      create:'Make a ' + notes.length + '-note answer using at least two different keys. End on ' +
        noteName(block.triad[0]) + '.',
    };
    frame(repairing ? 'Just the pair' : targets[mode],
      'Turn ' + (state.round + 1) + ' · ' + (duet ? 'Both hands' : pad ? 'Rhythm' : hand + ' hand') + ' · ' + bpm + ' BPM',
      cues[mode], 'exercise');
    guide.append(text('p', [item.label, item.change].filter(Boolean).join(' · '), 'workshop-source'));
    const staff = mode === 'read' || mode === 'staff';
    const blind = mode === 'memory' || mode === 'echo';
    const art = staff ? pitchStaff(notes, hand) : strip(notes, pad);
    const clue = text('div', names(notes), 'workshop-clue');
    clue.hidden = true;
    if (creative) guide.append(text('p', block.triad.map(noteName).join(' · '), 'workshop-clue'));
    else guide.append(art, clue);
    const message = feedback();
    const phase = text('div', '', 'first-phase');
    const tools = row();
    let ready = !blind, assisted = false, ended = false, attempts = 0;
    const played = [], times = [];
    const work = duet ? box('hand-pads', ...['Left', 'Both', 'Right'].map((side,j) => {
      const key = button(side, () => strike(j+1,performance.now()));
      key.dataset.handPad = j+1;
      return key;
    })) : pad ? main('Tap here', () => strike(67, performance.now())) :
      playKeys(creative ? block.triad.map(key => ({key})) : notes, key => {
        if (playing || !ready || ended) return;
        input.ignoreSpeaker();
        tapPiano(key);
        strike(key, performance.now());
      });
    if (pad) work.classList.add('first-pad');
    desk.append(phase, work, message, tools);
    const sequence = () => notes[played.length];
    function update() {
      const target = sequence();
      const index = played.length;
      const visible = ready && !playing && !ended;
      input.expect(visible && !pad && !duet ? target?.key : null);
      receive = visible && !pad && !duet ? strike : null;
      art.hidden = blind && !assisted && (mode === 'echo' || ready);
      work.hidden = !ready;
      if (timed) hear.disabled = played.length > 0;
      phase.textContent = !ready ? mode === 'echo' ? 'Hear the call first' : 'Look for the turning point'
        : creative ? names(played.map(key => ({key}))) || 'Choose a starting note'
        : (pad ? 'Tap ' : 'Note ') + (index + 1) + ' of ' + notes.length;
      if (!playing) mark(art, index);
      if (!pad && !duet) {
        for (const key of work.querySelectorAll('button')) {
          const n = Number(key.dataset.midi);
          const highlight = creative ? block.triad.includes(n) :
            (mode === 'guide' || assisted) && n === target?.key;
          key.classList.toggle('target', highlight);
          if (highlight && !creative) work.scrollLeft = key.offsetLeft - work.clientWidth / 2;
        }
      }
    }
    function reveal() {
      assisted = true;
      ready = true;
      clue.hidden = !staff;
      update();
    }
    function strike(n,t) {
      if (!ready || playing || ended || !sequence()) return;
      engage();
      if (!pad && !duet) keyAccent(work, n);
      const target = sequence();
      const last = played.length + 1 === notes.length;
      const valid = creative ? block.triad.includes(n) && (!last || n === block.triad[0]) : pad || target.key === n;
      if (!valid) {
        attempts++;
        miss(creative || duet ? null : target.key);
        if (duet) message.textContent = ['','Only the left hand starts here.', 'Tap Both for the shared start.', 'Only the right hand starts here.'][target.key];
        else if (creative) message.textContent = last ? 'Land on ' + noteName(block.triad[0]) + '.' : 'Choose a highlighted chord tone.';
        else {
          message.textContent = 'Heard ' + noteName(n) + '. ' + moveAdvice(n, target.key, mode === 'guide' || assisted || attempts > 1);
          if (attempts > 1) reveal();
        }
        if (timed) {
          played.length = times.length = 0;
          message.textContent += ' Start the pattern again.';
          update();
        }
        return;
      }
      played.push(n);
      times.push(t);
      attempts = 0;
      message.textContent = '';
      if (!last) return update();
      ended = true;
      cancel();
      if (creative && new Set(played).size === 1) {
        desk.replaceChildren(text('p', 'Add a second chord tone to make the answer move.'), main('Try again', turn));
      } else if (repairing) {
        const fault = timingFault(notes,times,bpm);
        desk.replaceChildren(text('p', fault ? 'The second attack is still ' + (fault.early ? 'early.' : 'late.') :
          'That spacing worked. Put the pair back into the phrase.'),
          main(fault ? 'Retry the pair' : 'Retry whole turn', fault ? () => play(item,true) : turn));
      } else finish(item, played, times, assisted);
    }
    const hear = demo(mode === 'echo' ? 'Hear call' : 'Hear example', notes, bpm, {
      pad, reset:update, paint: j => { if (!blind) mark(art,j); },
      after: () => {
        if (mode === 'echo') ready = true;
        update();
      },
    });
    tools.append(hear);
    if (mode === 'memory') {
      const hide = main('Hide & play', () => { ready = true; hide.remove(); update(); });
      tools.append(hide);
    }
    if (!pad && !duet && !creative && mode !== 'guide')
      tools.append(button('Show hint', reveal, 'text-link'));
    tools.append(button('Reset', () => play(item, repairing), 'text-link'));
    if (mode === 'echo') tools.append(button('Use a visual clue', reveal, 'text-link'));
    if (!staff && !pad && !creative && !blind)
      guide.append(text('small', duet ? 'Numbers show beats to the next tap.' : 'Numbers show beats to the next key.', 'workshop-caption'));
    update();
  }
  return panel;
}
