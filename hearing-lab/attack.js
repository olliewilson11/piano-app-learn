// A chord in a phrase needs a different check from an isolated chord.
// Resonating strings can be much louder than the keys being struck.
// The model's attack scores and the spectrum use the same sample clock.
const frequency = key => 440 * 2 ** ((key - 69) / 12);
const partials = [12, 19, 24, 28, 31, 34, 36];
function peakAt(window, hz) {
  return (window.peaks ?? []).reduce((best, p) =>
    p.a > (best?.a ?? 0) && Math.abs(1200 * Math.log2(p.f / hz)) < 30 ? p : best, null);
}
export const amplitude = (window, hz) => peakAt(window, hz)?.a ?? 0;
const active = (frames, key) => frames.some(f => f.active?.includes(key) || f.notes.includes(key));

// The upper key needs two prominent components in both the attack and
// the sustain. For a weak model estimate also require evidence of the
// lower string through its odd harmonics.
export function dominantOctave(low, at, peaksAt, weak = false) {
  for (const sound of [peaksAt(at), peaksAt(at + 96)]) {
    const [first, upper, third, second, fifth] = [1, 2, 3, 4, 5].map(i =>
      amplitude(sound, frequency(low) * i));
    const neighbours = Math.max(third, fifth, .2 * upper);
    if (upper <= (weak ? 2 : 1.4) * first || second <= (weak ? 1.5 : 1) * neighbours) return false;
    if (weak && third < .05 * upper) return false;
  }
  return true;
}

export function peak(frames, key) {
  return frames.reduce((best, frame) => {
    const score = frame.confidence[key] || 0;
    return score > best.score ? { score, at: frame.at } : best;
  }, { score: 0, at: -Infinity });
}

// An upper attack can peak just below the model's hard threshold
// in either of the first two frames. Never infer an octave from the
// bass frame alone or overturn a graded miss.
export function softUpper(low, reading, frames, peaksAt, bass = peak(frames, low), upper = peak(frames, low + 12)) {
  const high = low + 12;
  return reading.type === 'overlap' && !reading.verdict && !reading.extra &&
    reading.heard.length === 1 && reading.heard[0] === low && !reading.missing?.includes(high) &&
    bass.score >= .8 && upper.score >= .30 && upper.at >= bass.at && upper.at <= bass.at + 34 &&
    frames.every(f => f.notes.every(k => k === low) && !f.active?.includes(high)) &&
    frames.some(f => f.at === bass.at && f.notes.includes(low) && f.confidence[high] >= .03) &&
    frames.some(f => f.at > bass.at && f.at <= bass.at + 34 && f.active?.includes(low) &&
      f.confidence[high] >= .1) &&
    dominantOctave(low, bass.at, peaksAt, true);
}

// On the bass string, partials 4 and 8 coincide with the upper
// octave's second and fourth harmonics. Only trust a dip when we can
// hear its neighbours on both sides. A missing band is inconclusive.
export function octaveLevels(low, sound) {
  if (!sound?.peaks?.length) return;
  const top = Math.max(...sound.peaks.map(p => p.a));
  const hz = frequency(low);
  const level = n => amplitude(sound, n * hz) / top;
  const third = level(3), fifth = level(5), seventh = level(7), ninth = level(9);
  if (third <= .1 || fifth <= .1 || seventh <= .04 || ninth <= .04) return;
  return { second: level(2), fourth: level(4), eighth: level(8),
    aroundFourth: Math.sqrt(third * fifth), aroundEighth: Math.sqrt(seventh * ninth) };
}

