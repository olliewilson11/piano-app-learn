import { el } from './dom.js';
import { completions } from './courses.js';
import { syllabus, stagesFor, checkpoints, complete } from './syllabus-data.js';
import { levels } from '../score/arrange.js';

const text = (tag, textContent, className = '') => el(tag, { textContent, className });
const action = (textContent, onclick, className = 'bar-button') =>
  el('button', { textContent, onclick, className });
const line = (...nodes) => el('div', { className: 'syllabus-actions' }, nodes);
const bars = (l) => (l.start === l.end ? 'Bar ' + l.start : 'Bars ' + l.start + '–' + l.end);
const passage = (p, l) =>
  p.title + ' · ' + bars(l) + ' · ' + (l.hand === 'both' ? 'both hands' : l.hand + ' hand');
const positionKey = 'piano-syllabus-current';
const checkKey = 'piano-syllabus-checks';
function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}
function current(done) {
  const slug = read(positionKey);
  const last = syllabus.find((l) => l.slug === slug);
  if (last && !complete(last, done)) return last;
  const pending = (l) => !complete(l, done);
  return syllabus.slice(last?.number || 0).find(pending) || syllabus.find(pending) || syllabus[0];
}
function progress(value, max) {
  return el('progress', { value, max, attrs: { 'aria-label': 'Syllabus lessons complete' } });
}
export function syllabusEntry(navigate) {
  const done = completions();
  const lesson = current(done);
  const count = syllabus.filter((l) => complete(l, done)).length;
  const weekAgo = Date.now() - 7 * 86400000;
  const reviews = checkpoints
    .filter((stage) => stage.independent && done[stage.id] && done[stage.id] <= weekAgo)
    .sort((a, b) => done[a.id] - done[b.id]);
  return el('section', { className: 'syllabus-intro' }, [
    el('div', {}, [
      text('div', 'Piano syllabus', 'eyebrow'),
      text('h2', count === syllabus.length ? 'Syllabus complete' : lesson.title),
      text('p', lesson.level + ' · ' + lesson.unit),
      line(progress(count, syllabus.length), text('strong', count + ' / ' + syllabus.length + ' lessons')),
      text(
        'small',
        checkpoints.filter((stage) => done[stage.id]).length + ' / ' + checkpoints.length + ' playing checkpoints',
      ),
    ]),
    action(
      count === syllabus.length
        ? 'Review syllabus'
        : count || read(positionKey)
          ? 'Continue syllabus'
          : 'Start syllabus',
      () => navigate('Syllabus', lesson.slug),
      'primary',
    ),
    ...(reviews.length
      ? [
          el('div', { className: 'syllabus-review' }, [
            text('strong', 'Play from memory or read again'),
            text('p', 'You last passed these independent checks at least a week ago. Try one before listening.'),
            line(...reviews.slice(0, 3).map((stage) => action(stage.title, () => navigate('Syllabus', stage.id)))),
          ]),
        ]
      : []),
  ]);
}

const readingLinks = [
  'pulse',
  'thirds',
  'one-sharp',
  'two-sharps',
  'dotted',
  'positions',
  'sixteenths',
  'syncopation',
  'mixed',
];
const topicLinks = {
  'Note names': ['middle-c', 'bass', 'semitones'],
  Intervals: ['minor-third', 'thirds', 'fifth'],
  'Ear training': ['fifth', 'answer', 'cadence'],
  Chords: ['major-triad', 'minor-triad', 'waltz', 'seventh'],
  'Key signatures': ['one-sharp', 'two-sharps'],
};
function recommendations(topic, exercise) {
  if (topicLinks[topic]) return topicLinks[topic];
  if (topic === 'Scales') {
    if (exercise.form === 'natural minor') return ['natural-minor', 'minor-forms'];
    if (exercise.form === 'harmonic minor') return ['leading-note', 'chromatic'];
    if (exercise.form === 'melodic minor') return ['minor-forms'];
    if (exercise.root === 7) return ['one-sharp'];
    if (exercise.root === 2) return ['two-sharps'];
    return ['major-scale', 'two-sharps'];
  }
  if (topic === 'Arpeggios') {
    if (exercise.form === 'minor')
      return exercise.root === 2 ? ['minor-triad', 'waltz'] : ['waltz', 'minor-triad'];
    return exercise.root === 0 ? ['major-triad', 'arpeggio'] : ['arpeggio', 'major-triad'];
  }
  return [readingLinks[exercise.step]];
}

// Keep a live destination even when the music catalogue arrives after the Theory screen.
export function songTransfer(pieces, navigate) {
  const node = el('section', { className: 'song-transfer', attrs: { 'aria-label': 'Apply this skill' } });
  let choices = [],
    index = 0;
  function draw() {
    const l = choices[index];
    const earned = completions();
    const stage = stagesFor(l).find((item) => !earned[item.id]) || l;
    const p = pieces.find((piece) => piece.file === stage.file);
    const done = complete(l, earned);
    const buttons = line(
      action(done ? 'Review lesson' : 'Open lesson', () => navigate('Syllabus', l.slug), 'primary'),
    );
    if (choices.length > 1)
      buttons.append(
        action('Another song', () => {
          index = (index + 1) % choices.length;
          draw();
        }),
      );
    node.replaceChildren(
      text('div', done ? 'Played in a song ✓' : 'Try it in a song', 'eyebrow'),
      text('h3', l.title),
      text('p', p ? passage(p, stage) : l.level + ' · ' + bars(stage)),
      buttons,
    );
  }
  function suggest(topic, exercise) {
    const done = completions();
    choices = recommendations(topic, exercise).map((slug) => syllabus.find((l) => l.slug === slug));
    index = Math.max(
      0,
      choices.findIndex((l) => !complete(l, done)),
    );
    draw();
  }
  return { node, suggest, draw, reveal: () => node.scrollIntoView({ block: 'nearest' }) };
}

