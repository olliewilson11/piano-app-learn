import { StepListener } from '../js/listen/stream.js';
import { openMic } from '../js/listen/mic.js';
import { noteName, noteNames } from '../js/ui/note-names.js';
import { assets } from './assets.js';
import { chords, examples } from './examples.js';
import { FRAME_MS } from './model.js';

const $ = selector => document.querySelector(selector);
const names = notes => noteNames(notes) || '—';
const status = text => { $('#status').textContent = text; };
const micStatus = text => { $('#mic-status').textContent = text; };
const progress = $('progress');
const total = assets.reduce((sum, file) => sum + file.bytes, 0);
let worker, timer, mic, session = 0, selected = 0, sent, started, measurements;
let recent, first, lastNotes, lastClassic, classic, reference, acknowledged;
let results = '';
const liveReports = new Map();

function saveReading() {
  if (!lastNotes && !lastClassic) return;
  const lines = ['Live · ' + chords[selected].name, 'Model · ' + (lastNotes || '—'), 'Usual · ' + (lastClassic || '—')];
  if (!$('#live-speed').hidden) lines.push($('#live-speed').textContent);
  liveReports.set(selected, lines.join('\n'));
}

function select(i) {
  saveReading();
  selected = i;
  const { notes } = chords[i];
  $('#bass').replaceChildren(hand('Left'), noteName(notes[0]));
  $('#treble').replaceChildren(hand('Right'), noteNames(notes.slice(1)));
  [...$('#chords').children].forEach((btn, n) => btn.setAttribute('aria-pressed', String(i === n)));
  $('#model').textContent = $('#standard').textContent = '—';
  $('#live-speed').textContent = '';
  $('#live-speed').hidden = true;
  $('#copied').textContent = 'Includes timings and the latest detected notes per chord. No audio.';
  $('textarea').hidden = true;
  lastNotes = lastClassic = '';
  if (mic) startTrial();
}

function hand(label) {
  const small = document.createElement('small');
  small.textContent = label;
  return small;
}

chords.forEach(({ name }, i) => {
  const button = document.createElement('button');
  button.textContent = name;
  button.onclick = () => select(i);
  $('#chords').append(button);
});
select(0);

function stopMic(message = 'Microphone off.') {
  session++;
  const source = mic;
  mic = classic = null;
  if (source) {
    worker?.postMessage({ type: 'stop' });
    source.close().catch(() => {});
  }
  $('#mic').classList.remove('listening');
  $('#mic').textContent = 'Start microphone';
  $('#mic').disabled = false;
  micStatus(message);
}

function end(message) {
  clearTimeout(timer);
  stopMic();
  worker?.terminate();
  worker = null;
  $('#experiment').hidden = $('#cancel').hidden = progress.hidden = true;
  $('#setup').hidden = $('#load').hidden = false;
  progress.value = 0;
  $('#load').textContent = 'Test again';
  status(message);
  results = '';
  $('#examples').replaceChildren();
  $('textarea').value = '';
  select(0);
  liveReports.clear();
}

function failure() {
  end('The test couldn’t run. Check your connection, update Safari or free some memory and retry. Normal practice is unchanged.');
}

$('#load').onclick = () => {
  if (!window.isSecureContext || !window.Worker || !window.WebAssembly || !window.BigInt64Array) {
    status('Open this test over HTTPS in an up-to-date browser with WebAssembly support.');
    return;
  }
  $('#load').hidden = true;
  progress.hidden = $('#cancel').hidden = false;
  status('Loading the on-device listener…');
  timer = setTimeout(failure, 180000);
  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data, target }) => {
      if (target === worker) receive(data);
    };
    worker.onerror = worker.onmessageerror = event => {
      if (event.target === worker) failure();
    };
    worker.postMessage({ type: 'load' });
  } catch { failure(); }
};
$('#cancel').onclick = () => end('Cancelled. The microphone stayed off.');
$('#finish').onclick = () => end('Test ended. The microphone is off and the model has been unloaded.');
window.addEventListener('pagehide', () => { if (worker) end('Test ended.'); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (mic || $('#mic').disabled)) stopMic('Microphone stopped while the page was hidden.');
});

async function receive(data) {
  if (data.type === 'progress') {
    const i = assets.findIndex(a => a.name === data.name);
    const bytes = assets.slice(0, i).reduce((n, a) => n + a.bytes, data.bytes);
    progress.value = 100 * bytes / total;
    status('Loading ' + Math.round(bytes / 1e6) + ' of ' + Math.ceil(total / 1e6) + ' MB…');
  } else if (data.type === 'initialising') {
    progress.removeAttribute('value');
    status('Starting the piano model…');
  } else if (data.type === 'ready') {
    status('Warming up, then checking C, F and G major…');
    const active = worker;
    try {
      const clips = await examples();
      if (active !== worker) return;
      reference = clips.map(({ samples, sampleRate, notes }) => {
        const current = usualListener(sampleRate, notes);
        let heard = [];
        for (let i = 0; i < samples.length; i += 1024) {
          for (const event of current.push(samples.subarray(i, i + 1024))) {
            if (event.heard) heard = event.heard;
          }
        }
        return heard;
      });
      active.postMessage({ type: 'benchmark', examples: clips }, clips.map(c => c.samples.buffer));
    } catch { if (active === worker) failure(); }
  } else if (data.type === 'example') {
    status('Checked ' + data.count + ' of 3 chords…');
  } else if (data.type === 'results') {
    clearTimeout(timer);
    showResults(data);
  } else if (data.type === 'listening' && mic && data.id === session) {
    showLive(data);
  } else if (data.type === 'failure') {
    console.warn('Listening lab', data.message);
    failure();
  }
}

