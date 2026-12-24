// Combine evidence for one chord in practice or the Listening lab.
// All times are sample-clock milliseconds, independent of worker speed.
import { inPhrase, AttackHistory, sustainedExtra } from './attack.js';
import { modelRate } from '../js/listen/combined.js';
import { StepListener } from '../js/listen/stream.js';
import { spectrum, pickPeaks, levelAt } from '../js/listen/spectrum.js';

export { AttackHistory };

const frequency = key => 440 * 2 ** ((key - 69) / 12);
const close = (a, b) => Math.abs(1200 * Math.log2(a / b)) < 30;
function harmonic(key, base) {
  const ratio = frequency(key) / frequency(base);
  const order = Math.round(ratio);
  return order >= 2 && order <= 8 && close(ratio, order);
}

// Model attacks arrive after several frames of context. Inspect the body
// of the note around a corroborating attack, away from the key noise.
export function pitchPeaks(samples, rate) {
  const spec = spectrum(samples, rate, 4);
  const { peaks } = pickPeaks(spec, null, { fmin: 60, fmax: 6000, relFloorDb: -32 });
  return { peaks, spec };
}

function upperEvidence(key, keys, lower, { peaks, spec }) {
  const f = frequency(key), bass = frequency(lower);
  const strong = h => peaks.some(p => close(p.f, h * f));
  if (!spec || !strong(1) || !strong(2) || !(strong(4) || strong(8))) return false;
  // A bass string produces an entire series of partials. A high partial
  // supporting the upper note should stand clear of neighbouring bass
  // partials and of the first few harmonics of the other played keys.
  return [5, 7].some(h => {
    if (!strong(h) || h * f / bass <= 10) return false;
    const shared = keys.some(other => {
      if (other === key) return false;
      const ratio = h * f / frequency(other);
      const order = Math.round(ratio);
      return order >= 1 && order <= 8 && close(ratio, order);
    });
    const neighbours = Math.sqrt(levelAt(spec, h * f - bass) * levelAt(spec, h * f + bass));
    return !shared && levelAt(spec, h * f) > 2 * neighbours;
  });
}

// A fifth above the octave can disappear from the attack list while
// two strong low partials and a third, higher partial remain audible.
// Require the whole pattern, not just the bass string's third harmonic.
function strongFifth(key, sound) {
  if (!sound?.peaks?.length) return false;
  const top = Math.max(...sound.peaks.map(p => p.a));
  const [fundamental, second, third] = [1, 2, 3].map(h => sound.peaks.reduce((a, p) =>
    close(p.f, h * frequency(key)) ? Math.max(a, p.a / top) : a, 0));
  return fundamental > .5 && fundamental > 1.2 * second && second > .2 && third > .055;
}

// A bass strike can light up the apparent upper note and its octave.
// Look for a dip at the upper note's seventh partial between two clear
// bass partials. A microphone that loses this whole band tells us nothing.
function weakSeventh(key, lower, sound) {
  if (!sound?.spec || !sound.peaks?.length) return false;
  const high = 7 * frequency(key), bass = frequency(lower);
  if (high + bass > 6000) return false;
  const top = Math.max(...sound.peaks.map(p => p.a));
  const left = levelAt(sound.spec, high - bass);
  const right = levelAt(sound.spec, high + bass);
  return Math.min(left, right) > .025 * top && levelAt(sound.spec, high) < .4 * Math.sqrt(left * right);
}

function peak(frames, key) {
  return frames.reduce((best, frame) => {
    const score = frame.confidence[key] || 0;
    return score > best.score ? { score, at: frame.at } : best;
  }, { score: 0, at: -Infinity });
}

// Find the strongest group of near-synchronous attacks on each staff.
// When the hands land apart, a bass overtone that appeared only with
// the left hand must not satisfy a later right-hand key.
function handAttack(hand, group) {
  const hits = hand.map(key => peak(group, key)).filter(hit => hit.score >= 0.5);
  if (!hits.length) return null;
  const strength = t => hits.reduce((sum, hit) => sum + (Math.abs(hit.at - t) <= 34 ? hit.score : 0), 0);
  return hits.reduce((a, b) => strength(a.at) >= strength(b.at) ? a : b).at;
}

