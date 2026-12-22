// Compare matching --details files from benchmark-chords and benchmark-ml.
// This is an offline counterfactual. Nothing here changes a lesson score.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const rows = path => readFileSync(path, 'utf8').split('\n').filter(l => l.startsWith('{')).map(l => JSON.parse(l));
const classic = rows(process.argv[2]), model = rows(process.argv[3]);
assert.equal(model.length, classic.length);
const counts = {};
model.forEach(({ notes, played, kind, delay, balance, hits }, i) => {
  const item = classic[i];
  assert.deepEqual([notes, played, kind, delay, balance], [item.chord, item.played, item.kind, item.delay, item.balance]);
  const row = counts[kind] ??= { trials: 0, exactML: 0, allPlayedML: 0, advanced: 0, verified: 0, combined: 0, falseCredit: 0 };
  row.trials++;
  const detected = ms => new Set(hits.filter(hit => hit.t <= ms).flatMap(hit => hit.attacks));
  const raw = detected(Infinity);
  if (played.every(n => raw.has(n))) {
    row.allPlayedML++;
    if (raw.size === played.length) row.exactML++;
  }
  const pass = item.verdicts.find(event => event.verdict === 'right');
  if (!pass) return;
  row.advanced++;
  if (!pass.unchecked.length) row.verified++;
  const offered = detected(500);
  if (pass.unchecked.every(n => offered.has(n))) row.combined++;
  if (pass.unchecked.some(n => !played.includes(n) && offered.has(n))) row.falseCredit++;
});
console.table(counts);