// A recent solo strike on the same bass can be a reference for a
// disputed octave. The upper key contributes only to even multiples of
// the bass. Match the level using odd partials, then check the changes
// in the even ones twice, through the attack and into the sustain.
function octaveChange(low, prior, bass, peaksAt) {
  const hz = frequency(low);
  function profile(sound) {
    if (!sound?.peaks?.length) return;
    const top = Math.max(...sound.peaks.map(p => p.a));
    const levels = h => h.map(i => amplitude(sound, hz * i) / top);
    const odd = levels([1, 3, 5, 7]);
    if (odd[0] < .15 || !odd.slice(1).some(v => v >= .08)) return;
    return { odd, even: levels([2, 4, 6, 8]) };
  }
  function compare(offset) {
    const a = profile(peaksAt(prior.at + offset)), b = profile(peaksAt(bass.at + offset));
    if (!a || !b) return;
    const gain = Math.hypot(...b.odd) / Math.hypot(...a.odd);
    const change = name => b[name].map((v, i) => v - gain * a[name][i]);
    const error = Math.hypot(...change('odd'));
    if (error > .08) return;
    const even = change('even');
    if (even.filter(v => Math.abs(v) > Math.max(.04, 2 * error)).length >= 2 &&
        Math.max(...even) > .04 && Math.hypot(...even) > .10) return 'added';
    if (a.even[0] > .15 && a.even.slice(1).some(v => v > .08) &&
        Math.hypot(...even) < .10 && Math.max(...even) < Math.max(.025, 2 * error)) return 'same';
  }
  const start = compare(0);
  if (start === 'added' && compare(85) === 'added') return 'added';
  if (start === 'same' && compare(85) !== 'added') return 'same';
}

// A recent bass attack gives a reference when the model also
// reports its octave. Check for a drop of more than 6 dB in both
// upper components relative to the fundamental of the bass.
function weakerOctave(low, prior, bass, peaksAt) {
  const hz = frequency(low);
  const before = peaksAt(prior.at);
  if (!before?.peaks?.length) return false;
  const reference = amplitude(before, hz);
  if (reference < .1 * Math.max(...before.peaks.map(p => p.a))) return false;
  return [bass.at, bass.at + 96].every(t => {
    const now = peaksAt(t);
    if (!now?.peaks?.length) return false;
    const level = amplitude(now, hz);
    return [2, 4].every(h => {
      const upper = amplitude(now, hz * h);
      return upper > 0 && 2 * upper * reference < level * amplitude(before, hz * h);
    });
  });
}

export function firstAttack(reading, frames) {
  return frames.find(f => f.at >= reading.at + 70 && f.at <= reading.at + 235 &&
    f.notes.some(n => f.confidence[n] >= .4));
}

