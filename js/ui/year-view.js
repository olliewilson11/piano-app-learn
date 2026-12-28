import { exerciseInput } from './first-input.js';
import { keyAccent } from './notes.js';
import { moveHint } from '../practice/first-week.js';
import { download } from './insights.js';
import { yearStudio } from './year-studio.js';
import { firstWeek } from './first-week.js';
import { rhythmLab } from './year-rhythm.js';
import { el } from './dom.js';
import { syllabus } from './syllabus-data.js';
import { terms } from './piano-year-data.js';
import {
  weeks,
  sessions,
  yearStudy,
  yearProgress,
  checkClock,
  sessionPace,
  paceChoices,
  rateSession,
  workshopKey,
  finished,
  rememberSession,
  resumeSession,
  saveYear,
} from '../practice/piano-year.js';
import { readingPiece } from '../score/theory.js';
import { primePlayback, playSteps, stopPlayback, tapPiano } from '../audio/playback.js';
import { drawKeys, pianoReminder } from './coach.js';
import { noteName } from './note-names.js';

const text = (tag, textContent, className = '') => el(tag, { textContent, className });
const button = (textContent, onclick, className = 'bar-button') =>
  el('button', { textContent, onclick, className });
const box = (className, ...children) => el('div', { className }, children);
const row = (...items) => box('year-row', ...items);
const meter = (value, max, label) => el('progress', { value, max, attrs: { 'aria-label': label } });
const count = (list, progress) => list.filter((s) => finished(s, progress)).length;
const byWeek = (w) => sessions.filter((s) => s.week === w);

export function yearEntry(navigate) {
  const progress = yearProgress();
  const session = resumeSession(progress);
  const done = finished(session, progress);
  const started = Object.keys(progress).length > 0;
  const { week } = session;
  return el('section', { className: 'year-banner year-home' }, [
    el('img', { className: 'stage-art', src: 'art/stage.webp', alt: '' }),
    text('div', 'Piano year  ·  Week ' + week.number + ' of 52', 'eyebrow'),
    text('h2', done ? 'Piano year complete' : week.title),
    text('p', done ? 'Revisit a session whenever you like.'
      : 'Session ' + (session.day + 1) + ' of 5 · ' + session.name + ' · ' + week.minutes + ' min'),
    row(button(
      done ? 'Review year' : started ? 'Continue session' : 'Start session',
      () => navigate('Piano year', session.id, { startSession: !done }),
      'primary',
    )),
  ]);
}

function roadmap(session, progress, jump) {
  const panel = el('details', { className: 'year-map' }, [
    text('summary', 'All 52 weeks · ' + count(sessions, progress) + ' / 260 sessions'),
  ]);
  terms.forEach(([name, aim], i) => {
    const list = weeks.filter((w) => w.term === i);
    const section = el('details', { open: session.week.term === i }, [
      text('summary', 'Term ' + (i + 1) + ' · ' + name),
      text('p', aim),
    ]);
    for (const week of list) {
      const group = byWeek(week);
      const choice = button(
        week.number + '. ' + week.title,
        () => jump(group.find((s) => !finished(s, progress)) || group[0]),
        'week-choice',
      );
      choice.append(text('span', count(group, progress) + '/5'));
      if (week === session.week) choice.setAttribute('aria-current', 'step');
      section.append(choice);
    }
    panel.append(section);
  });
  return panel;
}

function demonstrateStudy(week, task, study) {
  const { notes, hand } = week.technique;
  const keys = box('keyboard');
  const line = box('study-sequence', ...notes.map((n) => text('span', noteName(n))));
  const hint = el('p', { attrs: { role: 'status' } });
  const sequence = notes.map((midi, index) => ({ t: index / 4, index, notes: [{ midi, duration: 0.22 }] }));
  const clear = () => {
    for (const node of line.children) node.classList.remove('sounding');
    for (const key of keys.children) key.classList.remove('target');
  };
  function mark(midi, index) {
    clear();
    if (index != null) line.children[index].classList.add('sounding');
    keys.querySelector('[data-midi="' + midi + '"]').classList.add('target');
    hint.textContent =
      noteName(midi) +
      (week.number === 1
        ? ' · Right hand · ' +
          ({ 60: 'Thumb (1)', 62: 'Index finger (2)', 64: 'Middle finger (3)' }[midi] || 'Try C, D or E')
        : ' · ' + hand + ' hand');
  }
  const reminder = pianoReminder();
  reminder.hidden = true;
  drawKeys(keys, notes, false, new Set(), (midi) => {
    reminder.hidden = false;
    stopPlayback();
    mark(midi);
    tapPiano(midi, 440);
  }, week.number === 1);
  mark(notes[0], 0);
  let playing = false;
  const listen = button('Show me', async () => {
    if (playing) {
      stopPlayback();
      return;
    }
    try {
      study.stop();
      primePlayback();
      playing = true;
      listen.textContent = 'Stop study';
      await playSteps(sequence, { bpm: task.bpm, onStep: (step) => mark(step.notes[0].midi, step.index) });
    } catch {
      hint.textContent = 'Audio could not start. Tap Show me to retry.';
    } finally {
      playing = false;
      listen.textContent = 'Show me';
    }
  });
  return box('year-echo', line, keys, row(listen, hint), reminder);
}

