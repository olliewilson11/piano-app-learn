// Fixed prompts keep each test combination separate from every training chord.
// The first three keys double as the tuning reference and treble samples.
import { bassKeys, harmonics, windows } from './harmonics.js';

export const trebleKeys = [60, 67, 69, 62, 64, 65, 71, 72, 74, 76];
export const chords = [[60, 64, 67], [60, 65, 69], [62, 67, 71]];
const withBass = chords.map((chord, i) => [[48, 53, 55][i], ...chord]);
export const checks = [...chords, ...withBass].map(notes => notes.slice(0, -1));
export const mixes = [chords, withBass, withBass, withBass].flat();
export const precisionPlan = [
  ...trebleKeys.slice(0, 3).map(key => ({ stage: 'tuning', keys: [key] })),
  ...bassKeys.map(key => ({ stage: 'bass', keys: [key], optional: !withBass.some(group => group[0] === key) })),
  ...trebleKeys.slice(3).map(key => ({ stage: 'treble', keys: [key], optional: key >= 72 })),
  ...mixes.map((keys, index) => ({ stage: ['chord', 'even', 'left', 'right'][Math.floor(index / 3)], keys, index })),
  ...checks.map(keys => ({ stage: 'check', keys })),
];

const freq = key => 440 * 2 ** ((key - 69) / 12);
const close = (x, y) => Math.abs(1200 * Math.log2(x / y)) < 30;
const unit = x => Number.isFinite(x) && x >= 0 && x <= 1;
export const validRows = rows => Array.isArray(rows) && rows.length === windows.length &&
  rows.every(row => Array.isArray(row) && row.length === 10 && row.every(unit) && row.some(x => x > 0));

export function validPrecision(data, bass) {
  if (!data || !bass || !data.treble || !Array.isArray(data.mixes) || data.mixes.length !== mixes.length ||
      !Array.isArray(data.results) || data.results.length !== checks.length) return false;
  const keys = { ...bass, ...data.treble };
  return Object.entries(data.treble).every(([k, v]) => trebleKeys.includes(Number(k)) && validRows(v)) &&
    data.mixes.every((row, i) => Array.isArray(row) && row.length === mixes[i].length &&
      row.every((x, j) => unit(x) && x > 0 && validRows(keys[mixes[i][j]]))) &&
    data.results.every((r, i) => r && typeof r.extra === 'boolean' && Array.isArray(r.missing) &&
      r.missing.length <= checks[i].length && r.missing.every(n => checks[i].includes(n)));
}

export function scoreSummary(results) {
  return {
    passed: results.filter(r => !r.extra && !r.missing.length).length,
    weak: [...new Set(results.flatMap(r => r.missing))].sort((a, b) => a - b),
  };
}

// A harmonic shared by two keys is one observation. Estimate how much of
// the measured spectrum each isolated key explains, with non-negative
// amplitudes. Refit without each key to test whether it added evidence.
function fit(bins, count, omit = -1) {
  const scale = Array(count).fill(0);
  const residual = bins.map(b => b.level);
  for (let pass = 0; pass < 10; pass++) {
    for (let i = 0; i < count; i++) {
      if (i === omit) continue;
      let cross = 0, power = 0;
      for (let j = 0; j < bins.length; j++) {
        const a = bins[j].row[i];
        cross += a * residual[j];
        power += a * a;
      }
      if (!power) continue;
      const delta = Math.max(-scale[i], cross / power);
      scale[i] += delta;
      for (let j = 0; j < bins.length; j++) residual[j] -= delta * bins[j].row[i];
    }
  }
  return { scale, residual, error: residual.reduce((sum, v) => sum + v * v, 0) };
}

