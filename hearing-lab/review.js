// Combine evidence for a single isolated chord in the Listening lab.
// All times are sample-clock milliseconds, independent of worker speed.
import { StepListener } from '../js/listen/stream.js';
import { spectrum, pickPeaks, levelAt } from '../js/listen/spectrum.js';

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
  const strength = t => hits.reduce((sum, hit) => sum + (Math.abs(hit.at - t) <= 32 ? hit.score : 0), 0);
  return hits.reduce((a, b) => strength(a.at) >= strength(b.at) ? a : b).at;
}

export function reviewChord(keys, reading, frames, peaksAt, hands = [keys]) {
  const confirmed = new Set(reading.heard.filter(k => keys.includes(k)));
  const window = frames.filter(frame => frame.at >= reading.at + 70 && frame.at <= reading.at + 500);
  const first = window.find(frame => frame.notes.length);
  const group = first ? window.filter(frame => frame.at >= first.at && frame.at < first.at + 350) : [];
  const unexpected = new Set(reading.wrong || []);
  for (const frame of group) {
    for (const k of frame.notes) {
      if (!keys.includes(k) && frame.confidence[k] >= 0.9 &&
          !keys.some(key => harmonic(k, key) || harmonic(key, k))) unexpected.add(k);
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

  const anchors = hands.map(hand => handAttack(hand, group));
  for (const [i, hand] of hands.entries()) {
    const at = anchors[i];
    if (at === null || unexpected.size) continue;
    const near = group.filter(frame => Math.abs(frame.at - at) <= 64);
    // A clean attack outside the bass harmonic series anchors the hand.
    // An ambiguous note that appears only later needs acoustic evidence.
    const anchorKeys = hand.filter(n => confirmed.has(n) && !keys.some(k => harmonic(n, k)));
    const anchored = (frame, minimum) => frame.notes.some(n => anchorKeys.includes(n) && frame.confidence[n] >= minimum);
    const strongAnchor = near.some(frame => anchored(frame, 0.8));
    for (const key of hand) {
      const { score, at: onset } = peak(near, key);
      const lower = keys.find(base => harmonic(key, base));
      if (confirmed.has(key)) {
        if (lower && score < 0.01 && anchors.some(t => t !== null && Math.abs(t - at) > 80)) confirmed.delete(key);
        continue;
      }
      if (score >= 0.9) {
        confirmed.add(key);
        continue;
      }
      if (reading.missing?.includes(key)) continue;
      const together = near.some(frame => anchored(frame, 0.6) && onset <= frame.at && frame.at - onset <= 32) &&
        near.some(frame => frame.at === onset && frame.notes.includes(key));
      if (together || (strongAnchor && lower && score >= 0.01 && upperEvidence(key, keys, lower, peaksAt(at)))) confirmed.add(key);
    }
  }
  const unresolved = keys.filter(k => !confirmed.has(k));
  return { complete: !unexpected.size && !unresolved.length, heard: [...confirmed], unresolved, unexpected: [...unexpected] };
}

// The worker can be several blocks behind the microphone. Match the two
// streams by sample time and reuse the practice listener's two-second ring.
// Each new lab target starts with a new instance and an empty model history.
export class ChordListener extends StepListener {
  constructor(sampleRate, notes, hands = [notes]) {
    super({ sampleRate });
    this.expect({ notes, hands });
    this.reviews = [];
    this.frames = [];
  }

  push(block) {
    const events = super.push(block);
    for (const event of events) {
      if (event.heard) this.reviews.push({ ...event, at: event.strike * 1000 });
    }
    return events;
  }

  update(frames, through) {
    this.frames.push(...frames);
    const results = [];
    while (this.reviews.length && this.reviews[0].at + 500 <= through) {
      const reading = this.reviews.shift();
      const peaksAt = t => {
        const start = Math.round((t - 120) * this.rate / 1000);
        const end = Math.round((t + 20) * this.rate / 1000);
        const samples = this._slice(start, end - start);
        return samples ? pitchPeaks(samples, this.rate) : {};
      };
      const { notes, hands } = this.expected;
      results.push({ at: reading.at, ...reviewChord(notes, reading, this.frames, peaksAt, hands) });
    }
    this.frames = this.frames.filter(frame => frame.at >= through - 1000);
    return results;
  }
}
