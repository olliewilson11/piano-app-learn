import { ChordListener } from './review.js';
import { micTime, modelBlocks } from '../js/listen/combined.js';
import { measureA4 } from '../js/listen/tuning.js';
import { profileInput } from '../js/listen/profile.js';
import { coachSettings, saveSetting } from '../js/ui/coach.js';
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
let worker, timer, mic, session = 0, selected = 0, blocks, started, measurements;
let recent, first, lastNotes, lastClassic, lastStrike, settled, classic, reference, drainUntil;
let results = '', trial = 'full', liveTuning = 440, captureRate, liveInput;
let recoveryTimer = null, slowdowns = [], measurement = null, measuredHz = null;
const liveReports = new Map();

function readTuning() {
  const settings = coachSettings();
  liveInput = profileInput(settings);
  const hz = settings.tuning;
  liveTuning = Number.isInteger(hz) && hz >= 430 && hz <= 446 ? hz : 440;
  $('#tuning').textContent = 'Piano tuning · A4 at ' + liveTuning + ' Hz' +
    (liveInput.active ? ' · Piano profile on' : '');
}
function clearMeasurement() {
  measurement?.cancel();
  measurement = measuredHz = null;
  $('#measure').disabled = !mic;
  $('#measurement').textContent = '';
  $('#apply').hidden = true;
}

$('#measure').onclick = async () => {
  if (!mic || measurement) return;
  clearMeasurement();
  cancelRecovery();
  // Do not send the tuning note to either chord detector. An older
  // verdict still travelling from the worker must be discarded too.
  session++;
  blocks = null;
  worker.postMessage({ type: 'stop' });
  if ($('#combined').textContent === 'Checking…') showCheck('Check interrupted');
  $('#measure').disabled = true;
  micStatus('Checking tuning. Chord listening is paused.');
  $('#measurement').textContent = 'Play A4 now and hold for two seconds…';
  const current = measurement = measureA4(mic);
  const hz = await current.result;
  if (current !== measurement) return;
  measurement = null;
  measuredHz = hz;
  $('#measure').disabled = false;
  $('#measurement').textContent = !hz ? 'No stable A4. Play just that key and try again.' :
    hz === liveTuning ? 'A4 matches your setting of ' + hz + ' Hz.' :
    'Measured A4 at ' + hz + ' Hz. Your current setting is ' + liveTuning + ' Hz.';
  if (hz && hz !== liveTuning) {
    $('#apply').textContent = 'Use ' + hz + ' Hz for this test and practice';
    $('#apply').hidden = false;
  }
  startTrial();
};

$('#apply').onclick = () => {
  if (!mic || !measuredHz) return;
  saveSetting('tuning', measuredHz);
  select(selected, trial);
  $('#measurement').textContent = 'Using ' + liveTuning + ' Hz. You can change this in Coach.';
};

function describe(result) {
  if (!result) return 'No clear chord';
  if (result.complete) return 'All four notes verified';
  if (result.unexpected.length) return 'Extra pitch · ' + names(result.unexpected);
  return 'Unclear · ' + names(result.unresolved);
}

function showCheck(text, complete = false) {
  $('#combined').textContent = text;
  $('#combined').toggleAttribute('data-complete', complete);
}

function saveReading() {
  if (!lastNotes && !lastClassic) return;
  const instruction = $('#trial option[value="' + trial + '"]').textContent;
  const lines = ['Live · ' + chords[selected].name + ' · ' + instruction,
    'Combined · ' + $('#combined').textContent,
    'Model · ' + (lastNotes || '—'), 'Usual · ' + (lastClassic || '—')];
  lines.push('A4 reference · ' + liveTuning + ' Hz · Sample rate · ' + captureRate + ' Hz');
  if (liveInput.active) lines.push('Piano profile · ' + liveInput.gainDb + ' dB · Strike sensitivity ' + liveInput.sensitivity.toFixed(2));
  if (!$('#live-speed').hidden) lines.push($('#live-speed').textContent);
  liveReports.set(selected + '-' + trial, lines.join('\n'));
}

