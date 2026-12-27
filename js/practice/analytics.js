// Retain aggregate counts only. Ignore idle gaps longer than twelve seconds.
export function practiceStats() {
  let last = null,
    chain = 0;
  const stats = { activeMs: 0, attempts: 0, correct: 0, longest: 0, missed: {}, extra: {} };
  return {
    stats,
    breakChain() { chain = 0; },
    // A phrase match can explain provisional misses against a stale
    // marker. Keep the practice time, but remove those grades entirely.
    retractMiss(v) {
      stats.attempts--;
      this.reassignExtras(v.wrong);
      for (const n of v.missing) {
        if (stats.missed[n] > 1) stats.missed[n]--;
        else delete stats.missed[n];
      }
    },
    // A second strike can identify the previous keys as part of the
    // music. Keep the missed target without also counting those keys as extras.
    reassignExtras(notes) {
      for (const note of notes) {
        if (stats.extra[note] > 1) stats.extra[note]--;
        else delete stats.extra[note];
      }
    },
    add(verdict, now) {
      if (last !== null && now - last <= 12000) stats.activeMs += Math.round(now - last);
      last = now;
      stats.attempts++;
      if (verdict.verdict === 'right') {
        stats.correct++;
        chain++;
      } else chain = 0;
      stats.longest = Math.max(stats.longest, chain);
      for (const [field, notes] of [
        ['missed', verdict.missing],
        ['extra', verdict.wrong],
      ])
        for (const n of notes) if (!verdict.unchecked.includes(n)) stats[field][n] = (stats[field][n] || 0) + 1;
    },
  };
}
export function timingStats(events, bpm) {
  const counts = { early: 0, late: 0, onTime: 0, silent: 0 };
  const missed = {};
  for (const e of events) {
    const checked = e.notes.filter((n) => !e.hidden.has(n));
    if (!checked.length) continue;
    for (const n of checked) if (!e.played.has(n)) missed[n] = (missed[n] || 0) + 1;
    const gap = e.onset - e.time;
    counts[
      e.onset === null
        ? 'silent'
        : Math.abs(gap) <= Math.min(150, 15000 / bpm)
          ? 'onTime'
          : gap < 0
            ? 'early'
            : 'late'
    ]++;
  }
  return { timing: counts, missed, activeMs: Math.round(events.at(-1)?.time || 0) };
}
export function aggregate(entries) {
  const bars = new Map(),
    notes = {},
    timing = { early: 0, late: 0, onTime: 0, silent: 0 };
  let ms = 0,
    chain = 0,
    attempts = 0;
  for (const e of entries) {
    ms += e.activeMs || 0;
    chain = Math.max(chain, e.longest || 0);
    attempts += e.attempts || 0;
    for (const k in timing) timing[k] += e.timing?.[k] || 0;
    for (const [n, count] of Object.entries(e.missed || {})) notes[n] = (notes[n] || 0) + count;
    for (const [bar, count] of Object.entries(e.errors)) {
      const id = JSON.stringify([e.id, e.hand, bar]);
      const item = bars.get(id) || { entry: e, bar: Number(bar), count: 0 };
      item.count += count;
      bars.set(id, item);
    }
  }
  return {
    ms,
    chain,
    attempts,
    timing,
    notes: Object.entries(notes).sort((a, b) => b[1] - a[1]),
    bars: [...bars.values()].sort((a, b) => b.count - a.count),
  };
}