function echoCard(task, after, clock, input) {
  let pos = 0,
    assisted = false;
  const keys = box('keyboard');
  const feedback = el('p', {
    attrs: { role: 'status' },
    textContent: 'Listen first. Start on ' + noteName(task.echo[0]) + '.',
  });
  const pattern = task.echo.map((midi, i) => ({ t: i / 4, notes: [{ midi, duration: 0.21 }] }));
  const listen = button('Hear pattern', async () => {
    try {
      primePlayback();
      await input.demonstrate(() => playSteps(pattern, { bpm: 72 }));
    } catch {
      feedback.textContent = 'Tap Hear pattern again or show the notes.';
    }
  });
  const help = button('Show notes', () => {
    assisted = true;
    help.textContent = task.echo.map(noteName).join(' · ');
    help.disabled = true;
  });
  function check(midi) {
    clock.play();
    if (midi !== task.echo[pos]) {
      feedback.textContent =
        'You played ' +
        noteName(midi) +
        '. Try a ' +
        (midi > task.echo[pos] ? 'lower' : 'higher') +
        ' key for note ' +
        (pos + 1) +
        '.' +
        (task.yearWeek === 1 ? ' ' + moveHint(midi, task.echo[pos]) : '');
      return;
    }
    keyAccent(keys, midi);
    pos++;
    feedback.textContent = pos + ' / ' + task.echo.length + ' notes';
    if (pos === task.echo.length) {
      clock.flush();
      if (saveYear(task, true, { assisted })) after();
      else {
        pos = 0;
        feedback.textContent = 'Correct. Saving is unavailable in this browser.';
      }
    }
    input.bind(check, task.echo[pos]);
  }
  input.bind(check, task.echo[pos]);
  drawKeys(keys, task.echo, false, new Set(), (midi) => {
    input.tap();
    stopPlayback();
    tapPiano(midi, 440);
    check(midi);
  }, task.yearWeek === 1);
  return box('year-echo', row(listen, help), feedback, input.node, keys);
}

const sessionGuides = [
  'Warm up slowly, then find the opening phrase. Repeat the smallest difficult move three times with a relaxed hand.',
  'Tap both rhythms before playing. Work backwards from the end of the phrase, adding a beat each time.',
  'Copy a short pattern by ear. Read the unfamiliar score before listening, then transfer the skill to another piece.',
  'Recall an earlier passage without prompts. Play through this week’s music and repair one difficult transition.',
  'Check the hardest join first. Count in, play without stopping and listen back to a private recording if you can.',
];

function marks(result) {
  if (result.assisted) return 'Notes revealed';
  if (result.accuracy == null) return 'Echo complete';
  return (
    result.accuracy +
    '% pitch' +
    (result.rhythm == null ? '' : ' · ' + result.rhythm + '% on time · ' + result.bpm + ' BPM') +
    (result.uncertain ? ' · some pitches unchecked' : '')
  );
}

