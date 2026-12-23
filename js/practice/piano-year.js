import { programme, terms } from '../ui/piano-year-data.js';
import { pianoXml } from '../score/midi.js';
import { readingPiece } from '../score/theory.js';

const melodies = {
  frere: 'frere-jacques',
  mary: 'mary-had-a-little-lamb',
  hot: 'hot-cross-buns',
  canon: 'canon-in-c-theme',
  row: 'lightly-row',
  skip: 'skip-to-my-lou',
  clair: 'au-clair-de-la-lune',
  mice: 'three-blind-mice',
  twinkle: 'twinkle-twinkle-little-star',
  farm: 'old-macdonald',
  waltz: 'autumn-waltz',
  saints: 'when-the-saints-go-marching-in',
  sailor: 'drunken-sailor',
  long: 'long-long-ago',
  bridge: 'london-bridge',
  largo: 'largo-new-world-symphony',
  sakura: 'sakura-sakura',
  elise: 'fur-elise-theme',
};
const pop = { rain: 'after-the-rain', city: 'city-lights', paper: 'paper-satellites' };
const repertoire = {
  molly: 'sweet-molly-malone',
  flitch: 'the-flitch-of-bacon',
  moon: 'the-moon-and-seven-stars',
  cork: 'a-stranger-in-cork',
  yellow: 'the-yellow-little-boy',
  father: 'father-dollard-s-favorite',
  lassie: 'sweetest-lassie',
  jig: 'miss-jamieson-s-jig',
  spa: 'the-spa',
  rose: 'roseland-hill',
};
const hands = { R: 'right', L: 'left', B: 'both' };
function passage(spec) {
  const [name, from, to, side] = spec.split(' ');
  const path = melodies[name]
    ? 'melodies/' + melodies[name]
    : pop[name]
      ? 'pop/' + pop[name]
      : 'repertoire/' + repertoire[name];
  return {
    file: name === 'ode' ? 'starter.musicxml' : 'library/' + path + '.musicxml',
    start: +from,
    end: +to,
    hand: hands[side],
  };
}
const tempi = [40, 52, 60, 72, 84, 96];
const slower = (bpm) => tempi[Math.max(0, tempi.indexOf(bpm) - 1)];
export const sessionNames = ['Explore', 'Coordinate', 'Listen & read', 'Rehearse', 'Perform'];
const weeks = programme.map(([title, concept, main, bpm, other, recall, study, ...prompts], i) => {
  const [hand, ...notes] = study.split(' ');
  const term = Math.floor(i / 13);
  return {
    number: i + 1,
    term,
    termName: terms[term][0],
    title,
    concept,
    main: passage(main),
    bpm,
    other: passage(other),
    recall,
    technique: { hand: hands[hand], notes: notes.map(Number) },
    prompts,
    minutes: [20, 25, 30, 35][term],
  };
});
export { weeks };

// Stable exercises let learners resume the same notes and compare attempts.
export function yearStudy(id) {
  const week = weeks.find((w) => id === 'study1:' + w.number);
  if (!week) return null;
  const { hand, notes } = week.technique;
  const source = pianoXml(notes.map((n, i) => ({ n, time: i * 4, length: 4, staff: hand === 'left' ? 2 : 1 })));
  return { id, source, title: 'Study ' + week.number + ' · ' + week.title, hand, cover: 2, by: 'Piano year' };
}