export function inPhrase(keys, reading, frames, peaksAt) {
  const first = firstAttack(reading, frames);
  if (!first || !peaksAt) return;
  const previous = frames.filter(f => f.at >= first.at - 480 && f.at < first.at - 34);
  // Preserve the isolated, hand-by-hand check for a cold start and for
  // widely separated hands. Don't combine attacks belonging to a retry.
  if (!previous.some(f => f.notes.length || f.active?.length)) return;
  // Look back across the phrase for context. Use only recent sustain
  // reports to decide whether this particular key is still ringing.
  const recent = previous.filter(f => f.at >= first.at - 130);
  const group = frames.filter(f => f.at >= Math.max(reading.at + 70, first.at - 34) &&
    f.at <= first.at + 165);
  const late = frames.some(f => f.at > first.at + 165 && f.at <= first.at + 320 &&
    f.notes.some(n => keys.includes(n) && !group.some(g => g.notes.includes(n))));
  if (late) return;
  const attack = key => group.find(f => f.notes.includes(key) && f.confidence[key] >= .5);
  const strikes = [...new Set(group.flatMap(f => f.notes))];
  let before, after, later;
  function readSpectra() {
    before ??= peaksAt(first.at - 210);
    after ??= peaksAt(first.at);
    later ??= peaksAt(first.at + 115);
  }
  function partialsAt(n) {
    readSpectra();
    const f = frequency(n);
    const top = Math.max(1e-10, ...(after.peaks || []).map(p => p.a));
    return [1, 2, 3, 4, 5].map(i => {
      const now = amplitude(after, f * i);
      const prior = amplitude(before, f * i);
      const tail = amplitude(later, f * i);
      const level = Math.max(now, tail) / top;
      return { present: now > 0 || tail > 0, rising: Math.max(now, tail) > prior * 1.6, level };
    });
  }

  // Compare the same partial across two windows. A swelling overtone
  // belonging to another struck string cannot confirm a separate key.
  function stablePartials(n) {
    readSpectra();
    if (!before.peaks || !after.peaks?.length || !later.peaks?.length) return;
    const top = Math.max(...after.peaks.map(p => p.a), ...later.peaks.map(p => p.a));
    const voices = strikes.filter(k => k !== n);
    let sustained = 0, rising = 0, body = false, strong = false;
    const hz = frequency(n);
    for (let i = 1; i <= 9 && hz * i < 5900; i++) {
      if (!independentPartial(n, i, voices)) continue;
      const a = peakAt(after, hz * i), b = peakAt(later, hz * i);
      if (!a || !b || Math.abs(1200 * Math.log2(a.f / b.f)) >= 15) continue;
      const low = Math.min(a.a, b.a);
      if (low < .02 * top) continue;
      sustained++;
      if (low < 1.4 * amplitude(before, hz * i)) continue;
      rising++;
      if (i <= 3) body = true;
      if (low > .05 * top) strong = true;
    }
    return { sustained, rising, attack: rising >= 2 && body && strong };
  }
  // A lower string can explain every partial of a ringing upper key.
  // Look for a stable line continuing from well before the new attack.
  function continues(n) {
    readSpectra();
    const earlier = peaksAt(first.at - 320);
    if (!earlier.peaks?.length || !before.peaks?.length || !after.peaks?.length || !later.peaks?.length) return false;
    const top = Math.max(...after.peaks.map(p => p.a), ...later.peaks.map(p => p.a));
    const hz = frequency(n);
    for (let i = 1; i <= 9 && i * hz < 5900; i++) {
      const trace = [earlier, before, after, later].map(w => peakAt(w, hz * i));
      if (trace.some(p => !p || p.a < .025 * top)) continue;
      const f = trace.map(p => p.f);
      if (Math.max(...f) - Math.min(...f) > 1.5) continue;
      if (Math.max(trace[2].a, trace[3].a) <= 1.3 * Math.max(trace[0].a, trace[1].a)) return true;
    }
    return false;
  }
  function sustainedBefore(n) {
    const prior = previous.filter(f => f.at >= first.at - 352);
    // The worker omits silent frames. A gap can hide a release. Allow
    // for tuning correction on the 32 ms clock and the attack guard.
    return prior.length >= 8 && first.at - prior.at(-1).at <= 70 &&
      prior.every((f, i) => (!i || f.at - prior[i - 1].at <= 35) && f.active?.includes(n) && !f.notes.includes(n));
  }
  // The model can sustain a spurious upper octave after a simultaneous
  // attack. Check whether the lower string's first and third partials
  // still dominate both apparent components of the upper key.
  function bassDominates(low, at) {
    const hz = frequency(low);
    const pair = [peaksAt(at), peaksAt(at + 96)];
    if (pair.every(s => {
      const [a, b, c, d] = [1, 2, 3, 4].map(i => amplitude(s, i * hz));
      return b > 0 && d > 0 && a > 1.5 * b && c > d;
    })) return true;
    // The second partial can be louder than the bass fundamental.
    // Check that the fourth and eighth are both weak despite clear
    // neighbouring harmonics, in both windows of the same strike.
    return pair.every(s => {
      const levels = octaveLevels(low, s);
      return levels && levels.second >= .25 && levels.fourth < .3 * levels.second &&
        !levels.eighth && amplitude(s, hz) > .5 * amplitude(s, 2 * hz);
    });
  }
  // Another played string might already account for the same harmonic.
  function otherOrigin(key, onset) {
    return keys.some(k => k !== key - 19 && partials.includes(key - k) && attack(k)?.at <= onset.at);
  }
  // A model-only pitch can flash up with the key noise and disappear.
  // Keep short, genuine staccato notes unless every requested key has
  // its own sustained attack and the disputed pitch leaves no trace.
  function briefExtra(key) {
    if (reading.wrong?.includes(key) || reading.heard?.includes(key)) return false;
    const start = attack(key);
    if (!start) return false;
    const following = group.filter(f => f.at > start.at);
    if (following.length < 2 || following.filter(f => f.active?.includes(key)).length >= 2) return false;
    const sustained = keys.every(k => {
      const onset = attack(k);
      return onset && group.filter(f => f.at >= onset.at && f.active?.includes(k)).length >= 4;
    });
    if (!sustained) return false;
    later ??= peaksAt(first.at + 115);
    if (!later?.peaks?.length) return false;
    const top = Math.max(...later.peaks.map(p => p.a));
    return ![1, 2, 3, 4, 5].some(h => independentPartial(key, h, keys) &&
      amplitude(later, h * frequency(key)) >= .06 * top);
  }
  const heard = [], unresolved = [], unexpected = [];
  const candidates = new Set([...keys, ...(reading.wrong ?? []), ...strikes]);
  for (const n of candidates) {
    const scores = group.map(f => f.confidence[n] || 0);
    const peak = Math.max(...scores);
    const ringing = active(recent, n);
    const upper = keys.some(k => partials.includes(n - k));
    const lower = keys.some(k => partials.includes(k - n));
    if (keys.includes(n)) {
      let found = peak >= .5;
      const fifth = keys.includes(n - 19);
      const bass = fifth ? attack(n - 19) : null;
      if (ringing && fifth && peak < .85) {
        const harmonics = partialsAt(n);
        // G4 above C3 can be a bass overtone. A fresh G4 attack
        // leading the bass cannot have been caused by that bass.
        const onset = attack(n);
        const leading = bass && onset && onset.at < bass.at && !otherOrigin(n, onset) && harmonics[0].rising;
        found = leading || (peak >= .3 && (harmonics[0].rising || peak > .5) &&
          harmonics[2].level >= .05 && harmonics.filter(p => p.rising).length >= 2);
      } else if (!found && peak >= .01) {
        const harmonics = partialsAt(n);
        const rising = harmonics.filter(p => p.rising).length;
        const corroborated = scores.filter(s => s >= .005).length > 1;
        const fundamental = harmonics[0];
        const third = harmonics[2];
        const strongThird = third.rising && third.level > .25;
        if (ringing && !upper && peak < .10) {
          // A soft repeated key can lead the louder fingers. Recover at
          // most one, with two onset frames and its own rising fundamental.
          found = keys.length > 1 && peak >= .06 && group[scores.indexOf(peak)].at <= first.at &&
            scores.filter(s => s >= .04).length >= 2 && fundamental.rising && rising >= 3 &&
            keys.every(k => k === n || attack(k)) && independentPartial(n, 1, strikes.filter(k => k !== n));
        } else if (ringing && lower && !upper && peak < .35) {
          found = rising >= 2 && fundamental.present;
        } else if (ringing) {
          found = peak >= .35 || (peak >= .10 && rising >= 2 && fundamental.present) ||
            (upper && peak >= .18 && fundamental.rising);
        } else if (fifth) {
          // The third partial of the bass alone can look like G4 over C3.
          const risingFifth = peak >= .18 && fundamental.rising && harmonics[2].rising && harmonics[2].level > .06 && rising >= 3;
          // A quiet pitch peaking in the bass frame needs the acoustic
          // pattern too. Adjacent low confidence alone can be resonance.
          const sameFrame = bass && group[scores.indexOf(peak)] === bass;
          found = corroborated && ((!sameFrame && peak >= .3) || risingFifth);
        } else {
          found = peak >= .22 ||
            (upper && corroborated && strongThird) ||
            (fundamental.present && corroborated && (fundamental.rising || peak >= .06)) || (rising >= 2 && peak >= .03 && !lower);
        }
        // Even without an octave in the score, two different strings can
        // share several partials. Don't count a swell explained entirely
        // by other strikes as evidence of a fresh, weak attack.
        if (found && !upper && rising >= 2 && (lower || (ringing && peak < .30))) {
          const voices = strikes.filter(k => k !== n);
          const floor = ringing && lower && peak < .35 ? .04 : 0;
          found = harmonics.some((p, i) => p.rising && p.level > floor && independentPartial(n, i + 1, voices));
        }
        // Octave resonance can leave a trail of small onset estimates
        // without the model ever hearing a sustained note. Require two
        // readings and enough total support. Preserve a clear rise in
        // the fundamental or third partial, or a broader rise that
        // includes a quieter third partial.
        if (found && !ringing && (keys.includes(n - 12) || keys.includes(n + 12)) && !active(group, n)) {
          const support = scores.reduce((sum, score) => sum + score, 0);
          const strongFundamental = fundamental.rising && fundamental.level > .25;
          const broadRise = rising >= 3 && third.rising && third.level >= .05;
          found = corroborated && (support >= .08 || strongFundamental || strongThird || broadRise);
        }
      }
      // In a bare octave every harmonic of the upper note can come
      // from the bass. A burst of onset scores with only the bass
      // sounding cannot establish that a second key was played.
      if (keys.length === 2 && upper && keys.includes(n - 12)) {
        const bass = attack(n - 12);
        if (bass && group.some(f => f.active?.includes(n - 12))) {
          found = found && active(group, n);
          // The model can also report the overtone as an attack for
          // one frame. When the acoustic listener heard only the bass,
          // check for continued sound as for an isolated octave.
          if (found && peak < .9 && attack(n)?.at === bass.at && reading.heard.length === 1 &&
              reading.heard[0] === n - 12) {
            found = group.filter(f => f.at > bass.at && f.at <= bass.at + 96 && f.active?.includes(n)).length >= 2;
            if (found && peak < .8 && bass.confidence[n - 12] >= .9 && reading.type === 'overlap' &&
                bassDominates(n - 12, bass.at)) found = false;
          }
          const high = attack(n);
          if (peak < .9 && peak >= .01 && !ringing &&
              (!high || (high.at >= bass.at && high.at <= bass.at + 66))) {
            // A short rest can leave the previous chord in the phrase
            // history. Reuse the isolated octave check only after a clear
            // break in both the model and the microphone. A matching
            // earlier bass profile below can still veto the upper key.
            if (!high && peak >= .3 && bass === first &&
                !previous.some(f => f.at >= bass.at - 210 && (f.notes.length || f.active?.length)) &&
                softUpper(n - 12, reading, group, peaksAt)) {
              const quiet = peaksAt(bass.at - 210)?.peaks;
              const level = amplitude(peaksAt(bass.at), frequency(n));
              if (quiet && quiet.every(p => p.a < .1 * level)) found = true;
            }
            const prior = frames.findLast(f => f.at <= bass.at - 300 && f.at >= bass.at - 1000 &&
              f.notes.length === 1 && f.notes[0] === n - 12 && f.confidence[n - 12] >= .8);
            if (prior && !active(frames.filter(f => Math.abs(f.at - prior.at) <= 96), n)) {
              if (high && found && peak < .8 && bass.confidence[n - 12] >= .9 &&
                  reading.type === 'overlap' && reading.heard.length === 1 && reading.heard[0] === n - 12 &&
                  weakerOctave(n - 12, prior, bass, peaksAt)) found = false;
              const change = !high || high.at <= bass.at + 34 ? octaveChange(n - 12, prior, bass, peaksAt) : null;
              if (change === 'same') found = false;
              if (change === 'added' && bass.confidence[n - 12] >= .8) found = true;
            }
          }
        }
      }
      // A recovered attack can come from the upper triad ringing on.
      // If it supplies the bass's second, third and fifth partials,
      // even a moderate bass estimate needs a lasting independent peak.
      // Apply the same test to faint estimates on any disputed chord.
      if (found && !upper && peak < .5 && keys.length > 1 && !active(group, n) &&
          !reading.heard.includes(n) && group.some(f => Array.isArray(f.active))) {
        const sharedBass = reading.recovered && keys.includes(n + 12) && strikes.includes(n + 12) &&
          !independentPartial(n, 3, strikes) && !independentPartial(n, 5, strikes);
        if ((peak < .1 || sharedBass) && stablePartials(n)?.sustained === 0) found = false;
      }
      if (found && keys.length > 1 && ringing && peak < .25 && !reading.heard.includes(n) &&
          sustainedBefore(n) && (upper ? continues(n) : stablePartials(n)?.rising === 0)) found = false;
      (found ? heard : unresolved).push(n);
    } else {
      // A real extra may be struck again under pedal. Require the
      // model attack, continued activity and two growing partials.
      const start = keys.length > 1 && !upper && peak >= .5 && attack(n);
      if (start && group.filter(f => f.at >= start.at && f.active?.includes(n)).length >= 3 &&
          stablePartials(n)?.attack) {
        unexpected.push(n);
        continue;
      }
      if (keys.length > 1 && !ringing && !lower && !upper && peak >= .5 && peak < .9 && briefExtra(n)) continue;
      // A real extra strike can be quieter than the note still ringing.
      // Reserve this model-only veto for separated pitches. An adjacent
      // key can bleed into a ringing neighbour and still needs the
      // acoustic checks below. Earlier sustain cannot confirm a new hit.
      if (keys.length > 1 && ringing && !lower && !upper && peak >= .8 &&
          keys.every(k => Math.abs(k - n) > 1)) {
        const onset = attack(n);
        if (onset && group.some(f => f.at > onset.at && f.active?.includes(n))) {
          unexpected.push(n);
          continue;
        }
      }
      if (keys.length > 1 && upper) {
        // The same ordering matters for a key outside the score. A
        // leading upper note can be real even when the lower strings
        // later account for most of its harmonic energy.
        const linked = keys.filter(k => partials.includes(n - k));
        const onset = attack(n);
        const bass = keys.includes(n - 19) && attack(n - 19);
        const grows = () => partialsAt(n).filter(p => p.rising).length >= 2;
        const separate = onset === first && peak >= .6 && linked.some(k => attack(k)?.at > first.at) &&
          !linked.some(k => first.confidence[k] >= .4) && grows();
        const upperAttack = bass && onset && !otherOrigin(n, onset) &&
          ((onset.at < bass.at && (!ringing || partialsAt(n)[0].rising)) || (peak >= .9 && grows()));
        // Two estimates can peak a frame apart during a single attack.
        // Check that each peak is clear of the other before calling an
        // extra octave. The middle of a stack is especially ambiguous.
        const octaveBase = keys.includes(n - 12) && attack(n - 12);
        const extraOctave = octaveBase && onset && !ringing && !lower && onset.at !== octaveBase.at &&
          !(onset.confidence[n - 12] >= .4 || octaveBase.confidence[n] >= .4) &&
          peak >= .7 && group.some(f => f.at > onset.at && f.active?.includes(n)) && grows();
        if (separate || upperAttack || extraOctave) {
          unexpected.push(n);
          continue;
        }
      }
      // A previously held pitch can swell when the new keys are struck.
      // Require onset support before using a spectral extra as a veto.
      if (reading.wrong?.includes(n) && !upper && !lower) {
        const tone = partialsAt(n)[0];
        if (peak >= .25 || (!ringing && peak >= .03 && tone.rising && tone.level >= .1)) {
          unexpected.push(n);
          continue;
        }
      }
      if (peak < .5 || (upper && peak < .9 && keys.length > 1)) continue;
      const harmonics = partialsAt(n);
      const rising = harmonics.filter(p => p.rising).length;
      if (ringing && (rising < 2 || upper) && peak < .97) continue;
      if (peak >= .94 || (harmonics[0].present && (!ringing || peak > .68)) ||
          (!lower && rising >= 2 && !ringing)) unexpected.push(n);
    }
  }
  return { complete: !unresolved.length && !unexpected.length, heard, unresolved, unexpected, phrase: true };
}

