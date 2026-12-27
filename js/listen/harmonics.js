// Level of each partial, relative to the loudest peak. Match the windows
// in calibration and practice. Tuning is already applied to the spectrum.
export const bassKeys = [48, 50, 52, 53, 55, 57, 59, 36, 41, 43, 45];
export const windows = [145, 190];

export function harmonics(sound, key) {
  if (!sound?.peaks?.length) return null;
  const top = Math.max(...sound.peaks.map(p => p.a));
  if (!(top > 0)) return null;
  const hz = 440 * 2 ** ((key - 69) / 12);
  return Array.from({ length: 10 }, (_, i) => {
    let level = 0;
    for (const p of sound.peaks) {
      if (Math.abs(1200 * Math.log2(p.f / (hz * (i + 1)))) < 30) level = Math.max(level, p.a);
    }
    return Math.round(level / top * 1000) / 1000;
  });
}

// Odd partials are independent evidence of the lower string. The octave
// can only add to even partials. Compare both families separately so a
// loud shared peak alone can never establish that two strikes match.
function resembles(now, ref) {
  const odd = [0, 2, 4, 6, 8];
  if (odd.filter(i => Math.min(now[i], ref[i]) > .08).length < 2) return false;
  const strength = a => Math.hypot(...odd.map(i => a[i]));
  const scale = strength(now) / strength(ref);
  if (scale < .7 || scale > 1.35) return false;
  const change = now.map((x, i) => Math.abs(x - ref[i] * scale));
  // Activity confined to even partials is evidence for another key,
  // even if the overall difference from the reference is small.
  const evenChange = Math.hypot(...change.filter((_, i) => i % 2));
  if (evenChange > .025 + 2 * strength(change)) return false;
  return Math.hypot(...change) < .15 && change.every((v, i) => v < .055 + .11 * ref[i]);
}

function bassOnly(a) {
  const [one, two, three, four, five, six, seven, eight, nine] = a;
  // A strong second partial can look like an octave. Require dips at
  // both the fourth and sixth relative to the surrounding odd partials.
  if (two >= .9 && one > .15 && three > .15 && five > .08 && seven > .04 &&
      four < Math.min(three, .25 * two, 1.5 * five) && six < .5 * Math.min(five, seven)) return true;
  // With a phone that rolls off low frequencies, the fourth partial
  // can dominate. Require the lower string's odd series on both sides.
  return four >= .9 && two < .3 && three > .35 && five > .35 &&
    six < .5 * Math.min(three, five) && seven > .06 && nine > .1 && eight < .6 * Math.min(seven, nine);
}

// Only arbitrate an extra upper octave in the SAME attack frame as a
// single key already verified by both listeners. Never waive an octave
// required by the score, a second attack, or an independently loud extra.
export function bassOvertone(event, key, near, attack, unexpected, peaksAt, signatures) {
  if (!peaksAt || !attack || event.verdict !== 'right' || event.unchecked?.length || event.wrong?.length ||
      event.heard?.length !== 1 || event.heard[0] !== key || key < 36 || key >= 60 ||
      !(attack.confidence[key] >= .9) || !attack.notes.includes(key + 12) ||
      !(attack.confidence[key + 12] < .95) || unexpected.some(n => n !== key + 12) ||
      near.some(f => f.notes.some(n => n !== key && (n !== key + 12 || f !== attack)))) return false;
  const reference = signatures?.[key];
  return windows.every((offset, i) => {
    const levels = harmonics(peaksAt(event.strike * 1000 + offset), key);
    return levels && (bassOnly(levels) || (reference && resembles(levels, reference[i])));
  });
}