// A soft key can precede the acoustic trigger on a louder finger.
// Bring it into view only if it starts a fresh group of model attacks
// within three frames of an expected key. Keep the actual strike time
// unchanged for scoring and never borrow from an earlier practice step.
function chordWindow(keys, reading, frames) {
  if (keys.length < 2) return reading;
  const { at, expectedSince = 0 } = reading;
  const attack = f => f.notes.some(n => f.confidence[n] >= .4);
  const main = frames.find(f => f.at >= at + 70 && f.at <= at + 235 && attack(f));
  if (!main || !main.notes.some(k => keys.includes(k))) return reading;
  const early = frames.find(f => f.at >= at - 30 && f.at < at + 70 && main.at - f.at <= 98 && attack(f));
  if (!early || early.at - 160 < expectedSince) return reading;
  const prior = frames.filter(f => f.at < early.at && f.at >= early.at - 160);
  if (prior.some(f => f.notes.length)) return reading;
  const fresh = early.notes.some(n => early.confidence[n] >= .45 && !prior.some(f => f.active?.includes(n)));
  return fresh ? { ...reading, at: early.at - 70 } : reading;
}

export function reviewChord(keys, reading, frames, peaksAt, hands = [keys]) {
  reading = chordWindow(keys, reading, frames);
  const spectra = new Map();
  const read = peaksAt;
  if (read) peaksAt = t => {
    if (!spectra.has(t)) spectra.set(t, read(t));
    return spectra.get(t);
  };
  const phrase = inPhrase(keys, reading, frames, peaksAt);
  if (phrase) return phrase;
  const confirmed = new Set(reading.heard.filter(k => keys.includes(k)));
  const window = frames.filter(frame => frame.at >= reading.at + 70 && frame.at <= reading.at + 500);
  const first = window.find(frame => frame.notes.length);
  const group = first ? window.filter(frame => frame.at >= first.at && frame.at < first.at + 350) : [];
  const unexpected = new Set(reading.wrong || []);
  for (const frame of group) {
    for (const k of frame.notes) {
      if (!keys.includes(k) && frame.confidence[k] >= 0.9 &&
          !keys.some(key => harmonic(k, key) || harmonic(key, k)) &&
          sustainedExtra(k, keys, frame.at, peaksAt)) unexpected.add(k);
    }
  }

  // A single faint model frame can be a spurious subharmonic, even
  // when the acoustic listener thinks it heard the bass. For a pitch
  // outside the other keys' harmonic series require a clear onset or
  // support over at least two frames before accepting that reading.
  for (const key of confirmed) {
    if (keys.some(base => harmonic(key, base))) continue;
    const support = group.filter(frame => frame.confidence[key] >= 0.01);
    if (support.length < 2 && !support.some(frame => frame.confidence[key] >= 0.5)) confirmed.delete(key);
  }

  // A short burst can look like an extra key. Recheck only if the
  // model has independent attacks on the exact chord and nothing else.
  if (unexpected.size && keys.length > 1 && first && group.every(f => f.notes.every(n => keys.includes(n))) &&
      keys.every(k => group.some(f => f.notes.includes(k) && f.confidence[k] >= .5))) {
    for (const n of unexpected) {
      if (peak(group, n).score < .01 && !group.some(f => f.active?.includes(n)) &&
          !sustainedExtra(n, keys, first.at, peaksAt, { disputed: true })) unexpected.delete(n);
    }
  }

  const anchors = hands.map(hand => handAttack(hand, group));
  for (const [i, hand] of hands.entries()) {
    const at = anchors[i];
    if (at === null || unexpected.size) continue;
    const near = group.filter(frame => Math.abs(frame.at - at) <= 67);
    // A clean attack outside the bass harmonic series anchors the hand.
    // An ambiguous note that appears only later needs acoustic evidence.
    const anchorKeys = hand.filter(n => confirmed.has(n) && !keys.some(k => harmonic(n, k)));
    const anchored = (frame, minimum) => frame.notes.some(n => anchorKeys.includes(n) && frame.confidence[n] >= minimum);
    const strongAnchor = near.some(frame => anchored(frame, 0.8));
    for (const key of hand) {
      const { score, at: onset } = peak(near, key);
      const lower = keys.find(base => harmonic(key, base));
      const fifth = key - lower === 19;
      const checkFifth = fifth && score < .95 && peaksAt;
      if (checkFifth) {
        // An ambiguous estimate can straddle two frames. A strong bass
        // and an independent right-hand attack in the same frame can
        // anchor the check when neither hand is clear on its own.
        const bass = near.filter(f => f.notes.includes(lower));
        const supported = (strongAnchor && bass.length > 0) ||
          (near.filter(f => f.confidence[key] >= .005).length >= 2 &&
            bass.some(f => f.confidence[lower] >= .8 && anchored(f, .5)));
        if (supported && strongFifth(key, peaksAt(at + 96))) {
          confirmed.add(key);
          continue;
        }
      }
      if (confirmed.has(key)) {
        if (fifth && score < .01 && !upperEvidence(key, keys, lower, peaksAt?.(at) ?? {})) confirmed.delete(key);
        if (lower && score < 0.01 && anchors.some(t => t !== null && Math.abs(t - at) > 80)) confirmed.delete(key);
        continue;
      }
      // Only dispute a model-only fifth close to the bass onset. For a
      // strong hit, transient key noise alone must never block the chord.
      if (checkFifth && near.some(f => f.notes.includes(lower) && Math.abs(f.at - onset) < 34) &&
          (weakSeventh(key, lower, peaksAt(at + 96)) || (score < .9 && weakSeventh(key, lower, peaksAt(at))))) continue;
      if (score >= 0.9) {
        confirmed.add(key);
        continue;
      }
      if (reading.missing?.includes(key)) continue;
      const together = near.some(frame => anchored(frame, 0.6) && onset <= frame.at && frame.at - onset <= 34) &&
        near.some(frame => frame.at === onset && frame.notes.includes(key));
      const body = key - lower === 12 && score >= .25 && strongAnchor && peaksAt?.(at).peaks;
      const octave = body && [1, 2].every(h => body.some(p =>
        close(p.f, frequency(key) * h) && p.a > .25 * Math.max(...body.map(q => q.a))));
      if (octave || together || (strongAnchor && lower && score >= 0.01 &&
          upperEvidence(key, keys, lower, peaksAt?.(at) ?? {}))) confirmed.add(key);
    }
  }
  const unresolved = keys.filter(k => !confirmed.has(k));
  return { complete: !unexpected.size && !unresolved.length, heard: [...confirmed], unresolved, unexpected: [...unexpected] };
}

