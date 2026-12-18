import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { readWav, writeWav } from '../helpers/wav.js';

test('readWav returns the rate and samples of a mono PCM16 file', () => {
  const sampleRate = 44100;
  const tone = new Float32Array(sampleRate);
  for (let i = 0; i < tone.length; i++) tone[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / sampleRate);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wav-')), 'tone.wav');
  writeWav(file, tone, sampleRate);

  const wav = readWav(file);

  assert.equal(wav.sampleRate, 44100);
  assert.equal(wav.samples.length, 44100);
  let worst = 0;
  for (let i = 0; i < tone.length; i++) worst = Math.max(worst, Math.abs(wav.samples[i] - tone[i]));
  assert.ok(worst < 1e-3, `largest sample error ${worst}`);
});

test('readWav mixes a stereo file down to mono', () => {
  const sampleRate = 48000;
  const left = new Float32Array(480).fill(0.4);
  const right = new Float32Array(480).fill(-0.2);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wav-')), 'stereo.wav');
  writeWav(file, [left, right], sampleRate);

  const wav = readWav(file);

  assert.equal(wav.sampleRate, 48000);
  assert.equal(wav.samples.length, 480);
  assert.ok(Math.abs(wav.samples[100] - 0.1) < 1e-3);
});