export function pianoYear(topic, pieces, open, navigate, study) {
  const progress = yearProgress();
  const session = sessions.find((s) => s.id === topic) || resumeSession(progress);
  rememberSession(session);
  const { week, day } = session;
  const jump = (s) => navigate('Piano year', s.id);
  const group = byWeek(week);
  const lesson = syllabus.find((l) => l.slug === week.concept);
  const main = pieces.find((p) => p.file === week.main.file);
  const current = session.items.find((t) => !progress[t.id]?.passed);
  const tabs = box('year-tabs');
  for (const item of group) {
    const tab = button('', () => jump(item), 'year-tab');
    const name = week.number === 1 ? ['Keys', 'Beat', 'Read', 'Create', 'Play'][item.day] : item.name;
    tab.append(text('b', String(item.day + 1) + (finished(item, progress) ? ' ✓' : '')), text('span', name));
    tab.setAttribute(
      'aria-label',
      'Session ' + (item.day + 1) + ' · ' + name + (finished(item, progress) ? ' complete' : ''),
    );
    tab.setAttribute('aria-pressed', String(session === item));
    tabs.append(tab);
  }
  const next = sessions[sessions.indexOf(session) + 1];
  function stopPreview() {
    node.pauseInput?.();
    study?.stop();
  }
  const node = el('section', { className: 'piano-year' }, [
    roadmap(session, progress, jump),
    box(
      'year-week first-week',
      text('div', 'Term ' + (week.term + 1) + ' · ' + week.termName, 'eyebrow'),
      text('h2', 'Week ' + week.number + ' · ' + week.title),
      text(
        'p',
        (main?.title || 'Weekly piece') +
          ' · ' +
          week.bpm +
          ' BPM goal · ' +
          count(group, progress) +
          ' / 5 sessions',
      ),
      tabs,
    ),
    week.number === 1
      ? firstWeek(
          day,
          progress,
          () => jump(session),
          stopPreview,
          !current,
        )
      : yearStudio(session, pieces, progress, () => jump(session), stopPreview),
  ]);
  node.getTopic = () => session.id;
  if (week.number > 1) {
    node.querySelector('.first-plan').append(
      el('details', {}, [text('summary', 'How to practise'), text('p', sessionGuides[day]),
        text('p', 'Use the mic or MIDI for single-note drills and the score player for both hands. Try the tap pad for rhythm. Listen for tone, releases and pedal yourself.')]),
      el('details', {}, [text('summary', 'Related lesson · ' + lesson.title),
        text('p', lesson.explanation), button('Open related lesson', () => navigate('Skill', lesson.slug))]),
    );
  }
  {
    const focus = node.querySelector('.first-plan');
    node.dispose = focus.dispose;
    node.startSession = focus.startSession;

    const passed = session.items.filter((t) => progress[t.id]?.passed).length;
    node.append(
      text('h3', 'Song checks', 'first-checks'),
      text('div', passed + ' of ' + session.items.length + ' complete', 'check-count'),
      text(
        'p',
        week.number > 1 ? 'Put the skills into the written music. Pass the guided skills and these checks to finish the session.' :
        'Follow the top row from left to right. The yellow marker shows where you are. ' +
          (day === 4 ? 'Count four beats, then play in time.' : 'Take your time. Play one note at a time.'),
        'first-caption',
      ),
    );
  }
  function addTask(task) {
    const result = progress[task.id];
    const active = task === current;
    const part = box(
      'year-task' + (active ? ' current' : ''),
      text('div', (result?.passed ? '✓  ' : '') + task.stage, 'eyebrow'),
    );
    if (task.echo) {
      part.append(text('h4', 'Play back ' + task.echo.length + ' notes'));
      const clock = checkClock(task);
      const pause = () => clock.flush();
      document.addEventListener('visibilitychange', pause);
      const input = exerciseInput();
      node.pauseInput = input.pause;
      const dispose = node.dispose;
      node.dispose = () => {
        pause();
        input.dispose();
        document.removeEventListener('visibilitychange', pause);
        dispose?.();
      };
      const exercise = echoCard(task, () => jump(session), clock, input);
      if (result?.passed) {
        const retry = el('details', {}, [text('summary', 'Try the pattern again'), exercise]);
        retry.ontoggle = () => { if (!retry.open) input.pause(); };
        part.append(retry);
      } else part.append(exercise);
    } else {
      const piece = task.pieceId
        ? yearStudy(task.pieceId) || readingPiece(task.pieceId)
        : pieces.find((p) => p.file === task.file);
      const bar = task.start === task.end ? 'Bar ' + task.start : 'Bars ' + task.start + '–' + task.end;
      part.append(
        text('h4', piece?.title || 'Waiting for the library'),
        text(
          'p',
          bar + ' · ' + (task.hand === 'both' ? 'Both hands' : task.hand + ' hand') + ' · ' + task.bpm + ' BPM',
        ),
      );
      if (task.concert)
        part.append(
          text(
            'p',
            'Target ' +
              task.pitchGoal +
              '% pitch and ' +
              task.beatGoal +
              '% on time. Four beats count you in. Unchecked pitches are flagged for review.',
          ),
        );
      if (task.pieceId?.startsWith('study1:')) part.append(demonstrateStudy(week, task, study));
      const play = button(
        result?.passed ? 'Replay' : task.concert ? 'Open performance' : 'Practise',
        () => open(piece, piece, false, null, task.hand, null, task.bpm, task),
        active ? 'primary' : 'bar-button',
      );
      play.disabled = !piece;
      const actions = row(play);
      if (piece?.file && !task.independent) {
        const hear = button('Hear passage', () => {
          node.pauseInput?.();
          study.preview(piece, piece, hear, task);
        });
        actions.append(hear);
      }
      if (!piece) part.append(text('small', 'Reconnect and reload if the library stays unavailable.'));
      part.append(actions);
    }
    if (result?.passed) part.append(text('small', marks(result.pass), 'year-earned'));
    if (result && !result.last.passed) {
      const { bar, rhythm } = result.last;
      part.append(
        text(
          'small',
          'Last try · ' +
            marks(result.last) +
            (bar ? ' · Revisit bar ' + bar + '. ' : ' · ') +
            (rhythm != null && rhythm < task.beatGoal
              ? 'Count the pulse and clap the rhythm first.'
              : 'Slow down and practise the join.'),
          'year-retry',
        ),
      );
      if (task.concert) part.append(button('Return to rehearsal', () => jump(group[3])));
    }
    node.append(part);
  }
  const lastConcert = progress[week.tasks.at(-1).id]?.last;
  if (main && (day === 1 || day === 3 || (day === 4 && lastConcert && !lastConcert.passed))) {
    const lab = rhythmLab(main, week.tasks.at(-1), lastConcert?.bar || week.main.start, study);
    lab.querySelector('summary').textContent += ' · Optional';
    node.append(lab);
  }
  session.items.forEach(addTask);
  const pending = sessions.find((s) => !finished(s, progress));
  const destination = next || pending;
  const footer = row();
  if (!current && !finished(session, progress))
    footer.append(text('strong', 'Song checks passed · Finish guided practice above.'));
  if (finished(session, progress))
    footer.append(
      text(
        'strong',
        !pending ? 'Piano year complete' : count(group, progress) === 5 ? 'Week complete' : 'Session complete',
      ),
    );
  if (destination)
    footer.append(
      button(
        next ? (day === 4 ? 'Next week' : 'Next session') : 'Return to unfinished work',
        () => jump(destination),
        finished(session, progress) ? 'primary' : 'bar-button',
      ),
    );
  if (finished(session, progress)) {
    footer.classList.add('session-complete');
    node.querySelector('.year-week').after(footer);
    const pace = sessionPace(session, progress);
    if (pace) footer.after(paceCard(session, pace));
  } else node.append(footer);
  if ((day === 4 && week.number > 1) || week.number >= 50) {
    const stage = box(
      'year-plan',
      text('h3', 'Final recital'),
      text('p', 'Play all three scores with both hands. Aim for 90% pitch and 80% on time.'),
    );
    for (const w of weeks.slice(-3)) {
      const target = w.tasks.at(-1);
      const result = progress[target.id];
      stage.append(
        button(w.title + ' · ' + w.bpm + ' BPM', () => jump(byWeek(w)[4]), 'week-choice'),
        text('small', result?.passed ? marks(result.pass) : 'Awaiting performance'),
      );
    }
    stage.append(
      text(
        'p',
        'Microphones can miss pitches in chords. Replay flagged takes on MIDI or the practice keyboard to verify all pitches.',
      ),
    );
    node.append(stage);
  }
  return node;
}

