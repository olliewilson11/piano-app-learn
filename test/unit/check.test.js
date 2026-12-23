import test from 'node:test';
import assert from 'node:assert/strict';
import { spectrum } from '../../js/listen/spectrum.js';
import { hiddenNotes, checkStep } from '../../js/listen/check.js';

const RATE = 48000;
const SLICE = 6672; // 139 ms
const freq = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** A chord of piano-like notes: each note is a fundamental plus three weaker overtones. */
function chord(midis, { overtones = [0.15, 0.1, 0.05], amp = 0.2, length = SLICE } = {}) {
  const out = new Float32Array(length);
  for (const m of midis) {
    [1, ...overtones].forEach((gain, h) => {
      const f = freq(m) * (h + 1);
      for (let i = 0; i < length; i++) out[i] += amp * gain * Math.sin(2 * Math.PI * f * i / RATE);
    });
  }
  return out;
}
const look = (samples) => ({ now: spectrum(samples, RATE) });
const sorted = (set) => [...set].sort((a, b) => a - b);

test('a note an octave or a twelfth above another expected note is hidden', () => {
  assert.deepEqual(sorted(hiddenNotes([48, 60, 64, 67])), [60, 67]);
});

test('the top note of an octave-doubled chord is hidden', () => {
  assert.deepEqual(sorted(hiddenNotes([60, 64, 67, 72])), [72]);
});

test('notes two octaves, two octaves and a third, and two octaves and a fifth above are hidden', () => {
  assert.deepEqual(sorted(hiddenNotes([48, 72, 76, 79])), [72, 76, 79]);
});

test('the microphone checks bass notes down to C2', () => {
  assert.deepEqual(sorted(hiddenNotes([35, 36, 45])), [35]);
});

test('a note still sounding from an earlier step hides the notes on its overtones', () => {
  assert.deepEqual(sorted(hiddenNotes([57], [45])), [57]);
  assert.deepEqual(sorted(hiddenNotes([62], [45])), []);
});

test('the chord that was expected is right', () => {
  const v = checkStep(look(chord([60, 64, 67])), [60, 64, 67]);

  assert.equal(v.verdict, 'right');
  assert.deepEqual(v.missing, []);
  assert.deepEqual(v.wrong, []);
  assert.deepEqual(v.unchecked, []);
});

test('a chord with the wrong third names the missing note and the note that was heard', () => {
  const v = checkStep(look(chord([60, 64, 67])), [60, 63, 67]);

  assert.equal(v.verdict, 'wrong');
  assert.deepEqual(v.missing, [63]);
  assert.deepEqual(v.wrong, [64]);
});

test('an ambiguous G4 cannot be an extra G4 or earn credit on its own', () => {
  for (const midi of [66.58, 67.42]) {
    const v = checkStep(look(chord([midi], { overtones: [] })), [67]);
    assert.equal(v.verdict, 'wrong');
    assert.deepEqual(v.missing, [67]);
    assert.deepEqual(v.heard, []);
    assert.deepEqual(v.wrong, []);
  }
  for (const midi of [66, 68]) {
    assert.deepEqual(checkStep(look(chord([midi])), [67]).wrong, [midi]);
  }
});

test('a wrong note is reported once, without its own loud overtones', () => {
  const v = checkStep(look(chord([64], { overtones: [0.6, 0.4, 0.2] })), [60]);

  assert.deepEqual(v.wrong, [64]);
});

test('a hidden note is unchecked and never missing', () => {
  const v = checkStep(look(chord([48, 64, 67])), [48, 60, 64, 67]);

  assert.equal(v.verdict, 'right');
  assert.deepEqual(v.unchecked, [60, 67]);
});

test('a played note that sits on an overtone of an expected note is not called wrong', () => {
  const v = checkStep(look(chord([60, 64, 67, 72])), [60, 64, 67]);

  assert.equal(v.verdict, 'right');
});

test('silence gives no verdict', () => {
  assert.equal(checkStep(look(new Float32Array(SLICE)), [60]), null);
});

test('sound no louder than the room noise gives no verdict', () => {
  const hum = chord([60], { amp: 0.001 });
  const now = spectrum(hum, RATE);

  assert.equal(checkStep({ now, noise: now.mag }, [60]), null);
});

test('a chord that was already ringing before the strike gives no verdict', () => {
  const ringing = spectrum(chord([60, 64, 67]), RATE);

  assert.equal(checkStep({ now: ringing, pre: ringing }, [60, 64, 67]), null);
});

test('a note that was already ringing is not called wrong when a new note is struck', () => {
  const pre = spectrum(chord([60]), RATE);
  const now = spectrum(chord([60, 64]), RATE);

  const v = checkStep({ now, pre }, [64]);

  assert.equal(v.verdict, 'right');
  assert.deepEqual(v.wrong, []);
});

test('notes that only ring on are not a new strike of the same notes, even when their overtones swell', () => {
  const pre = spectrum(chord([48, 64, 67]), RATE);
  const now = spectrum(chord([48, 64, 67], { overtones: [0.15, 0.1, 0.11] }), RATE);   // the top overtones swell by 7 dB

  assert.equal(checkStep({ now, pre }, [48, 64, 67]), null);
});

