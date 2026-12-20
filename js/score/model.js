// Turns OpenSheetMusicDisplay's reading of a score into the steps the player waits for.
// Every note the app expects comes from this walk: there is no second parser.

const EPS = 1e-6;

/**
 * Walk the rendered score once with OSMD's cursor.
 * Returns { steps, handles }.
 *   steps    Step[]: { index, bar, t, at, notes: [{ midi, staff, key }], sounding: number[] }
 *            In playing order: a repeated passage appears once for each time it is played.
 *            t is the place in the written music and at the time in the order of playing, both in whole notes.
 *            A repeat takes t back; at keeps counting.
 *            sounding lists what may be heard besides the notes: notes still held, and grace notes.
 *   handles  Map from a note's key to the graphical notes that draw it: the struck note first,
 *            then any notes tied on from it.
 */
export function buildSteps(osmd) {
  const cursor = osmd.cursor;
  const steps = [];
  const handles = new Map();
  const keyOf = new Map();     // source note -> key of the struck note
  let held = [];               // { midi, until } for notes that may still be sounding
  let before = -Infinity;      // the time of the position before this one
  cursor.reset();
  while (!cursor.Iterator.EndReached) {
    const iterator = cursor.Iterator;
    const t = iterator.CurrentSourceTimestamp.RealValue;
    if (t < before - EPS) held = [];                      // the music went back for a repeat: what was held has ended
    before = t;
    const drawn = cursor.GNotesUnderCursor();
    const struck = [];
    const graces = [];           // grace notes written before this place: never asked for, but free to sound
    for (const entry of iterator.CurrentVoiceEntries) {
      for (const note of entry.Notes) {
        // A file can hold notes it does not print, such as a trill written out for a program's own playback.
        if (note.isRest() || note.PrintObject === false) continue;
        if (note.IsGraceNote) { graces.push(note.halfTone + 12); continue; }
        const handle = drawn.find((g) => g.sourceNote === note);
        const tie = note.NoteTie;
        if (tie && tie.StartNote !== note) {            // tied on from an earlier note: not struck again
          const key = keyOf.get(tie.StartNote);
          if (key !== undefined && handle) handles.get(key).push(handle);
          continue;
        }
        struck.push({ note, handle });
      }
    }
    if (struck.length > 0) {
      const index = steps.length;
      held = held.filter((h) => h.until > t + EPS);
      const sounding = [...new Set([...held.map((h) => h.midi), ...graces])].sort((a, b) => a - b);
      const notes = struck.map(({ note, handle }, position) => {
        const key = `${index}:${position}`;
        const midi = note.halfTone + 12;
        keyOf.set(note, key);
        handles.set(key, handle ? [handle] : []);
        const duration = (note.NoteTie ? note.NoteTie.Duration : note.Length).RealValue;
        held.push({ midi, until: t + duration });
        return { midi, duration, staff: Math.min(note.ParentStaff.idInMusicSheet, 1), key };
      });
      steps.push({ index, bar: iterator.CurrentMeasureIndex, t, at: iterator.CurrentEnrolledTimestamp.RealValue, notes, sounding });
    }
    cursor.next();
  }
  cursor.reset();
  return { steps, handles };
}
