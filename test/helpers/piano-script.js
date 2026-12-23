// Reproducible performances of the annotated sequences, mixed from the
// Salamander Grand Piano samples. Optional local recordings run separately.
import { mixNote, rate } from '../../tools/chord-fixtures.mjs';
import { REC1, REC3_HELD, REC3_FAST, REC3_FAST_FROM } from './recordings.js';
import { localRecording, readWav } from './wav.js';

function render(held, compact = false) {
  const long = held === REC3_HELD;
  const fastStart = compact ? 14 : REC3_FAST_FROM;
  const samples = new Float32Array((long ? fastStart + 10 : 20) * rate);
  function play(start, notes, seconds, spread) {
    const segment = new Float32Array(Math.round(seconds * rate));
    notes.forEach((n,i) => mixNote(segment, n, i ? spread + i * .003 : 0, .62));
    const offset = Math.round(start * rate);
    for (let i = 0; i < segment.length; i++)
      samples[offset + i] += segment[i] * Math.min(1, (segment.length - i) / (rate * .09));
  }
  held.forEach(([t, notes], i) => {
    // The seventh chord in the longer script has two distinct attacks.
    play(compact ? 2 + i * 1.5 : t, notes, compact ? 1.15 : 1.75, i === 6 ? .065 : .004);
  });
  if (long) REC3_FAST.forEach((notes,i) => play(fastStart + .25 + i * .7, notes, .54, .002));
  return { samples, sampleRate:rate };
}

export function performances(name, compact = false) {
  const held = name === 'rec1.wav' ? REC1 : REC3_HELD;
  let rendered;
  const cases = [{label:'Sample mix · ' + held.length + ' held chords', audio:() => rendered ??= render(held, compact)}];
  const file = localRecording(name);
  if (file) cases.push({label:'Acoustic recording · ' + name, file, audio:() => readWav(file)});
  return cases;
}