function transient(source, hit) {
  const near = source.flux.filter(f => Math.abs(f.t * 1000 - (hit.at - 160)) <= 55);
  const peak = near.reduce((best, f) => f.v > (best?.v ?? 0) ? f : best, null);
  if (!peak || peak.v < source.fluxFloor / source.sensitivity || source.isReplay?.(peak.t)) return null;
  const levels = near.map(f => f.v).sort((a, b) => a - b);
  return peak.v > levels[levels.length >> 1] ? peak.t * 1000 : null;
}

// The streaming check sometimes folds a fresh attack into the tail of
// the preceding chord. Revisit a local peak only when there is a new
// model onset, an acoustic transient and no matching verdict. The delay
// allows even the last (469 ms) acoustic look to finish first.
export class AttackHistory {
  constructor() {
    this.checked = [];
    this.through = -Infinity;
  }

  mark(at) {
    this.checked = this.checked.filter(t => t >= at - 1400);
    this.checked.push(at);
  }

  align(source, frames, at) {
    // A release can fire the acoustic trigger ahead of the chord. Only
    // move the mark to a second transient when there was no model attack
    // on the first one. Leave a genuine two-hand spread alone.
    const hit = frames.find(f => f.at >= at + 70 && f.notes.length);
    if (!hit || hit.at <= at + 235 || hit.at > at + 320) return at;
    const adjusted = transient(source, hit);
    if (adjusted === null || this.checked.some(t => t !== at && Math.abs(adjusted - t) < 140)) return at;
    this.mark(adjusted);
    return adjusted;
  }

