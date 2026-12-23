// Exact lower limit for one binomial proportion. Solve P(X >= hits) = .05
// by bisection. Log probabilities keep the 640-recording run stable.
export function lower95(hits, total) {
  if (!hits) return 0;
  let lo = 0, hi = 1;
  for (let step = 0; step < 50; step++) {
    const p = (hi + lo) / 2;
    let log = total * Math.log(p), tail = Math.exp(log);
    for (let k = total; k > hits; k--) {
      log += Math.log(k / (total - k + 1)) + Math.log1p(-p) - Math.log(p);
      tail += Math.exp(log);
    }
    if (tail < .05) lo = p;
    else hi = p;
  }
  return lo;
}

// Each performance contributes a positive and a negative. Estimate the
// two rates separately, never assuming the paired readings are independent.
export function pairedMetrics(totals) {
  const { complete, ...controls } = totals;
  const negatives = Object.values(controls);
  const sum = key => negatives.reduce((n, row) => n + row[key], 0);
  const n = complete.trials;
  if (!n || n !== sum('trials')) throw Error('Expected one control per performance');
  return ['lab', 'practice'].map(mode => {
    const accepted = mode === 'lab' ? 'verified' : 'advanced';
    const missed = mode === 'lab' ? 'noReading' : 'noSongDecision';
    const verified = complete[accepted];
    const rejected = n - sum(accepted) - sum(missed);
    const lowerVerified = lower95(verified, n), lowerRejected = lower95(rejected, n);
    return { mode, recordings: n, verified, rejected, falsePasses: sum(accepted),
      noDecision: complete[missed] + sum(missed),
      accuracy: (verified + rejected) / (2 * n), lowerVerified, lowerRejected,
      passed: lowerVerified > .98 && lowerRejected > .98 };
  });
}
