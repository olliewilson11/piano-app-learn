import { modeName } from './results.js';
import { el } from './dom.js';
import { noteName } from './note-names.js';
import { aggregate } from '../practice/analytics.js';
import { clearHistory } from '../store/history.js';

const text = (tag, textContent) => el(tag, { textContent });
export function download(data, name) {
  const href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  el('a', { href, download: name + '.json' }).click();
  setTimeout(() => URL.revokeObjectURL(href), 5000);
}
const daysAgo = (n) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d;
};
const average = (list) =>
  list.length ? Math.round(list.reduce((a, e) => a + e.accuracy, 0) / list.length) + '%' : '—';
function card(title, ...content) {
  return el('section', {}, [text('h3', title), ...content]);
}
function line(title, value) {
  return el('div', { className: 'readout' }, [text('span', title), text('b', value)]);
}
function activity(rows) {
  const days = Array.from({ length: 7 }, (_, i) => daysAgo(6 - i));
  const counts = days.map(
    (day) => rows.filter((e) => new Date(e.date).toDateString() === day.toDateString()).length,
  );
  return card(
    'Sessions · last seven days',
    el(
      'div',
      { className: 'week' },
      days.map((day, i) =>
        el('div', {}, [
          text('b', counts[i]),
          el('div', { style: 'height:' + Math.max(2, (94 * counts[i]) / Math.max(1, ...counts)) + 'px' }),
          text('small', day.toLocaleDateString(undefined, { weekday: 'short' })),
        ]),
      ),
    ),
  );
}
export function insights(entries, previous, review) {
  const content = el('div', { className: 'insights' });
  const select = (label, values) =>
    el('select', { attrs: { 'aria-label': label }, onchange: draw }, [
      el('option', { value: '', textContent: label }),
      ...[...new Map(values)].map(([value, textContent]) => el('option', { value, textContent })),
    ]);
  const period = select('All time', [
    ['7', 'Last 7 days'],
    ['30', 'Last 30 days'],
  ]);
  const piece = select(
    'All pieces',
    entries.map((e) => [e.id, e.title]),
  );
  const hand = select(
    'All hands',
    ['left', 'right', 'both'].map((h) => [h, h]),
  );
  const mode = select(
    'All modes',
    entries.map((e) => [e.mode, modeName(e.mode)]),
  );
  const filters = el('div', { className: 'insight-filters' }, [period, piece, hand, mode]);
  function draw() {
    const rows = entries.filter(
      (e) =>
        (!period.value || e.date >= daysAgo(period.value - 1)) &&
        (!piece.value || piece.value === e.id) &&
        (!mode.value || mode.value === e.mode) &&
        (!hand.value || hand.value === e.hand),
    );
    content.replaceChildren();
    if (!rows.length) {
      content.append(
        text(
          'p',
          entries.length
            ? 'No sessions match these filters.'
            : 'Play a song in Note by note mode or finish a timed run to see your results here.',
        ),
      );
      return;
    }
    const { ms, chain, attempts, timing, notes, bars } = aggregate(rows);
    const activeDays = new Set(rows.map((e) => new Date(e.date).toDateString())).size;
    const uniqueLessons = new Set(rows.filter((e) => e.lessonPassed).map((e) => e.lesson)).size;
    const unchecked = rows.reduce((sum, e) => sum + (e.uncertain || 0), 0);
    const grid = el('div', { className: 'charts' }, [
      activity(rows),
      card(
        'Practice detail',
        line('Sessions', rows.length),
        line('Active days', activeDays),
        line('Active time ≈', Math.floor(ms / 60000) + 'm ' + (Math.floor(ms / 1000) % 60) + 's'),
        line('Untimed attempts', attempts),
        line('Best correct run', chain),
      ),
      card(
        'Mean session accuracy',
        ...['right', 'left', 'both'].map((h) =>
          line(
            h === 'both' ? 'Both hands' : h[0].toUpperCase() + h.slice(1) + ' hand',
            average(rows.filter((e) => e.hand === h && e.accuracy != null)),
          ),
        ),
      ),
    ]);
    if (rows.some((e) => e.lesson))
      grid.append(
        card(
          'Guided practice',
          line('Lessons attempted', new Set(rows.filter((e) => e.lesson).map((e) => e.lesson)).size),
          line('Lessons passed', uniqueLessons),
          line('Passes including replays', rows.filter((e) => e.lessonPassed).length),
        ),
      );
    if (unchecked)
      grid.append(
        card(
          'Listening quality',
          line('Unverified pitches', unchecked),
          text(
            'small',
            'Grey notes are uncertain. Recheck room noise or try MIDI for low notes and dense chords.',
          ),
        ),
      );
    if (Object.values(timing).some(Boolean))
      grid.append(
        card(
          'Timed attacks',
          line('Early', timing.early),
          line('On beat', timing.onTime),
          line('Late', timing.late),
          line('No attack', timing.silent),
          text(
            'small',
            timing.silent > timing.onTime
              ? 'Try a slower tempo and check your input.'
              : timing.late > timing.early
                ? 'Look one note ahead of the marker.'
                : 'Count the rests before each entrance.',
          ),
        ),
      );
    if (notes.length)
      grid.append(
        card(
          'Most missed pitches',
          ...notes.slice(0, 5).map(([n, c]) => line(noteName(Number(n)), c + ' misses')),
        ),
      );
    if (bars.length)
      grid.append(
        card(
          'Bars to revisit',
          ...bars.slice(0, 4).map(({ entry, bar, count }) =>
            el('button', {
              className: 'revisit',
              onclick: () => review(entry, bar),
              textContent: entry.title + ' · ' + entry.hand + ' · Bar ' + (bar + 1) + ' (' + count + ')',
            }),
          ),
        ),
      );
    const trend = rows
      .filter((e) => e.accuracy != null)
      .slice(0, 10)
      .reverse();
    if (trend.length > 1)
      grid.append(
        card(
          'Note scores · latest ' + trend.length,
          el(
            'div',
            { className: 'week trend' },
            trend.map((e) =>
              el('div', { title: e.title + ' · ' + modeName(e.mode) + ' · ' + new Date(e.date).toLocaleDateString() }, [
                text('small', e.accuracy + '%'),
                el('div', { style: 'height:' + Math.max(2, e.accuracy) + 'px' }),
              ]),
            ),
          ),
          text('small', 'Oldest to newest · Filter to one piece, mode and hand to compare.'),
        ),
      );
    content.append(
      grid,
      text(
        'small',
        'Times exclude untimed gaps over 12 seconds. Older sessions may lack detailed counts. Bar totals include pitch and timing errors.',
      ),
      text('h2', 'Practice history'),
      ...rows.map(previous),
      el('div', { className: 'insight-filters' }, [
        el('button', {
          className: 'bar-button',
          textContent: 'Download selection',
          onclick: () => download(rows, 'practice'),
        }),
        el('button', {
          className: 'bar-button',
          textContent: 'Export beta summary',
          onclick: () =>
            download(
              {
                sessions: rows.length,
                activeDays,
                uniqueLessons,
                unchecked,
                piecesPlayed: new Set(rows.map((e) => e.id)).size,
                timedAttacks: timing,
                minutes: Math.round(ms / 60000),
                lessonPasses: rows.filter((e) => e.lessonPassed).length,
                ...Object.fromEntries(
                  ['mode', 'source', 'hand'].map((field) => [
                    field,
                    rows.reduce((a, e) => {
                      const k = e[field] || 'Unknown';
                      a[k] = (a[k] || 0) + 1;
                      return a;
                    }, {}),
                  ]),
                ),
              },
              'beta-summary',
            ),
        }),
        el('button', {
          className: 'bar-button',
          textContent: 'Clear all history',
          onclick: () => {
            if (
              confirm('Clear all practice sessions on this device? Course checkpoints and saved scores will stay.')
            ) {
              clearHistory();
              location.reload();
            }
          },
        }),
      ]),
      text(
        'small',
        'Up to 300 sessions stay on this device. The beta summary contains totals only, without song names, dates or pitches. Neither download is sent anywhere.',
      ),
    );
  }
  draw();
  return el('div', {}, [text('h2', 'Explore your playing'), filters, content]);
}
