import { el } from './dom.js';
import { historyLog, weakBars } from '../store/history.js';
import { scoreText } from './results.js';

const heading = (textContent) => el('h2', { textContent });
function row(title, subtitle, label, onclick, cover = 2) {
  return el('div', { className: 'task' }, [
    el('img', { src: 'art/' + cover + '.webp', alt: '' }),
    el('div', {}, [el('strong', { textContent: title }), el('small', { textContent: subtitle })]),
    el('button', { className: 'bar-button', textContent: label, onclick }),
  ]);
}
export function dashboard(page, pieces, open) {
  const index = new Map();
  for (const p of pieces) for (const v of p.versions || [p]) index.set(p.id || 'library:' + v.file, { p, v });
  const entries = historyLog().filter((e) => index.has(e.id));
  const latest = entries.filter((e, i) => entries.findIndex((x) => x.id === e.id && x.hand === e.hand) === i);
  const recent = latest[0];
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
  const resume = (e, review = false, resumeBar = null) => {
    const { p, v } = index.get(e.id);
    open(p, v, false, review ? weakBars(e.errors)[0] : null, e.hand, resumeBar, e.bpm);
  };
  const previous = (e) =>
    row(
      e.title,
      [
        new Date(e.date).toLocaleDateString(),
        e.mode,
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
    (e) => e.mode === 'Performance' && e.accuracy === 100 && e.rhythm === 100 && !e.uncertain,
  );
  if (page === 'Progress')
    return [
      heading('Your progress'),
      stats,
      ...(mastered.length ? [heading('Perfect performances'), ...mastered.map(previous)] : []),
      heading('Practice history'),
      ...(entries.length
        ? entries.slice(0, 50).map(previous)
        : [el('p', { textContent: 'Play a few notes in Learn or finish a timed run to see your results here.' })]),
    ];
  const work = latest.filter((e) => weakBars(e.errors).length);
  const warmup = pieces.find((p) => p.title === 'C major scale');
  const starter = pieces.find((p) => p.id === 'starter');
  const next =
    pieces.find(
      (p) =>
        p.level === (recent?.accuracy >= 90 ? 'Easy' : 'Beginner') &&
        !p.id &&
        !p.versions &&
        !latest.some((e) => index.get(e.id).p === p),
    ) || starter;
  const plan = [heading('Today’s practice')];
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
  for (const e of work.slice(0, page === 'Home' ? 1 : 6)) {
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
  plan.push(row(next.title, 'Try something new · ' + next.level, 'Start', () => open(next), next.cover));
  if (page === 'Practice')
    return [
      ...plan,
      heading('Choose a mode in the player'),
      el(
        'div',
        { className: 'mode-tips' },
        [
          ['Learn', 'The score waits for the right notes.'],
          ['Echo', 'Hear one bar, then play it back.'],
          ['Follow along', 'Keep up with a moving marker and note cues.'],
          ['Performance', 'Play to the beat without note hints.'],
          ['Memory', 'Play with the score hidden. Listen to reveal it.'],
          ['Smart', 'Loop your trickiest bar from a previous session.'],
        ].map(([title, detail]) =>
          el('div', {}, [el('strong', { textContent: title }), el('p', { textContent: detail })]),
        ),
      ),
    ];
  const lead = recent ? index.get(recent.id).p : starter;
  return [
    el('section', { className: 'hero' }, [
      el('div', {
        className: 'eyebrow',
        textContent: recent ? 'Pick up where you left off' : 'Welcome to your piano',
      }),
      heading(recent?.title || starter.title),
      el('div', { className: 'composer', textContent: lead.by || 'My music' }),
      el('div', { className: 'hero-actions' }, [
        el('button', {
          className: 'primary',
          textContent: recent ? 'Continue practice' : 'Start practice',
          onclick: () => (recent ? resume(recent, false, recent.resumeBar) : open(starter)),
        }),
      ]),
    ]),
    ...plan,
    heading('Last seven days'),
    stats,
    ...(recent ? [heading('Recently played'), ...latest.slice(0, 3).map(previous)] : []),
  ];
}
