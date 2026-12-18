import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { readWav } from '../helpers/wav.js';
import { encodeWav } from '../../js/listen/wav.js';

test('encodeWav makes a mono 16-bit WAV file that reads back as the same samples', () => {
  const samples = new Float32Array(4800);
  for (let i = 0; i < samples.length; i++) samples[i] = 0.6 * Math.sin(2 * Math.PI * 440 * i / 48000);

  const bytes = encodeWav(samples, 48000);

  assert.ok(bytes instanceof ArrayBuffer);
  assert.equal(bytes.byteLength, 44 + 2 * 4800);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wav-')), 'clip.wav');
  fs.writeFileSync(file, Buffer.from(bytes));
  const wav = readWav(file);
  assert.equal(wav.sampleRate, 48000);
  assert.equal(wav.samples.length, 4800);
  let worst = 0;
  for (let i = 0; i < samples.length; i++) worst = Math.max(worst, Math.abs(wav.samples[i] - samples[i]));
  assert.ok(worst < 1e-3, `largest sample error ${worst}`);
});

test('encodeWav clips samples that are louder than full scale', () => {
  const view = new DataView(encodeWav(Float32Array.of(2, -2, 0), 44100));

  assert.deepEqual([view.getInt16(44, true), view.getInt16(46, true), view.getInt16(48, true)], [32767, -32767, 0]);
  assert.equal(view.getUint32(24, true), 44100);
});