function select(i, mode = 'full') {
  saveReading();
  clearMeasurement();
  readTuning();
  selected = i;
  trial = mode;
  $('#trial').value = mode;
  const { notes } = chords[i];
  // Only change the instructions. Both listeners always get the same
  // audio and the practice listener expects all four notes on every trial.
  $('#trial option[value=top]').textContent = 'Without ' + noteName(notes[3]) + ' (top)';
  $('#trial option[value=bottom]').textContent = 'Without ' + noteName(notes[1]) + ' (low right)';
  $('#trial option[value=middle]').textContent = 'Without ' + noteName(notes[2]) + ' (middle)';
  $('#trial option[value=bass]').textContent = 'Without ' + noteName(notes[0]) + ' (bass)';
  $('#bass').replaceChildren(hand('Left'), mode === 'bass' ? 'Rest' : noteName(notes[0]));
  const right = notes.slice(1).filter((_, i) => mode !== ['bottom', 'middle', 'top'][i]);
  $('#treble').replaceChildren(hand('Right'), noteNames(right));
  [...$('#chords').children].forEach((btn, n) => btn.setAttribute('aria-pressed', String(i === n)));
  $('#model').textContent = $('#standard').textContent = '—';
  showCheck('—');
  $('#live-speed').textContent = '';
  $('#live-speed').hidden = true;
  $('#copied').textContent = 'Includes timings and the latest reading for each test you tried. No audio.';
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
$('#trial').onchange = () => select(selected, $('#trial').value);
select(0);

function stopMic(message = 'Microphone off.') {
  cancelRecovery();
  slowdowns = [];
  session++;
  const source = mic;
  mic = classic = blocks = null;
  clearMeasurement();
  if (source) {
    worker?.postMessage({ type: 'stop' });
    source.close().catch(() => {});
  }
  if ($('#combined').textContent === 'Checking…') showCheck('Check interrupted');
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
        const current = chordListener(sampleRate, notes);
        let heard = [];
        for (let i = 0; i < samples.length; i += 1024) {
          for (const event of current.push(samples.subarray(i, i + 1024))) {
            if (event.heard) heard = event.heard;
          }
        }
        return { heard, current };
      });
      active.postMessage({ type: 'benchmark', examples: clips }, clips.map(c => c.samples.buffer));
    } catch { if (active === worker) failure(); }
  } else if (data.type === 'example') {
    status('Checked ' + data.count + ' of 3 chords…');
  } else if (data.type === 'results') {
    clearTimeout(timer);
    showResults(data);
  } else if (data.type === 'listening' && mic && data.id === session) {
    if (recoveryTimer === null) showLive(micTime(data, classic.modelRate / mic.sampleRate));
    // Discard the entire backlog. Only restart when the worker has
    // acknowledged the final block of the interrupted trial.
    else if (data.seq === drainUntil) startTrial();
  } else if (data.type === 'failure') {
    console.warn('Listening lab', data.message);
    failure();
  }
}

function showResults({ timings, rows, optimized, projected }) {
  timings.sort((a, b) => a - b);
  const mean = timings.reduce((sum, t) => sum + t, 0) / timings.length;
  const p95 = timings[Math.ceil(timings.length * .95) - 1];
  $('#speed').textContent = mean >= FRAME_MS ? 'May lag' : p95 > FRAME_MS ? 'Occasional delays' : 'Keeps up';
  $('#speed').toggleAttribute('data-slow', p95 > FRAME_MS);
  $('#timing').textContent = 'After warm-up, each 32 ms of audio took ' + mean.toFixed(1) + ' ms to process on average. ' +
    '95% of frames took ' + p95.toFixed(1) + ' ms or less.';
  results = ['Piano Practice · Online AMT', $('#speed').textContent, $('#timing').textContent].join('\n');
  results += '\nSpectrum · ' + (optimized ? 'FFT' : 'Original model');
  results += '\nProjection · ' + (projected ? 'Skip zeros' : 'Original model');
  const firstHits = [];
  rows.forEach(({ model, first, frames, through }, i) => {
    const { heard: standard, current } = reference[i];
    const combined = describe(current.update(frames, through).at(-1));
    if (first !== null) firstHits.push(first);
    const p = document.createElement('p');
    const heading = document.createElement('strong');
    heading.textContent = chords[i].name + ' · ' + names(chords[i].notes);
    const lines = ['Combined · ' + combined, 'Model · ' + names(model), 'Usual · ' + names(standard)];
    p.append(heading, lines[0], document.createElement('br'), lines[1], document.createElement('br'), lines[2]);
    $('#examples').append(p);
    results += '\n' + heading.textContent + '\n' + lines.join('\n');
  });
  $('#latency').textContent = firstHits.length ?
    'First model detections after ' + firstHits.join(' / ') + ' ms of sample audio. Microphone buffering and computation add time.' :
    'The model did not report an attack.';
  results += '\n' + $('#latency').textContent;
  $('#setup').hidden = true;
  readTuning();
  $('#experiment').hidden = false;
  micStatus('Audio stays on this device. Stop anytime.');
}

function chordListener(rate, notes, tuning = 440) {
  return new ChordListener(rate, notes, [[notes[0]], notes.slice(1)], 1200 * Math.log2(tuning / 440));
}

