// Short, guided measurements for a single piano and microphone position.
// Save aggregate measurements only. No waveform or device ID.
import { bassKeys, harmonics, windows } from './harmonics.js';
import { precisionPlan, compareChord, signatureOf, validPrecision, checks, scoreSummary } from './precision.js';
import { pickPeaks, spectrum } from './spectrum.js';

export const exercises = [
  [60], [67], [69], [60, 64, 67], [65, 69, 72], [67, 71, 74],
];
const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
const hz = n => 440 * 2 ** ((n - 69) / 12);
const cents = (f, reference) => 1200 * Math.log2(f / reference);
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const i = sorted.length >> 1;
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
};
const db = level => Math.max(-96, 20 * Math.log10(level));

function levels(block) {
  let power = 0, peak = 0, clipped = 0;
  for (const x of block) {
    power += x * x;
    peak = Math.max(peak, Math.abs(x));
    if (Math.abs(x) >= .995) clipped++;
  }
  return { rms: db(Math.sqrt(power / block.length)), peak: db(peak), clipped };
}

// Require each fundamental to persist across independent windows. A loud
// harmonic from a lower key is insufficient evidence of the requested note.
function analyse(samples, rate, keys, roomDb) {
  const { rms, peak, clipped } = levels(samples);
  if (clipped > samples.length * .001) return { issue: 'loud' };
  if (rms < Math.max(roomDb + 15, -54)) return { issue: 'soft' };
  const size = Math.round(.16 * rate);
  const offsets = keys.map(() => []);
  const others = [];
  for (let i = 0; i < 3; i++) {
    const start = Math.round(rate * .07) + size * i;
    const { peaks, top } = pickPeaks(spectrum(samples.subarray(start, start + size), rate, 4));
    for (const [j, key] of keys.entries()) {
      const p = peaks.find(p => p.a >= top * .055 && Math.abs(cents(p.f, hz(key))) < 49);
      if (p) offsets[j].push(cents(p.f, hz(key)));
    }
    const other = peaks.find(p => p.a > top * .22 && !keys.some(key => {
      const ratio = p.f / hz(key);
      return ratio >= .96 && Math.abs(cents(ratio, Math.round(ratio))) < 55;
    }));
    if (other) others.push(Math.round(69 + 12 * Math.log2(other.f / 440)));
  }
  const extra = others.find(key => others.filter(n => n === key).length >= 2);
  if (extra !== undefined) return { issue: 'other', key: extra };
  for (const [j, pitches] of offsets.entries()) {
    if (pitches.length < 2 || Math.max(...pitches) - Math.min(...pitches) > 14)
      return { issue: 'missing', key: keys[j] };
  }
  return { rms, peak, offset: median(offsets.map(median)) };
}

// Some phones suppress the bottom octave. Require a stable series of
// odd partials when the fundamental is faint. A higher key alone cannot
// produce those frequencies. Never use bass stretch to change A4.
function analyseSingle(samples, rate, key, roomDb, tuning) {
  const { rms, peak, clipped } = levels(samples);
  if (clipped > samples.length * .001) return { issue: 'loud' };
  if (rms < Math.max(roomDb + 15, -54)) return { issue: 'soft' };
  const read = (start, end) => pickPeaks(spectrum(samples.subarray(
    Math.round(start * rate), Math.round(end * rate)), rate * 440 / tuning, 4),
    null, { fmin: 60, fmax: 6000, relFloorDb: -32 });
  const signatures = signatureOf(captureWindows(samples, rate, tuning), key);
  if (!signatures) return { issue: 'missing', key };
  for (const offset of [.06, .30]) {
    const sound = read(offset, offset + .22);
    const levels = harmonics(sound, key);
    const other = sound.peaks.find(p => {
      const ratio = p.f / hz(key);
      return p.a > sound.top * .22 && (ratio < .96 || Math.abs(cents(ratio, Math.round(ratio))) > 45);
    });
    if (other) {
      const heard = Math.round(69 + 12 * Math.log2(other.f / 440));
      return heard === key ? { issue: 'unstable' } : { issue: 'other', key: heard };
    }
    if (!levels || (levels[0] < .055 && !(levels[2] > .1 && levels[4] > .08 && levels[6] > .03)))
      return { issue: 'missing', key };
  }
  return { rms, peak, key, signatures };
}