function measure(keys, sound, refs, window) {
  if (!sound?.peaks?.length) return null;
  const bins = [];
  const top = Math.max(...sound.peaks.map(p => p.a));
  if (!(top > 0)) return null;
  for (const [i, key] of keys.entries()) {
    const row = refs[key]?.[window];
    if (!row) return null;
    for (const [j, amplitude] of row.entries()) {
      const hz = freq(key) * (j + 1);
      if (hz > 6000) break;
      let bin = bins.find(b => close(hz, b.hz));
      if (!bin) {
        bin = { hz, row: Array(keys.length).fill(0), level: 0 };
        bins.push(bin);
      }
      bin.row[i] = amplitude;
    }
  }
  let extra = false;
  for (const p of sound.peaks) {
    const bin = bins.find(b => close(p.f, b.hz));
    if (bin) bin.level = Math.max(bin.level, p.a / top);
    else if (p.a / top > .18 && !keys.some(k => {
      const ratio = p.f / freq(k);
      return ratio > .96 && Math.abs(1200 * Math.log2(ratio / Math.round(ratio))) < 50;
    })) extra = true;
  }
  const full = fit(bins, keys.length);
  const largest = Math.max(...full.scale);
  if (!largest) return null;
  const levels = full.scale.map(a => Math.round(1000 * a / largest) / 1000);
  const present = keys.map((key, i) => {
    if (levels[i] < .045) return false;
    const without = fit(bins, keys.length, i);
    const evidence = Math.sqrt(Math.max(0, without.error - full.error));
    // A masked note needs a material change across several harmonics.
    const masked = keys.some(k => k < key && close(freq(key) / freq(k), Math.round(freq(key) / freq(k))));
    const support = bins.filter((b, j) => b.row[i] > .035 && without.residual[j] > .025);
    if (masked) return evidence >= .09 && support.length >= 2;
    // A soft low string can have most of its energy at the second
    // partial. Its fundamental and seventh cannot come from the octave.
    if (key < 60 && support.some(b => close(b.hz, freq(key))) &&
        support.some(b => close(b.hz, 7 * freq(key)) && b.level > .05)) return true;
    return evidence >= .05 && support.length >= 1;
  });
  return { levels, present, extra };
}

// The same comparison is used in the held-out checks and in live practice.
// Require support in both windows. The calibration never supplies a pitch.
export function compareChord(keys, sounds, references, mixtures = []) {
  const looks = sounds.map((s, i) => measure(keys, s, references, i));
  if (looks.length !== 2 || looks.some(x => !x)) return { missing: [...keys], extra: false };
  const levels = keys.map((_, i) => Math.round((looks[0].levels[i] + looks[1].levels[i]) * 500) / 1000);
  const missing = keys.filter((key, i) => {
    if (!looks.every(x => x.present[i])) return true;
    const examples = mixtures.flatMap((row, j) => {
      const pos = mixes[j].indexOf(key);
      if (pos < 0 || !keys.every(k => mixes[j].includes(k))) return [];
      return [row[pos] / Math.max(...keys.map(k => row[mixes[j].indexOf(k)]))];
    });
    return examples.length && levels[i] < .25 * Math.min(...examples);
  });
  return { levels, missing, extra: looks.every(x => x.extra) };
}

export function signatureOf(sounds, key) {
  const rows = sounds.map(sound => harmonics(sound, key));
  return validRows(rows) ? rows : null;
}

// A measured chord can settle an acoustic overlap. The model must
// corroborate each key. A masked octave can lose its onset, but must
// still be newly sustained while the other keys attack together.
export function precisionMatch(event, keys, frames, result, peaksAt, profile) {
  if (!profile || !peaksAt || keys.length < 2 || keys.length > 4 || event.extra || event.decay ||
      event.recovered || result.disputed || result.unexpected?.length || event.wrong?.length ||
      (event.type !== 'overlap' && !(event.verdict === 'right' && event.unchecked?.length)) ||
      !event.heard?.length || event.heard.some(n => !keys.includes(n)) ||
      !keys.every(n => profile.references[n])) return false;
  const at = event.strike * 1000;
  const group = frames.filter(f => f.at >= at + 70 && f.at <= at + 235);
  const first = group.find(f => f.notes.length);
  if (!first || group.some(f => f.notes.some(n => !keys.includes(n)))) return false;
  const weak = keys.filter(n => !group.some(f => f.at <= first.at + 66 &&
    f.notes.includes(n) && f.confidence[n] >= .75));
  if (weak.length) {
    const [upper] = weak;
    if (weak.length > 1 || keys.length < 3 || !keys.includes(upper - 12) ||
        !event.heard.includes(upper - 12) || result.unresolved?.length !== 1 ||
        result.unresolved[0] !== upper || !profile.mixes.some((_, i) => keys.every(k => mixes[i].includes(k))) ||
        frames.some(f => f.at >= at - 90 && f.at < first.at && f.active?.includes(upper)) ||
        frames.filter(f => f.at >= first.at && f.at <= first.at + 110 && f.active?.includes(upper)).length < 3)
      return false;
  }
  const match = compareChord(keys, windows.map(t => peaksAt(at + t)), profile.references, profile.mixes);
  return !match.extra && !match.missing.length;
}