function cancelRecovery() {
  clearTimeout(recoveryTimer);
  recoveryTimer = null;
}

function catchUp() {
  const now = performance.now();
  slowdowns = slowdowns.filter(at => now - at < 15000);
  slowdowns.push(now);
  const giveUp = () => stopMic('The model fell behind live audio. The microphone has stopped.');
  if ($('#combined').textContent === 'Checking…') {
    showCheck('Check interrupted');
    lastNotes = lastClassic = '';
    $('#model').textContent = $('#standard').textContent = '—';
  }
  if (slowdowns.length >= 3) return giveUp();
  drainUntil = blocks.discard();
  micStatus('Catching up. Pause until the microphone is ready, then try again.');
  recoveryTimer = setTimeout(giveUp, 3000);
}

function startTrial() {
  cancelRecovery();
  session++;
  settled = lastStrike = -Infinity;
  recent = new Set();
  first = -Infinity;
  blocks = modelBlocks(worker, session, mic.sampleRate, true);
  started = false;
  measurements = [];
  classic = chordListener(mic.sampleRate, chords[selected].notes, liveTuning);
  classic.sensitivity = liveInput.sensitivity;
  classic.calibrate(1);
  worker.postMessage({ type: 'start', id: session, sampleRate: classic.modelRate });
  micStatus('Stay quiet for one second while we measure the room.');
}

$('#mic').onclick = async () => {
  if (mic) { stopMic(); return; }
  select(selected, trial);
  const request = ++session;
  $('#mic').disabled = true;
  micStatus('Waiting for microphone access…');
  try {
    const source = await openMic();
    if (session !== request || document.hidden) { await source.close(); return; }
    mic = source;
    $('#measure').disabled = false;
    readTuning();
    captureRate = mic.sampleRate;
    $('#mic').disabled = false;
    $('#mic').textContent = 'Stop microphone';
    $('#mic').classList.add('listening');
    startTrial();
    $('#piano').scrollIntoView({ block: 'start' });
    source.onEnded(() => { if (mic === source) stopMic('Microphone interrupted. Start it again when ready.'); });
    source.onBlock(block => {
      if (mic !== source || measurement || recoveryTimer !== null) return;
      // Bound work in flight. Never quietly build up seconds of stale notes.
      if (blocks.full) return catchUp();
      block = liveInput.prepare(block);
      // As in regular practice, feed the existing listener directly.
      // The slower neural model gets the same block on its own thread.
      for (const event of classic.push(block)) {
        if (event.heard) {
          // This lab asks for one isolated attempt per second. The
          // acoustic trigger can fire again on the same decaying chord.
          const at = event.strike * 1000;
          if (at < lastStrike + 1000) continue;
          lastStrike = at;
          lastClassic = names(event.heard);
          showCheck('Checking…');
          $('#standard').textContent = lastClassic;
        }
      }
      blocks.push(block);
    }, () => !!measurement || !!classic?.calibration);
  } catch (error) {
    if (session === request) stopMic(error.message === 'mic-denied' ?
      'Allow microphone access in your browser settings, then try again.' : 'Microphone unavailable. The device test is still valid.');
  }
};

function showLive(data) {
  blocks.acknowledge(data.seq);
  if (data.seq * 1024 < mic.sampleRate) return;
  if (!started) {
    started = true;
    micStatus('Listening. Play the keys shown, then pause for a second.');
  }
  for (const { at, notes } of data.frames) {
    if (!notes.length) continue;
    // Between isolated attempts a fading partial can trigger a lone
    // model re-attack. Keep the paired result through the requested pause.
    if (at < settled + 1000 || (at > lastStrike + 500 && at < lastStrike + 1000)) continue;
    if (at - first >= 350) {
      recent.clear();
      first = at;
      if (at > lastStrike + 500) {
        lastClassic = '';
        $('#standard').textContent = '—';
        showCheck('Checking…');
      }
    }
    for (const note of notes) recent.add(note);
    lastNotes = names([...recent]);
    $('#model').textContent = lastNotes;
  }
  for (const result of classic.update(data.frames, data.through)) {
    // Keep the first verdict, even if it was unclear. A model recovery
    // on the tail must not replace it or clear its matching note names.
    if (result.at < settled + 1000 || result.at < lastStrike || first > result.at + 500) continue;
    settled = lastStrike = result.at;
    showCheck(describe(result), result.complete);
    if (first < result.at + 70) {
      lastNotes = '';
      $('#model').textContent = '—';
    }
  }
  if (data.through > first + 550 && first > lastStrike + 500 && $('#combined').textContent === 'Checking…') {
    showCheck(describe(null));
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