function tasks(week) {
  const { number, main, bpm, technique, other, recall, term, title } = week;
  const [open, assemble, transfer, rehearse, perform] = week.prompts;
  const pivot = Math.floor((main.start + main.end) / 2);
  const melody = main.hand === 'both' ? 'right' : main.hand;
  const slow = slower(bpm);
  const prior = weeks[recall - 1];
  const step = number <= 4 ? 0 : number < 18 ? 1 : number < 21 ? 2 : number < 27 ? 3 : number < 36 ? 4 : 5;
  const hand =
    number <= 2
      ? 'right'
      : number === 3
        ? 'left'
        : number === 4
          ? 'right'
          : number < 10 && number % 2
            ? 'left'
            : 'both';
  // In the small beginner pitch range, different seeds can generate identical studies.
  const seed = 1138261 * number + ({ 4: 1, 12: 1, 13: 1, 17: 3 }[number] || 0);
  const reading = readingPiece('reading1:' + step + ':' + hand + ':' + seed);
  const signature = [
    'C major uses the white keys.',
    'G major has F sharp in every octave.',
    'D major has F sharp and C sharp.',
    'A major has F sharp, C sharp and G sharp. The G sharp leads up to A.',
  ][reading.level.sharps];
  const exercise = {
    pieceId: 'study1:' + number,
    start: 1,
    end: technique.notes.length / 4,
    hand: technique.hand,
  };
  const task = (day, key, label, score, tip, tempo = slow, independent = false) => ({
    id: 'tuition#' + number + '-' + key,
    yearWeek: number,
    day,
    stage: label,
    title,
    number,
    total: weeks.length,
    ...score,
    bpm: tempo,
    independent,
    tip,
  });
  const recallPiece = prior ? prior.main : { ...main, start: 1, end: 2 };
  return [
    task(
      0,
      'study',
      'Technique',
      exercise,
      number === 1
        ? 'Play one key at a time. The yellow mark shows where to play. Follow the top row from left to right. C4 is middle C. Use your thumb, index and middle finger.'
        : 'Play the study in even crotchets. ' + open,
    ),
    task(
      0,
      'start',
      'First phrase',
      { ...main, end: pivot, hand: melody },
      'Find the first note, sing the shape and play it slowly. Check the last beat of every bar.',
    ),
    task(
      1,
      'layer',
      main.hand === 'both' ? 'Bass line' : 'Join the bars',
      // The opening D of Sweet Molly Malone is a treble-only pickup.
      main.hand === 'both'
        ? { ...main, hand: 'left', start: number === 19 ? 2 : main.start }
        : { ...main, start: pivot, end: pivot + 1 },
      main.hand === 'both'
        ? 'Trace the bass alone. Count through the held notes and prepare the next position before you move.'
        : 'Play across the middle bar line. Count a bar aloud first and avoid pausing as you cross it.',
    ),
    task(1, 'finish', 'Second phrase', { ...main, start: pivot + 1 }, assemble),
    task(2, 'ear', 'Echo by ear', { echo: technique.notes.slice(0, term + 3) }, ''),
    task(
      2,
      'read',
      'Sight-reading',
      { pieceId: reading.id, start: 1, end: reading.level.bars, hand },
      number === 1
        ? 'Find C on its short line, D in the gap, E on the bottom line and F in the first space. Scan for the highest note. Count four per bar. The marker waits for you.'
        : 'Scan the key, pulse and direction for twenty seconds before starting. ' +
            signature +
            ' ' +
            reading.level.goal +
            ' The player waits for pitches. Keep your own pulse.',
      reading.bpm,
      true,
    ),
    task(2, 'transfer', 'Try another score', other, transfer, Math.min(60, slow)),
    task(
      3,
      'recall',
      prior ? 'Recall week ' + recall : 'Recall the opening',
      recallPiece,
      'Try this from the notation before listening. ' +
        (prior
          ? prior.prompts[4]
          : 'Find C4 without starting at the edge of the keyboard. Sing the first three pitches.'),
      prior?.bpm || slow,
      true,
    ),
    task(3, 'run', 'Full rehearsal', main, rehearse, slow),
    {
      ...task(4, 'concert', 'Weekly performance', main, perform, bpm, true),
      concert: true,
      pitchGoal: [80, 85, 90, 90][term],
      beatGoal: [65, 70, 75, 80][term],
    },
  ];
}
for (const week of weeks) week.tasks = tasks(week);
export const sessions = weeks.flatMap((week) =>
  sessionNames.map((name, day) => ({
    week,
    day,
    name,
    id: week.number + '-' + day,
    items: week.tasks.filter((t) => t.day === day),
  })),
);
export const yearTasks = new Map(weeks.flatMap((w) => w.tasks.map((t) => [t.id, t])));
export const workshopKey = (day, number = 1) => number === 1 ? 'first-week-' + day : 'workshop-' + number + '-' + day;
export function finished(session, progress) {
  if (!session.items.every((t) => progress[t.id]?.passed)) return false;
  // Preserve completed score-only sessions earned before the workshops shipped.
  return progress[workshopKey(session.day, session.week.number)]?.passed !== false;
}
function workshopState(progress, day, number) {
  const legacy = sessions[(number - 1) * 5 + day].items.every((t) => progress[t.id]?.passed);
  return (progress[workshopKey(day, number)] ??= { passed: legacy, blocks: [] });
}
export function saveWorkshop(day, index, state, number = 1) {
  const progress = yearProgress();
  const course = workshopState(progress, day, number);
  // Freeze the time at the first pass. Reviewing a skill can still add
  // to the learner's lifetime practice total without distorting the pilot.
  if (state.done && !course.blocks[index]?.done && Number.isFinite(state.ms)) {
    (course.firstSkills ??= [])[index] = Math.round(state.ms);
  }
  course.blocks[index] = state;
  if (!state.done) course.resume = index;
  if (course.blocks.filter((b) => b?.done).length === 5) course.passed = true;
  return writeProgress(progress);
}
// Only the gaps between actual responses count in the score player.
// Loading, count-ins, demonstrations and long pauses do not earn time.
export function checkClock(task) {
  if (!task?.yearWeek) return null;
  const id = task.repair ? task.id.split('-repair-')[0] : task.id;
  let last = null, elapsed = 0;
  return {
    play(now = performance.now()) {
      if (last !== null && now - last <= 12000) elapsed += Math.max(0, now - last);
      last = now;
    },
    flush() {
      if (last === null) return;
      const progress = yearProgress();
      if (!progress[id]?.passed) {
        const course = workshopState(progress, task.day, task.yearWeek);
        const times = (course.checks ??= {});
        times[id] = (times[id] || 0) + Math.round(elapsed);
        writeProgress(progress);
      }
      last = null;
      elapsed = 0;
    },
  };
}

