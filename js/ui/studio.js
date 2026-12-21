import { el } from './dom.js';
import { drawKeys } from './coach.js';
import { noteName, noteNames } from './note-names.js';
import { chordName } from './hints.js';
import { loadPiano, playKey, tapPiano, playSteps, stopPlayback, primePlayback } from '../audio/playback.js';

const button = (textContent, onclick) => el('button', { className: 'bar-button', textContent, onclick });
const label = (tag, textContent) => el(tag, { textContent });
const status = () => el('p', { attrs: { role: 'status' } });
const keyboard = () => el('div', { className: 'keyboard' });
const controls = (...children) => el('div', { className: 'insight-filters' }, children);
const panel = (...children) => el('section', { className: 'studio' }, children);
export function pianoKeyboard() {
  loadPiano();
  const keys = keyboard(),
    display = el('h2', { textContent: 'Play a note', attrs: { 'aria-live': 'polite' } }),
    detail = status(),
    connection = status();
  let low = 48,
    latch = false,
    access = null,
    closed = false;
  const voices = new Map();
  function update() {
    const notes = [...voices.keys()];
    display.textContent = chordName(notes) || noteNames(notes) || 'Play a note';
    detail.textContent = chordName(notes) ? noteNames(notes) : 'Try C4, E4 and G4 together for C major.';
    for (const key of keys.children) key.classList.toggle('pressed', voices.has(+key.dataset.midi));
  }
  function up(n) {
    voices.get(n)?.();
    voices.delete(n);
    update();
  }
  function down(n, v, key) {
    if (voices.has(n)) {
      up(n);
      if (latch) return;
    }
    voices.set(n, playKey(n, v, { key }));
    update();
  }
  function reset() {
    for (const stop of voices.values()) stop();
    voices.clear();
    stopPlayback();
    update();
  }
  function draw() {
    drawKeys(keys, [low, low + 24], false, new Set(), () => {});
    for (const key of keys.children) {
      const n = +key.dataset.midi;
      key.onpointerdown = (e) => {
        if (e.button !== 0) return;
        key.setPointerCapture(e.pointerId);
        down(n, undefined, key);
      };
      key.onlostpointercapture = () => {
        if (!latch) up(n);
      };
      key.onclick = (e) => {
        if (e.detail !== 0) return;
        down(n);
        const current = voices.get(n);
        if (!latch)
          setTimeout(() => {
            if (current && current === voices.get(n)) up(n);
          }, 500);
      };
    }
    lower.disabled = low <= 24;
    higher.disabled = low >= 84;
    update();
  }
  const lower = button('Octave −', () => {
      reset();
      low -= 12;
      draw();
    }),
    higher = button('Octave +', () => {
      reset();
      low += 12;
      draw();
    });
  const hold = button('Hold notes', () => {
    reset();
    latch = !latch;
    hold.setAttribute('aria-pressed', latch);
  });
  hold.setAttribute('aria-pressed', 'false');
  function detach() {
    if (access) {
      for (const input of access.inputs.values()) input.onmidimessage = null;
      access.onstatechange = null;
      access = null;
    }
    connect.textContent = 'Connect MIDI';
    connection.textContent = '';
    reset();
  }
  function attach() {
    reset();
    connection.textContent = access.inputs.size ? 'MIDI connected' : 'Waiting for a MIDI instrument';
    for (const input of access.inputs.values())
      input.onmidimessage = ({ data: [code, n, v] }) => {
        if (code >> 4 === 9 && v > 0) down(n, v);
        else if (!latch && (code >> 4 === 8 || code >> 4 === 9)) up(n);
      };
  }
  const connect = button('Connect MIDI', async () => {
    if (access) return detach();
    primePlayback();
    connect.disabled = true;
    try {
      const midi = await navigator.requestMIDIAccess({ sysex: false });
      if (closed) return;
      access = midi;
      access.onstatechange = attach;
      attach();
      connect.textContent = 'Disconnect MIDI';
    } catch {
      connection.textContent = 'Check MIDI permission and browser support. Try Chrome or Edge on desktop.';
    } finally {
      connect.disabled = false;
    }
  });
  draw();
  const node = panel(
    label('div', 'Keyboard'),
    display,
    detail,
    keys,
    controls(lower, higher, hold, button('Release all', reset), connect),
    connection,
    label(
      'small',
      'Play freely or turn on Hold notes to build a chord one key at a time. Tap a held key again to release it.',
    ),
  );
  window.addEventListener('blur', reset);
  node.dispose = () => {
    closed = true;
    detach();
    window.removeEventListener('blur', reset);
  };
  return node;
}