test('a faint new sound while other notes ring on is not judged, so the step is not called wrong', () => {
  const pre = spectrum(chord([48, 64, 67]), RATE);
  const now = spectrum(chord([48, 64, 67], { overtones: [0.15, 0.1, 0.11] }), RATE);

  assert.equal(checkStep({ now, pre }, [62, 65, 69]), null);
});

test('a knock beside notes that only ring on does not make the step right', () => {
  const ringing = spectrum(chord([60, 64, 67]), RATE);
  const now = spectrum(chord([60, 64, 67, 65]), RATE);

  assert.equal(checkStep({ now, pre: ringing, later: ringing }, [60, 64, 67]), null);
});

test('one note of the step struck again while the others ring on is right', () => {
  const pre = spectrum(chord([60, 64]), RATE);
  const now = spectrum(chord([60, 64, 67]), RATE);

  assert.equal(checkStep({ now, pre }, [60, 64, 67]).verdict, 'right');
});

test('a loud sound that is gone a moment later is a knock and is not called wrong', () => {
  const now = spectrum(chord([60, 65]), RATE);
  const later = spectrum(chord([60]), RATE);

  const v = checkStep({ now, later }, [60]);

  assert.equal(v.verdict, 'right');
});

test('tuning offset shifts where the notes are looked for', () => {
  const sharp = new Float32Array(SLICE);
  const f = freq(60) * 2 ** (40 / 1200);
  for (let i = 0; i < SLICE; i++) sharp[i] = 0.2 * Math.sin(2 * Math.PI * f * i / RATE);

  assert.equal(checkStep(look(sharp), [60]).verdict, 'wrong');
  assert.equal(checkStep(look(sharp), [60], { tuneCents: 40 }).verdict, 'right');
});

test('a silent C2 accompaniment cannot mask E4 or explain a wrong G4 in right-hand practice', () => {
  const options = { sounding: [36, 48] };
  const right = checkStep(look(chord([64])), [64], options);
  assert.equal(right.verdict, 'right');
  assert.deepEqual(right.unchecked, []);
  const wrong = checkStep(look(chord([67])), [64], options);
  assert.deepEqual(wrong.missing, [64]);
  assert.deepEqual(wrong.wrong, [67]);
  assert.deepEqual(checkStep(look(chord([36])), [64], options).unchecked, [64]);
});

test('C2 is verified directly or from multiple harmonics, never just its octave', () => {
  assert.deepEqual(checkStep(look(chord([36])), [36]).unchecked, []);
  assert.equal(checkStep(look(chord([36])), [36]).verdict, 'right');
  assert.deepEqual(checkStep(look(chord([48])), [36]).missing, [36]);
  const partials = chord([36], { overtones: [1, 0.6, 0, 0.2] });
  const fundamental = chord([36], { overtones: [] });
  const filtered = partials.map((v, i) => v - fundamental[i]);
  assert.equal(checkStep(look(filtered), [36]).verdict, 'right');
});

test('heard pitches are fresh attacks and can differ from the requested and missing notes', () => {
  const wrong = checkStep(look(chord([60, 64, 67])), [60, 63, 67]);
  assert.deepEqual(wrong.heard, [60, 64, 67]);
  assert.deepEqual(checkStep(look(chord([72])), [60]).heard, [72], 'do not invent a lower octave');
  assert.deepEqual(checkStep(look(chord([48, 64])), [48, 60, 64]).heard, [48, 64]);
  assert.deepEqual(checkStep({ ...look(chord([60, 64])), pre: spectrum(chord([60]), RATE) }, [60, 64]).heard, [64]);
  assert.deepEqual(checkStep(look(chord([62], { overtones: [0.7, 0.57, 0.53] })), [60]).heard, [62]);
});

test('a strong seventh partial of E4 does not add a spurious D7 to the detected pitches', () => {
  const samples = chord([64], { overtones: [0.6, 0.4, 0, 0, 0, 0.27] });
  const result = checkStep(look(samples), [60]);
  assert.deepEqual(result.heard, [64]);
  assert.deepEqual(result.wrong, [64]);
});

test('a decaying wrong key is identified by the fundamental even if the octave lasts longer', () => {
  const now = spectrum(chord([65], { overtones: [0.7] }), RATE);
  const later = spectrum(chord([65], { amp: 0.06, overtones: [2] }), RATE);
  const result = checkStep({ now, later }, [64]);
  assert.deepEqual(result.wrong, [65]);
  assert.deepEqual(result.heard, [65]);
});

test('the edge of a ringing E4 cannot confirm a passing peak as an extra F4', () => {
  const pure = chord([64]);
  const mixed = pure.map((v, i) => v - 0.12 * Math.sin(2 * Math.PI * (freq(64) + 12) * i / RATE));
  const later = spectrum(pure, RATE);
  const result = checkStep({ now: spectrum(mixed, RATE), later }, [64]);
  assert.deepEqual(result.heard, [64]);
  assert.deepEqual(result.wrong, []);
  const both = spectrum(chord([64, 65]), RATE);
  assert.deepEqual(checkStep({ now: both, later: both }, [64]).wrong, [65]);
});