export function syllabusPage(slug, pieces, open, navigate, study) {
  const done = completions();
  const requested = checkpoints.find((stage) => stage.id === slug);
  const l = syllabus.find((item) => item.slug === (requested?.slug || slug)) || current(done);
  if (!complete(l, done)) save(positionKey, l.slug);
  const stages = stagesFor(l);
  const count = syllabus.filter((row) => complete(row, done)).length;
  const outline = el('details', { className: 'syllabus-outline' }, [
    text('summary', 'All lessons · ' + count + ' / ' + syllabus.length),
  ]);
  for (const level of levels) {
    const group = syllabus.filter((item) => item.level === level);
    const panel = el('details', { open: l.level === level }, [
      text('summary', level + ' · ' + group.filter((row) => complete(row, done)).length + ' / ' + group.length),
    ]);
    let previous;
    for (const lesson of group) {
      if (lesson.unit !== previous) panel.append(text('h4', lesson.unit));
      previous = lesson.unit;
      const item = action(
        (complete(lesson, done) ? '✓ ' : '') +
          lesson.number +
          '. ' +
          lesson.title +
          (done[lesson.id] && !complete(lesson, done)
            ? ' · ' + stagesFor(lesson).filter((stage) => done[stage.id]).length + '/3'
            : ''),
        () => navigate('Syllabus', lesson.slug),
        'outline-item',
      );
      if (lesson === l) item.setAttribute('aria-current', 'step');
      panel.append(item);
    }
    outline.append(panel);
  }

  let checks = {};
  try {
    checks = JSON.parse(read(checkKey)) || {};
  } catch {}
  const feedback = el('p', { textContent: 'Choose an answer to unlock Play passage.', attrs: { role: 'status' } });
  const answers = line();
  let unlocked = false;
  function correct() {
    unlocked = true;
    feedback.textContent = 'Correct · ' + l.why;
    for (const b of answers.children) {
      b.disabled = true;
      if (b.textContent === l.options[0]) b.classList.add('correct');
    }
  }
  const [answer, ...order] = l.options;
  order.splice(Math.floor(Math.random() * l.options.length), 0, answer);
  for (const option of order) {
    const choice = action(option, () => {
      if (option === l.options[0]) {
        correct();
        study.stop();
        drawStage(selected);
        save(checkKey, JSON.stringify({ ...checks, [l.id]: true }));
      } else {
        choice.disabled = true;
        feedback.textContent = 'Try again · ' + l.why;
      }
    });
    answers.append(choice);
  }
  const music = el('section', { className: 'syllabus-song' });
  const nextStage = stages.find((stage) => !done[stage.id]) || stages[0];
  let selected = requested && done[requested.id] ? requested : nextStage;
  function drawStage(stage) {
    selected = stage;
    const piece = pieces.find((p) => p.file === stage.file);
    const tabs = el('div', { className: 'syllabus-stages', attrs: { 'aria-label': 'Playing checkpoints' } });
    stages.forEach((item, i) => {
      const tab = action((done[item.id] ? '✓ ' : '') + item.stage, () => {
        study.stop();
        drawStage(item);
        music.querySelector('[aria-pressed=true]').focus();
      });
      tab.disabled = i > 0 && !done[stages[i - 1].id];
      tab.setAttribute('aria-pressed', String(stage === item));
      tabs.append(tab);
    });
    const play = action(
      done[stage.id] ? 'Replay passage' : 'Play passage',
      () => open(piece, piece, false, null, stage.hand, null, stage.bpm, stage),
      'primary',
    );
    play.disabled = !unlocked || !piece;
    const buttons = line();
    if (!stage.independent) {
      const preview = action('Hear passage', () => study.preview(piece, piece, preview, stage));
      preview.disabled = !piece;
      buttons.append(preview);
    }
    buttons.append(play);
    music.replaceChildren(
      text(
        'div',
        complete(l, done)
          ? 'Lesson complete ✓'
          : 'Playing checkpoints · ' + stages.filter((item) => done[item.id]).length + ' / 3',
        'eyebrow',
      ),
      tabs,
      text('h3', piece ? passage(piece, stage) : 'Waiting for the library'),
      text('p', stage.tip),
      buttons,
      text(
        'small',
        piece
          ? 'In Learn, play every step with at least ' +
              (stage.independent ? '90%' : '80%') +
              ' accuracy. Judge timing and tone by ear.'
          : 'If this score stays unavailable, reconnect and reload.',
      ),
    );
    const next = syllabus[l.number];
    if (complete(l, done) && next)
      music.append(action('Next · ' + next.title, () => navigate('Syllabus', next.slug), 'bar-button next-skill'));
  }
  if (checks[l.id] || done[l.id]) correct();
  drawStage(selected);
  const studyNotes = el('details', { open: !done[l.id] }, [
    text('summary', done[l.id] ? 'Review the warm-up and explanation' : 'Learn and warm up'),
    text('p', l.explanation),
    text('h3', 'Try this first'),
    text('p', l.warmup),
    text('h3', l.question),
    answers,
    feedback,
  ]);
  return el('section', { className: 'syllabus' }, [
    line(
      action('Courses', () => navigate('Courses')),
      action('Theory', () => navigate('Theory')),
      progress(count, syllabus.length),
    ),
    outline,
    el('article', {}, [
      text('div', l.level + ' · ' + l.unit, 'eyebrow'),
      text('h2', l.number + '. ' + l.title),
      studyNotes,
    ]),
    music,
  ]);
}