const topics = {
  'Note names': [
    'Find middle C (C4) just left of the central pair of black keys. Follow the white keys through D, E, F, G, A and B.',
    [60, 64, 67, 62, 69, 65, 71].map((n) => ['Find ' + noteName(n), [n]]),
  ],
  Intervals: [
    'Count every key, including black keys. A semitone is one step, a tone is two. Count up from the starting key without counting it.',
    [
      ['One tone above C4', [62]],
      ['A semitone above E4', [65]],
      ['A minor third above D4 · 3 steps', [65]],
      ['A major third above C4 · 4 steps', [64]],
      ['A perfect fifth above F4 · 7 steps', [72]],
    ],
  ],
  Chords: [
    'Play each note in order. Start at the root, then move up four semitones and three more for major. Reverse the gaps for minor.',
    [
      ['Build C major', [60, 64, 67]],
      ['Build A minor', [57, 60, 64]],
      ['Build F major', [53, 57, 60]],
      ['Build G major', [55, 59, 62]],
      ['Build D minor', [62, 65, 69]],
    ],
  ],
  'Ear training': [
    'Listen to middle C followed by a second note. Find that second note on the keyboard. All answers are white keys from C4 to C5.',
    [62, 64, 65, 67, 69, 71, 72].map((n) => ['Which note came second?', [n]]),
  ],
};
const key = 'theory-v1';
export function theoryLog() {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}
export function theory(topic) {
  loadPiano();
  const body = el('div');
  const select = el(
    'select',
    { attrs: { 'aria-label': 'Theory topic' }, onchange: start },
    Object.keys(topics).map((t) => label('option', t)),
  );
  if (topic) select.value = topic;
  function start() {
    stopPlayback();
    const topic = select.value,
      ear = topic === 'Ear training';
    const [tip, questions] = topics[topic],
      queue = [...questions];
    if (ear)
      for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [queue[i], queue[j]] = [queue[j], queue[i]];
      }
    let i = 0,
      score = 0;
    function ask() {
      stopPlayback();
      const [prompt, answer] = queue[i];
      let pos = 0,
        clean = true;
      const keys = keyboard(),
        message = status(),
        next = button('Next question', () => {
          i++;
          ask();
        });
      next.hidden = true;
      const listen = button(ear ? 'Hear interval' : 'Hear answer', () => {
        if (!ear && pos < answer.length) {
          clean = false;
        }
        if (ear) for (const key of keys.children) key.disabled = false;
        primePlayback();
        playSteps(
          (ear ? [60, ...answer] : answer).map((midi, j) => ({ t: j / 4, notes: [{ midi, duration: 0.2 }] })),
          { bpm: 100 },
        ).catch(() => {
          message.textContent = 'Audio could not start. Tap ' + listen.textContent + ' to retry.';
        });
      });
      drawKeys(keys, [48, 72], false, new Set(), (n) => {
        stopPlayback();
        tapPiano(n);
        // Keep the keyboard playable after a correct answer, without scoring twice.
        if (pos === answer.length) return;
        if (n !== answer[pos]) {
          clean = false;
          message.textContent = noteName(n) + ' · Try a ' + (n < answer[pos] ? 'higher' : 'lower') + ' key.';
          return;
        }
        keys.querySelector('[data-midi="' + n + '"]').classList.add('pressed');
        pos++;
        message.textContent = 'Correct · ' + noteNames(answer.slice(0, pos));
        if (pos === answer.length) {
          if (clean) score++;
          next.hidden = false;
          if (i === queue.length - 1) {
            const log = theoryLog();
            const old = log[topic] || { rounds: 0, best: 0 };
            log[topic] = {
              rounds: old.rounds + 1,
              best: Math.max(old.best, score),
              last: score,
              total: queue.length,
            };
            try {
              localStorage.setItem(key, JSON.stringify(log));
            } catch {}
            message.textContent += ' · ' + score + ' / ' + queue.length + ' first try without hints';
            next.textContent = 'Play again';
            next.onclick = start;
          }
        }
      });
      if (ear) for (const key of keys.children) key.disabled = true;
      if (!ear) for (const k of keys.children) k.textContent = '';
      for (const k of keys.children) k.setAttribute('aria-label', noteName(+k.dataset.midi));
      body.replaceChildren(
        label('p', tip),
        label('h2', prompt),
        label('p', 'Question ' + (i + 1) + ' of ' + queue.length + ' · ' + score + ' correct first try'),
        keys,
        controls(listen, next),
        message,
      );
    }
    ask();
  }
  start();
  const node = panel(label('div', 'Theory'), controls(select), body);
  node.dispose = stopPlayback;
  return node;
}