function showResults({ timings, rows }) {
  timings.sort((a, b) => a - b);
  const mean = timings.reduce((sum, t) => sum + t, 0) / timings.length;
  const p95 = timings[Math.ceil(timings.length * .95) - 1];
  $('#speed').textContent = mean >= FRAME_MS ? 'May lag' : p95 > FRAME_MS ? 'Occasional delays' : 'Keeps up';
  $('#speed').toggleAttribute('data-slow', p95 > FRAME_MS);
  $('#timing').textContent = 'After warm-up, each 32 ms of audio took ' + mean.toFixed(1) + ' ms to process on average. ' +
    '95% of frames took ' + p95.toFixed(1) + ' ms or less.';
  results = ['Piano Practice · Online AMT', $('#speed').textContent, $('#timing').textContent].join('\n');
  const firstHits = [];
  rows.forEach(({ model, first }, i) => {
    const standard = reference[i];
    if (first !== null) firstHits.push(first);
    const p = document.createElement('p');
    const heading = document.createElement('strong');
    heading.textContent = chords[i].name + ' · ' + names(chords[i].notes);
    p.append(heading, 'Model · ' + names(model), document.createElement('br'), 'Usual · ' + names(standard));
    $('#examples').append(p);
    results += '\n' + heading.textContent + '\nModel · ' + names(model) + '\nUsual · ' + names(standard);
  });
  $('#latency').textContent = firstHits.length ?
    'First model detections after ' + firstHits.join(' / ') + ' ms of sample audio. Microphone buffering and computation add time.' :
    'The model did not report an attack.';
  results += '\n' + $('#latency').textContent;
  $('#setup').hidden = true;
  $('#experiment').hidden = false;
  micStatus('Audio stays on this device. Stop anytime.');
}

function usualListener(rate, notes) {
  const current = new StepListener({ sampleRate: rate });
  current.expect({ notes, hands: [[notes[0]], notes.slice(1)] });
  return current;
}

function startTrial() {
  session++;
  recent = new Set();
  first = -Infinity;
  sent = acknowledged = 0;
  started = false;
  measurements = [];
  classic = usualListener(mic.sampleRate, chords[selected].notes);
  classic.calibrate(1);
  worker.postMessage({ type: 'start', id: session, sampleRate: mic.sampleRate });
  micStatus('Stay quiet for one second while we measure the room.');
}

$('#mic').onclick = async () => {
  if (mic) { stopMic(); return; }
  select(selected);
  const request = ++session;
  $('#mic').disabled = true;
  micStatus('Waiting for microphone access…');
  try {
    const source = await openMic();
    if (session !== request || document.hidden) { await source.close(); return; }
    mic = source;
    $('#mic').disabled = false;
    $('#mic').textContent = 'Stop microphone';
    $('#mic').classList.add('listening');
    startTrial();
    $('#piano').scrollIntoView({ block: 'start' });
    source.onEnded(() => { if (mic === source) stopMic('Microphone interrupted. Start it again when ready.'); });
    source.onBlock(block => {
      if (mic !== source) return;
      // Bound work in flight. Never quietly build up seconds of stale notes.
      if ((sent - acknowledged) * 1024 > mic.sampleRate * 0.55) {
        stopMic('The model fell behind live audio. The microphone has stopped.');
        return;
      }
      // As in regular practice, feed the existing listener directly.
      // The slower neural model gets the same block on its own thread.
      for (const event of classic.push(block)) {
        if (event.heard) {
          lastClassic = names(event.heard);
          $('#standard').textContent = lastClassic;
        }
      }
      worker.postMessage({ type: 'block', id: session, block, seq: ++sent }, [block.buffer]);
    });
  } catch (error) {
    if (session === request) stopMic(error.message === 'mic-denied' ?
      'Allow microphone access in your browser settings, then try again.' : 'Microphone unavailable. The device test is still valid.');
  }
};

function showLive(data) {
  acknowledged = data.seq;
  if (data.seq * 1024 < mic.sampleRate) return;
  if (!started) {
    started = true;
    micStatus('Listening. Play ' + chords[selected].name + ' with both hands.');
  }
  for (const { at, notes } of data.attacks) {
    if (at - first > 330) { recent.clear(); first = at; }
    for (const note of notes) recent.add(note);
    lastNotes = names([...recent]);
    $('#model').textContent = lastNotes;
  }
  measurements.push(...data.timings);
  if (measurements.length >= 30) {
    const ms = measurements.reduce((a, b) => a + b) / measurements.length;
    $('#live-speed').hidden = false;
    $('#live-speed').textContent = 'Live model · ' + ms.toFixed(1) + ' ms per 32 ms frame';
    measurements = [];
  }
}

$('#copy').onclick = async () => {
  saveReading();
  const lines = [results, ...liveReports.values()];
  if ($('#mic-status').textContent.includes('fell behind')) lines.push($('#mic-status').textContent);
  const text = lines.join('\n');
  try {
    await navigator.clipboard.writeText(text);
    $('#copied').textContent = 'Copied numbers and note names only.';
  } catch {
    const field = $('textarea');
    field.hidden = false;
    field.value = text;
    field.select();
    $('#copied').textContent = 'Select and copy the results below.';
  }
};
