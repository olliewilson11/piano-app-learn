import { pianoXml } from './midi.js';

export const levels = ['Beginner', 'Easy', 'Intermediate', 'Advanced'];
export const versionID = (p, v) => (p.id || 'library:' + v.file) + (v.variant ? '@' + v.variant : '');
export function editions(p) {
  if (p.versions) return p.versions;
  if (['Scales', 'Arpeggios'].includes(p.genre)) return [p];
  const variants = levels
    .filter((l) => l !== p.level)
    .map((level) => ({ ...p, variant: level, level, label: level }));
  return [p, ...variants];
}

// The source score remains intact. Derive separate, quantised practice editions in written order.
export function measures(view) {
  const bars = view.osmd.Sheet.SourceMeasures.map((m) => ({
    beats: m.ActiveTimeSignature?.Numerator || 4,
    unit: m.ActiveTimeSignature?.Denominator || 4,
    width: Math.max(1, Math.round(m.Duration.RealValue * 16)),
    start: m.AbsoluteTimestamp.RealValue,
    events: [],
  }));
  const seen = new Set();
  for (const step of view.steps) {
    const bar = bars[step.bar];
    if (!bar) continue;
    const at = Math.min(bar.width - 1, Math.max(0, Math.round((step.t - bar.start) * 16)));
    const key = step.bar + '/' + at;
    if (seen.has(key)) continue;
    seen.add(key);
    bar.events.push({ at, notes: step.notes });
  }
  return bars;
}
export function arrange(bars, level, plan) {
  let start = 0;
  const result = [];
  for (const [i, bar] of bars.entries()) {
    const events = bar.events;
    const right = events.filter((e) => e.notes.some((n) => !n.staff));
    const top = right.length ? right : events;
    const low = events.flatMap((e) => e.notes.filter((n) => n.staff)).map((n) => n.midi);
    const put = (staff, n, at, length) => result.push({ staff, n, time: start + at, length });
    const pitches = new Set();
    let previous = -10;
    for (const [j, e] of top.entries()) {
      const pitch = Math.max(...e.notes.filter((n) => !right.length || !n.staff).map((n) => n.midi));
      if (level === 'Beginner' && e.at - previous < (plan?.simple?.[i] || 4)) continue;
      previous = e.at;
      const length = level === 'Beginner' ? Math.min(4, bar.width - e.at) : (top[j + 1]?.at ?? bar.width) - e.at;
      pitches.add(pitch);
      put(1, pitch, e.at, length);
      if (level === 'Advanced' && pitch >= 72 && e.at % 4 === 0) put(1, pitch - 12, e.at, length);
    }
    if (level !== 'Beginner' && events.length) {
      const base = low[0] ?? Math.min(...events[0].notes.map((n) => n.midi)) - 12;
      // Keep bass voicings below the right hand and borrow chord tones from the actual bass part.
      let root = 36 + ((((base - 36) % 12) + 12) % 12);
      if (root + 12 >= Math.min(...pitches)) root -= 12;
      const inner = low.map((n) => (n - root + 120) % 12).find((x) => x >= 3 && x <= 9);
      const bass = inner ? [root, root + inner, root + 12, root + inner] : [root, root + 12];
      const pattern =
        level === 'Easy'
          ? [0]
          : level === 'Intermediate'
            ? [0, Math.ceil(bar.width / 2)]
            : Array.from({ length: Math.ceil(bar.width / 2) }, (_, k) => k * 2);
      for (const [j, at] of pattern.entries()) {
        if (at >= bar.width) continue;
        const n = level === 'Easy' ? root + 12 : bass[j % bass.length];
        const length = (pattern[j + 1] ?? bar.width) - at;
        put(2, n, at, length);
        if (level === 'Advanced' && n === root && (!j || (plan?.patterns?.[i] === 'octaves' && at % 4 === 0)))
          put(2, root + 12, at, length);
      }
    }
    start += bar.width;
  }
  if (!result.length) throw Error('No playable notes');
  return pianoXml(result, 4, 4, bars);
}
