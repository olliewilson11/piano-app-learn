// The microphone check: what the phone hears, and a ten-second recording to send to the builder.
import { openMic } from '../listen/mic.js';
import { spectrum, pickPeaks } from '../listen/spectrum.js';
import { encodeWav } from '../listen/wav.js';
import { noteNames } from './note-names.js';

const CLIP_SECONDS = 10;
const SLICE_S = 0.139;                 // the same length of sound the listener looks at
const LOUD = 10 ** (-15 / 20);
const QUIET = 0.003;                   // about 50 dB below full scale: nothing worth naming
const OVERTONES = [12, 19, 24, 28, 31];
const SETTINGS_SHOWN = ['echoCancellation', 'noiseSuppression', 'autoGainControl', 'channelCount', 'sampleRate', 'latency'];

const element = (tag, props = {}, children = []) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
};

/** The keys that seem to be sounding in a slice of sound, as MIDI numbers. */
function heard(samples, sampleRate) {
  const { peaks, top } = pickPeaks(spectrum(samples, sampleRate));
  if (top < QUIET) return [];
  const loud = new Set(peaks.filter((p) => p.a >= top * LOUD).map((p) => Math.round(69 + 12 * Math.log2(p.f / 440))));
  return [...loud].filter((midi) => !OVERTONES.some((interval) => loud.has(midi - interval)));
}

/** Fill `host` with the microphone check. Returns { close() }, which lets go of the microphone. */
export function mountDiagnostics(host) {
  const status = element('p', { className: 'diag-status' });
  status.setAttribute('role', 'status');
  const hint = element('p', { className: 'diag-hint', hidden: true });
  const retry = element('button', { type: 'button', className: 'diag-retry', textContent: 'Try again', hidden: true });
  const facts = {};
  const rows = [['rate', 'Sample rate'], ['level', 'Input level'], ['notes', 'Notes heard'], ['settings', 'Microphone settings']]
    .flatMap(([name, label]) => {
      facts[name] = element('dd');
      facts[name].dataset.fact = name;
      return [element('dt', { textContent: label }), facts[name]];
    });
  const record = element('button', { type: 'button', className: 'diag-record', textContent: `Record ${CLIP_SECONDS} seconds`, disabled: true });
  const clip = element('p', { className: 'diag-clip' });
  host.replaceChildren(element('section', { className: 'diagnostics' }, [
    element('h2', { textContent: 'Microphone check' }), status, hint, retry,
    element('dl', { className: 'diag-facts' }, rows), record, clip,
  ]));

  let mic = null, closed = false, clipUrl = null;
  let recent = null, recentAt = 0, lastShown = 0, squares = 0, counted = 0;
  let taking = null;                   // { chunks, have, need } while recording

  const fail = (message, advice) => {
    status.textContent = message;
    hint.textContent = advice;
    hint.hidden = false;
    retry.hidden = false;
    record.disabled = true;
    for (const name of ['level', 'notes']) facts[name].textContent = '';
  };

  function onBlock(block) {
    for (let i = 0; i < block.length; i++) {
      squares += block[i] * block[i];
      recent[(recentAt + i) % recent.length] = block[i];
    }
    recentAt = (recentAt + block.length) % recent.length;
    counted += block.length;
    if (taking) {
      taking.chunks.push(block);
      taking.have += block.length;
      if (taking.have >= taking.need) finishClip(); else clip.textContent = `Recording: ${Math.ceil((taking.need - taking.have) / mic.sampleRate)} s left`;
    }
    const now = performance.now();
    if (now - lastShown < 250) return;
    lastShown = now;
    const rms = Math.sqrt(squares / counted);
    facts.level.textContent = `\u2212${Math.round(-20 * Math.log10(Math.max(rms, 1e-5)))} dB`;
    squares = 0; counted = 0;
    const slice = new Float32Array(recent.length);
    for (let i = 0; i < slice.length; i++) slice[i] = recent[(recentAt + i) % recent.length];
    facts.notes.textContent = noteNames(heard(slice, mic.sampleRate));
  }

  function finishClip() {
    const samples = new Float32Array(taking.need);
    let at = 0;
    for (const chunk of taking.chunks) {
      samples.set(chunk.subarray(0, Math.min(chunk.length, samples.length - at)), at);
      at += chunk.length;
      if (at >= samples.length) break;
    }
    taking = null;
    const file = new File([encodeWav(samples, mic.sampleRate)], 'mic-test.wav', { type: 'audio/wav' });
    if (clipUrl) URL.revokeObjectURL(clipUrl);
    clipUrl = URL.createObjectURL(file);
    const save = element('a', { href: clipUrl, download: 'mic-test.wav', textContent: 'Save mic-test.wav' });
    clip.replaceChildren(save);
    if (navigator.canShare?.({ files: [file] })) {
      const share = element('button', { type: 'button', className: 'diag-share', textContent: 'Share it' });
      share.addEventListener('click', () => { navigator.share({ files: [file], title: 'mic-test.wav' }).catch(() => {}); });
      clip.append(' ', share);
    }
    record.disabled = false;
  }

  async function start() {
    retry.hidden = true;
    hint.hidden = true;
    status.textContent = 'Opening the microphone';
    let opened;
    try {
      opened = await openMic();
    } catch (error) {
      if (closed) return;
      if (error.message === 'mic-denied') fail('Microphone access is off', 'Allow the microphone for this page in the phone\u2019s settings, then try again.');
      else fail('The microphone could not be opened', 'Close other apps that are using the microphone, then try again.');
      return;
    }
    if (closed) { opened.close(); return; }
    mic = opened;
    recent = new Float32Array(Math.round(SLICE_S * mic.sampleRate));
    recentAt = 0; squares = 0; counted = 0;
    status.textContent = 'Listening';
    facts.rate.textContent = `${mic.sampleRate} Hz`;
    facts.settings.textContent = SETTINGS_SHOWN.filter((key) => key in mic.settings).map((key) => `${key}: ${mic.settings[key]}`).join(', ');
    record.disabled = false;
    mic.onBlock(onBlock);
    mic.onEnded(() => {
      const stopped = mic;
      mic = null; taking = null;
      stopped.close();
      fail('The microphone stopped', 'Something else took the microphone. Try again when it is free.');
    });
  }

  retry.addEventListener('click', start);
  record.addEventListener('click', () => {
    if (!mic || taking) return;
    taking = { chunks: [], have: 0, need: CLIP_SECONDS * mic.sampleRate };
    record.disabled = true;
    clip.textContent = `Recording: ${CLIP_SECONDS} s left`;
  });
  start();

  return {
    close() {
      closed = true;
      taking = null;
      mic?.close();
      mic = null;
      if (clipUrl) URL.revokeObjectURL(clipUrl);
    },
  };
}
