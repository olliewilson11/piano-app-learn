import { el } from './dom.js';
import { getPiece } from '../store/db.js';
import { ScoreView } from '../score/view.js';
import { measures, arrange, versionID } from '../score/arrange.js';
import { noteNames } from './note-names.js';
import { historyLog } from '../store/history.js';
import { completions, guidedCourse } from './courses.js';
import { loadPiano, playSteps, primePlayback, stopPlayback } from '../audio/playback.js';

export async function analyse(source) {
  const box = el('div', { className: 'library-proof', attrs: { 'aria-hidden': 'true' } });
  document.body.append(box);
  try {
    const view = new ScoreView(box);
    const steps = await view.load(source);
    return { steps, bars: measures(view) };
  } finally {
    box.remove();
  }
}
export async function readScore(p, v, inspect = false) {
  let source;
  if (v.file) {
    const response = await fetch(new URL('../../pieces/' + v.file, import.meta.url));
    if (!response.ok) throw Error('Unavailable');
    source = await response.blob();
  } else {
    const saved = await getPiece(p.id, true);
    source = saved.source;
    p.plan = saved.plan;
  }
  let data;
  if (v.variant || inspect) data = await analyse(source);
  if (v.variant) {
    source = arrange(data.bars, v.variant, p.plan);
    if (inspect) data = await analyse(source);
  }
  return {
    id: versionID(p, v),
    title: v.label ? p.title + ': ' + v.label : p.title,
    source,
    ...(inspect ? data : {}),
  };
}

export function studyLessons(score, plan) {
  const { bars, id } = score,
    lessons = [];
  const add = (a, b, hand, title, tip) => {
    const notes = bars
      .slice(a, b)
      .flatMap((bar) => bar.events)
      .map((e) =>
        e.notes.filter((n) => hand === 'both' || n.staff === (hand === 'left' ? 1 : 0)).map((n) => n.midi),
      )
      .filter((ns) => ns.length);
    if (!notes.length) return;
    const first = noteNames(notes[0]);
    const chord = notes.find((ns) => ns.length > 1);
    const repeats = notes.find((ns, i) => i > 0 && ns.length === 1 && ns[0] === notes[i - 1][0]);
    const leap = notes.findIndex((ns, i) => i > 0 && Math.abs(ns[0] - notes[i - 1][0]) >= 5);
    const hint = chord
      ? ' Prepare ' + noteNames(chord) + ' together.'
      : leap > 0
        ? ' Look ahead from ' + noteNames(notes[leap - 1]) + ' to ' + noteNames(notes[leap]) + '.'
        : repeats
          ? ' Release ' + noteNames(repeats) + ' fully before repeating it.'
          : '';
    lessons.push({
      id: id + '#auto' + lessons.length,
      start: a + 1,
      end: b,
      hand,
      title,
      number: lessons.length + 1,
      tip: 'Start on ' + first + '. ' + tip + hint,
    });
  };
  let start = 0;
  while (start < bars.length) {
    let end = start,
      attacks = 0;
    const goal = plan?.span || 4;
    while (end < bars.length && end - start < goal && attacks < 20) {
      attacks += bars[end].events.length;
      end++;
    }
    const notes = bars.slice(start, end).flatMap((b) => b.events.flatMap((e) => e.notes));
    const right = notes.some((n) => n.staff === 0),
      left = notes.some((n) => n.staff === 1);
    const phrase = plan?.cues?.[start];
    const join = bars
      .slice(start, end)
      .flatMap((b) => b.events)
      .find((e) => e.notes.some((n) => n.staff === 0) && e.notes.some((n) => n.staff === 1));
    const landing = join
      ? ' Align ' + noteNames(join.notes.map((n) => n.midi)) + ' before moving on.'
      : ' Count the rests between hands.';
    if (right)
      add(
        start,
        end,
        'right',
        'Shape the melody',
        phrase || 'Listen first. Sing the opening, then match it one note at a time.',
      );
    if (left)
      add(start, end, 'left', 'Place the bass', 'Count aloud and prepare each change while the last note rings.');
    if (left && right)
      add(start, end, 'both', 'Put the hands together', 'Keep the melody above a lighter bass.' + landing);
    start = end;
  }
  if (lessons.length > 1)
    add(0, bars.length, 'both', 'Play through', 'Connect the sections without pausing between phrases.');
  lessons.forEach((lesson, i) => {
    lesson.next = lessons[i + 1];
    lesson.total = lessons.length;
  });
  return lessons;
}

