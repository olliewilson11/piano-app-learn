// Times are in milliseconds from the end of the count-in. A chord is one attack.
import { hiddenNotes } from '../listen/check.js';

export function timeline(steps, hand, bpm, acoustic = false) {
  const beat = 60000 / bpm;
  const events = [];
  for (const step of steps) {
    const own = (n) => hand === 'both' || n.staff === (hand === 'left' ? 1 : 0);
    const targets = step.notes.filter(own);
    if (!targets.length) continue;
    const notes = [...new Set(targets.map((n) => n.midi))];
    const sounding = [...step.sounding, ...step.notes.filter((n) => !own(n)).map((n) => n.midi)].filter(
      (n) => !notes.includes(n),
    );
    events.push({
      step,
      notes,
      sounding,
      targets,
      time: (step.at ?? step.t) * 4 * beat,
      hidden: acoustic ? hiddenNotes(notes) : new Set(),
      played: new Set(),
      onset: null,
      extra: 0,
    });
  }
  const start = events[0]?.time;
  for (const event of events) event.time -= start;
  return events;
}

export function nearest(events, ms) {
  if (!events.length) return null;
  let lo = 0,
    hi = events.length - 1;
  while (lo < hi) {
    const i = (lo + hi) >> 1;
    if (ms < (events[i].time + events[i + 1].time) / 2) hi = i;
    else lo = i + 1;
  }
  return Math.abs(events[lo].time - ms) <= 350 ? events[lo] : null;
}

export function strike(event, notes, ms) {
  for (const n of notes) {
    if (event.sounding.includes(n)) continue;
    event.onset ??= ms;
    if (event.notes.includes(n)) event.played.add(n);
    else event.extra++;
  }
}

export const percent = (n, total) => (total ? Math.round((100 * n) / total) : null);
export const timingWindow = (bpm) => Math.min(150, 15000 / bpm);
export function assess(events, bpm, extras = 0) {
  let correct = 0,
    total = extras,
    timely = 0,
    checked = 0,
    uncertain = 0;
  const errors = {},
    bars = new Set(),
    intervals = [];
  const tolerance = timingWindow(bpm);
  let previous;
  for (const e of events) {
    const { bar } = e.step;
    bars.add(bar);
    const required = e.notes.filter((n) => !e.hidden.has(n));
    uncertain += e.hidden.size;
    const hits = required.filter((n) => e.played.has(n)).length;
    total += required.length + e.extra;
    correct += hits;
    const onTime = e.onset !== null && Math.abs(e.onset - e.time) <= tolerance;
    if (required.length) {
      checked++;
      if (onTime) timely++;
      if (previous && previous.onset !== null && e.onset !== null && e.time > previous.time)
        intervals.push(Math.abs((e.onset - previous.onset) / (e.time - previous.time) - 1));
      previous = e;
    }
    if (hits < required.length || e.extra || (required.length && !onTime)) errors[bar] = (errors[bar] || 0) + 1;
  }
  return {
    accuracy: percent(correct, total),
    rhythm: percent(timely, checked),
    consistency:
      intervals.length >= 2
        ? Math.round(100 * Math.max(0, 1 - intervals.reduce((a, b) => a + b, 0) / intervals.length))
        : null,
    clean: bars.size - Object.keys(errors).length,
    bars: bars.size,
    errors,
    uncertain,
    extras,
    tolerance: Math.round(tolerance),
  };
}
