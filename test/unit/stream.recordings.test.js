import test from 'node:test';
import assert from 'node:assert/strict';
import { performances } from '../helpers/piano-script.js';
import { REC1, REC3_HELD, REC3_FAST, REC3_FAST_FROM } from '../helpers/recordings.js';
import { StepListener } from '../../js/listen/stream.js';

const BLOCK = 1024;

/** Play a recording to a listener, moving to the next chord on each 'right' the way a session would. */
function replay(wav, chords, { from = 0, until = Infinity } = {}) {
  const { samples, sampleRate } = wav;
  const listener = new StepListener({ sampleRate });
  listener.calibrate(1.0);
  let index = 0;
  const next = () => (index < chords.length ? { notes: chords[index], sounding: [] } : null);
  const verdicts = [];
  const first = Math.round(from * sampleRate);
  // The first second of the file is the quiet lead-in used for calibration.
  for (let pos = 0; pos + BLOCK <= sampleRate; pos += BLOCK) listener.push(samples.subarray(pos, pos + BLOCK));
  listener.expect(next());
  for (let pos = Math.max(first, sampleRate - (sampleRate % BLOCK)); pos + BLOCK <= Math.min(samples.length, until * sampleRate); pos += BLOCK) {
    for (const event of listener.push(samples.subarray(pos, pos + BLOCK))) {
      if (event.type !== 'verdict') continue;
      verdicts.push(event.verdict);
      if (event.verdict === 'right') { index++; listener.expect(next()); }
    }
  }
  return { verdicts, reached: index };
}

for (const {label, audio} of performances('rec1.wav')) test(label + ' · five chords, five verdicts, all right', () => {
  const { verdicts, reached } = replay(audio(), REC1.map(([, chord]) => chord));

  assert.deepEqual(verdicts, ['right', 'right', 'right', 'right', 'right']);
  assert.equal(reached, 5);
});

for (const {label, audio} of performances('rec3.wav')) {
  test(label + ' · eight held chords then twelve quick ones are all right, in order', () => {
    const chords = [...REC3_HELD.map(([, chord]) => chord), ...REC3_FAST];

    const { verdicts, reached } = replay(audio(), chords);

    assert.equal(reached, 20, `reached chord ${reached}; verdicts: ${verdicts.join(',')}`);
    assert.equal(verdicts.filter((v) => v === 'right').length, 20);
    assert.equal(verdicts.filter((v) => v === 'wrong').length, 0, `verdicts: ${verdicts.join(',')}`);
  });

  test(label + ' · a chord detected as two strikes moves the session on one step, not two', () => {
    // Chord 7 is struck at 55.05 s and chord 8 not until 59.80 s.
    const { reached } = replay(audio(), REC3_HELD.map(([, chord]) => chord), { until: 58 });

    assert.equal(reached, 7);
  });

  test(label + ' · expecting F major when C major is played is wrong', () => {
    const { verdicts } = replay(audio(), [[53, 57, 60]], { from: REC3_FAST_FROM });

    assert.equal(verdicts[0], 'wrong');
  });
}
