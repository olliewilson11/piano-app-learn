// Combine evidence for one chord in practice or the Listening lab.
// All times are sample-clock milliseconds, independent of worker speed.
import { amplitude, peak, octaveLevels, dominantOctave, softUpper, independentPartial,
  inPhrase, firstAttack, AttackHistory, sustainedExtra } from './attack.js';
import { component } from '../js/listen/fft.js';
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

// A short replay after a worker stall has no earlier model context.
// Require a clean set of attacks. A bass alone can produce a convincing
// octave onset, so check the balance of its partials in two windows.
export function clearRetry(keys, frames, at, peaksAt) {
  if (frames.some(f => f.notes.some(n => !keys.includes(n)))) return false;
  for (const key of keys) {
    const hit = frames.find(f => f.at >= at + 70 && f.at <= at + 235 &&
      f.notes.includes(key) && f.confidence[key] >= .7 && f.active?.includes(key));
    if (!hit) return false;
    const bass = keys.filter(k => harmonic(key, k));
    if (!bass.length) continue;
    // Leave more complex harmonic stacks ungraded until a live retry.
    if (bass.length !== 1 || key !== bass[0] + 12) return false;
    if (!dominantOctave(bass[0], hit.at, peaksAt)) return false;
  }
  return true;
}

// Model attacks arrive after several frames of context. Inspect the body
// of the note around a corroborating attack, away from the key noise.
export function pitchPeaks(samples, rate) {
  const spec = spectrum(samples, rate, 4);
  const { peaks } = pickPeaks(spec, null, { fmin: 60, fmax: 6000, relFloorDb: -32 });
  return { peaks, spec, component: hz => component(samples, rate, hz) };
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
function strongFifth(key, sound, scale = 1) {
  if (!sound?.peaks?.length) return false;
  const top = Math.max(...sound.peaks.map(p => p.a));
  const [fundamental, second, third] = [1, 2, 3].map(h => sound.peaks.reduce((a, p) =>
    close(p.f, h * frequency(key)) ? Math.max(a, p.a / top) : a, 0));
  return fundamental > .5 * scale && fundamental > 1.2 * second && second > .2 * scale && third > .055 * scale;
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

function octaveBody(key, sound) {
  if (!sound?.peaks?.length) return false;
  const floor = .25 * Math.max(...sound.peaks.map(p => p.a));
  return [1, 2].every(h => amplitude(sound, frequency(key) * h) > floor);
}

function weakOctave(levels, strong, tail) {
  if (!levels || levels.second < .25) return false;
  const { second, fourth, eighth, aroundFourth, aroundEighth } = levels;
  // Even a fairly confident onset can be the second harmonic alone.
  if (fourth < .4 * second && fourth < .75 * aroundFourth && !eighth) return true;
  if (strong) return false;
  if (fourth < .1 * second && eighth < aroundEighth / 3) return true;
  return fourth < Math.min(.30, second / 2) && (tail ? !eighth : eighth < .05);
}

function bassOvertone(low, bass, octave, apart, frames, peaksAt) {
  const upper = frames.filter(f => f.notes.includes(low + 12));
  const levels = t => octaveLevels(low, peaksAt(t));
  const strong = octave.score >= .95;
  if (!apart && !upper.some(f => f.at < bass.at - 34) &&
      weakOctave(levels(bass.at), strong, false) &&
      weakOctave(levels(bass.at + 96), strong, true)) return true;

  // A gap can split one attack into two and move the strongest bass
  // estimate to the second one. Check the original strike as long as
  // the upper key has no separate attack of its own.
  if (strong) return false;
  const first = frames.find(f => f.notes.includes(low) && f.confidence[low] >= .5);
  if (!first || upper.some(f => Math.abs(f.at - first.at) > 34 &&
      !(f.notes.includes(low) && f.confidence[low] >= .5 && f.confidence[low + 12] < .8))) return false;
  if (apart && upper.some(f => Math.abs(f.at - bass.at) > 67 && !f.notes.includes(low))) return false;

  // A split peak can hide the second harmonic in one window. Look for
  // two dips with no eighth partial, including one clear second harmonic.
  // When the bass peaks later than the upper attack, a faint upper
  // partial may only become audible as the first attack dies away.
  const dip = s => s && s.fourth < .30 && !s.eighth;
  const clear = s => s.second > .25 && s.fourth < .55 * s.second;
  const dips = [levels(first.at), levels(first.at + 96)].filter(dip);
  if (!dips.length) return false;
  if (apart && upper.some(f => Math.abs(f.at - first.at) <= 34) && levels(first.at + 160)?.eighth) return false;
  if (dips.length === 2 && dips.some(clear)) return true;
  const last = levels(first.at + 160);
  return dip(last) && (clear(last) || dips.some(clear));
}

// The upper notes of a triad can supply the apparent second, third
// and fifth harmonics of an absent bass. Check their first attacks,
// not a later model peak. Only dispute the bass if both windows have
// the shared harmonics and neither has an independent bass partial.
function borrowedBass(low, keys, frames, peaksAt) {
  if (keys.length < 4 || frames.some(f => f.notes.includes(low) || f.active?.includes(low))) return false;
  const octave = frames.find(f => f.notes.includes(low + 12));
  if (!octave) return false;
  const upper = keys.filter(n => n > low && frames.some(f =>
    f.notes.includes(n) && Math.abs(f.at - octave.at) <= 67));
  if (independentPartial(low, 3, upper) || independentPartial(low, 5, upper)) return false;
  const hz = frequency(low);
  return [octave.at + 64, octave.at + 128].every(t => {
    const sound = peaksAt(t);
    if (!sound?.peaks?.length) return false;
    const level = h => amplitude(sound, h * hz);
    return level(3) && level(5) && !level(1) && !level(7);
  });
}

// In a quiet room the usual listener can credit both octaves of a
// single strike. Compare the actual attacks, independently of which
// hand the score assigns to each key.
function checkOctaves(keys, confirmed, frames, peaksAt, reading) {
  const missing = reading.missing ?? [];
  const continues = (n, at) => frames.filter(f =>
    f.at > at && f.at <= at + 96 && f.active?.includes(n)).length >= 2;
  // Between two other octaves, a strong simultaneous attack can have
  // no unique partials. Require the note to persist after that attack.
  const sustainedMiddle = n => keys.includes(n - 12) && keys.includes(n + 12) &&
    frames.some(f => f.notes.includes(n) && f.confidence[n] >= .8 && continues(n, f.at));

  // Judge the first pair of strikes. A later bass re-trigger can have
  // the highest score without changing when the two hands first landed.
  function sustainedPair(low, high) {
    const start = frames.find(f => f.notes.some(n => keys.includes(n) && f.confidence[n] >= .5));
    if (!start) return false;
    const first = frames.filter(f => f.at >= start.at && f.at <= start.at + 34);
    if (!first.some(f => f.notes.includes(low) && f.confidence[low] >= .8)) return false;
    const upper = first.find(f => f.notes.includes(high) && f.confidence[high] >= .5 && continues(high, f.at));
    if (!upper) return false;
    // A third, clearly struck key can also sustain those partials.
    return !frames.some(f => Math.abs(f.at - upper.at) <= 34 &&
      f.notes.some(n => !keys.includes(n) && f.confidence[n] >= .9 && continues(n, f.at)));
  }

  for (const low of keys) {
    const high = low + 12;
    if (!keys.includes(high)) continue;
    const a = peak(frames, low), b = peak(frames, high);
    if (keys.length === 2 && a.score >= .5 && frames.some(f => f.active?.includes(low)) &&
        !frames.some(f => f.active?.includes(high) || f.notes.includes(high))) confirmed.delete(high);
    const apart = a.score && b.score && Math.abs(a.at - b.at) > 67;

    if (confirmed.has(low) && borrowedBass(low, keys, frames, peaksAt)) confirmed.delete(low);

    // A bass estimate needs an odd partial that isn't already explained
    // by the other strings. Leave room for phone mics that lose the
    // fundamental but retain a strong third or a third and fifth.
    if (!apart && confirmed.has(low) && a.score < .9 && b.score >= .8 && !sustainedMiddle(low)) {
      const sound = peaksAt(b.at + 96);
      if (sound?.peaks?.length) {
        const top = Math.max(...sound.peaks.map(p => p.a));
        const level = h => amplitude(sound, h * frequency(low)) / top;
        const others = keys.filter(k => k !== low);
        const own = [1, 3, 5, 7].some(h => level(h) > 0 && independentPartial(low, h, others));
        // A softer middle key may have a separate onset continuing
        // across two frames after the top key's peak.
        const middle = keys.includes(low - 12) &&
          frames.filter(f => f.at > b.at && f.at <= b.at + 96 && f.confidence[low] >= .1).length >= 2;
        if (!own && !middle && level(3) <= .45 && !(level(3) > .1 && level(5) > .1)) confirmed.delete(low);
      }
    }
    // With one key per hand there is no other treble pitch to anchor
    // an octave. The two attacks may straddle a model frame boundary.
    // Continued activity counts even if the onset scores drop to zero.
    if (keys.length === 2 && confirmed.has(low) && !missing.includes(high) && sustainedPair(low, high)) {
      confirmed.add(high);
      continue;
    }
    if (keys.length === 2 && confirmed.has(low) &&
        softUpper(low, reading, frames, peaksAt, a, b)) {
      confirmed.add(high);
      continue;
    }
    if (keys.length > 2 && confirmed.has(high) && confirmed.has(low) &&
        a.score >= .5 && b.score < .99 && !sustainedMiddle(high) &&
        bassOvertone(low, a, b, apart, frames, peaksAt)) confirmed.delete(high);
    if (apart) continue;
    // A single estimate simultaneous with a strong bass needs a second
    // piece of evidence beyond the bass string's second harmonic.
    if (confirmed.has(high) && a.score >= .8 && b.score < .9 && (!b.score || b.at === a.at) &&
        frames.filter(f => f.confidence[high] > .004).length < 2 && !sustainedMiddle(high)) {
      const sound = peaksAt(a.at + 96);
      if (!sound?.peaks?.length) continue;
      const top = Math.max(...sound.peaks.map(p => p.a));
      if (!b.score || ![2, 3, 4].some(h => amplitude(sound, h * frequency(high)) >= .25 * top)) {
        confirmed.delete(high);
      }
    }
  }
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

// The quieter hand can lead the mic trigger. Keep the actual strike
// time for scoring and never borrow from the previous step.
function chordWindow(keys, reading, frames) {
  if (keys.length < 2) return reading;
  const { at, expectedSince = 0 } = reading;
  const attack = f => f.notes.some(n => f.confidence[n] >= .4);
  const main = frames.find(f => f.at >= at + 70 && f.at <= at + 235 && attack(f));
  if (!main || !main.notes.some(k => keys.includes(k))) return reading;
  const early = frames.find(f => f.at >= at - 30 && f.at < at + 70 && main.at - f.at <= 132 && attack(f));
  if (!early || early.at - 160 < expectedSince) return reading;
  const prior = frames.filter(f => f.at < early.at && f.at >= early.at - 160);
  if (prior.some(f => f.notes.length)) return reading;
  const fresh = n => !prior.some(f => f.active?.includes(n));
  if (main.at - early.at <= 98 && early.notes.some(n => early.confidence[n] >= .45 && fresh(n))) {
    return { ...reading, at: early.at - 70 };
  }
  // One more frame of spread or an already ringing key needs
  // agreement on the entire chord, including a sustained early pitch.
  const group = frames.filter(f => f.at >= early.at && f.at <= early.at + 132);
  const played = group.flatMap(f => f.notes);
  if (played.some(k => !keys.includes(k)) ||
      !keys.every(k => group.some(f => f.notes.includes(k) && f.confidence[k] >= .5)) ||
      group.some(f => f.at > early.at && f.notes.some(n => early.notes.includes(n)))) return reading;
  // With all the strings still sounding, require a second check
  // on the whole chord before widening the attack window.
  if (!keys.some(fresh) && !keys.every(k => reading.heard.includes(k))) return reading;
  const strong = early.notes.filter(n => early.confidence[n] >= .55 &&
    group.filter(f => f.at > early.at && f.active?.includes(n)).length >= 2);
  if (strong.length >= 2 || strong.some(n => fresh(n) || early.confidence[n] >= .95)) {
    return { ...reading, at: early.at - 70 };
  }
  return reading;
}

// A quieter extra can be audible after the initial attack. Check only
// an isolated strike with every required key present, and require a
// sustained pitch with three independent partials beyond the key noise.
function lastingExtra(key, onset, keys, frames, group, peaksAt) {
  if (!peaksAt || keys.length < 2 || !(onset.confidence[key] >= .5)) return false;
  const at = onset.at;
  if (frames.some(f => f.at >= at - 384 && f.at < at - 96 && (f.notes.length || f.active?.length))) return false;
  if (!keys.every(n => group.some(f => Math.abs(f.at - at) <= 66 && f.notes.includes(n)))) return false;
  if (group.filter(f => f.at >= at && f.at <= at + 160 && f.active?.includes(key)).length < 4) return false;
  const sound = peaksAt(at + 100);
  if (!sound?.peaks?.length) return false;
  const top = Math.max(...sound.peaks.map(p => p.a));
  return [1, 2, 3, 4, 5].filter(h => independentPartial(key, h, keys) &&
    amplitude(sound, frequency(key) * h) > .08 * top).length >= 3;
}

// The bass can supply every even partial of the major tenth above
// it. A mic discontinuity can add the missing fundamental for one
// instant. For a brief, disputed estimate require a separate component
// in both the attack and sustain. Never veto on an absent spectrum.
function disputedTenth(key, keys, frames, peaksAt) {
  if (!keys.includes(key - 16) || keys.some(n => harmonic(key, n))) return false;
  const { score, at } = peak(frames, key);
  if (!score || score >= .9 || frames.filter(f => f.active?.includes(key)).length >= 3) return false;
  const others = keys.filter(n => n !== key);
  const partials = [1, 3, 5, 7].filter(h => independentPartial(key, h, others));
  const sound = [peaksAt(at), peaksAt(at + 96)];
  if (!partials.length || sound.some(s => !s?.peaks?.length)) return false;
  return sound.some(s => !partials.some(h => amplitude(s, h * frequency(key))));
}

// A lower octave can make the upper key look newly struck. Track a
// high partial of the old string that is usually weak in the bass. For
// a freely decaying vibration, successive complex ratios b/a and c/b
// should match, even if the piano is slightly off concert pitch.
function continuousPartial(key, at, peaksAt) {
  // Each window is centred 50 ms before its timestamp. Model attacks
  // lag by about 160 ms, so these span -180, -60 and +60 ms.
  const hz = frequency(key) * 4;
  const before = peaksAt(at - 170);
  if (!before?.component || !before.peaks?.length) return false;
  const a = peaksAt(at - 290)?.component?.(hz);
  const b = before.component(hz);
  if (!a || !b) return false;
  const ma = Math.hypot(a.re, a.im), mb = Math.hypot(b.re, b.im);
  if (mb <= .6 * ma || mb >= 1.4 * ma ||
      Math.min(ma, mb) <= .12 * Math.max(...before.peaks.map(p => p.a))) return false;
  const c = peaksAt(at - 50)?.component?.(hz);
  if (!c) return false;
  // |a*c - b*b| / |b*b| is the relative prediction error.
  const re = a.re * c.re - a.im * c.im - b.re * b.re + b.im * b.im;
  const im = a.re * c.im + a.im * c.re - 2 * b.re * b.im;
  return Math.hypot(re, im) < .25 * mb * mb;
}

function heldOctaves(keys, reading, frames, peaksAt) {
  const upper = keys.filter(n => keys.includes(n - 12));
  if (!upper.length) return [];
  const first = firstAttack(reading, frames);
  if (!first) return [];
  const prior = frames.filter(f => f.at >= first.at - 300 && f.at < first.at - 34);
  const group = frames.filter(f => f.at >= first.at - 34 && f.at <= first.at + 66);
  return upper.filter(n =>
    group.some(f => f.notes.includes(n - 12)) &&
    group.some(f => f.notes.some(k => keys.includes(k) && k !== n && k !== n - 12)) &&
    !group.some(f => f.confidence[n] >= .8) &&
    prior.filter(f => f.active?.includes(n)).length >= 7 &&
    !prior.some(f => f.active?.includes(n - 12) || f.notes.includes(n)) &&
    frames.some(f => f.at >= first.at - 900 && f.at <= first.at - 350 && f.notes.includes(n)) &&
    continuousPartial(n, first.at, peaksAt));
}

// When a bass and its octave strike together, their third harmonics
// can mimic both the fifth above them and its octave. Check for the
// missing higher partial twice, including on recovered attacks.
function maskedFifths(keys, reading, frames, peaksAt) {
  const upper = keys.filter(n => keys.includes(n - 19) && keys.includes(n - 7));
  if (!upper.length) return [];
  const first = firstAttack(reading, frames);
  if (!first) return [];
  const group = frames.filter(f => f.at >= first.at - 34 && f.at <= first.at + 165);
  return upper.filter(key => {
    const low = key - 19;
    const bass = group.find(f => f.notes.includes(low) && f.confidence[low] >= .5);
    if (!bass || !group.some(f => f.notes.includes(low + 12) &&
        f.confidence[low + 12] >= .5 && Math.abs(f.at - bass.at) <= 34)) return false;
    if (group.some(f => f.notes.includes(key) && Math.abs(f.at - bass.at) > 34)) return false;
    const start = peaksAt(bass.at), tail = peaksAt(bass.at + 96);
    if (strongFifth(key, tail) || (strongFifth(key, start) && strongFifth(key, tail, .7))) return false;
    return [start, tail].every(sound => {
      if (!weakSeventh(key, low, sound)) return false;
      const top = Math.max(...sound.peaks.map(p => p.a));
      return Math.min(amplitude(sound, frequency(low)), amplitude(sound, frequency(low + 12))) >= .25 * top;
    });
  });
}

// The bass's third partial can hide an entire upper fifth. Piano
// strings are stiff, so the higher partials of a *separate* string
// sharpen roughly as the square of their order. Look for the same
// series twice in the existing spectra, below the normal peak floor.
// A single loud bass partial or a single model frame cannot supply it.
function upperString(keys, reading, frames, peaksAt, result) {
  const high = Math.max(...keys), low = high - 19;
  if (!keys.includes(low) || !keys.includes(high - 7) || result.unexpected.length ||
      result.disputed || reading.wrong?.length ||
      (!result.complete && (result.unresolved.length !== 1 || result.unresolved[0] !== high))) return;
  const first = firstAttack(reading, frames);
  if (!first || frames.some(f => f.at < first.at - 34 && f.at >= first.at - 480 &&
      (f.active?.includes(high) || f.notes.includes(high)))) return;
  const onset = frames.filter(f => Math.abs(f.at - first.at) <= 66);
  if (!keys.every(n => n === high || onset.some(f => f.notes.includes(n) && f.confidence[n] >= .5))) return;
  const hz = frequency(high);
  let prior;
  function evidence(at) {
    const sound = peaksAt(at);
    if (!sound?.spec || !sound.peaks?.length) return;
    const top = Math.max(...sound.peaks.map(p => p.a));
    const base = amplitude(sound, hz);
    if (base < .1 * top || amplitude(sound, hz * 2) < .04 * top) return;
    // Only weak fundamentals qualify for the bass-only veto below.
    if (result.complete && base >= .25 * top) return;
    prior ??= peaksAt(first.at - 210)?.spec;
    const { peaks } = pickPeaks(sound.spec, null, { relFloorDb: -50, fmin: hz * 6.8, fmax: hz * 9.25 });
    const offsets = h => peaks.filter(p => p.a > .004 * top &&
      Math.abs(p.f / (hz * h) - 1) < .022 && (!prior || p.a > 2 * levelAt(prior, p.f, 6)))
      .map(p => 1200 * Math.log2(p.f / (hz * h)));
    const seventh = offsets(7);
    const series = [];
    for (const cents of seventh) {
      if (cents < 1 || cents > 24) continue;
      for (const h of [8, 9]) {
        const predicted = cents * (h * h - 1) / 48;
        if (offsets(h).some(c => Math.abs(c - predicted) < 3)) series.push({ h, cents });
      }
    }
    // Only a sharp, isolated seventh above a weak fundamental is
    // consistent with the bass alone. A missing frequency band is neutral.
    return { series, sharp: seventh.some(c => c > 25) && !seventh.some(c => Math.abs(c) < 24) &&
      !offsets(9).some(c => c > 0 && c < 30) };
  }
  // Place both windows on the acoustic strike, independent of which
  // 32 ms model frame saw the loudest note. Both finish before 288 ms.
  const a = evidence(reading.at + 148);
  if (!a) return;
  const b = evidence(reading.at + 244);
  if (!b) return;
  if (a.series.some(x => b.series.some(y => x.h === y.h && Math.abs(x.cents - y.cents) < 3))) return true;
  if (a.sharp && b.sharp) return false;
}

export function reviewChord(keys, reading, frames, peaksAt, hands = [keys]) {
  // The acoustic listener can end a chord early when a new attempt
  // starts outside the hand-spread window. Reserve the new attack's
  // earliest model frame for its own decision in both lab and practice.
  if (reading.nextStrike !== undefined) frames = frames.filter(f => f.at < reading.nextStrike * 1000 + 70);
  reading = chordWindow(keys, reading, frames);
  const spectra = new Map();
  const read = peaksAt;
  if (read) peaksAt = t => {
    if (!spectra.has(t)) spectra.set(t, read(t));
    return spectra.get(t);
  };
  const result = inPhrase(keys, reading, frames, peaksAt) ??
    isolatedChord(keys, reading, frames, peaksAt, hands);
  if (peaksAt && keys.length >= 3) {
    const upper = upperString(keys, reading, frames, peaksAt, result);
    if (upper === true && !result.complete) {
      result.complete = true;
      result.heard = [...keys];
      result.unresolved = [];
    }
    if (upper === false && result.complete) {
      const high = Math.max(...keys);
      return { ...result, complete: false, heard: keys.filter(n => n !== high), unresolved: [high], disputed: true };
    }
  }
  if (!result.complete || !peaksAt || keys.length < 3) return result;
  const disputed = new Set(heldOctaves(keys, reading, frames, peaksAt));
  for (const key of maskedFifths(keys, reading, frames, peaksAt)) disputed.add(key);
  if (!disputed.size) return result;
  return { ...result, complete: false, heard: result.heard.filter(n => !disputed.has(n)),
    unresolved: [...disputed], disputed: true };
}

function isolatedChord(keys, reading, frames, peaksAt, hands) {
  const confirmed = new Set(reading.heard.filter(k => keys.includes(k)));
  const window = frames.filter(frame => frame.at >= reading.at + 70 && frame.at <= reading.at + 500);
  const first = window.find(frame => frame.notes.length);
  const group = first ? window.filter(frame => frame.at >= first.at && frame.at < first.at + 350) : [];
  const unexpected = new Set(reading.wrong || []);
  for (const frame of group) {
    for (const k of frame.notes) {
      if (!keys.includes(k) &&
          !keys.some(key => harmonic(k, key) || harmonic(key, k)) &&
          (frame.confidence[k] >= .9 ? sustainedExtra(k, keys, frame.at, peaksAt) :
            lastingExtra(k, frame, keys, frames, group, peaksAt))) unexpected.add(k);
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
        // When both hands register weakly in the same frame, require
        // two estimates of the fifth and independent higher partials.
        const paired = !supported && score >= .1 && bass.some(f => f.confidence[lower] >= .5 && anchored(f, .5)) &&
          near.filter(f => f.confidence[key] >= .05).length >= 2;
        // A strong bass can mask all but one estimate. In that case
        // require independent upper partials to persist into the tail.
        const masked = !supported && !paired && score >= .01 && !reading.missing?.includes(key) &&
          bass.some(f => f.confidence[lower] >= .8 && anchored(f, .6));
        if ((paired || masked) && strongFifth(key, peaksAt(at)) && strongFifth(key, peaksAt(at + 96)) &&
            upperEvidence(key, keys, lower, peaksAt(at)) &&
            (paired || upperEvidence(key, keys, lower, peaksAt(at + 96)))) {
          confirmed.add(key);
          continue;
        }
        // A strong initial fifth can lose several dB relative to
        // the bass before the second window. Require the same three
        // partials in both windows and a supporting onset estimate.
        const tail = supported && peaksAt(at + 96);
        if (supported && (strongFifth(key, tail) || (score >= .1 &&
            strongFifth(key, peaksAt(at)) && strongFifth(key, tail, .7)))) {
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
      // A sustained octave can begin a frame after the rest of the
      // hand. For simultaneous strikes with a softer anchor, require
      // both octave onsets and prominent even partials in two windows.
      if (keys.length >= 3 && key - lower === 12 && score >= .5 &&
          near.some(f => f.at === onset && f.notes.includes(key)) &&
          group.every(f => f.notes.every(k => keys.includes(k))) &&
          group.filter(f => f.at >= onset && f.at <= onset + 100 && f.active?.includes(key)).length >= 4) {
        const late = near.some(f => anchored(f, .6) && onset > f.at && onset - f.at <= 34);
        const simultaneous = !late && score >= .8 && peaksAt && confirmed.has(lower) &&
          near.some(f => f.at === onset && f.notes.includes(lower) && f.confidence[lower] >= .5 && anchored(f, .5)) &&
          keys.every(n => near.some(f => Math.abs(f.at - onset) <= 34 && f.notes.includes(n))) &&
          group.filter(f => f.at > onset && f.at <= onset + 100 && keys.every(n => f.active?.includes(n))).length >= 3 &&
          octaveBody(key, peaksAt(onset)) && octaveBody(key, peaksAt(onset + 96));
        if (late || simultaneous) {
          confirmed.add(key);
          continue;
        }
      }
      const together = near.some(frame => anchored(frame, 0.6) && onset <= frame.at && frame.at - onset <= 34) &&
        near.some(frame => frame.at === onset && frame.notes.includes(key));
      const octave = key - lower === 12 && score >= .25 && strongAnchor && octaveBody(key, peaksAt?.(at));
      if (octave || together || (strongAnchor && lower && score >= 0.01 &&
          upperEvidence(key, keys, lower, peaksAt?.(at) ?? {}))) confirmed.add(key);
    }
  }
  if (!unexpected.size && peaksAt) checkOctaves(keys, confirmed, group, peaksAt, reading);
  if (!unexpected.size && peaksAt && keys.length >= 3 && confirmed.size === keys.length) {
    const disputed = reading.heard.filter(n => confirmed.has(n) && disputedTenth(n, keys, group, peaksAt));
    if (disputed.length) {
      return { complete: false, heard: keys.filter(n => !disputed.includes(n)), unresolved: disputed,
        unexpected: [], disputed: true };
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