export function songTools(host, open) {
  let active = null,
    serial = 0;
  const dialog = el('dialog', { className: 'study-panel', attrs: { 'aria-label': 'Song course' } });
  host.append(dialog);
  function stop() {
    serial++;
    if (active) {
      stopPlayback();
      active.textContent = active.dataset.previewLabel || 'Preview';
      active.setAttribute('aria-pressed', 'false');
      active = null;
    }
  }
  async function preview(p, v, b, lesson = null) {
    const same = b === active;
    stop();
    if (same) return;
    const token = serial;
    active = b;
    b.dataset.previewLabel = lesson ? 'Hear passage' : 'Preview';
    b.textContent = 'Stop';
    b.setAttribute('aria-pressed', 'true');
    try {
      primePlayback();
      const [score] = await Promise.all([
        readScore(p, v, true),
        Promise.race([loadPiano(), new Promise((resolve) => setTimeout(resolve, 600))]),
      ]);
      if (token !== serial) return;
      const bpm = lesson?.bpm || p.bpm || 84;
      const clip = lesson
        ? score.steps.filter((s) => s.bar >= lesson.start - 1 && s.bar < lesson.end)
        : score.steps
            .filter((s) => ((s.at - score.steps[0].at) * 240) / bpm < 16)
            .map((s) => ({ ...s, notes: s.notes.map((n) => ({ ...n, duration: Math.min(0.5, n.duration) })) }));
      await playSteps(clip, { bpm, hand: lesson?.hand });
      if (token === serial) stop();
    } catch {
      if (token === serial) {
        stop();
        b.textContent = 'Retry preview';
      }
    }
  }
  dialog.onclose = stop;
  async function teach(p, v) {
    stop();
    const token = serial;
    const title = el('h2', { textContent: p.title });
    const body = el('div', { textContent: 'Reading the score…', attrs: { role: 'status' } });
    dialog.replaceChildren(
      el('button', { className: 'bar-button', textContent: 'Close', onclick: () => dialog.close() }),
      title,
      body,
    );
    dialog.showModal();
    try {
      const score = await readScore(p, v, true);
      if (token !== serial) return;
      const course = guidedCourse(score.id);
      const done = completions();
      const attempts = historyLog().filter((e) => e.lesson?.startsWith(score.id + '#'));
      const last = attempts[0];
      // Some returning learners have a score-generated path on an edition
      // which also has written lessons. Keep the original IDs and both paths.
      const hasAuto = attempts.some((e) => e.section) ||
        Object.keys(done).some((id) => id.startsWith(score.id + '#auto'));
      const path = el('select', { attrs: { 'aria-label': 'Lesson plan' } }, [
        el('option', { value: 'written', textContent: course?.title || 'Guided lessons' }),
        el('option', { value: 'auto', textContent: 'Section by section' }),
      ]);
      if (last?.section || (hasAuto && !last && !course?.lessons.some((l) => done[l.id]))) path.value = 'auto';
      const chapters = el('div');
      const listen = el('button', {
        className: 'bar-button',
        textContent: 'Listen',
        onclick: () => {
          primePlayback();
          loadPiano();
          dialog.close();
          open(p, v, true, null, null, null, null, null, score);
        },
      });
      const showLessons = () => {
        const written = course && path.value === 'written';
        const lessons = written ? course.lessons : studyLessons(score, p.plan);
        const previous = attempts.find((e) => Boolean(e.section) === !written);
        const resume = lessons.find((l) => l.id === previous?.lesson);
        const next = (previous?.lessonPassed ? resume?.next : resume) || lessons.find((l) => !done[l.id]);
        const count = lessons.filter((l) => done[l.id]).length;
        chapters.replaceChildren(
          el('p', {
            textContent:
              (v.label || v.level || 'Original') +
              ' · ' +
              count +
              ' / ' +
              lessons.length +
              ' complete · Aim for 80% accuracy in Note by note mode.',
          }),
          ...lessons.map((l) =>
            el('div', { className: 'chapter' }, [
              el('div', {}, [
                el('strong', { textContent: l.number + '. ' + l.title }),
                el('p', {
                    textContent: (l.start === l.end ? 'Bar ' + l.start : 'Bars ' + l.start + '–' + l.end) +
                      ' · ' + l.hand + ' · ' + l.tip,
                  }),
              ]),
              el('button', {
                className: l === next ? 'primary' : 'bar-button',
                textContent: l === next ? 'Start lesson' : done[l.id] ? 'Replay' : 'Try',
                onclick: () => {
                  dialog.close();
                  open(p, v, false, null, l.hand, null, 52, l, score);
                },
              }),
            ]),
          ),
        );
        chapters.querySelector('button.primary')?.scrollIntoView({ block: 'nearest' });
      };
      path.onchange = showLessons;
      body.replaceChildren(
        el('div', { className: 'study-heading' }, [
          course && hasAuto ? path : el('strong', { textContent: course?.title || 'Guided song practice' }),
          listen,
        ]),
        chapters,
      );
      showLessons();
    } catch {
      body.textContent = 'Could not prepare this course. Check the score or reconnect and try again.';
    }
  }
  return { preview, teach, stop };
}
