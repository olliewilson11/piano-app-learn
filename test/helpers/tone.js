// Test utility: a WAV file of a steady A4 for Chrome to play as the microphone.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { writeWav } from './wav.js';

let file = null;

/** Path of a two-second 440 Hz tone at half scale. Two seconds loop without a click. */
export function toneWav() {
  if (!file) {
    file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tone-')), 'tone.wav');
    const tone = new Float32Array(96000);
    for (let i = 0; i < tone.length; i++) tone[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / 48000);
    writeWav(file, tone, 48000);
  }
  return file;
}
