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

// A request to repeat withholds credit but does not mark the player
// wrong. Report it separately from a wrong verdict and an absent event.
export function practiceOutcome(song) {
  if (!song) return 'noSongDecision';
  if (song.verdict === 'right') return 'advanced';
  if (song.verdict === 'wrong') return 'wrong';
  return 'retry';
}

// Each performance contributes a positive and a negative. Estimate the
// two rates separately, never assuming the paired readings are independent.
export function pairedMetrics(totals) {
  const { complete, ...controls } = totals;
  const negatives = Object.values(controls);
  const sum = key => negatives.reduce((n, row) => n + (row[key] ?? 0), 0);
  const n = complete.trials;
  if (!n || n !== sum('trials')) throw Error('Expected one control per performance');
  return ['lab', 'practice'].map(mode => {
    const accepted = mode === 'lab' ? 'verified' : 'advanced';
    const missed = mode === 'lab' ? 'noReading' : 'noSongDecision';
    // A complete chord needs a fully checked first pass. For a control,
    // even a later pass is a failure. Count a missing first response with
    // a later pass in both diagnostics but only once against rejection.
    const verified = complete[accepted] - (mode === 'practice' ? complete.uncheckedPass ?? 0 : 0);
    const latePasses = sum(mode === 'lab' ? 'lateLabPass' : 'lateSongPass');
    const unmatched = sum(mode === 'lab' ? 'unmatchedLabPass' : 'unmatchedSongPass');
    const falsePasses = sum(accepted) + latePasses;
    const rejected = n - falsePasses - (sum(missed) - unmatched);
    const lowerVerified = lower95(verified, n), lowerRejected = lower95(rejected, n);
    return { mode, recordings: n, verified, rejected, falsePasses, latePasses,
      noDecision: complete[missed] + sum(missed),
      accuracy: (verified + rejected) / (2 * n), lowerVerified, lowerRejected,
      passed: lowerVerified > .98 && lowerRejected > .98 };
  });
}

// Room and device groups can have the same kind of omission. Sum them
// before computing the overall rate so one room cannot replace another.
export function byOutcome(totals) {
  const sums = Object.create(null);
  for (const [key, row] of Object.entries(totals)) {
    const kind = key.split(' ').at(-1);
    const total = sums[kind] ??= {
      trials: 0, verified: 0, advanced: 0, uncheckedPass: 0, noReading: 0, noSongDecision: 0,
      lateLabPass: 0, lateSongPass: 0, unmatchedLabPass: 0, unmatchedSongPass: 0,
    };
    for (const field of Object.keys(total)) total[field] += row[field] ?? 0;
  }
  return sums;
}

// A preset can ask for a pitch already held down. Classify the actual
// difference, including in older manifests which called this an omission.
export function controlKind({ keys, control, held, error }) {
  const valid = a => Array.isArray(a) && a.every(k => Number.isInteger(k) && k >= 21 && k <= 108) &&
    new Set(a).size === a.length;
  if (!valid(keys) || !valid(control) || !keys.length || !control.length ||
      (held !== undefined && (!valid(held) || held.some(k => keys.includes(k))))) return;
  const absent = control.filter(k => !keys.includes(k));
  const extra = keys.filter(k => !control.includes(k));
  if (extra.length === 1 && absent.length === 1) return 'substitute';
  if (extra.length === 1 && !absent.length) return 'extra';
  if (!extra.length && absent.length === 1) {
    if (held === undefined) return ['held', 'omit'].includes(error) ? error : undefined;
    return held.includes(absent[0]) ? 'held' : 'omit';
  }
}

export function independentPairs(rows) {
  if (!rows.length || rows.some(r => !r.path || !r.sha256 || r.split !== 'test' || r.kind !== 'complete' ||
      !r.error || controlKind(r) !== r.error || (['held', 'omit'].includes(r.error) && !r.held))) return false;
  const unique = field => rows.every(r => r[field]) && new Set(rows.map(r => r[field])).size === rows.length;
  if (rows.some(r => r.group === 'phone') &&
      (!rows.every(r => r.group === 'phone') || !unique('sourceHash') || !unique('logHash'))) return false;
  return unique('path') && unique('sha256');
}

// Count named errors separately from advancement. A retry without a
// named correction is neither an exact correction nor a false accusation.
export function feedbackResult(played, target, response) {
  const { wrong, missing, heard } = response;
  const extra = played.filter(k => !target.includes(k));
  const absent = target.filter(k => !played.includes(k));
  const same = (a, b) => a.length === b.length && a.every(k => b.includes(k));
  const incorrect = wrong.some(k => !extra.includes(k)) || missing.some(k => !absent.includes(k));
  const exact = same(wrong, extra) && same(missing, absent);
  const kind = !wrong.length && !missing.length ? 'unnamed' : incorrect ? 'misleading' : exact ? 'exact' : 'partial';
  return { kind, heardExact: same(heard, played) };
}

// The third harmonic of the lowest struck key almost coincides with
// the note 19 semitones above it. Use one such interval per performance.
// This diagnostic has unequal groups. Never pool it into the paired gate.
export function fifthTrials(played, held) {
  if (!Array.isArray(held) || !played?.length) throw Error('Rebuild the paired manifest with held keys');
  const fifth = Math.min(...played) + 19;
  if (fifth > 88) return [];
  if (played.includes(fifth)) {
    return [['complete', played], ['extra', played.filter(n => n !== fifth)]];
  }
  return [[held.includes(fifth) ? 'held' : 'omit', [...played, fifth].sort((a, b) => a - b)]];
}

// Challenge each possible octave partner exactly once. A pitch may be
// both the upper octave of one note and the lower octave of another.
// The altered targets share the same recording and are diagnostic only.
export function octaveTrials(played, held) {
  if (!Array.isArray(held) || !Array.isArray(played) || played.length < 2) throw Error('Expected a chord and held keys');
  const trials = [['complete', played]];
  const candidates = new Set(played.flatMap(n => [n - 12, n + 12]));
  for (const n of candidates) {
    if (n < 36 || n > 88) continue;
    const above = played.includes(n - 12), below = played.includes(n + 12);
    const side = above && below ? 'middle' : above ? 'upper' : 'lower';
    if (played.includes(n)) trials.push([side + ' extra', played.filter(k => k !== n)]);
    else trials.push([side + (held.includes(n) ? ' held' : ' omit'), [...played, n].sort((a, b) => a - b)]);
  }
  return trials;
}

// Score a repeated chord once, then challenge each repeated key as an
// extra and each continuously held key as a missing new attack. These
// controls share their recording and cannot count as independent pairs.
export function repeatTrials(played, held, repeated) {
  const tests = [];
  if (repeated.length) tests.push(['complete', played]);
  for (const pitch of repeated) tests.push(['extra', played.filter(k => k !== pitch)]);
  for (const pitch of held) tests.push(['held', [...played, pitch].sort((a, b) => a - b)]);
  return tests;
}
