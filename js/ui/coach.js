import { soundButton } from './sound.js';
import { el } from './dom.js';
import { noteName, noteNames } from './note-names.js';
import { validProfile } from '../listen/profile.js';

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
  if (wrong.length) return 'Leave out ' + noteNames(wrong) + '.';
  return 'I couldn’t separate every key. Try the chord again.';
}

// Keep deliberate choices for this tab even when storage is unavailable.
let unsaved = {};
export function coachSettings() {
  try {
    return { ...JSON.parse(localStorage.getItem('coach')), ...unsaved };
  } catch {
    return { ...unsaved };
  }
}

export function saveSetting(key, value) {
  return saveSettings({ [key]: value });
}

// A new profile and its tuning must be committed together.
export function saveSettings(patch) {
  try {
    localStorage.setItem('coach', JSON.stringify({ ...coachSettings(), ...patch }));
    unsaved = {};
    return true;
  } catch {
    Object.assign(unsaved, patch);
    return false;
  }
}

// Selecting a real instrument does not grant microphone access. Only a
// successful connection or the explicit coach switch enables automatic use.
export function preferredInput() {
  const settings = coachSettings();
  if (settings.autoMic) return 'mic';
  return ['touch', 'midi'].includes(settings.pianoInput) ? settings.pianoInput : 'mic';
}

export function rememberInput(pianoInput) {
  saveSettings({ pianoInput, autoMic: pianoInput === 'mic' });
}

export function pianoReminder() {
  return el('small', {
    className: 'piano-reminder',
    textContent: 'Try a real piano for better finger control.',
  });
}

// Keep the last actual attack visible until the next one. The score cue
// may already be pointing at a different key by the time the player looks.
export function pitchReadout() {
  const label = el('span');
  const value = el('strong');
  const node = el('span', { className: 'heard', hidden: true }, [label, value]);
  let source = null;
  function reset(input) {
    source = input;
    node.hidden = !source;
    label.textContent = source === 'MIDI' ? 'MIDI ' : 'Heard ';
    value.textContent = '—';
    node.dataset.state = 'idle';
  }
  function show(notes, mismatch = false) {
    if (node.hidden) return;
    value.textContent = notes.length ? noteNames(notes) : 'Unclear';
    node.dataset.state = !notes.length ? 'unclear' : mismatch ? 'different' : 'detected';
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      value.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 160 });
  }
  return { node, reset, show, get source() { return source; } };
}

// The packaged builds omit the listening lab and its worker.
const hasPianoModel = () => document.querySelector('meta[name="app-edition"]')?.content === 'lab';
export const combinedEnabled = settings => hasPianoModel() && settings.combined !== false;

export function makeCoach(refresh, measure, { lessonKeys, firstWeek }) {
  const options = {
    names: true,
    autoMic: false,
    heard: true,
    follow: true,
    feedback: true,
    repeat: false,
    // Keep the score clear until screen keys are chosen.
    keys: lessonKeys && preferredInput() === 'touch',
    tuning: 440,
    scale: 1,
    sensitivity: 1,
    metronome: true,
  };
  Object.assign(options, coachSettings());
  if (firstWeek) options.keys = true;
  function save(setting) {
    saveSetting(setting, options[setting]);
    refresh();
  }
  const panel = el('dialog', { className: 'coach', attrs: { 'aria-label': 'Practice coach' } }, [
    el('h2', { textContent: 'Practice coach' }),
    soundButton(),
    el('p', {
      textContent:
        'Tap a bar to practise it three times. Use Follow along for a steady beat that never waits.',
    }),
  ]);
  const autoMic = el('input', { type: 'checkbox', checked: options.autoMic });
  function rememberMic(enabled) {
    if (options.autoMic === enabled) return;
    options.autoMic = autoMic.checked = enabled;
    saveSettings({ autoMic: enabled, pianoInput: 'mic' });
  }
  autoMic.onchange = () => rememberMic(autoMic.checked);
  panel.append(el('label', {}, [
    el('span', {}, ['Use mic for new songs', el('small', {
      textContent: 'Start listening when you open Free play or press Start in a lesson. Mic off also turns this off.',
    })]),
    autoMic,
  ]));
  options.combined = combinedEnabled(options);
  const modelStatus = el('small', { attrs: { role: 'status' } });
  if (hasPianoModel()) {
    const toggle = el('input', { type: 'checkbox', checked: options.combined,
      attrs: { 'aria-label': 'Combined listener' } });
    toggle.onchange = () => {
      options.combined = toggle.checked;
      save('combined');
    };
    panel.append(el('label', {}, [
      el('span', {}, ['Combined listener · Beta', el('small', {
        textContent: 'On by default for songs and Piano year. First mic use downloads about 86 MB from GitHub and jsDelivr. Audio stays on this device. Turn off to use the usual listener alone.',
      }), modelStatus]), toggle,
    ]));
  }
  let keyboardToggle;
  for (const [id, label, help] of [
    [
      'heard',
      'Show heard notes',
      'Compare the last note from your mic or MIDI piano with the next note on the score. “Unclear” means the mic couldn’t identify the pitch.',
    ],
    [
      'follow',
      'Follow my playing',
      'In Note by note, retry or keep playing. A clear sequence can move the marker across bars. Unverified notes stay grey. Lessons revisit them at the end. Turn off to wait for every note.',
    ],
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
    if (id === 'keys') keyboardToggle = toggle;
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
  if (validProfile(options.pianoProfile) && options.pianoProfile.enabled) {
    panel.append(el('small', { textContent: 'Piano profile · ' + (options.pianoProfile.name || 'My piano') + '. Switch profiles in Settings on Home.' }));
  }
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
  function useScreen() {
    options.keys = true;
    if (keyboardToggle) keyboardToggle.checked = true;
    refresh();
  }
  return { panel, options, rememberMic, modelStatus, useScreen };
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