function captureWindows(samples, rate, tuning) {
  return windows.map(ms => {
    const start = Math.round((ms - 120) * rate / 1000);
    const end = Math.round((ms + 20) * rate / 1000);
    const spec = spectrum(samples.subarray(start, end), rate * 440 / tuning, 4);
    return pickPeaks(spec, null, { fmin: 60, fmax: 6000, relFloorDb: -32 });
  });
}

function validSignatures(map) {
  return map && typeof map === 'object' && !Array.isArray(map) &&
    Object.entries(map).every(([key, rows]) => bassKeys.some(n => String(n) === key) &&
      Array.isArray(rows) && rows.length === windows.length && rows.every(row =>
        Array.isArray(row) && row.length === 10 && row.every(v => Number.isFinite(v) && v >= 0 && v <= 1)));
}

export function validProfile(p) {
  const within = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
  return p?.version === 1 && (p.signatures === undefined || validSignatures(p.signatures)) &&
    (p.precision === undefined || validPrecision(p.precision, p.signatures)) &&
    (p.adjustedTuning === undefined || (Number.isInteger(p.adjustedTuning) && within(p.adjustedTuning, 430, 446))) &&
    (p.sensitivity === undefined || [.75, 1, 1.35].includes(p.sensitivity)) &&
    (p.name === undefined || (typeof p.name === 'string' && p.name.trim().length && p.name.length <= 40)) && typeof p.enabled === 'boolean' &&
    within(p.roomDb, -96, -32) && within(p.noteDb, -54, 0) && within(p.peakDb, -54, 0) &&
    Number.isInteger(p.tuning) && within(p.tuning, 430, 446) &&
    Number.isInteger(p.previousTuning) && within(p.previousTuning, 430, 446) &&
    Number.isInteger(p.chords) && within(p.chords, 0, 3) &&
    (p.chords ? within(p.chordDb, -54, 0) : p.chordDb === null);
}

// Set a fixed level for the entire session. Fast automatic gain changes can
// make decaying notes sound like new strikes. Leave room for loud chords and
// avoid amplifying a noisy background. A fresh room spectrum is still taken.
export function profileInput(settings) {
  const p = settings.pianoProfile;
  const active = validProfile(p) && p.enabled;
  const level = active ? Math.max(p.noteDb, p.chordDb ?? p.noteDb) : 0;
  const gainDb = active ? Math.round(clamp(Math.min(-26 - level, -46 - p.roomDb, -2 - p.peakDb), -6, 6)) : 0;
  const gain = 10 ** (gainDb / 20);
  const contrast = active ? p.noteDb - p.roomDb : 0;
  const adjustment = !active ? 1 : contrast < 22 ? .88 : p.noteDb < -34 && contrast >= 30 ? 1.1 : 1;
  return {
    active,
    signatures: active ? p.signatures : undefined,
    precision: active && p.precision ? {
      references: { ...p.signatures, ...p.precision.treble }, mixes: p.precision.mixes,
    } : undefined,
    gainDb,
    sensitivity: (settings.sensitivity || 1) * adjustment,
    prepare: block => gainDb === 0 ? block : block.map(x => x * gain),
  };
}

export class PianoSetup {
  constructor(rate, base = null, mode = 'quick') {
    this.base = base;
    if (mode === 'precision') this.plan = precisionPlan;
    if (mode === 'recheck') {
      const { weak } = scoreSummary(base.precision.results);
      this.plan = [
        ...weak.map(key => ({ stage: 'refine', keys: [key] })),
        ...checks.map(keys => ({ stage: 'check', keys })),
      ];
    }
    this.exercises = this.plan ? this.plan.map(step => step.keys) : base ? bassKeys.map(key => [key]) : exercises;
    this.rate = rate;
    this.room = [];
    this.readings = [];
    this.phase = 'room';
    this.elapsed = 0;
    this.samples = new Float32Array(Math.ceil(rate * .56));
  }

