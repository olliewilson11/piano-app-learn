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

export function firstWeek(day, progress, reload, stop) {
  const course = days[day];
  const saved = progress[workshopKey(day)]?.blocks || [];
  const pending = course.blocks.findIndex((_, i) => !saved[i]?.done);
  const done = pending < 0;
  const total = saved.reduce((sum, b) => sum + (b?.ms || 0), 0);
  const panel = box(
    'year-plan first-plan',
    label('div', 'Day ' + (day + 1) + '   /   About 20 min', 'eyebrow'),
    label('h3', course.title),
    label('p', course.aim),
  );
  const list = el('details', { open: !done }, [
    label(
      'summary',
      'Guided practice · ' +
        saved.filter((b) => b?.done).length +
        ' / 5 skills · ' +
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
  const stage = box('first-stage');
  dialog.append(top, notice, stage);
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
    'primary',
  );
  for (const [i, b] of course.blocks.entries()) {
    const choice = button('', () => start(i), 'skill-choice');
    choice.append(
      label('b', saved[i]?.done ? '✓' : String(i + 1)),
      label('span', b.title),
      label('small', saved[i]?.done ? 'Review' : saved[i]?.round ? saved[i].round + ' turns' : '4 min'),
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
      label('strong', done ? 'Now try the song checks' : 'Right hand · Screen, mic or MIDI'),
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
  }
  let failed = false;
  function save(current = state) {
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
    stage.replaceChildren(
      label('h3', 'Practice paused'),
      button('Resume', () => start(index), 'primary'),
    );
  }
  function dispose() {
    if (!active) return;
    cancel();
    input.close();
    document.removeEventListener('visibilitychange', hide);
    active = false;
  }
  dialog.onclose = () => {
    dispose();
    reload();
    if (course.blocks.every((_, i) => saved[i]?.done))
      document.querySelector('.first-checks')?.scrollIntoView({ block: 'start' });
  };
  panel.dispose = dispose;
  function start(i) {
    stop();
    cancel();
    index = i;
    block = course.blocks[i];
    state = saved[i] ??= { round: 0, ms: 0, trouble: {}, misses: 0 };
    if (!dialog.open) {
      loadPiano();
      dialog.showModal();
      active = true;
      document.addEventListener('visibilitychange', hide);
    }
    last = performance.now();
    if (state.round && !state.done)
      return state.round >= block.rounds.length && state.ms >= targetMs ? quiz() : turn();
    intro();
  }
  function frame(title, step, extra = '') {
    cancel();
    notice.textContent = failed ? 'Progress could not be saved on this device.' : '';
    stage.replaceChildren(
      box(
        'first-meta',
        label('span', 'Skill ' + (index + 1) + ' / 5   ·   ' + step),
        label('span', clock(state.ms) + ' active'),
      ),
      el('progress', {
        value: state.done ? 1 : Math.min(state.round / block.rounds.length, state.ms / targetMs),
        max: 1,
        attrs: { 'aria-label': 'Guided skill practice' },
      }),
      label('h2', title),
    );
    if (extra) stage.append(label('p', extra, 'first-cue'));
    dialog.scrollTop = 0;
  }
  function intro() {
    frame(block.title, 'Day ' + (day + 1), block.lesson);
    const example = block.rounds[0];
    const begin = button(
      state.done ? 'Play again' : 'Try it',
      () => {
        if (state.done) state.round = 0;
        engage();
        turn();
      },
      'primary',
    );
    if (day === 1 && index === 1)
      stage.append(
        staff('CDE-', true),
        label('small', 'Two filled notes and one hollow note. Count one, two, three–four.'),
      );
    else if (['map', 'read'].includes(example.mode)) stage.append(staff('CDEF', true));
    else {
      const test = piano((n) => {
        engage();
        tapPiano(n);
        keyAccent(test, n);
        const letter = tones.find((k) => pitches[k] === n);
        notice.textContent = letter
          ? noteName(n) + ' · Right ' + fingers[finger(letter) - 1]
          : noteName(n) + ' · Come back to the four keys starting at middle C.';
      });
      for (const key of test.children) if (Number(key.dataset.midi) === 60) key.classList.add('target');
      stage.append(test, label('small', 'Explore the keys freely. Blue marks middle C.'));
    }
    stage.append(begin);
  }
  function quiz() {
    frame('Quick check', block.title, block.question);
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
          explanation.textContent = 'Try again. ' + block.why;
          return;
        }
        state.done = true;
        save();
        const next = course.blocks.findIndex((_, i) => i > index && !saved[i]?.done);
        const remaining = next >= 0 ? next : course.blocks.findIndex((_, i) => !saved[i]?.done);
        choices.replaceChildren(label('strong', '✓ ' + block.answers[0]));
        explanation.textContent = block.why;
        stage.append(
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
            remaining < 0 ? 'Go to song checks' : 'Next skill',
            () => (remaining < 0 ? dialog.close() : start(remaining)),
            'primary',
          ),
        );
      });
      choices.append(pick);
    }
    stage.append(choices, explanation);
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
    frame(modes[mode], count <= core ? 'Turn ' + count + ' / ' + core : 'Variation ' + (count - core), cue);

    const strip = box('beat-strip');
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
    const remind = button(
      'Lesson tip',
      () => {
        notice.textContent = notice.textContent ? '' : block.lesson;
      },
      'text-link',
    );
    const work = box('first-work');
    const pulses = box('first-pulse', ...Array.from({ length: 4 }, (_, i) => label('b', String(i + 1))));
    pulses.setAttribute('aria-hidden', 'true');
    function pulse(start, length) {
      const id = serial;
      function mark(i) {
        if (id !== serial) return;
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
          : 'Hear the rhythm first. Count the dashes silently.';
      if (!armed)
        return ear
          ? 'Listen first. Start on ' + expected[0].letter + '.'
          : 'Watch first, then copy from memory.';
      if (target()?.letter === '?') return 'Choose any white key from C to E. Tap below or use MIDI.';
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
      if (timed) return 'Count steadily at 40 BPM. Each dash takes one beat.';
      if (reading) return 'Follow the blue note from left to right.';
      return 'Play one key at a time, from left to right.';
    };
    function paint(position = target()?.beat, model = false) {
      const visible = shown || !blind || finished || (model && !ear);
      const guide = shown || mode === 'guide' || (model && !ear);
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
          guide && !pad && Number(key.dataset.midi) === pitches[current?.letter],
        );
      }
      input.expect(!busy && !finished && armed && !pad ? pitches[current?.letter] : null);
      if (!model) feedback.textContent = hint();
    }
    function strike(n, t) {
      if (busy || finished || !armed || !target()) return;
      engage();
      const { letter } = target();
      if (!pad && (letter === '?' ? ![60, 62, 64].includes(n) : pitches[letter] !== n)) {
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
      if (!pad)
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
      example.disabled = help.disabled = tap.disabled = value;
      if (value) input.expect(null);
    }
    async function demo(take = false) {
      if (busy) return;
      engage();
      lock(true);
      const id = ++serial;
      const previous = feedback.textContent;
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
        if (finished) feedback.textContent = previous;
      } catch {
        if (id !== serial) return;
        lock(false);
        feedback.textContent = 'Audio unavailable. Try again or use Show notes.';
      }
    }
    function countIn() {
      if (busy) return;
      engage();
      lock(true);
      const id = ++serial;
      primePlayback();
      const start = performance.now();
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
              : 'You played the pattern.';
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
      if (expected.length === 1) summary = 'You found middle C. Remember the pair of black keys.';
      else if (miss >= 0)
        summary = 'You found ' + expected[miss].letter + ' after a slip. Practise just that move.';
      feedback.textContent = summary;
      // Saving on the correct last key also covers leaving from the result screen.
      if (repairIndex < 0 || expected.length === 1) save({ ...state, round: count });
      const again = button('Try again', turn);
      tools.replaceChildren(
        button('Hear my take', () => demo(true)),
        again,
      );
      work.replaceChildren();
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
      if (repairIndex >= 0 && expected.length >= 2) {
        const start = Math.max(0, repairIndex - 1);
        const pair = expected.slice(start, start + 2);
        const gap = pair[1].beat - pair[0].beat;
        const pitchesToPlay = recorded.slice(start, start + 2);
        const repairNotes = pitchesToPlay.map((n) => noteName(n)[0]);
        const prompt = pad ? 'Tap twice' : repairNotes.join(' then ');
        tools.append(
          button(
            'Fix the pair',
            () => {
              cancel();
              lock(false);
              tools.replaceChildren(again);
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
                  feedback.textContent = moveHint(n, want);
                  return;
                }
                if (first === null) {
                  first = t;
                  if (off) pulse(t, gap + 1);
                  strip.firstChild.className = 'played';
                  strip.lastChild.className = 'now';
                  input.expect(pad ? null : pitchesToPlay[1]);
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
                  input.expect(pad ? null : pitchesToPlay[0]);
                } else {
                  cancel();
                  strip.lastChild.className = 'played';
                  save({ ...state, round: count });
                  feedback.textContent = 'That move is back in place. Try the whole line again or continue.';
                  work.replaceChildren();
                  tools.replaceChildren(next, again);
                }
              }
              receive = pad ? null : repair;
              input.expect(pad ? null : pitchesToPlay[0]);
              if (pad)
                tap.onclick = () => {
                  tapPiano(67);
                  repair(67, performance.now());
                };
              else
                for (const key of keys.children) {
                  key.classList.remove('target');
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
    stage.append(strip);
    if (timed) stage.append(pulses);
    stage.append(feedback, work, tools, remind);
    if (count > core) stage.append(button('Take skill check', quiz, 'text-link'));
    paint();
    if (count > core && mode === 'letters') {
      const { answer, why } = prediction(notes);
      armed = false;
      input.expect(null);
      work.hidden = tools.hidden = true;
      feedback.textContent = 'Which way do the first two sounds move?';
      const options = box('year-row');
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
