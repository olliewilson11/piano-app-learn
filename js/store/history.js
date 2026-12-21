// Local practice summaries only. No recordings or raw MIDI messages.
const key = 'practice-v1';
export function historyLog() {
  try {
    return JSON.parse(localStorage.getItem(key)) || [];
  } catch {
    return [];
  }
}
export function record(piece, hand, mode, bpm, summary) {
  const log = historyLog();
  const section =
    piece.lesson?.id.includes('#auto') || piece.lesson?.day ? { ...piece.lesson, next: undefined } : undefined;
  const entry = { section, id: piece.id, title: piece.title, hand, mode, bpm, ...summary, date: Date.now() };
  const last = log.find(
    (e) => e.id === piece.id && e.hand === hand && e.mode === mode && e.bpm === bpm && e.lesson === summary.lesson,
  );
  try {
    localStorage.setItem(key, JSON.stringify([entry, ...log].slice(0, 300)));
  } catch {}
  return { ...entry, previous: last?.accuracy };
}
export function weakBars(errors) {
  return Object.keys(errors)
    .map(Number)
    .sort((a, b) => errors[b] - errors[a] || a - b);
}
export function forget(id) {
  try {
    localStorage.setItem(key, JSON.stringify(historyLog().filter((e) => e.id !== id)));
  } catch {}
}
export function clearHistory() {
  localStorage.removeItem(key);
}