export const paceChoices = ['Too short', 'About right', 'Too long'];
export function sessionPace(session, progress) {
  const {day, week, items} = session;
  const course = progress[workshopKey(day, week.number)];
  // Older passes, missing measurements and unfinished work are not zero-minute lessons.
  if (!course?.passed || !finished(session, progress) ||
      course.firstSkills?.filter(Number.isFinite).length !== 5 ||
      !items.every(t => Number.isFinite(course.checks?.[t.id]))) return null;
  const guided = course.firstSkills.reduce((sum,ms) => sum + ms, 0);
  const checks = items.reduce((sum,t) => sum + course.checks[t.id], 0);
  return {
    week: week.number, day: day + 1, targetMinutes: week.minutes,
    guidedSeconds: Math.round(guided / 1000), checkSeconds: Math.round(checks / 1000),
    activeSeconds: Math.round((guided + checks) / 1000),
    feedback: paceChoices.includes(course.pace) ? course.pace : null,
  };
}
export function rateSession(session, choice) {
  const progress = yearProgress();
  if (!paceChoices.includes(choice) || !sessionPace(session, progress)) return false;
  progress[workshopKey(session.day, session.week.number)].pace = choice;
  return writeProgress(progress);
}
export function concertPass(task, hand, bpm, score) {
  return (
    task.concert &&
    hand === task.hand &&
    bpm >= task.bpm &&
    score.accuracy >= task.pitchGoal &&
    score.rhythm >= task.beatGoal
  );
}
const key = 'piano-tuition-v1';
export function yearProgress() {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}
export function saveYear(task, passed, { accuracy, rhythm, uncertain, bpm, errors, assisted } = {}) {
  const progress = yearProgress();
  if (task.yearWeek) workshopState(progress, task.day, task.yearWeek);
  const old = progress[task.id];
  const result = { accuracy, rhythm, uncertain, bpm, assisted };
  const weakest = Object.keys(errors || {}).sort((a, b) => errors[b] - errors[a])[0];
  const verified = passed && !uncertain && !assisted;
  progress[task.id] = {
    attempts: (old?.attempts || 0) + 1,
    passed: passed || !!old?.passed,
    verified: verified || !!old?.verified,
    last: { ...result, passed, bar: weakest === undefined ? null : Number(weakest) + 1 },
    pass: verified || (passed && !old?.verified) ? result : old?.pass,
  };
  return writeProgress(progress);
}
function writeProgress(progress) {
  try {
    localStorage.setItem(key, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}
const cursorKey = 'piano-tuition-session';
export function rememberSession(session) {
  try {
    localStorage.setItem(cursorKey, session.id);
  } catch {}
}
export function resumeSession(progress) {
  let index = -1;
  try {
    const id = localStorage.getItem(cursorKey);
    index = sessions.findIndex((s) => s.id === id);
  } catch {}
  const pending = (s) => !finished(s, progress);
  return sessions.slice(Math.max(0, index)).find(pending) || sessions.find(pending) || sessions.at(-1);
}
