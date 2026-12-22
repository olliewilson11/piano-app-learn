// Reproducible microphone regression set. Run from the repository root with
// Node and ffmpeg. These are sample mixtures, not recordings from a phone.
import { execFileSync } from 'node:child_process';
import { StepListener } from '../js/listen/stream.js';

const rate = 44100;
const keys = {
  36: 'C2', 45: 'A2', 48: 'C3', 51: 'Ds3', 54: 'Fs3', 57: 'A3',
  60: 'C4', 63: 'Ds4', 66: 'Fs4', 69: 'A4', 72: 'C5', 75: 'Ds5', 78: 'Fs5',
};
const waves = new Map();
function mixNote(out, midi, when, gain) {
  const key = Object.keys(keys).map(Number).sort((a, b) => Math.abs(a - midi) - Math.abs(b - midi))[0];
  if (!waves.has(key)) {
    const bytes = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', 'samples/' + keys[key] + '.mp3',
      '-t', '2', '-f', 'f32le', '-ar', String(rate), '-ac', '1', 'pipe:1']);
    waves.set(key, new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4));
  }
  const start = Math.round(when * rate);
  const samples = waves.get(key), speed = 2 ** ((midi - key) / 12);
  for (let i = start; i < out.length; i++) {
    const x = (i - start) * speed, k = Math.floor(x);
    if (k + 1 >= samples.length) break;
    out[i] += (samples[k] + (samples[k + 1] - samples[k]) * (x - k)) * gain;
  }
}

// A fixed high-pass filter and early reflections exercise bass loss and
// interference. They do not model a specific phone, piano or room.
function room(samples) {
  let low = 0;
  const decay = Math.exp(-2 * Math.PI * 135 / rate);
  return samples.map((x, i) => {
    const y = x + 0.28 * (samples[i - 733] || 0) - 0.16 * (samples[i - 1381] || 0);
    low += (1 - decay) * (y - low);
    return y - low;
  });
}

// Bass and a right-hand triad, in root position and inversions.
const voicings = [
  [48, 60, 64, 67], [48, 64, 67, 72], [36, 55, 60, 64],
  [43, 55, 59, 62], [43, 59, 62, 67], [55, 62, 67, 71],
  [41, 53, 57, 60], [41, 57, 60, 65], [53, 60, 65, 69],
];
const totals = {};
function trial(chord, delay, balance, kind) {
  const [bass, ...treble] = chord;
  const samples = new Float32Array(Math.round(rate * 1.1));
  if (kind === 'wrong middle') treble[1]++;
  if (kind === 'omit middle') treble.splice(1, 1);
  if (kind !== 'omit left') mixNote(samples, bass + Number(kind === 'wrong bass'),
    0.25 + Math.max(0, -delay) / 1000, Math.min(1, 10 ** (balance / 20)));
  if (kind !== 'omit right') for (const note of treble)
    mixNote(samples, note, 0.25 + Math.max(0, delay) / 1000, Math.min(1, 10 ** (-balance / 20)));

  const hands = [[bass], chord.slice(1)];
  const played = [...(kind === 'omit left' ? [] : [bass + Number(kind === 'wrong bass')]),
    ...(kind === 'omit right' ? [] : treble)];
  evaluate(samples, { notes: chord, hands }, played, kind, delay, balance);
}

function evaluate(samples, { notes: chord, hands }, played, kind, delay = 0, balance = 0) {
  const listener = new StepListener({ sampleRate: rate });
  listener.expect({ notes: chord, hands });
  const input = room(samples);
  const verdicts = [];
  let overlap = false;
  for (let i = 0; i < input.length; i += 1024) {
    for (const e of listener.push(input.subarray(i, i + 1024))) {
      if (e.type === 'overlap') overlap = true;
      if (e.type !== 'verdict') continue;
      verdicts.push(e);
      if (e.verdict === 'right') listener.expect(null);
    }
  }
  const group = kind === 'complete' ? Math.abs(delay) + ' ms' : kind;
  const row = totals[group] ??= { trials: 0, advanced: 0, withoutPenalty: 0, fullyVerified: 0, premature: 0, falseCredit: 0, overlap: 0 };
  row.trials++;
  if (overlap) row.overlap++;
  const right = verdicts.find((e) => e.verdict === 'right');
  if (right) {
    row.advanced++;
    if (chord.some(n => !played.includes(n) && !right.unchecked.includes(n))) row.falseCredit++;
    if (right.t < 0.25 + Math.abs(delay) / 1000 && kind === 'complete') row.premature++;
    if (verdicts.length === 1) {
      row.withoutPenalty++;
      if (!right.unchecked.length) row.fullyVerified++;
    }
  }
  if (process.argv.includes('--details')) console.log(JSON.stringify({ chord, played, delay, balance, kind, verdicts, overlap }));
}
for (const chord of voicings) {
  for (const delay of [0, 85, -85, 155, -155, 220, -220, 290, -290]) {
    for (const balance of [-12, 0, 12]) trial(chord, delay, balance, 'complete');
  }
  for (const kind of ['omit left', 'omit right', 'omit middle', 'wrong bass', 'wrong middle']) {
    for (const delay of [0, 160, -160, 260, -260]) trial(chord, delay, 0, kind);
  }
}
// Single keys, neighbouring-key substitutions and one-hand major chords
// check that improvements to the two-hand cases carry over to simpler steps.
for (const root of [36, 41, 43, 48, 53, 55, 60, 65, 67, 72]) {
  const triad = [root, root + 4, root + 7];
  for (const [kind, notes, played] of [
    ['single', [root], [root]], ['neighbour', [root], [root + 1]],
    ['triad', triad, triad], ['minor instead', triad, [root, root + 3, root + 7]],
  ]) {
    const samples = new Float32Array(rate);
    for (const pitch of played) mixNote(samples, pitch, 0.25, 1);
    evaluate(samples, { notes }, played, kind);
  }
}
console.table(totals);
