import { el } from './dom.js';
import { noteName, noteNames } from './note-names.js';

export function correction({ wrong, missing }) {
  if (wrong.length === 1 && missing.length === 1) {
    const delta = missing[0] - wrong[0];
    const distance = Math.abs(delta);
    return (
      'Move ' +
      (delta > 0 ? 'up ' : 'down ') +
      (distance === 12 ? 'one octave' : distance + (distance === 1 ? ' semitone' : ' semitones')) +
      ' to ' +
      noteName(missing[0]) +
      '.'
    );
  }
  if (missing.length) return 'Try ' + noteNames(missing) + ' again.';
  return 'Leave out ' + noteNames(wrong) + '.';
}

export function makeCoach(refresh) {
  const options = { names: true, feedback: true, repeat: false, keys: false, tuning: 440 };
  try {
    Object.assign(options, JSON.parse(localStorage.getItem('coach')));
  } catch {}
  function save() {
    try {
      localStorage.setItem('coach', JSON.stringify(options));
    } catch {}
    refresh();
  }
  const panel = el('dialog', { className: 'coach', attrs: { 'aria-label': 'Practice coach' } }, [
    el('h2', { textContent: 'Practice coach' }),
    el('p', {
      textContent:
        'Play at your own pace. The marker waits for the right notes. Tap any bar to practise it three times in a row.',
    }),
  ]);
  for (const [id, label, help] of [
    ['names', 'Show next notes', 'See note names and octaves before you play.'],
    ['feedback', 'Explain mistakes', 'Get a correction when a note is missed or an extra key sounds.'],
    [
      'repeat',
      'Repeat tricky bars',
      'After two misses on the same step, restart that bar until you play it cleanly three times.',
    ],
    [
      'keys',
      'Practice keyboard',
      'Tap the keys without a microphone. For chords, tap each highlighted note in any order.',
    ],
  ]) {
    const toggle = el('input', { type: 'checkbox', checked: options[id] });
    toggle.onchange = () => {
      options[id] = toggle.checked;
      save();
    };
    panel.append(el('label', {}, [el('span', {}, [label, el('small', { textContent: help })]), toggle]));
  }
  const tuning = el(
    'select',
    { attrs: { 'aria-label': 'Piano tuning' } },
    Array.from({ length: 17 }, (_, i) =>
      el('option', { value: 430 + i, textContent: 430 + i + ' Hz', selected: options.tuning === 430 + i }),
    ),
  );
  tuning.onchange = () => {
    options.tuning = Number(tuning.value);
    save();
  };
  panel.append(
    el('label', {}, [
      el('span', {}, [
        'Piano tuning',
        el('small', {
          textContent: 'Match the microphone and playback to your piano’s A4. Standard tuning is 440 Hz.',
        }),
      ]),
      tuning,
    ]),
  );
  panel.append(el('button', { className: 'primary', textContent: 'Done', onclick: () => panel.close() }));
  return { panel, options };
}

// Keep the target chord in view, including keys outside the middle octaves.
export function drawKeys(host, notes, highlight, pressed, play) {
  const start =
    Math.min(...notes) >= 48 && Math.max(...notes) <= 72 ? 48 : Math.floor(Math.min(...notes) / 12) * 12;
  const end = Math.max(start + 24, Math.ceil(Math.max(...notes) / 12) * 12);
  const keys = [];
  let white = 0;
  for (let midi = start; midi <= end; midi++) {
    const black = noteName(midi).includes('♯');
    const key = el('button', {
      className: black ? 'black' : 'white',
      textContent: noteName(midi),
      disabled: !play,
      onclick: () => play?.(midi),
    });
    key.classList.toggle('target', highlight && notes.includes(midi));
    key.classList.toggle('pressed', pressed.has(midi));
    key.style.setProperty('--index', white);
    if (!black) white++;
    keys.push(key);
  }
  host.style.setProperty('--width', 100 / white + '%');
  host.replaceChildren(...keys);
}
