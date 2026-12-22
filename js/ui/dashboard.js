import { pianoYear, yearEntry, yearReport } from './year-view.js';
import { yearStudy, yearTasks } from '../practice/piano-year.js';
import { editions, versionID } from '../score/arrange.js';
import { skillPractice } from './syllabus.js';
import { theory, theoryLog } from './theory.js';
import { readingPiece } from '../score/theory.js';
import { findLesson, guidedCourse } from './courses.js';
import { insights } from './insights.js';
import { el } from './dom.js';
import { historyLog, weakBars } from '../store/history.js';
import { modeName, scoreText } from './results.js';

const heading = (textContent) => el('h2', { textContent });
function row(title, subtitle, label, onclick, cover = 2, titleTag = 'strong') {
  return el('div', { className: 'task' }, [
    el('img', { src: 'art/' + cover + '.webp', alt: '' }),
    el('div', {}, [el(titleTag, { textContent: title }), el('small', { textContent: subtitle })]),
    el('button', { className: 'bar-button', textContent: label, onclick }),
  ]);
}
export function dashboard(page, pieces, open, navigate, topic, study, origin) {
  if (page === 'Piano year') return [pianoYear(topic, pieces, open, navigate, study)];
  if (page === 'Theory') return [theory(topic, pieces, open, navigate)];
  if (page === 'Skill') return [skillPractice(topic, pieces, open, navigate, study, origin)];
  const index = new Map();
  for (const p of pieces) for (const v of editions(p)) index.set(versionID(p, v), { p, v });
  const entries = historyLog().flatMap((e) => {
    if (!index.has(e.id)) {
      const p = readingPiece(e.id) || yearStudy(e.id);
      if (p) index.set(e.id, { p, v: p });
    }
    const match = index.get(e.id);
    if (!match) return [];
    // Show the current skill name for previously saved sight-reading attempts.
    return match.p.seed != null ? { ...e, title: match.p.title } : e;
  });
  const latest = entries.filter((e, i) => entries.findIndex((x) => x.id === e.id && x.hand === e.hand) === i);
  const recent = latest[0];
  // Keep legacy daily sessions in the statistics and reopen them as ordinary practice.
  const taskFor = (e) => yearTasks.get(e.lesson?.split('-repair-')[0]);
  const songLesson = (e) => e.lesson && !e.lesson.startsWith('year#') && !e.section?.day;
  const resume = (e, review = false, resumeBar = null) => {
    const { p, v } = index.get(e.id);
    if (songLesson(e) && !review) {
      const current = taskFor(e) || e.section || findLesson(e);
      if (current?.yearWeek && e.lesson.includes('-repair-'))
        return navigate('Piano year', current.yearWeek + '-' + current.day);
      if (current?.yearWeek && resumeBar !== null && e.lessonPassed) return navigate('Piano year');
      if (current?.slug && resumeBar !== null && e.lessonPassed) return navigate('Skill', current.slug);
      const lesson = resumeBar !== null && e.lessonPassed && current?.next ? current.next : current;
      if (lesson)
        return open(
          p,
          v,
          false,
          null,
          lesson.hand,
          null,
          e.bpm,
          e.section && resumeBar !== null && e.lessonPassed ? { ...lesson, advance: true } : lesson,
        );
    }
    open(p, v, false, review ? weakBars(e.errors)[0] : null, e.hand, resumeBar, e.bpm);
  };
  if (page === 'Progress') {
    const firstDay = new Date();
    firstDay.setHours(0, 0, 0, 0);
    firstDay.setDate(firstDay.getDate() - 6);
    const lastWeek = entries.filter((e) => e.date >= firstDay.getTime());
    const count = new Set(lastWeek.map((e) => e.id)).size;
    const activeDays = new Set(lastWeek.map((e) => new Date(e.date).toDateString())).size;
    const stat = (n, text) => el('div', {}, [el('strong', { textContent: n }), text]);
    const stats = el('div', { className: 'metrics' }, [
      stat(activeDays + ' / 7', 'Days practised'),
      stat(count, 'Pieces this week'),
      stat(lastWeek.length, 'Sessions this week'),
      stat(
        lastWeek.reduce((total, e) => total + e.clean, 0),
        'Clean bars this week',
      ),
    ]);
    const previous = (e) =>
      row(
        e.title,
        [
          new Date(e.date).toLocaleDateString(),
          modeName(e.mode),
          taskFor(e)
            ? 'Piano year · Week ' + taskFor(e).yearWeek
            : e.lesson?.startsWith('syllabus#')
              ? 'Theory practice'
              : songLesson(e)
                ? 'Lesson ' + (e.section?.number ?? Number(e.lesson.split('#').pop()) + 1)
                : '',
          e.hand + ' hand' + (e.hand === 'both' ? 's' : ''),
          e.bpm + ' BPM',
          scoreText(e.accuracy) + ' notes',
          e.rhythm == null ? '' : scoreText(e.rhythm) + ' on beat',
        ]
          .filter(Boolean)
          .join(' · '),
        'Play again',
        () => resume(e),
        index.get(e.id).p.cover,
      );
    const mastered = latest.filter(
      (e) => !e.lesson && e.mode === 'Performance' && e.accuracy === 100 && e.rhythm === 100 && !e.uncertain,
    );
    const theoryRows = Object.entries(theoryLog()).map(([topic, t]) =>
      row(
        topic,
        (t.variation ? t.variation.title + ' · ' : '') +
          'Last round ' +
          t.last +
          ' / ' +
          t.total +
          ' · Best ' +
          t.best +
          ' / ' +
          t.total +
          ' · Rounds ' +
          t.rounds,
        'Retry topic',
        () => navigate('Theory', topic),
        1,
      ),
    );
    return [
      heading('Your progress'),
      stats,
      ...yearReport(navigate),
      ...(theoryRows.length ? [heading('Theory results'), ...theoryRows] : []),
      ...(mastered.length ? [heading('Perfect performances'), ...mastered.map(previous)] : []),
      insights(entries, previous, (e, bar) => {
        const { p, v } = index.get(e.id);
        open(p, v, false, bar, e.hand, null, e.bpm);
      }),
    ];
  }
  const work = latest.filter((e) => weakBars(e.errors).length);
  const warmup = pieces.find((p) => p.title === 'C major scale');
  const starter = pieces.find((p) => p.id === 'starter');
  const next = pieces.find(
    (p) =>
      p.level === (recent?.accuracy >= 90 ? 'Easy' : 'Beginner') &&
      !p.id &&
      !p.versions &&
      p !== warmup &&
      !latest.some((e) => index.get(e.id).p === p),
  );
  const plan = [];
  const today = entries.filter((e) => new Date(e.date).toDateString() === new Date().toDateString());
  const goal =
    entries.find((e) => new Date(e.date).toDateString() !== new Date().toDateString())?.accuracy >= 90 ? 8 : 4;
  const clean = today.reduce((sum, e) => sum + e.clean, 0);
  plan.push(
    el('div', { className: 'daily' }, [
      el('strong', { textContent: clean >= goal ? 'Goal reached' : 'Today’s goal' }),
      el('progress', { value: Math.min(clean, goal), max: goal, attrs: { 'aria-label': 'Clean bars today' } }),
      clean + ' / ' + goal + ' clean bars',
    ]),
  );
  if (recent?.rhythm != null && recent.rhythm < 75) {
    const { p, v } = index.get(recent.id);
    const slower = [40, 52, 60, 72, 84, 96, 108, 120, 144].filter((n) => n < recent.bpm).at(-1) || 40;
    plan.push(
      row(
        recent.title,
        'Timing · Listen at ' + slower + ' BPM and clap along. Then choose Follow along.',
        'Work on rhythm',
        () => open(p, v, false, null, recent.hand, null, slower),
        p.cover,
      ),
    );
  }
  if (warmup)
    plan.push(
      row(
        warmup.title,
        'Warm up · Start slowly with your right hand',
        'Warm up',
        () => open(warmup, warmup, false, null, 'right'),
        warmup.cover,
      ),
    );
  for (const e of work.slice(0, 3)) {
    const bar = weakBars(e.errors)[0];
    plan.push(
      row(
        e.title,
        'Review bar ' + (bar + 1) + ' · ' + e.hand + ' · Aim for three clean passes',
        'Practise bar',
        () => resume(e, true),
        index.get(e.id).p.cover,
      ),
    );
  }
  if (next) plan.push(row(next.title, 'Try something new · ' + next.level, 'Play song', () => open(next), next.cover));
  const guide = el('details', { className: 'mode-guide' }, [
    el('summary', { textContent: 'How the player modes work' }),
    el(
      'div',
      { className: 'mode-tips' },
      [
        [modeName('Learn'), 'Play at your pace. With the mic, retry a miss or keep playing.'],
        ['Echo', 'Hear one bar, then play it back.'],
        ['Follow along', 'Keep up with a moving marker and note cues.'],
        ['Performance', 'Play to the beat without note hints.'],
        ['Memory', 'Play with the score hidden. Listen to reveal it.'],
        ['Smart', 'Loop your trickiest bar from a previous session.'],
      ].map(([title, detail]) =>
        el('div', {}, [el('strong', { textContent: title }), el('p', { textContent: detail })]),
      ),
    ),
  ]);
  // Home offers specific work. A Piano year activity already has the top
  // position, so avoid showing the same session again as a song to resume.
  const activity = entries.find((e) => !taskFor(e) && !e.id.startsWith('study1:'));
  const guided = activity && songLesson(activity);
  const lesson = guided && (activity.section || findLesson(activity));
  const first = guidedCourse(starter.id).lessons[0];
  const song = activity ? index.get(activity.id).p : starter;
  const completed = lesson && !lesson.slug && activity.lessonPassed && lesson.number === lesson.total;
  const detail = !activity ? 'Song lesson 1 of ' + first.total + ' · ' + first.title
    : song.seed != null ? 'Sight-reading test · ' + activity.bpm + ' BPM'
    : lesson?.slug ? 'Theory exercise · ' + lesson.title
    : completed ? 'Final song lesson complete'
    : lesson ? 'Song lesson ' + (lesson.number + Number(!!activity.lessonPassed)) + ' of ' + lesson.total
    : 'Free play · ' + (activity.resumeBar != null ? 'Bar ' + (activity.resumeBar + 1) : song.by || 'My music');
  const action = row(
    activity?.title || starter.title,
    detail,
    !activity ? 'Start lesson' : completed ? 'Replay lesson' : guided ? 'Resume lesson' : 'Continue',
    () => activity
      ? resume(activity, false, activity.resumeBar ?? (guided ? 0 : null))
      : open(starter, starter, false, null, first.hand, null, 52, first),
    song.cover,
    'h3',
  );
  return [
    yearEntry(navigate),
    el('div', { className: 'today' }, [
      el('section', {}, [
        heading(!activity ? 'Your first song' : completed ? 'Play it again' : 'Pick up where you left off'),
        action,
      ]),
      el('section', { className: 'workout' }, [heading('Daily workout'), ...plan, guide]),
    ]),
  ];
}
