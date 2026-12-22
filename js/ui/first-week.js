import { keyAccent } from './notes.js';
import { soundButton } from './sound.js';
import { el } from './dom.js';
import { timingWindow } from '../practice/performance.js';
import { pianoInput } from './first-input.js';
import { loadPiano, primePlayback, playSteps, stopPlayback, tapPiano } from '../audio/playback.js';
import {
  days,
  finger,
  fingers,
  moveHint,
  pitches,
  events,
  prediction,
  timingError,
  extraRound,
  targetMs,
  beatMs,
} from '../practice/first-week.js';
import { workshopKey, saveWorkshop } from '../practice/piano-year.js';
import { noteName } from './note-names.js';

const label = (tag, textContent, className = '') => el(tag, { textContent, className });
const box = (className, ...children) => el('div', { className }, children);
const button = (textContent, onclick, className = 'bar-button') =>
  el('button', { textContent, onclick, className });
const clock = (ms) => Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
const modes = {
  guide: 'Follow the keys',
  letters: 'Play the letters',
  fingers: 'Finger numbers',
  memory: 'Watch and remember',
  echo: 'Copy by ear',
  tap: 'Tap the rhythm',
  map: 'Read with labels',
  read: 'Read the staff',
  timed: 'Keep the beat',
  compose: 'Make it yours',
  entry: 'Start on time',
};
const timing = ['timed', 'tap', 'entry'];
const tones = Object.keys(pitches);

function piano(hit) {
  const keys = box('keyboard');
  let white = 0;
  for (let n = 60; n <= 72; n++) {
    const name = noteName(n);
    const black = name.includes('♯');
    const key = button(black ? '' : name[0], () => hit(n), black ? 'black' : 'white');
    key.setAttribute('aria-label', name);
    key.dataset.midi = n;
    key.style.setProperty('--index', white);
    if (!black) white++;
    keys.append(key);
  }
  keys.style.setProperty('--width', 100 / white + '%');
  return keys;
}

// One treble octave, with the bottom line at E4 and a ledger line for C4.
function staff(notes, showNames) {
  const svg = (tag, attrs, parent) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    parent?.append(node);
    return node;
  };
  const width = 70 + notes.length * 38;
  const score = svg('svg', {
    viewBox: '0 0 ' + width + ' 128',
    role: 'img',
    'aria-label':
      'Treble staff. ' +
      events(notes)
        .map((e) => e.letter + (e.length === 2 ? ' for two beats' : ''))
        .join(', '),
  });
  const line = (x1, y1, x2, y2, parent = score) =>
    svg('line', { x1, y1, x2, y2, stroke: 'currentColor', 'stroke-width': 1.35 }, parent);
  for (let i = 0; i < 5; i++) line(2, 18 + 14 * i, width - 2, 18 + 14 * i);
  // Draw the G clef around the second line so it also renders on phones without a music font.
  svg(
    'path',
    {
      d: 'M 31 69 C 5 61 31 41 38 57 C 47 80 9 86 9 60 C 9 43 44 28 27 5 C 13 20 34 65 32 87 C 30 101 14 96 18 87',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 3.6,
      'stroke-linecap': 'round',
    },
    score,
  );
  svg('circle', { cx: 19, cy: 87, r: 4 }, score);
  if (notes.length > 4) line(54 + 4 * 38, 18, 54 + 4 * 38, 74);
  for (const { letter, beat, length } of events(notes)) {
    const x = 73 + beat * 38,
      y = 88 - (finger(letter) - 1) * 7;
    const g = svg('g', { 'data-beat': beat }, score);
    if (letter === 'C') line(x - 14, y, x + 14, y, g);
    line(x + 7, y, x + 7, y - 39, g);
    svg(
      'ellipse',
      {
        cx: x,
        cy: y,
        rx: 8,
        ry: 5.6,
        transform: 'rotate(-18 ' + x + ' ' + y + ')',
        fill: length === 2 ? 'white' : 'currentColor',
        stroke: 'currentColor',
        'stroke-width': 2,
      },
      g,
    );
    if (showNames)
      svg(
        'text',
        { x, y: 118, fill: 'currentColor', 'text-anchor': 'middle', 'font-size': 17 },
        g,
      ).textContent = letter;
  }
  return score;
}