  missed(source, frames, through, since = 0, peaksAt, rejected) {
    const earliest = this.through;
    this.through = through - 416;
    this.checked = this.checked.filter(t => t >= through - 1400);
    const recovered = [];
    if (source.calibration || !source.flux.length) return recovered;
    const hits = frames.filter(f => f.notes.some(n => f.confidence[n] >= .45));
    for (const hit of hits) {
      if (hit.at <= earliest || hit.at > this.through || hit.at - 160 < since) continue;
      if (hits.some(f => f.at < hit.at && hit.at - f.at < 192)) continue;
      const at = transient(source, hit);
      if (at === null || at < since || this.checked.some(t => Math.abs(at - t) < 140)) continue;
      // A lone partial re-triggering during decay is not another chord.
      // It must not erase the previous result or fire on the next step.
      const pitches = new Set(hits.filter(f => f.at >= hit.at && f.at <= hit.at + 160).flatMap(f => f.notes));
      const single = pitches.size === 1;
      if (single && (!peaksAt || source.expected?.notes.length !== 1 || hit.confidence[hit.notes[0]] < .8)) continue;
      // A resonance can briefly drop out and get transcribed a second
      // time. Guard a repeat of a rejected chord, not unrelated attacks
      // under pedal. A new key or a release ends that ambiguity.
      const repeat = rejected && [...pitches].every(n => rejected.includes(n));
      const priorFrames = repeat && frames.filter(f => f.at >= hit.at - 240 && f.at < hit.at - 34);
      if (single || (repeat && peaksAt && [...pitches].every(n => active(priorFrames, n)))) {
        const prior = peaksAt(hit.at - 210);
        const body = peaksAt(hit.at);
        const rising = n => {
          const f = frequency(n);
          const fresh = h => amplitude(body, f * h) > 1.6 * amplitude(prior, f * h);
          return fresh(1) || [2, 3, 4, 5].filter(fresh).length >= 2;
        };
        if (![...pitches].some(rising)) continue;
      }
      this.mark(at);
      recovered.push(at);
    }
    return recovered;
  }
}

// A higher partial of one key can also be the fundamental of another.
export function independentPartial(note, order, others) {
  const hz = frequency(note) * order;
  return !others.some(k => {
    const ratio = hz / frequency(k);
    return Math.abs(1200 * Math.log2(ratio / Math.round(ratio))) < 30;
  });
}

// Piano attacks can throw a burst of neighbouring model pitches on a
// phone mic. A genuinely independent extra should have a fundamental
// or independent low partials after the initial key noise.
export function sustainedExtra(n, keys, at, peaksAt, { disputed = false } = {}) {
  if (!peaksAt) return true;
  const sound = peaksAt(at + 100);
  if (!sound?.peaks?.length) return true;
  const level = hz => amplitude(sound, hz);
  const top = Math.max(...sound.peaks.map(p => p.a));
  const f = frequency(n);
  if (level(f) >= .06 * top && (!disputed || independentPartial(n, 1, keys))) return true;
  return [2, 3, 4, 5].filter(h => independentPartial(n, h, keys) && level(h * f) > .04 * top).length >= 2;
}
