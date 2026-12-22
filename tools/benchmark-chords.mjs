// Reproducible microphone regression set. Run from the repository root with
// Node and ffmpeg. These are sample mixtures, not recordings from a phone.
import { StepListener } from '../js/listen/stream.js';
import { trials, rate } from './chord-fixtures.mjs';

const totals = {};
for (const { input, notes: chord, hands, played, kind, delay, balance } of trials()) {
  const listener = new StepListener({ sampleRate: rate });
  listener.expect({ notes: chord, hands });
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
console.table(totals);