  // Keep the measurements separate until Save. Rechecking never trains
  // on a validation chord, even if the player repeats the entire check.
  measurements() {
    const signatures = { ...this.base?.signatures };
    const treble = { ...this.base?.precision?.treble };
    const mixes = [...(this.base?.precision?.mixes ?? [])];
    const results = [];
    for (const r of this.readings) {
      if (!r) continue;
      if (r.signatures) (r.key < 60 ? signatures : treble)[r.key] = r.signatures;
      if (r.mix) mixes.push(r.mix);
      if (r.check) results.push(r.check);
    }
    return { signatures, treble, mixes, results };
  }

  measure(step) {
    const { samples, rate, roomDb } = this;
    const { keys, stage, index } = step;
    const [key] = keys;
    if (stage === 'tuning') {
      const r = analyse(samples, rate, keys, roomDb);
      if (r.issue) return r;
      const tuning = 440 * 2 ** (r.offset / 1200);
      if (tuning < 429.5 || tuning >= 446.5) return { issue: 'range' };
      if (this.readings.length && Math.abs(r.offset - median(this.readings.map(x => x.offset))) > 20)
        return { issue: 'unstable' };
      const signatures = signatureOf(captureWindows(samples, rate, tuning), key);
      return signatures ? { ...r, key, signatures } : { issue: 'missing', key };
    }
    const tuning = this.base?.tuning ?? this.tuning();
    if (keys.length === 1) return analyseSingle(samples, rate, key, roomDb, tuning);
    const { rms, peak, clipped } = levels(samples);
    if (clipped > samples.length * .001) return { issue: 'loud' };
    if (rms < Math.max(roomDb + 15, -54)) return { issue: 'soft' };
    const { signatures, treble, mixes } = this.measurements();
    const sounds = captureWindows(samples, rate, tuning);
    const match = compareChord(keys, sounds, { ...signatures, ...treble }, stage === 'check' ? mixes : []);
    if (stage === 'check') return { rms, check: { missing: match.missing, extra: match.extra } };
    if (match.extra) return { issue: 'extra' };
    if (match.missing.length) return { issue: 'missing', key: match.missing[0] };
    if (stage === 'left' || stage === 'right') {
      // Compare to this player's own balanced take of this voicing.
      const ratio = row => row[0] / median(row.slice(1));
      const change = 20 * Math.log10(ratio(match.levels) / ratio(mixes[3 + index % 3]));
      if (stage === 'left' ? change < 2 : change > -2) return { issue: stage };
    }
    return { rms, peak, mix: match.levels };
  }

  tuning() {
    return Math.round(440 * 2 ** (median(this.readings.slice(0, 3).map(r => r.offset)) / 1200));
  }