// The worker can be several blocks behind the microphone. Match the two
// streams by sample time and reuse the practice listener's two-second ring.
// Each new lab target starts with a new instance and an empty model history.
export class ChordListener extends StepListener {
  constructor(sampleRate, notes, hands = [notes], tuneCents = 0) {
    super({ sampleRate, tuneCents });
    this.modelRate = modelRate(sampleRate, tuneCents);
    this.expect({ notes, hands });
    this.reviews = [];
    this.frames = [];
    this.history = new AttackHistory();
    this.since = 0;
  }

  push(block) {
    if (this.calibration) this.since = this.calibration.until * 1000 / this.rate;
    const events = super.push(block);
    for (const event of events) {
      if (event.heard) {
        this.history.mark(event.strike * 1000);
        this.reviews.push({ ...event, at: event.strike * 1000 });
      }
    }
    return events;
  }

  update(frames, through) {
    this.frames.push(...frames);
    const results = [];
    const peaksAt = t => {
      const start = Math.round((t - 120) * this.rate / 1000);
      const end = Math.round((t + 20) * this.rate / 1000);
      const samples = this._slice(start, end - start);
      return samples ? pitchPeaks(samples, this.modelRate) : {};
    };
    for (const at of this.history.missed(this, this.frames, through, this.since, peaksAt, this.rejected)) {
      this.reviews.push({ at, heard: [], recovered: true });
    }
    this.reviews.sort((a, b) => a.at - b.at);
    while (this.reviews.length && this.reviews[0].at + 500 <= through) {
      const reading = this.reviews.shift();
      reading.at = this.history.align(this, this.frames, reading.at);
      const { notes, hands } = this.expected;
      reading.expectedSince = this.since;
      const result = reviewChord(notes, reading, this.frames, peaksAt, hands);
      this.rejected = result.complete ? null : [...result.heard, ...result.unexpected];
      results.push({ at: reading.at, ...result });
    }
    this.frames = this.frames.filter(frame => frame.at >= through - 1000);
    return results;
  }
}
