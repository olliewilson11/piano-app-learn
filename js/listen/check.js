// The verdict for one step: were the expected notes played, and was a loud note played that should not be there?
import { pickPeaks, levelAt } from './spectrum.js';

export const LOWEST_CHECKED = 36; // C2, the bottom of the recorded piano samples.
const OVERTONE_INTERVALS = [12, 19, 24, 28, 31]; // strong partials that can mask a scored note
// Higher partials can also be loud enough to look like extra keys. In
// particular the seventh partial of E4 on the sample piano reads as D7.
const PARTIALS = Array.from({ length: 15 }, (_, i) => Math.round(12 * Math.log2(i + 2)));
const PRESENT = 10 ** (-30 / 20);                // an expected note must reach this, relative to the loudest peak
const LOUD = 10 ** (-15 / 20);                   // only peaks this strong can be wrong notes
const ROSE = 10 ** (6 / 20);                     // new sound: 6 dB above what was there before the strike
const DECAY = 10 ** (-18 / 20);                  // retain fading fundamentals over the next 140 ms
const CLEAR_OF_NOISE = 10;                       // the loudest peak must stand 20 dB above the room noise
const FMIN = 60, FMAX = 5000;

const cents = (f, ref) => 1200 * Math.log2(f / ref);

/**
 * Expected notes the microphone cannot check: a note that sits on an overtone of another
 * expected or still-sounding note, and any note below the lowest checked note.
 */
export function hiddenNotes(expected, sounding = []) {
  const hidden = new Set();
  const lower = [...expected, ...sounding];
  for (const note of expected) {
    if (note < LOWEST_CHECKED || lower.some((other) => OVERTONE_INTERVALS.includes(note - other))) hidden.add(note);
  }
  return hidden;
}

/**
 * Judge one step from the spectrum just after a strike.
 *   now    spectrum of the slice after the strike
 *   pre    spectrum just before the strike (optional): sound already there is not new
 *   later  spectrum a moment after `now` (optional): a wrong note must still be there
 *   noise  room-noise profile on the same bins as `now` (optional)
 * Returns null when nothing was played: no new pitched sound that stands clear of the room,
 * or only a faint one beside notes that ring on from before. Otherwise
 * { verdict: 'right' | 'wrong', missing, wrong, unchecked, heard } with MIDI numbers.
 * For chords, faint lists weak candidates that need confirmation and
 * unchanged lists masked notes with no rise since the first look.
 */
