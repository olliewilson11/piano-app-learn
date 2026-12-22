import { soundButton } from './sound.js';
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

export function makeCoach(refresh, measure, { lessonKeys, firstWeek }) {
  const options = {
    names: true,
    feedback: true,
    repeat: false,
    // Keep the score readable when a lesson opens on a phone held sideways.
    keys: lessonKeys && !matchMedia('(orientation: landscape) and (max-height: 520px)').matches,
    tuning: 440,
    scale: 1,
    sensitivity: 1,
    metronome: true,
  };
  try {
    Object.assign(options, JSON.parse(localStorage.getItem('coach')));
  } catch {}
  if (firstWeek) options.keys = true;
  function save(setting) {
    // Only a deliberate change should save a layout-dependent keyboard default.
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem('coach')) || {};
    } catch {}
    try {
      localStorage.setItem('coach', JSON.stringify({ ...saved, [setting]: options[setting] }));
    } catch {}
    refresh();
  }
  const panel = el('dialog', { className: 'coach', attrs: { 'aria-label': 'Practice coach' } }, [
    el('h2', { textContent: 'Practice coach' }),
    soundButton(),
    el('p', {
      textContent:
        'Play at your own pace. The marker waits for the right notes. Tap any bar to practise it three times in a row.',
    }),
  ]);
  for (const [id, label, help] of [
    ['fade', 'Fade hints', 'Hide note names in clean bars until you miss a note.'],
    ['labels', 'Names on the score', 'Show the next notes below the current bar.'],
    ['chords', 'Chord names', 'Name common triads and seventh chords as you play.'],
    ['fingers', 'Finger numbers', 'For Ode to Joy and C major scale. L and R indicate the hand. Thumb is 1.'],
    ['falling', 'Falling notes', 'Preview upcoming keys in Follow along.'],
    ['dark', 'Dark score', 'Use light notes on a dark background.'],
    [
      'metronome',
      'Metronome',
      'Click during timed runs with touch or MIDI. The microphone uses a visual beat to avoid feedback.',
    ],
    [
      'accelerate',
      'Build speed',
      'After a clean loop, raise the tempo one step for the next demonstration or run.',
    ],
    ['colours', 'Colour by hand', 'Show left-hand notes in purple and right-hand notes in blue.'],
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
    if (!lessonKeys && (id === 'keys' || id === 'falling')) continue;
    const toggle = el('input', { type: 'checkbox', checked: options[id] });
    toggle.onchange = () => {
      options[id] = toggle.checked;
      save(id);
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
    save('tuning');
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
  const detect = el('button', {
    textContent: 'Measure A4 with microphone',
    onclick: async () => {
      detect.disabled = true;
      detect.textContent = 'Play and hold A4 for two seconds…';
      try {
        const hz = await measure();
        if (hz && panel.open) {
          options.tuning = hz;
          tuning.value = String(hz);
          save('tuning');
        }
        detect.textContent = hz ? 'A4 set to ' + hz + ' Hz · Measure again' : 'No stable A4 · Try again';
      } catch {
        detect.textContent = 'Microphone unavailable · Try again';
      } finally {
        detect.disabled = false;
      }
    },
  });
  panel.append(detect);
  const scale = el(
    'select',
    { attrs: { 'aria-label': 'Score size' } },
    [0.8, 1, 1.25, 1.5].map((value) =>
      el('option', { textContent: Math.round(value * 100) + '%', value, selected: options.scale === value }),
    ),
  );
  scale.onchange = () => {
    options.scale = Number(scale.value);
    save('scale');
  };
  panel.append(el('label', {}, ['Score size', scale]));
  const sensitivity = el(
    'select',
    { attrs: { 'aria-label': 'Strike sensitivity' } },
    [
      ['Quiet keys', 1.35],
      ['Normal', 1],
      ['Noisy room', 0.75],
    ].map(([textContent, value]) => el('option', { textContent, value, selected: options.sensitivity === value })),
  );
  sensitivity.onchange = () => {
    options.sensitivity = Number(sensitivity.value);
    save('sensitivity');
  };
  panel.append(el('label', {}, ['Strike sensitivity', sensitivity]));
  panel.append(el('button', { className: 'primary', textContent: 'Done', onclick: () => panel.close() }));
  return { panel, options };
}

// Keep the target chord in view, including keys outside the middle octaves.
export function drawKeys(host, notes, highlight, pressed, play, firstWeek = false) {
  const octave = firstWeek && notes.every((n) => n >= 60 && n <= 72);
  host.classList.toggle('first-octave', octave);
  const start = octave ? 60 :
    Math.min(...notes) >= 48 && Math.max(...notes) <= 72 ? 48 : Math.floor(Math.min(...notes) / 12) * 12;
  const end = octave ? 72 : Math.max(start + 24, Math.ceil(Math.max(...notes) / 12) * 12);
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
    key.dataset.midi = String(midi);
    key.classList.toggle('target', highlight && notes.includes(midi));
    key.classList.toggle('pressed', pressed.has(midi));
    key.style.setProperty('--index', white);
    if (!black) white++;
    keys.push(key);
  }
  host.style.setProperty('--width', 100 / white + '%');
  host.replaceChildren(...keys);
}