const timeLabel = seconds => (seconds >= 60 ? Math.floor(seconds / 60) + 'm ' : '') + (seconds % 60) + 's';
function paceCard(session, pace) {
  const status = el('small', { attrs: { role: 'status' } });
  const choices = box('pace-choices');
  const select = value => {
    for (const option of choices.children) option.setAttribute('aria-pressed', String(option.textContent === value));
    status.textContent = value ? 'Saved on this device. You can change your answer.' : 'Optional · Saved on this device.';
  };
  for (const label of paceChoices) choices.append(button(label, () => {
    if (rateSession(session, label)) select(label);
    else status.textContent = 'Could not save feedback on this device.';
  }));
  select(pace.feedback);
  return box('year-plan pace-card',
    text('div', 'First completion · ' + pace.targetMinutes + ' min target', 'eyebrow'),
    text('h3', timeLabel(pace.activeSeconds) + ' active'),
    text('p', timeLabel(pace.guidedSeconds) + ' guided · ' + timeLabel(pace.checkSeconds) + ' in song checks'),
    text('strong', 'How did the lesson length feel?'), choices, status);
}

function paceReport(rows) {
  const report = el('details', {className:'year-report pace-report'}, [
    text('summary', 'Lesson length · ' + rows.length + (rows.length === 1 ? ' session' : ' sessions')),
    text('p', 'First completions only. Estimates include guided activities and short gaps between responses in song checks. Breaks and later reviews are excluded.'),
  ]);
  for (const target of new Set(rows.map(r => r.targetMinutes))) {
    const group = rows.filter(r => r.targetMinutes === target);
    const times = group.map(r => r.activeSeconds).sort((a,b) => a - b);
    const median = Math.round((times[Math.floor((times.length - 1) / 2)] + times[Math.floor(times.length / 2)]) / 2);
    report.append(text('strong', target + ' min target · ' + timeLabel(median) + ' median · ' + times.length + (times.length === 1 ? ' session' : ' sessions')));
  }
  const latest = rows.slice(-5).reverse();
  for (const r of latest) report.append(text('p', 'Week ' + r.week + ' · Day ' + r.day + ' · ' +
    timeLabel(r.activeSeconds) + ' of ' + r.targetMinutes + ' min' + (r.feedback ? ' · ' + r.feedback : '')));
  report.append(button('Download lesson timings', () => download(rows, 'piano-year-timings')),
    text('p', 'Includes week, day, target, active times and optional feedback. The file stays on your device until you share it.'));
  return report;
}