export function checkStep({ now, pre = null, later = null, noise = null }, expected, { tuneCents = 0, sounding = [], earlier = null } = {}) {
  const { peaks, top } = pickPeaks(now, noise, { fmin: FMIN, fmax: FMAX });
  if (peaks.length === 0) return null;
  if (noise) {
    const lo = Math.ceil(FMIN / now.binHz), hi = Math.min(noise.length - 1, Math.floor(FMAX / now.binHz));
    let noiseTop = 0;
    for (let k = lo; k <= hi; k++) if (noise[k] > noiseTop) noiseTop = noise[k];
    if (top < noiseTop * CLEAR_OF_NOISE) return null;
  }
  const isNew = (p) => !pre || p.a >= levelAt(pre, p.f) * ROSE;
  const freqOf = (midi) => 440 * 2 ** ((midi - 69) / 12 + tuneCents / 1200);
  const midiOf = (f) => Math.round(69 + 12 * Math.log2(f / 440) - tuneCents / 100);

  const atPitch = (f) => peaks.filter((p) => p.a >= top * PRESENT && Math.abs(cents(p.f, f)) <= 30);
  function independentOfOthers(note, peak) {
    return ![...expected, ...sounding].some(other => {
      if (other === note) return false;
      const base = freqOf(other);
      const h = Math.round(peak.f / base);
      return h > 0 && Math.abs(cents(peak.f, base * h)) < 36;
    });
  }
  const evidence = new Map();
  function heardAs(note) {
    if (!evidence.has(note)) evidence.set(note, findPitch(note));
    return evidence.get(note);
  }
  function findPitch(note) {
    const f = freqOf(note);
    const direct = atPitch(f);
    if (direct.length || note < LOWEST_CHECKED || note >= 60) return direct;
    // Phone mics and some pianos have a very weak bass fundamental.
    // The upper triad can itself supply partials 2, 3 and 5 of a missing
    // bass. Require evidence outside the other notes' harmonic series.
    const independent = p => independentOfOthers(note, p);
    const harmonics = [2, 3, 5, 7].map((h) => atPitch(h * f));
    const weak = peaks.filter(p => Math.abs(cents(p.f, f)) <= 25 && independent(p));
    if (weak.length && harmonics.filter(h => h.length).length >= 2) return weak;
    if (!harmonics[0].length || !harmonics[1].length || !(harmonics[2].length || harmonics[3].length)) return [];
    return harmonics.flat().filter(independent);
  }
  // The score lists optional accompaniment and sustained notes, even when
  // practising one hand alone. Only actual lower tones can mask a target.
  const audible = sounding.filter((note) => heardAs(note).length > 0);
  const hidden = hiddenNotes(expected, audible);
  const bases = [...expected, ...audible];
  // Overlapping harmonics can sometimes be separated. Look for an attack
  // of the upper note and its own partials while the lower note rings on.
  // For a simultaneous attack, require a prominent upper harmonic series.
  function distinctUpper(note, lower) {
    const f = freqOf(note), bass = freqOf(lower);
    const direct = atPitch(f).find(isNew);
    if (!direct) return false;
    const support = [2, 3, 4].flatMap(h => atPitch(h * f)).filter(isNew);
    if (!support.length) return false;
    for (const before of [earlier, pre]) {
      if (!before || levelAt(before, bass) < top * 0.02) continue;
      if (levelAt(now, bass) < levelAt(before, bass) * 1.6 &&
          direct.a > levelAt(before, direct.f) * 2.5 &&
          support.some(p => p.a > levelAt(before, p.f) * 2.5)) return true;
    }
    const ratio = Math.round(f / bass);
    // Compare against the lower note's other partials. A lone peak at
    // twice the bass frequency is never proof of a separate octave.
    let reference = top * 0.15;
    for (const h of [1, 2, 3, 4, 5, 7]) {
      if (h % ratio) reference = Math.max(reference, levelAt(now, h * bass));
    }
    // A weak fundamental with a dominant octave is common in phone
    // audio. An octave alone can then look like two simultaneous notes.
    if (ratio === 2 && levelAt(now, bass) <= reference * 0.6) return false;
    return support.some(p => Math.abs(cents(p.f, 2 * f)) <= 30 &&
      ((direct.a > reference * 0.85 && p.a > reference * 0.55) ||
       (ratio > 2 && direct.a > reference * 0.35 && p.a > reference * 0.85)));
  }
  if (pre) for (const note of hidden) {
    if (note < LOWEST_CHECKED) continue;
    const maskers = bases.filter(n => OVERTONE_INTERVALS.includes(note - n) && heardAs(n).length);
    if (maskers.every(lower => distinctUpper(note, lower))) hidden.delete(note);
  }
  // If a second hand enters over a sustained bass, seek at least
  // some additional energy at the masked pitches before waiving them.
  const unchanged = earlier ? [...hidden].filter(note => {
    const f = freqOf(note);
    return ![1, 2, 4].some(h => atPitch(f * h).some(p => p.a > levelAt(earlier, p.f) * 1.5));
  }) : [];
  const checked = expected.filter((note) => !hidden.has(note));
  const missing = checked.filter((note) => heardAs(note).length === 0);
  const targets = checked.filter(note => {
    const pitch = heardAs(note);
    if (pitch.some(isNew)) return true;
    // On a quick chord retry the fundamental can still be ringing.
    // Accept a smaller rise only with a fresh, independent overtone.
    if (!pre || expected.length < 2 || !pitch.some(p => p.a > levelAt(pre, p.f) * 1.5)) return false;
    return [2, 3, 4].some(h => atPitch(freqOf(note) * h).some(p => isNew(p) && independentOfOthers(note, p)));
  });
  const struck = targets.length > 0;
  // A strike worth judging plays something: a note of this step, or a sound loud enough to be a wrong note.
  if (pre && !struck && !peaks.some((p) => p.a >= top * LOUD && isNew(p))) return null;

  const known = [...expected, ...audible].map(freqOf);
  const explained = (f) => known.some((f0) => {
    const h = Math.round(f / f0);
    if (h < 1 || h > 16) return false;
    const c = cents(f, h * f0);
    return c >= -30 && c <= Math.min(55, 30 + 0.5 * h * h);   // overtones of real strings run slightly sharp
  });
  // A transient in the middle of a second attack can temporarily
  // produce a weak peak between two real notes. Verify it on the next look.
  const faint = targets.filter(n => {
    if (expected.length < 2) return false;
    if (!earlier) return heardAs(n).every(p => p.a < top * 0.06) && !atPitch(freqOf(n) * 2).length;
    return heardAs(n).every(p => p.a < top * 0.1) &&
      ![2, 3].some(h => atPitch(freqOf(n) * h).some(p => p.a > levelAt(earlier, p.f) * ROSE));
  });
  // Show verified soft notes alongside independent loud attacks.
  const attacks = new Set(targets);
  let sustained;
  const extras = new Set();
  for (const p of peaks) {
    if (p.a < top * LOUD || !isNew(p)) continue;
    const midi = midiOf(p.f);
    const tuned = Math.abs(cents(p.f, freqOf(midi))) <= 30;
    // A short piano note can lose its fundamental faster than its octave.
    // Keep a pitched, still audible decay when the requested key is absent.
    // Beside a correct key keep the stricter knock rejection.
    const minimum = missing.length && tuned ? DECAY : 1 / ROSE;
    if (later && levelAt(later, p.f) < p.a * minimum) continue;
    // A peak 30–50 cents off can round to the requested key without
    // confirming it. It cannot also be evidence of an extra key.
    if (!expected.includes(midi) && !audible.includes(midi) && !explained(p.f)) {
      // The skirt of a correct key can still have energy where a brief
      // click made a neighbouring peak. Require a distinct second peak.
      if (later && !missing.length) {
        sustained ??= pickPeaks(later, noise, { fmin: FMIN, fmax: FMAX }).peaks;
        if (!sustained.some(q => midiOf(q.f) === midi && q.a >= p.a * minimum)) continue;
      }
      extras.add(midi);
    }
    if (tuned && !hidden.has(midi)) attacks.add(midi);
  }
  // Report the key that was pressed, not its overtones.
  const fundamentals = (notes) => [...notes]
    .filter((note) => !PARTIALS.some((i) => notes.has(note - i)))
    .sort((a, b) => a - b);
  const wrong = fundamentals(extras);

  // Notes that only ring on from before are not this step being played.
  if (pre && checked.length > 0 && !struck && missing.length === 0 && wrong.length === 0) return null;

  return {
    verdict: missing.length === 0 && wrong.length === 0 ? 'right' : 'wrong',
    heard: [...new Set([...fundamentals(attacks), ...targets])].sort((a, b) => a - b),
    missing,
    wrong,
    ...(expected.length > 1 && { unchanged, faint }),
    unchecked: [...hidden].sort((a, b) => a - b),
  };
}
