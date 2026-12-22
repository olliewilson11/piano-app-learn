import { keyAccent } from './notes.js';
import { el } from './dom.js';
import { drawKeys } from './coach.js';
import { noteName, noteNames } from './note-names.js';
import { chordName } from './hints.js';
import { loadPiano, playKey, stopPlayback, primePlayback } from '../audio/playback.js';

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
    keyAccent(keys, n);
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