  push(block) {
    if (this.phase === 'done') return;
    const { rms } = levels(block);
    const dt = block.length / this.rate;
    this.elapsed += dt;
    this.level = rms;
    if (this.phase === 'room') {
      if (this.elapsed < .35) return;
      this.room.push(rms);
      if (this.elapsed < 1.55) return;
      const sorted = this.room.sort((a, b) => a - b);
      const floor = sorted[Math.floor(sorted.length * .85)];
      if (floor > -32 || sorted[Math.floor(sorted.length * .95)] > Math.max(-52, median(sorted) + 16)) {
        this.elapsed = 0;
        this.room = [];
        return { issue: 'room' };
      }
      this.roomDb = Math.round(floor);
      this.phase = 'ready';
      this.elapsed = 0;
      return { ready: true };
    }
    const threshold = Math.max(-55, this.roomDb + 12);
    if (this.phase === 'release') {
      this.quiet = rms < this.releaseDb ? this.quiet + dt : 0;
      if (this.quiet < .15) return;
      // The old note can still ring well above the room floor. Wait for
      // a fresh rise, following the decay down so soft keys can start too.
      this.triggerDb = rms + 7;
      this.phase = 'ready';
      this.elapsed = 0;
      return { ready: true };
    }
    if (this.phase === 'ready') {
      this.triggerDb = Math.max(threshold, Math.min(this.triggerDb ?? threshold, rms + 7));
      if (rms < this.triggerDb) return;
      this.phase = 'capture';
      this.used = 0;
    }
    if (this.phase !== 'capture') return;
    const count = Math.min(block.length, this.samples.length - this.used);
    this.samples.set(block.subarray(0, count), this.used);
    this.used += count;
    if (this.used < this.samples.length) return;
    const index = this.readings.length;
    const keys = this.exercises[index];
    const result = this.plan ? this.measure(this.plan[index]) : this.base
      ? analyseSingle(this.samples, this.rate, keys[0], this.roomDb, this.base.tuning)
      : analyse(this.samples, this.rate, keys, this.roomDb);
    this.samples.fill(0);
    this.phase = 'release';
    this.quiet = 0;
    this.releaseDb = Math.max(threshold, (result.rms ?? rms) - 20);
    if (result.issue) return result;
    if (this.base || this.plan) {
      this.readings.push(result);
      if (this.readings.length === this.exercises.length) this.phase = 'done';
      return { accepted: true };
    }
    const reference = 440 * 2 ** (result.offset / 1200);
    if (reference < 429.5 || reference >= 446.5) return { issue: 'range' };
    if (index && Math.abs(result.offset - median(this.readings.map(r => r.offset))) > 20)
      return { issue: 'unstable' };
    this.readings.push(result);
    if (this.readings.length === exercises.length) this.phase = 'done';
    return { accepted: true };
  }

  skipKey() {
    if (this.phase !== 'ready' || (this.plan ? !this.plan[this.readings.length]?.optional : !this.base)) return;
    this.readings.push(null);
    if (this.readings.length === this.exercises.length) this.phase = 'done';
  }

  summary(previousTuning = 440) {
    if (this.plan) {
      if (this.base && this.readings.length !== this.plan.length) return null;
      if (!this.base && this.readings.length < 3) return null;
      const { signatures, treble, mixes, results } = this.measurements();
      const learned = this.readings.filter(r => r && !r.check);
      const volume = list => Math.round(median(list.map(x => x.rms)));
      const chords = learned.filter(r => r.mix).slice(0, 3);
      const profile = this.base ? { ...this.base } : {
        version: 1, enabled: true, previousTuning, tuning: this.tuning(),
        noteDb: volume(learned.slice(0, 3)), chords: chords.length,
        chordDb: chords.length ? volume(chords) : null,
      };
      profile.roomDb = this.roomDb;
      profile.peakDb = Math.max(profile.peakDb ?? -96, ...learned.map(r => Math.round(r.peak)));
      if (Object.keys(signatures).length) profile.signatures = signatures;
      if (results.length === checks.length) profile.precision = { treble, mixes, results };
      return profile;
    }
    if (this.base) {
      const learned = this.readings.filter(Boolean);
      if (!learned.length) return null;
      const signatures = { ...this.base.signatures };
      for (const r of learned) signatures[r.key] = r.signatures;
      return { ...this.base, signatures, roomDb: this.roomDb,
        peakDb: Math.max(this.base.peakDb, ...learned.map(r => Math.round(r.peak))) };
    }
    if (this.readings.length < 3) return null;
    const notes = this.readings.slice(0, 3), chords = this.readings.slice(3);
    const level = list => Math.round(median(list.map(x => x.rms)));
    return {
      version: 1, enabled: true, previousTuning, roomDb: this.roomDb,
      tuning: this.tuning(),
      peakDb: Math.round(Math.max(...this.readings.map(x => x.peak))),
      noteDb: level(notes), chords: chords.length, chordDb: chords.length ? level(chords) : null,
    };
  }

  dispose() {
    this.phase = 'done';
    this.samples.fill(0);
  }
}