// Reinforce what happened in the pattern while it is still visible.
function patternTip(notes) {
  const steps = events(notes);
  const first = steps[0].letter;
  const second = steps[1]?.letter;
  if (!second) return 'You played ' + first + '.';
  if (notes === 'CDEC' || notes === 'CDECCDEC') return 'Frère Jacques climbs C, D, E and skips back to C.';
  if (notes === 'EDCDEEE-') return 'That’s Mary Had a Little Lamb. Let the last E ring for two beats.';
  if (notes.endsWith('-')) return 'Let the last ' + steps.at(-1).letter + ' ring for two counts.';
  if (first === second) return 'Two ' + first + 's at the start. Let the key rise between presses.';
  const interval = finger(second) - finger(first);
  const move = Math.abs(interval) === 1 ? 'a step' : 'a skip';
  return first + ' to ' + second + ' is ' + move + (interval > 0 ? ' up.' : ' down.');
}

export function firstWeek(day, progress, reload, stop, checksDone) {
  const course = days[day];
  const saved = progress[workshopKey(day)]?.blocks || [];
  const resume = progress[workshopKey(day)]?.resume;
  const pending =
    course.blocks[resume] && !saved[resume]?.done
      ? resume
      : course.blocks.findIndex((_, i) => !saved[i]?.done);
  const done = pending < 0;
  const total = saved.reduce((sum, b) => sum + (b?.ms || 0), 0);
  const panel = box(
    done ? 'year-plan first-plan skills-complete' : 'year-plan first-plan',
    label('div', 'Day ' + (day + 1) + ' · About 20 min', 'eyebrow'),
    label('h3', course.title),
    label('p', course.aim),
  );
  const list = el('details', { open: !done }, [
    label(
      'summary',
      'Skills · ' +
        saved.filter((b) => b?.done).length +
        ' / 5 · ' +
        clock(total) +
        ' active',
    ),
  ]);
  const dialog = el('dialog', { className: 'first-studio', attrs: { 'aria-label': course.title } });
  const notice = el('div', { className: 'studio-status', attrs: { role: 'status' } });
  const input = pianoInput(
    (n, t) => receive?.(n, t),
    (s) => (notice.textContent = s),
  );
  const top = box(
    'first-head',
    button('Save & exit', () => dialog.close(), 'text-link'),
    soundButton(() => {
      if (input.select.value === 'mic') {
        input.close();
        notice.textContent = 'Microphone paused for sound check. Select Microphone to listen again.';
      }
    }),
    input.select,
  );
  const meta = box('first-meta');
  const meter = el('progress', { max: 10, attrs: { 'aria-label': 'Practice turns completed' } });
  const guide = box('first-guide');
  const desk = box('first-desk');
  const stage = box('first-stage', guide, desk);
  dialog.append(box('studio-header', top, meta, meter), box('input-line', notice, input.monitor), stage);
  let index,
    block,
    state,
    receive,
    serial = 0,
    last = null,
    active = false;
  const nextStep = () => start(done ? 0 : pending);
  const action = button(
    done ? 'Review lesson' : saved.some(Boolean) ? 'Resume lesson' : 'Start lesson',
    nextStep,
    done ? 'bar-button' : 'primary',
  );
  for (const [i, b] of course.blocks.entries()) {
    const choice = button('', () => start(i), 'skill-choice');
    choice.classList.toggle('complete', !!saved[i]?.done);
    choice.append(
      label('b', saved[i]?.done ? '✓' : String(i + 1)),
      label('span', b.title),
      label('small', saved[i]?.done ? 'Review' : saved[i]?.checking ? 'Check'
        : saved[i]?.started ? 'Resume' : '4 min'),
    );
    if (i === pending) choice.setAttribute('aria-current', 'step');
    list.append(choice);
  }
  list.append(
    label(
      'small',
      'Aim for four active minutes per skill. Each has ten short turns, new patterns based on your playing and a skill check. Take the check early if you’re ready. Take breaks whenever you need.',
    ),
  );
  panel.append(
    box(
      'year-row',
      action,
      done
        ? checksDone
          ? label('strong', 'All five skills complete')
          : button('Continue song checks', goToCheck, 'primary')
        : label('strong', 'Right hand · Screen, mic or MIDI'),
    ),
    list,
    dialog,
  );

  // Count short gaps between actions (including demonstrations), never time
  // on the overview, in another tab or a long break. No waiting unlocks a skill.
  function engage() {
    const now = performance.now();
    if (last !== null && now - last <= 25000 && !document.hidden) state.ms += Math.max(0, now - last);
    last = document.hidden ? null : now;
    if (meta.lastChild) meta.lastChild.textContent = clock(state.ms) + ' active';
  }
  let failed = false;
  function save(current = state) {
    saved[index] = current;
    failed = !saveWorkshop(day, index, current);
    if (failed) notice.textContent = 'Progress could not be saved on this device.';
  }
  function cancel() {
    serial++;
    receive = null;
    input.expect(null);
    stopPlayback();
  }
  function hide() {
    if (!document.hidden) return;
    last = null;
    input.close();
    cancel();
    guide.replaceChildren(label('h2', 'Practice paused'));
    desk.replaceChildren(button('Resume', () => {
      start(index);
      input.restore();
    }, 'primary'));
  }
  function dispose() {
    if (!active) return;
    cancel();
    input.close();
    document.removeEventListener('visibilitychange', hide);
    active = false;
  }
  function goToCheck() {
    const target = document.querySelector('.year-task.current') || document.querySelector('.session-complete');
    target?.scrollIntoView({ block: 'start' });
  }
  dialog.onclose = () => {
    dispose();
    reload();
    if (course.blocks.every((_, i) => saved[i]?.done)) {
      if (checksDone) goToCheck();
      else document.querySelector('.first-checks')?.scrollIntoView({ block: 'start' });
    }
  };
  panel.dispose = dispose;
  panel.startSession = done ? goToCheck : nextStep;
  function start(i) {
    stop();
    cancel();
    index = i;
    block = course.blocks[i];
    state = saved[i] ??= { round: 0, ms: 0, trouble: {}, misses: 0 };
    const opening = !dialog.open;
    if (opening) {
      loadPiano();
      dialog.showModal();
      active = true;
      document.addEventListener('visibilitychange', hide);
    }
    last = performance.now();
    if (!state.done) save();
    if (!state.done && (state.checking || (state.round >= block.rounds.length && state.ms >= targetMs))) quiz();
    else if (!state.done && (state.started || state.round)) turn();
    else intro();
    if (opening) input.restore();
  }
  function frame(title, step, extra = '') {
    cancel();
    notice.textContent = failed ? 'Progress could not be saved on this device.' : '';
    stage.className = 'first-stage';
    meta.replaceChildren(
      label('span', 'Day ' + (day + 1) + '  ·  Skill ' + (index + 1) + ' / 5'),
      label('span', clock(state.ms) + ' active'),
    );
    meter.max = block.rounds.length;
    meter.value = state.round;
    const heading = label('h2', title);
    heading.tabIndex = -1;
    guide.replaceChildren(label('div', step, 'eyebrow'), heading);
    heading.focus({ preventScroll: true });
    if (extra) guide.append(label('p', extra, 'first-cue'));
    desk.replaceChildren();
    dialog.scrollTop = 0;
  }
  function art(name) {
    return el('img', { className: 'skill-art', src: 'art/' + name + '.webp', alt: '' });
  }
  function intro() {
    frame(block.title, 'Guided practice', block.lesson);
    stage.classList.add('intro');
    const example = block.rounds[0];
    const rhythm = ['tap', 'entry'].includes(example.mode);
    const reading = ['map', 'read'].includes(example.mode);
    guide.prepend(art(rhythm ? 'tempo' : reading || example.mode === 'echo' ? 'tune' : 'keys'));
    const begin = button(
      state.done ? 'Play again' : 'Try it',
      () => {
        if (state.done) state.round = 0;
        state.started = true;
        engage();
        if (!state.done) save();
        turn();
      },
      'primary',
    );
    if (rhythm) {
      const hold = day === 1 && index === 1;
      const beats = box('first-pulse', ...['1','2','3','4'].map(n => label('b', n)));
      const preview = button('Hear four beats', async () => {
        const id = serial;
        engage();
        preview.disabled = true;
        try {
          primePlayback();
          await playSteps([0, 1, 2, 3].map(i => ({
            t: i / 4, i, notes: [{ midi: i ? 60 : 67, duration: 0.08 }],
          })), {
            bpm: 40,
            onStep: ({ i }) => {
              if (id !== serial) return;
              [...beats.children].forEach((dot, j) => dot.classList.toggle('lit', i === j));
            },
          });
        } catch {
          if (id === serial) notice.textContent = 'Check Sound above or count slowly to four.';
        } finally {
          if (id === serial) {
            engage();
            preview.disabled = false;
            beats.querySelector('.lit')?.classList.remove('lit');
          }
        }
      });
      if (hold) desk.append(staff('CDE-', true));
      desk.append(beats, label('small', hold ? 'Play on 1, 2 and 3. Hold E through 4.' :
        'Count out loud. Clap once with each beat.'), preview);
    } else if (reading) {
      desk.append(staff('CDEF', true),
        label('small', 'C sits on a short line. D sits just below the bottom line, E on it and F just above.'));
    } else {
      const landmark = !day && !index;
      const detail = label('div', landmark ? 'Tap the blue C. Try D beside it.' :
        'Try C, D and E with fingers 1, 2 and 3.', 'first-feedback');
      detail.setAttribute('role', 'status');
      const test = piano((n) => {
        engage();
        input.ignoreSpeaker();
        tapPiano(n);
        keyAccent(test, n);
        const letter = tones.find((k) => pitches[k] === n);
        detail.textContent = letter
          ? noteName(n) + ' · Right ' + fingers[finger(letter) - 1] + ' (' + finger(letter) + ')'
          : noteName(n) + (n === 72 ? ' · Higher C. Try the C at the left.' : ' · Try the first four white keys.');
      });
      test.firstChild.classList.add('target');
      if (landmark) test.classList.add('landmark');
      desk.append(detail, test);
    }
    desk.append(begin);
  }
  function quiz() {
    state.checking = true;
    if (!state.done) save();
    frame('Quick check', block.title, block.question);
    stage.classList.add('quiz');
    guide.prepend(art('tune'));
    const choices = box('first-choices');
    const explanation = label('p', '', 'first-feedback');
    explanation.setAttribute('role', 'status');
    const offset = (day * 2 + index + 1) % 3;
    for (let j = 0; j < 3; j++) {
      const option = (j + offset) % 3;
      const pick = button(block.answers[option], () => {
        engage();
        if (option) {
          pick.disabled = true;
          pick.classList.add('incorrect');
          explanation.textContent = 'Try again. ' + block.why;
          return;
        }
        state.done = true;
        state.checking = false;
        stage.classList.add('passed');
        guide.querySelector('h2').textContent = 'Skill complete';
        save();
        const next = course.blocks.findIndex((_, i) => i > index && !saved[i]?.done);
        const remaining = next >= 0 ? next : course.blocks.findIndex((_, i) => !saved[i]?.done);
        choices.replaceChildren(label('strong', '✓ ' + block.answers[0]));
        explanation.textContent = block.why;
        desk.append(
          label(
            'p',
            state.round +
              ' turns · ' +
              clock(state.ms) +
              ' active · ' +
              state.misses +
              (state.misses === 1 ? ' correction' : ' corrections'),
          ),
          button(
            remaining < 0 ? (checksDone ? 'Finish lesson' : 'Go to song checks') : 'Next skill',
            () => (remaining < 0 ? dialog.close() : start(remaining)),
            'primary',
          ),
        );
      });
      choices.append(pick);
    }
    desk.append(choices, explanation);
  }
  function turn() {
    const core = block.rounds.length;
    const round = block.rounds[state.round] || extraRound(block, state.round - core, state.trouble);
    const { mode, notes, cue } = round;
    const count = state.round + 1;
    const expected = events(notes);
    const pad = mode === 'tap',
      entry = mode === 'entry',
      ear = mode === 'echo';
    const blind = ear || mode === 'memory',
      reading = mode === 'map' || mode === 'read';
    const timed = timing.includes(mode);
    frame(modes[mode], count <= core ? 'Turn ' + count + ' / ' + core : 'Extra practice ' + (count - core), cue);

    stage.classList.add('exercise');
    const strip = box('beat-strip');
    const phase = label('strong', '', 'first-phase');
    function status(text, style = '') {
      phase.textContent = text;
      desk.dataset.state = style;
    }
    const feedback = el('p', { className: 'first-feedback', attrs: { role: 'status' } });
    const tools = box('year-row');
    function touch(n) {
      // Do not count a sound from the screen twice via the microphone.
      input.ignoreSpeaker();
      tapPiano(n);
    }
    const keys = piano((n) => {
      if (!busy && !finished) {
        touch(n);
        strike(n, performance.now());
      }
    });
    const tap = button(
      'Tap beat',
      () => {
        if (!busy && !finished) {
          tapPiano(67);
          strike(67, performance.now());
        }
      },
      'primary first-pad',
    );
    const example = button(entry ? 'Count me in' : blind || pad ? 'Hear example' : 'Show me', () =>
      entry ? countIn() : demo(),
    );
    const help = button('Show notes', () => {
      if (!busy) {
        shown = true;
        armed = !entry || origin != null;
        paint();
      }
    });
    const retry = button('Start over', turn, 'text-link');
    const remind = el('details', { className: 'first-tip' }, [
      label('summary', 'Lesson tip'), label('p', block.lesson),
    ]);
    const work = box('first-work');
    const pulses = box('first-pulse', ...Array.from({ length: 4 }, (_, i) => label('b', String(i + 1))));
    pulses.setAttribute('aria-hidden', 'true');
    let pulseRun = 0;
    function pulse(start, length) {
      const run = ++pulseRun;
      const id = serial;
      function mark(i) {
        if (id !== serial || run !== pulseRun) return;
        for (const [n, dot] of [...pulses.children].entries())
          dot.classList.toggle('lit', i < length && i % 4 === n);
        if (i < length)
          setTimeout(() => mark(i + 1), Math.max(0, start + (i + 1) * beatMs - performance.now()));
      }
      mark(0);
    }
    const recorded = [],
      times = [];
    let shown = false,
      busy = false,
      finished = false,
      armed = !blind && !pad && !entry,
      origin = null,
      miss = -1;
    const target = () => expected[times.length];
    const hint = () => {
      if (finished) return '';
      if (entry && !armed) return 'Prepare the first key, then press Count me in.';
      if (pad)
        return armed
          ? 'Tap the pad once for each sound.'
          : notes.includes('-') ? 'Listen first. A dash means wait one beat.' : 'Hear the example, then tap the same rhythm.';
      if (!armed)
        return ear
          ? 'Listen first. Start on ' + expected[0].letter + '.'
          : 'Watch first, then copy from memory.';
      if (target()?.letter === '?') return 'Choose any white key from C to E. Tap below or use MIDI.';
      if (ear && !shown && !recorded.length) return 'Start on ' + target().letter + '. Copy what you heard.';
      if (mode === 'guide' || shown)
        return (
          target().letter +
          ' · Right ' +
          fingers[finger(target().letter) - 1] +
          ' (' +
          finger(target().letter) +
          ')'
        );
      if (mode === 'fingers') return '1 thumb · 2 index · 3 middle · 4 ring';
      if (timed) return notes.includes('-') ? 'Hold through a dash. Keep counting.' : 'Play on each beat. Count 1, 2, 3, 4.';
      if (reading) return 'Follow the blue note from left to right.';
      return 'Play one key at a time, from left to right.';
    };
    function paint(position = target()?.beat, model = false) {
      const visible = shown || !blind || finished || (model && !ear);
      const highlight = shown || mode === 'guide' || (model && !ear);
      const current = expected.find((e) => e.beat === position);
      strip.replaceChildren();
      if (reading) {
        const score = staff(notes, shown || mode === 'map');
        for (const note of score.querySelectorAll('g')) {
          const beat = Number(note.dataset.beat);
          if (beat === position) note.classList.add('now');
          else if (!model && (finished || beat < position)) note.classList.add('played');
        }
        strip.append(score);
      } else
        for (const [i, k] of [...notes].entries()) {
          const pos = expected.findIndex((e) => e.beat === i);
          const played = recorded[pos];
          let value =
            k === '-'
              ? '–'
              : pad
                ? '●'
                : played
                  ? noteName(played)[0]
                  : mode === 'fingers' && !shown
                    ? finger(k)
                    : k;
          if (!visible && !played) value = '·';
          const tile = label(
            'span',
            String(value),
            i === position ? 'now' : played && !model ? 'played' : '',
          );
          if (i === 4) tile.classList.add('new-bar');
          strip.append(tile);
        }
      keys.classList.toggle('unlabelled', day >= 3 && !shown);
      for (const key of keys.children) {
        key.classList.toggle(
          'target',
          highlight && !pad && Number(key.dataset.midi) === pitches[current?.letter],
        );
      }
      input.expect(!busy && !finished && armed && !pad ? pitches[current?.letter] : null);
      if (!model && !finished) {
        const prompt = !armed ? (entry ? 'Get ready' : 'Listen first') :
          (pad ? 'Tap along' : 'Your turn') + ' · ' + (times.length + 1) + ' of ' + expected.length;
        status(prompt, armed ? 'ready' : 'waiting');
        example.className = armed ? 'bar-button' : 'primary';
        tap.disabled = !armed;
        for (const key of keys.children) key.disabled = !armed;
        feedback.textContent = hint();
      }
    }
    function strike(n, t) {
      if (busy || finished || !armed || !target()) return;
      engage();
      const { letter } = target();
      if (!pad && (letter === '?' ? ![60, 62, 64].includes(n) : pitches[letter] !== n)) {
        status('Try this key', 'correcting');
        state.misses++;
        if (letter !== '?') {
          state.trouble[letter] = (state.trouble[letter] || 0) + 1;
          if (miss < 0) miss = times.length;
          feedback.textContent = noteName(n) + ' · ' + moveHint(n, pitches[letter]);
          keys.querySelector('[data-midi="' + pitches[letter] + '"]').classList.add('target');
        } else feedback.textContent = 'Choose C, D or E for your answer.';
        return;
      }
      if (!times.length && timed && !entry) pulse(t, notes.length);
      if (!pad) keyAccent(keys, n);
      recorded.push(n);
      times.push(t);
      if (!pad && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        keys
          .querySelector('[data-midi="' + n + '"]')
          ?.animate([{ background: '#119576' }, { opacity: 1 }], { duration: 260 });
      if (times.length === expected.length) finish();
      else paint();
    }
    receive = (n, t) => {
      if (!pad) strike(n, t);
    };
    function lock(value) {
      busy = value;
      example.disabled = help.disabled = value;
      tap.disabled = value || !armed;
      for (const key of keys.children) key.disabled = value || !armed;
      if (value) input.expect(null);
    }
    async function demo(take = false) {
      if (busy) return;
      engage();
      lock(true);
      const id = ++serial;
      const previous = feedback.textContent;
      const previousPhase = phase.textContent;
      const previousState = desk.dataset.state;
      status(take ? 'Your take' : 'Listen', 'playing');
      feedback.textContent = take
        ? 'Your take. Listen to the gaps between notes.'
        : 'Listen first. Your turn follows.';
      try {
        primePlayback();
        await playSteps(
          expected.map(({ letter, beat, length }, i) => ({
            beat,
            t: take ? (times[i] - times[0]) / (4 * beatMs) : beat / 4,
            notes: [
              {
                midi: take ? recorded[i] : pad ? 67 : (pitches[letter] ?? 62),
                duration: pad ? 0.06 : length * 0.23,
              },
            ],
          })),
          {
            bpm: 40,
            onStep: (s) => {
              if (id === serial) paint(s.beat, true);
            },
          },
        );
        if (id !== serial) return;
        armed = true;
        engage();
        lock(false);
        paint();
        if (finished) {
          feedback.textContent = previous;
          status(previousPhase, previousState);
        }
      } catch {
        if (id !== serial) return;
        lock(false);
        status(previousPhase, previousState);
        feedback.textContent = 'Audio unavailable. Check Sound above.';
      }
    }
    function countIn() {
      if (busy) return;
      engage();
      lock(true);
      const id = ++serial;
      primePlayback();
      const start = performance.now();
      status('Count in', 'playing');
      function beat(i) {
        if (id !== serial) return;
        if (i === 4) {
          lock(false);
          example.disabled = true;
          armed = true;
          origin = start + beatMs * 4;
          paint();
          pulse(origin, notes.length);
          feedback.textContent = 'Play now';
          return;
        }
        [...pulses.children].forEach((dot, j) => dot.classList.toggle('lit', i === j));
        if (input.select.value !== 'mic') tapPiano(48);
        feedback.textContent = 'Count in  ·  ' + (i + 1) + ' / 4';
        setTimeout(() => beat(i + 1), Math.max(0, start + (i + 1) * beatMs - performance.now()));
      }
      beat(0);
    }
    function finish() {
      finished = true;
      paint();
      const off =
        timed && timingError(expected, times, origin, entry && index === 4 ? timingWindow(40) : undefined);
      const repairIndex = miss >= 0 ? miss : off ? off.index : -1;
      let summary = pad
        ? 'Steady taps.'
        : timed
          ? 'Right notes, steady timing.'
          : mode === 'compose'
            ? 'Your answer is ready to hear.'
            : shown
              ? 'You found the notes with help.'
              : patternTip(notes);
      if (off) {
        state.misses++;
        summary =
          (pad ? 'Tap ' : 'Note ') +
          (off.index + 1) +
          ' was ' +
          (off.early ? 'early. Give the previous beat more space.' : 'late. Prepare the next sound sooner.');
        if (entry && !off.index)
          summary = 'Start on the beat after four. Your first note was ' + (off.early ? 'early.' : 'late.');
      }
      if (notes === 'C') summary = 'You found middle C. Look for that pair of black keys again.';
      else if (miss >= 0)
        summary = 'You found ' + expected[miss].letter + ' after a slip. Practise just that move.';
      const needsRepair = repairIndex >= 0 && expected.length >= 2;
      function result(repair) {
        stage.classList.add('result');
        pulses.hidden = true;
        status(repair ? 'One move to practise' : 'Turn complete', repair ? 'correcting' : 'success');
        if (!repair) meter.value = count;
        work.replaceChildren();
        remind.hidden = true;
        if (!repair && count === core && state.ms < targetMs) {
          guide.querySelector('.first-cue').textContent =
            'All ten turns played. Continue with a new pattern or take the skill check now.';
          tools.after(button('Take skill check', () => {
            state.round = count;
            quiz();
          }, 'text-link'));
        }
      }
      result(needsRepair);
      feedback.textContent = summary;
      // Saving on the correct last key also covers leaving from the result screen.
      if (!needsRepair) save({ ...state, round: count });
      const again = button('Try again', turn);
      tools.replaceChildren(
        button('Hear my take', () => demo(true)),
        again,
      );
      function advance() {
        engage();
        state.round = count;
        save();
        if (state.round >= core && state.ms >= targetMs) return quiz();
        turn();
      }
      const next = button(
        count < core ? 'Next turn' : state.ms >= targetMs ? 'Skill check' : 'Continue',
        advance,
        'primary',
      );
      // Isolate only the missed change, including the previous attack. Time the
      // interval again from its own first tap rather than replaying two bars.
      if (needsRepair) {
        const start = Math.max(0, repairIndex - 1);
        const pair = expected.slice(start, start + 2);
        const gap = pair[1].beat - pair[0].beat;
        const pitchesToPlay = recorded.slice(start, start + 2);
        const repairNotes = pitchesToPlay.map((n) => noteName(n)[0]);
        const prompt = pad ? 'Tap twice' : repairNotes.join(' then ');
        tools.prepend(
          button(
            'Fix the pair',
            () => {
              cancel();
              pulseRun++;
              for (const dot of pulses.children) dot.classList.remove('lit');
              lock(false);
              stage.classList.remove('result');
              pulses.hidden = !off;
              status('Practise the pair', 'ready');
              tools.replaceChildren(again);
              keys.classList.remove('unlabelled');
              function aim(midi) {
                for (const key of keys.children)
                  key.classList.toggle('target', Number(key.dataset.midi) === midi);
                input.expect(pad ? null : midi);
              }
              work.replaceChildren(pad ? tap : keys);
              let first = null;
              feedback.textContent =
                prompt +
                (off
                  ? ' · ' + gap + (gap === 1 ? ' beat' : ' beats') + ' apart.'
                  : ' · Slowly, one at a time.');
              strip.replaceChildren(
                ...pair.map((_, i) => label('span', pad ? '●' : repairNotes[i], i === 0 ? 'now' : '')),
              );
              function repair(n, t) {
                engage();
                const want = pitchesToPlay[first === null ? 0 : 1];
                if (!pad && n !== want) {
                  status('Try this key', 'correcting');
                  feedback.textContent = moveHint(n, want);
                  return;
                }
                if (first === null) {
                  status(pad ? 'Next tap' : 'Second note', 'ready');
                  first = t;
                  if (off) pulse(t, gap + 1);
                  strip.firstChild.className = 'played';
                  strip.lastChild.className = 'now';
                  aim(pitchesToPlay[1]);
                  feedback.textContent =
                    (pad ? 'Tap again' : 'Now ' + repairNotes[1]) +
                    (off ? ' after ' + gap + (gap === 1 ? ' beat.' : ' beats.') : '.');
                } else if (off && Math.abs(t - first - gap * beatMs) > 400) {
                  feedback.textContent =
                    (t - first < gap * beatMs ? 'Too soon. ' : 'Too late. ') +
                    prompt +
                    ' again, ' +
                    gap +
                    (gap === 1 ? ' beat' : ' beats') +
                    ' apart.';
                  strip.firstChild.className = 'now';
                  strip.lastChild.className = '';
                  first = null;
                  status('Try the pair again', 'correcting');
                  aim(pitchesToPlay[0]);
                } else {
                  cancel();
                  strip.lastChild.className = 'played';
                  save({ ...state, round: count });
                  feedback.textContent = 'That move is back in place. Try the whole line again or continue.';
                  result(false);
                  tools.replaceChildren(next, again);
                }
              }
              receive = pad ? null : repair;
              aim(pitchesToPlay[0]);
              if (pad)
                tap.onclick = () => {
                  tapPiano(67);
                  repair(67, performance.now());
                };
              else
                for (const key of keys.children) {
                  key.onclick = () => {
                    const n = Number(key.dataset.midi);
                    touch(n);
                    repair(n, performance.now());
                  };
                }
            },
            'primary',
          ),
        );
      } else tools.prepend(next);
    }
    work.append(pad ? tap : keys);
    if (mode !== 'compose') tools.append(example);
    if (!entry && !['map', 'guide'].includes(mode)) tools.append(help);
    tools.append(retry);
    guide.append(remind);
    if (timed) guide.append(pulses);
    desk.append(phase);
    (reading ? guide : desk).append(strip);
    desk.append(feedback, work, tools);
    if (count > core) guide.append(button('Take skill check', quiz, 'text-link'));
    paint();
    if (count > core && mode === 'letters') {
      const { answer, why } = prediction(notes);
      armed = false;
      input.expect(null);
      work.hidden = tools.hidden = true;
      status('Predict', 'waiting');
      feedback.textContent = 'Which way do the first two sounds move?';
      const options = box('year-row prediction');
      for (const direction of ['Up', 'Same', 'Down']) {
        const guess = button(direction, () => {
          engage();
          if (answer !== direction) {
            guess.disabled = true;
            feedback.textContent = why + ' Try again.';
            return;
          }
          options.remove();
          armed = true;
          work.hidden = tools.hidden = false;
          paint();
          feedback.textContent = why + ' Now play the whole line.';
        });
        options.append(guess);
      }
      feedback.after(options);
    }
  }
  return panel;
}