// This ledger outlives the rolling 300-attempt practice log.
export function yearReport(navigate) {
  const data = yearProgress();
  const total = count(sessions, data);
  const summary = box('year-totals',
    text('strong', 'Piano year'),
    meter(total, sessions.length, 'Piano year sessions complete'),
    text('span', total + ' / 260 sessions'),
  );
  if (!Object.keys(data).length) return [summary];
  const report = el('details', { className: 'year-report' }, [
    text('summary', 'Piano year · Skills and performance results'),
  ]);
  const blocks = sessions
    .flatMap((s) => data[workshopKey(s.day, s.week.number)]?.blocks || [])
    .filter(Boolean);
  if (blocks.length)
    report.append(
      text(
        'p',
        'Guided practice · ' +
          blocks.filter((b) => b.done).length +
          ' / 1,300 skills · ' +
          Math.round(blocks.reduce((n, b) => n + b.ms, 0) / 60000) +
          ' active min · ' +
          blocks.reduce((n, b) => n + b.misses, 0) +
          ' corrections',
      ),
    );
  const rows = [
    ['Technical studies', 'study'],
    ['Melody and coordination', 'start', 'layer', 'finish'],
    ['Ear patterns', 'ear'],
    ['Sight-reading', 'read'],
    ['Other pieces', 'transfer'],
    ['Recall', 'recall'],
    ['Rehearsals', 'run'],
    ['Timed performances', 'concert'],
  ];
  for (const [label, ...keys] of rows) {
    const list = weeks.flatMap((w) => w.tasks.filter((t) => keys.some((key) => t.id.endsWith('-' + key))));
    const done = list.filter((t) => data[t.id]?.passed).length;
    report.append(
      box(
        'year-skill',
        text('span', label),
        meter(done, list.length, label),
        text('strong', done + ' / ' + list.length),
      ),
    );
  }
  const concerts = weeks.map((w) => w.tasks.at(-1));
  const verified = concerts.filter((t) => data[t.id]?.verified).length;
  report.append(
    text(
      'p',
      verified +
        ' / 52 performances passed with all pitches checked. A partial microphone check counts towards session progress and stays flagged until a fully checked pass.',
    ),
  );
  const attempted = concerts.filter((t) => data[t.id]);
  for (const task of attempted.reverse()) {
    const { last, attempts, passed, verified } = data[task.id];
    const detail = box(
      'year-performance',
      text('strong', 'Week ' + task.yearWeek + ' · ' + task.title),
      text(
        'p',
        (passed ? (verified ? 'Passed' : 'Partial check') : 'In progress') +
          ' · ' +
          attempts +
          (attempts === 1 ? ' take' : ' takes') +
          ' · Latest ' +
          marks(last),
      ),
    );
    if (!last.passed) {
      detail.append(
        text(
          'p',
          (last.bar ? 'Review bar ' + last.bar + '. ' : '') +
            (last.bpm < task.bpm
              ? 'Build back up to ' + task.bpm + ' BPM.'
              : last.rhythm < task.beatGoal
                ? 'Tap the rhythm before replaying the pitches.'
                : 'Rebuild the notes at a slower tempo.'),
        ),
      );
    }
    detail.append(
      button(last.passed ? 'Revisit performance' : 'Rehearse again', () =>
        navigate('Piano year', task.yearWeek + (last.passed ? '-4' : '-3')),
      ),
    );
    report.append(detail);
  }
  const timed = sessions.map(s => sessionPace(s, data)).filter(Boolean);
  return timed.length ? [summary, report, paceReport(timed)] : [summary, report];
}
