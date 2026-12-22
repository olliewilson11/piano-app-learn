// A second sampled instrument with per-finger timing and volume variation.
// Each of the 96 complete chords is paired with one deliberately flawed take.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rate } from './chord-fixtures.mjs';

export function* validationTrials(directory, set) {
  const fresh = set === 'fresh';
  const holdout = set === 'holdout';
  const waves = new Map();
  function wave(key) {
    if (!waves.has(key)) {
      const bytes = readFileSync(join(directory, key + '.raw'));
      waves.set(key, new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4));
    }
    return waves.get(key);
  }
  const delays = holdout ? [0, 65, -120, 215] : fresh ? [0, -70, 155, -240] : [0, 95, -135, 245];
  const levels = holdout ? [6, -8, 0, 3] : fresh ? [-6, 0, 7, -3] : [0, 9, -9, 3];
  const faults = ['omit left', 'omit bottom', 'omit middle', 'omit top', 'wrong bass', 'wrong middle', 'extra', 'omit right'];
  let seed = holdout ? 363624 : fresh ? 17631 : 90210;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < 24; i++) {
    const b = 36 + i % 12;
    const major = holdout ? i % 4 < 2 : i % 2 === Number(fresh);
    const third = major ? 4 : 3;
    const notes = i < 12 ? [b, b + 12, b + 12 + third, b + 19] : [b, b + 12 + third, b + 19, b + 24];
    for (let z = 0; z < delays.length; z++) {
      const delay = delays[z], balance = levels[(z + i) % 4];
      const at = notes.map((_, j) => .24 + Math.max(0, j ? delay : -delay) / 1000 + random() * (holdout ? .025 : fresh ? .028 : .021));
      const gain = notes.map((_, j) => 2 * (.82 + .3 * random()) * 10 ** (Math.min(0, j ? -balance : balance) / 20));
      const fault = faults[(i * 3 + z + (holdout ? 6 : fresh ? 3 : 0)) % faults.length];
      for (const kind of ['complete', fault]) {
        const played = [];
        const out = new Float32Array(Math.round(rate * 1.18));
        const score = kind === 'extra' ? [...notes, notes[3] + 2] : notes;
        for (let j = 0; j < score.length; j++) {
          if ((j < 4 && kind === faults[j]) || (kind === 'omit right' && j)) continue;
          const wrong = (kind === 'wrong bass' && j === 0) || (kind === 'wrong middle' && j === 2);
          const key = score[j] + Number(wrong);
          const samples = wave(key);
          played.push(key);
          const start = Math.round(rate * (at[j] ?? at[3]));
          for (let k = start; k < out.length; k++) out[k] += samples[k - start] * (gain[j] ?? gain[3]);
        }
        let low = 0;
        const d = (holdout ? 560 : 400) + ((i * 53 + z * 29) % 530);
        const cut = Math.exp(-2 * Math.PI * (65 + i * 5) / rate);
        const input = out.map((x, j) => {
          const y = x + (fresh ? .27 : .22) * (out[j - d] || 0) - (fresh ? .13 : .11) * (out[j - 3 * d] || 0);
          low += (1 - cut) * (y - low);
          return y - low + (holdout ? .0008 : fresh ? .001 : .00065) * (random() - .5);
        });
        yield { input, notes, hands: [[notes[0]], notes.slice(1)], played, kind, balance, delay };
      }
    }
  }
}
