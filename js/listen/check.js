// The verdict for one step: were the expected notes played, and was a loud note played that should not be there?
import { pickPeaks, levelAt } from './spectrum.js';

const LOWEST_CHECKED = 36; // C2, the bottom of the recorded piano samples.
const OVERTONE_INTERVALS = [12, 19, 24, 28, 31]; // strong partials that can mask a scored note
// Higher partials can also be loud enough to look like extra keys. In
// particular the seventh partial of E4 on the sample piano reads as D7.
const PARTIALS = Array.from({ length: 11 }, (_, i) => Math.round(12 * Math.log2(i + 2)));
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
 */
export function checkStep({ now, pre = null, later = null, noise = null }, expected, { tuneCents = 0, sounding = [] } = {}) {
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
  function heardAs(note) {
    const f = freqOf(note);
    const direct = atPitch(f);
    if (direct.length || note < LOWEST_CHECKED || note >= 48) return direct;
    // A phone may attenuate the bass fundamental. Require both even and odd
    // partials so the octave above alone cannot pass for the missing bass.
    const partials = [2, 3, 5].map((h) => atPitch(h * f));
    return partials.every((matches) => matches.length) ? partials.flat() : [];
  }
  // The score lists optional accompaniment and sustained notes, even when
  // practising one hand alone. Only actual lower tones can mask a target.
  const audible = sounding.filter((note) => heardAs(note).length > 0);
  const hidden = hiddenNotes(expected, audible);
  const checked = expected.filter((note) => !hidden.has(note));
  const missing = checked.filter((note) => heardAs(note).length === 0);
  const struck = checked.some((note) => heardAs(note).some(isNew));
  // A strike worth judging plays something: a note of this step, or a sound loud enough to be a wrong note.
  if (pre && !struck && !peaks.some((p) => p.a >= top * LOUD && isNew(p))) return null;

  const known = [...expected, ...audible].map(freqOf);
  const explained = (f) => known.some((f0) => {
    const h = Math.round(f / f0);
    if (h < 1 || h > 12) return false;
    const c = cents(f, h * f0);
    return c >= -30 && c <= 30 + 0.5 * h * h;   // overtones of real strings run slightly sharp
  });
  // The display and score follower need actual attacks. A pitch on the
  // page, an unverified octave or a key still ringing is not a new attack.
  // Include soft verified chord members as well as independent loud peaks.
  const attacks = new Set(checked.filter((n) => heardAs(n).some(isNew)));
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
    if (tuned) attacks.add(midi);
    if (!explained(p.f)) extras.add(midi);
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
    heard: fundamentals(attacks),
    missing,
    wrong,
    unchecked: [...hidden].sort((a, b) => a - b),
  };
}
