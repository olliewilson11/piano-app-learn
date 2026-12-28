import { exerciseInput } from './first-input.js';
import { keyAccent } from './notes.js';
import { songTransfer } from './syllabus.js';
import { el } from './dom.js';
import { drawKeys } from './coach.js';
import { noteName } from './note-names.js';
import { forms, levels, minorTonics, readingId, readingPiece, technique, tonics } from '../score/theory.js';
import { levels as bands } from '../score/arrange.js';
import { historyLog } from '../store/history.js';
import { loadPiano, tapPiano, playSteps, stopPlayback, primePlayback } from '../audio/playback.js';

const button = (textContent, onclick) => el('button', { className: 'bar-button', textContent, onclick });
const label = (tag, textContent) => el(tag, { textContent });
const status = () => el('p', { attrs: { role: 'status' } });
const keyboard = () => el('div', { className: 'keyboard' });
const controls = (...children) => el('div', { className: 'insight-filters' }, children);
const panel = (...children) => el('section', { className: 'studio' }, children);
const topics = {
  'Note names': [
    'Find middle C (C4) just left of the central pair of black keys. Follow the white keys through D, E, F, G, A and B.',
    [60, 64, 67, 62, 69, 65, 71].map((n) => ['Find ' + noteName(n), [n]]),
  ],
  Intervals: [
    'Count every key, including black keys. A semitone is one step, a tone is two. Count up from the starting key without counting it.',
    [
      ['One tone above C4', [62]],
      ['A semitone above E4', [65]],
      ['A minor third above D4', [65], 'D–E–F spans three letters. D–D♯–E–F takes three semitone moves.'],
      ['A minor third above C4', [63], 'C–D–E needs an E. Lower E by a semitone to E♭.', 'E♭4'],
      ['A minor third above A3', [60], 'A–B–C spans three letters. A to B is a tone, B to C is a semitone.'],
      ['A major third above C4', [64]],
      ['A perfect fifth above F4', [72]],
    ],
  ],
  Chords: [
    'Play each note in order. Start at the root, then move up four semitones and three more for major. Reverse the gaps for minor.',
    [
      ['Build C major', [60, 64, 67]],
      ['Build A minor', [57, 60, 64]],
      ['Build F major', [53, 57, 60]],
      ['Build G major', [55, 59, 62]],
      ['Build D minor', [62, 65, 69]],
    ],
  ],
  'Key signatures': [
    'Sharps and flats at the start of each staff apply to that letter in every octave until cancelled. Play the altered notes in signature order.',
    [
      ['G major · one sharp', [66], 'Raise F to F♯ so it is a semitone below G.'],
      ['D major · two sharps', [66, 61], 'D major keeps F♯ and adds C♯.'],
      ['F major · one flat', [70], 'B♭ keeps a semitone between the third and fourth degrees.', 'B♭4'],
      ['B♭ major · two flats', [70, 63], 'The flats arrive in the order B, E, A, D, G, C, F.', 'B♭4 E♭4'],
    ],
  ],
  'Ear training': [
    'Listen to middle C followed by a second note. Find that second note on the keyboard. All answers are white keys from C4 to C5.',
    [62, 64, 65, 67, 69, 71, 72].map((n) => ['Which note came second?', [n]]),
  ],
};
const key = 'theory-v1';
export function theoryLog() {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}

const lessons = {
  'Note names': [
    'Why is middle C called C4?',
    'C1 is the lowest C on an 88-key piano. Middle C is the fourth C from the left, so we call it C4. In scientific pitch notation each octave runs from C to B, so B3 is followed by C4.',
    'An 88-key piano starts on A0. Its first C is C1, then C2, C3 and middle C, C4. The highest key is C8. An octave higher doubles the frequency. C3 sounds at about 131 Hz, C4 at 262 Hz and C5 at 523 Hz.',
    'The number stays the same on a shorter keyboard. Some software calls middle C C3 or C5 instead. Look for MIDI note 60 to match it here. On the grand staff, middle C sits on a short extra line between the two staves.',
    [
      ['Compare C3, C4, C5', [48, 60, 72]],
      ['Cross B3 to C4', [59, 60]],
    ],
  ],
  Intervals: [
    'What makes a third minor?',
    'Count letters including both ends to name the interval. C–D–E is a third. Count the gaps between piano keys to find its size. A minor third spans three semitones (a tone and a semitone) from any starting note. A major third spans four.',
    'A tone plus a semitone works from any starting pitch. A to C and D to F are both minor thirds on white keys. C to E needs its top note lowered to E♭ to give the same three-semitone gap. “Minor” means the smaller of the two common sizes of a third.',
    'Spelling matters. C to D♯ sounds the same as C to E♭ on the piano. C–D uses only two letter names, so C to D♯ is an augmented second. A fifth spans five letters. A perfect fifth spans seven semitones.',
    [
      ['Minor · C–E♭', [60, 63]],
      ['Major · C–E', [60, 64]],
      ['Minor · A–C', [57, 60]],
    ],
  ],
  Chords: [
    'How can one note change a chord?',
    'A triad stacks two thirds. In C major the root is C, the third is E and the fifth is G. Lower the third to E♭ and the chord becomes C minor.',
    'A major triad has a major third followed by a minor third. A minor triad reverses that order. Both keep a perfect fifth between the root and fifth.',
    'An inversion moves another chord tone into the bass. E–G–C is still C major because it contains the same three notes. Play the exercises in root position, lowest note first.',
    [
      ['C major', [[60, 64, 67]]],
      ['C minor', [[60, 63, 67]]],
      ['First inversion', [[64, 67, 72]]],
    ],
  ],
  'Key signatures': [
    'Why do keys need sharps and flats?',
    'Starting the major scale on a new note changes which keys keep the same spacing. G major needs F♯ to keep a semitone between its seventh degree and the next G.',
    'Read sharps in the order F, C, G, D, A, E, B. The major tonic is usually a semitone above the final sharp. Read flats in reverse order. With two or more flats the penultimate flat names the major key. F major has just B♭.',
    'A signature alone cannot tell you major or minor. G major and E minor share one sharp. Listen for the note where the phrase comes to rest.',
    [
      ['G major', [55, 57, 59, 60, 62, 64, 66, 67]],
      ['E natural minor', [52, 54, 55, 57, 59, 60, 62, 64]],
    ],
  ],
  'Ear training': [
    'How can I hear the distance?',
    'Sing the first note quietly, then the second. Decide whether you hear a small step or a leap before you look at the keyboard.',
    'C to D is one tone. C to E is a major third. C to G is a perfect fifth. C to the next C is an octave. Compare each example against that same starting note.',
    'If two answers sound close, sing up the white keys from the first note until you match the second. The starting C counts as degree one.',
    [
      ['Second', [60, 62]],
      ['Third', [60, 64]],
      ['Fifth', [60, 67]],
      ['Octave', [60, 72]],
    ],
  ],
  Scales: [
    'How do I build a scale?',
    'Start on the tonic, the home note. A major scale climbs by a tone, tone, semitone, tone, tone, tone and semitone. Each tone covers two adjacent key gaps. A semitone covers one.',
    'Relative to major, natural minor lowers degrees 3, 6 and 7. Harmonic minor raises that last degree again, pulling it towards home. Classical melodic minor raises both 6 and 7 on the way up, then returns to natural minor coming down.',
    'For C major, use right-hand fingers 1 2 3 1 2 3 4 5 going up. Your thumb is 1. Pass it under after E. Reverse the fingering coming down. Other keys can need different fingerings.',
    [
      ['C major', [60, 62, 64, 65, 67, 69, 71, 72]],
      ['C natural minor', [60, 62, 63, 65, 67, 68, 70, 72]],
    ],
  ],
  Arpeggios: [
    'How is an arpeggio different from a scale?',
    'A scale moves through neighbouring degrees. A tonic triad arpeggio takes degrees 1, 3 and 5, then reaches the next tonic. Play the chord notes one after another.',
    'In C major, skip D and F to play C–E–G–C. Lower E to E♭ for C minor. Natural, harmonic and melodic minor all use the same tonic triad.',
    'Try right-hand fingers 1 2 3 5 for one octave of C major. Let your arm travel towards the next key instead of stretching your hand to hold all four notes.',
    [
      ['Together', [[60, 64, 67]]],
      ['Broken', [60, 64, 67, 72]],
      ['Minor', [60, 63, 67, 72]],
    ],
  ],
  'Sight-reading': [
    'How do I read a new score?',
    'Scan the clefs, key signature and time signature first. Find your starting notes and count a steady pulse. Look a beat ahead while you play and keep moving after a slip.',
    'Treble lines from the bottom are E G B D F. The spaces spell F A C E. Bass lines are G B D F A and the spaces are A C E G. Moving from a line to the next space is a step. From a line to the next line is a skip.',
    'In 4/4 a crotchet lasts one beat, a minim lasts two and two quavers share one beat. A dot adds half the original length. A dotted crotchet followed by a quaver fills two beats.',
    [['Four even beats', [60, 62, 64, 65]]],
  ],
};
function saveRound(topic, score, total, variation) {
  const log = theoryLog();
  const old = log[topic] || { rounds: 0 };
  const best = old.total === total ? Math.max(old.best, score) : score;
  log[topic] = { rounds: old.rounds + 1, best, last: score, total, variation };
  try {
    localStorage.setItem(key, JSON.stringify(log));
  } catch {}
}
function picker(name, values, onchange) {
  return el(
    'select',
    { attrs: { 'aria-label': name }, onchange },
    values.map((value) => label('option', value)),
  );
}
function demonstrate(input, notes, message, answer = false, onStep = null) {
  primePlayback();
  input.demonstrate(() => playSteps(
    notes.map((value, j) => ({
      t: j / 4,
      notes: [value].flat().map((midi) => ({ midi, duration: 0.2 })),
    })),
    { bpm: answer ? 100 : 88, onStep },
  )).catch(() => {
    message.textContent = 'Audio could not start. Tap again to retry.';
  });
}
function explanation(topic, input) {
  const [title, intro, more, tip, examples] = lessons[topic];
  const message = status();
  return el('section', { className: 'concept' }, [
    label('h3', title),
    label('p', intro),
    el('details', {}, [
      label('summary', 'Explore with sound'),
      label('p', more),
      label('p', tip),
      controls(...examples.map(([text, notes]) => button(text, () => demonstrate(input, notes, message)))),
      message,
    ]),
  ]);
}

function quiz(topic, transfer, input) {
  const [tip, prompts] = topics[topic];
  const queue = [...prompts];
  const ear = topic === 'Ear training';
  if (ear)
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
  const body = el('div');
  let i = 0,
    score = 0;
  function ask() {
    stopPlayback();
    const [prompt, answer, reason, spelling] = queue[i];
    const names = spelling ? spelling.split(' ') : answer.map(noteName);
    let pos = 0,
      clean = true;
    const keys = keyboard(),
      message = status(),
      feedback = label('p', '');
    const next = button('Next question', () => {
      i++;
      ask();
    });
    next.hidden = true;
    const listen = button(ear ? 'Hear interval' : 'Hear answer', () => {
      if (!ear && pos < answer.length) clean = false;
      for (const k of keys.children) k.disabled = false;
      input.bind(check, answer[pos]);
      demonstrate(input, ear ? [60, ...answer] : answer, message, true);
    });
    function check(n) {
      if (pos === answer.length) return;
      if (n !== answer[pos]) {
        clean = false;
        message.textContent = noteName(n) + ' · Try a ' + (n < answer[pos] ? 'higher' : 'lower') + ' key.';
        if (!ear) feedback.textContent = reason || tip;
        return;
      }
      keyAccent(keys, n);
      keys.querySelector('[data-midi="' + n + '"]').classList.add('pressed');
      pos++;
      input.bind(check, answer[pos]);
      message.textContent = 'Correct · ' + names.slice(0, pos).join(' ');
      if (pos !== answer.length) return;
      feedback.textContent = reason || '';
      if (clean) score++;
      next.hidden = false;
      if (i === queue.length - 1) {
        saveRound(topic, score, queue.length);
        transfer.reveal();
        message.textContent += ' · ' + score + ' / ' + queue.length + ' first try without hints';
        next.textContent = 'Play again';
        next.onclick = () => body.replaceWith(quiz(topic, transfer, input));
      }
    }
    input.bind(check, ear ? null : answer[pos]);
    drawKeys(keys, [48, 72], false, new Set(), (n) => {
      input.tap();
      stopPlayback();
      tapPiano(n);
      check(n);
    });
    for (const k of keys.children) {
      k.disabled = ear;
      if (!ear) k.textContent = '';
      const midi = +k.dataset.midi;
      k.setAttribute('aria-label', names[answer.indexOf(midi)] || noteName(midi));
    }
    body.replaceChildren(
      label('h2', prompt),
      label('p', tip),
      label('small', 'Question ' + (i + 1) + ' of ' + queue.length + ' · ' + score + ' correct first try'),
      keys,
      controls(listen, next),
      message,
      feedback,
    );
  }
  ask();
  return body;
}

function techniquePractice(topic, pieces, open, exercise, transfer, input) {
  const arp = topic === 'Arpeggios';
  const tonic = picker('Tonic', tonics, draw);
  const form = picker('Scale type', arp ? ['major', 'minor'] : forms, draw);
  const drill = el('div');
  const last = exercise || theoryLog()[topic]?.variation;
  if (last && tonics[last.root] && [...form.options].some((o) => o.value === last.form)) {
    tonic.selectedIndex = last.root;
    form.value = last.form;
  }
  function draw() {
    stopPlayback();
    const root = tonic.selectedIndex;
    const names = form.value === 'major' ? tonics : minorTonics;
    for (const [i, option] of [...tonic.options].entries()) option.textContent = names[i];
    const { title, notes } = technique(root, form.value, arp);
    transfer.suggest(topic, { root, form: form.value });
    const keys = keyboard(),
      message = status();
    let index = 0,
      correct = 0,
      clean = true;
    const target = label('strong', '');
    const progress = el('progress', { value: 0, max: notes.length, attrs: { 'aria-label': 'Notes completed' } });
    const nameFor = (n) => notes.find((item) => item.midi === n)?.name ?? noteName(n);
    const next = () => {
      input.bind(check, notes[index].midi);
      target.textContent = (index <= notes.length / 2 ? 'Up' : 'Down') + ' · Play ' + notes[index].name;
    };
    next();
    const replay = button('Try again', draw);
    function check(n) {
      if (index === notes.length) return;
      const wanted = notes[index];
      if (n !== wanted.midi) {
        clean = false;
        const gap = Math.abs(wanted.midi - n);
        message.textContent =
          nameFor(n) +
          ' · Move ' +
          (n < wanted.midi ? 'up ' : 'down ') +
          gap +
          (gap === 1 ? ' semitone.' : ' semitones.');
        return;
      }
      for (const k of keys.children) k.classList.toggle('pressed', +k.dataset.midi === n);
      keyAccent(keys, n);
      if (clean) correct++;
      clean = true;
      progress.value = ++index;
      if (index < notes.length) {
        message.textContent = 'Correct · ' + wanted.name;
        next();
      } else {
        input.bind(null, null);
        saveRound(topic, correct, notes.length, { root, form: form.value, title });
        transfer.reveal();
        target.textContent = title + ' complete';
        message.textContent = correct + ' / ' + notes.length + ' notes correct first try';
      }
    }
    drawKeys(keys, [48, 72], false, new Set(), (n) => {
      input.tap();
      stopPlayback();
      tapPiano(n);
      check(n);
    });
    for (const k of keys.children) {
      k.textContent = '';
      k.setAttribute('aria-label', nameFor(+k.dataset.midi));
    }
    const hear = button('Hear pattern', () =>
      demonstrate(
        input,
        notes.map((n) => n.midi),
        message,
        false,
        (step) => {
          for (const k of keys.children) k.classList.toggle('pressed', +k.dataset.midi === step.notes[0].midi);
        },
      ),
    );
    const scoreTitle = title + (arp ? ' arpeggio' : ' scale');
    const score = pieces.find((p) => p.title === scoreTitle);
    const actions = controls(hear, replay);
    if (score) actions.append(button('Practise with score', () => open(score)));
    drill.replaceChildren(
      label('p', notes.map((n) => n.name.replace(/[0-9]/g, '')).join(' · ')),
      el('div', { className: 'drill-target' }, [target, progress]),
      keys,
      actions,
      message,
    );
  }
  draw();
  return el('div', {}, [controls(tonic, form), drill]);
}

// One listening or notation question and one practical task per reading level.
const checks = [
  [
    'What comes immediately below C4?',
    ['B3', 'B4', 'C3'],
    0,
    'The number changes at C. Step down from middle C to the white key B3.',
    0,
    'major',
  ],
  [
    'Which note makes a minor third above C?',
    ['E', 'D♯', 'E♭'],
    2,
    'Count C–D–E for a third. Three semitones land on E♭. D♯ names the same key as an augmented second above C.',
    9,
    'natural minor',
  ],
  [
    'Which note leads up by a semitone to G in G major?',
    ['F', 'F♯', 'E'],
    1,
    'The seventh degree of a major scale is a semitone below its tonic. Raising F to F♯ closes the gap.',
    7,
    'major',
  ],
  [
    'Which two sharps belong to D major?',
    ['F♯ and C♯', 'C♯ and G♯', 'F♯ and G♯'],
    0,
    'F♯ puts a semitone between degrees 3 and 4. C♯ puts one between degrees 7 and 8.',
    2,
    'major',
  ],
  [
    'In 4/4, how long is a dotted crotchet followed by a quaver?',
    ['One beat', 'Three beats', 'Two beats'],
    2,
    'The dot adds half a beat to the crotchet. The quaver adds the remaining half. Count 1 and 2 and, playing on 1 and the last “and”.',
    4,
    'harmonic minor',
  ],
  [
    'What is the leading note in F♯ harmonic minor?',
    ['E', 'E♯', 'F♯'],
    1,
    'Degree 7 needs the letter E. Raise E to E♯ to lead into F♯. E♯ shares a piano key with F natural.',
    6,
    'harmonic minor',
  ],
  [
    'How many semiquavers fill a dotted crotchet?',
    ['Six', 'Three', 'Eight'],
    0,
    'A crotchet divides into four semiquavers. Its dot adds half as much again, giving six.',
    2,
    'melodic minor',
  ],
  [
    'What creates syncopation?',
    ['A faster tempo', 'A change of key', 'Emphasis off the main beat'],
    2,
    'A note can begin on a weak subdivision and carry across a strong beat. Tap a steady pulse while clapping between beats.',
    4,
    'major',
  ],
  [
    'Which notes change when classical A melodic minor turns down?',
    ['C and D', 'F♯ and G♯', 'E and F♯'],
    1,
    'Degrees 6 and 7 are raised going up. Descend through G natural and F natural to return to natural minor.',
    9,
    'melodic minor',
  ],
];
function conceptCheck(step, change) {
  const [question, options, answer, reason, root, form] = checks[step];
  const reply = status();
  const buttons = controls(
    ...options.map((option, index) =>
      button(option, () => {
        const right = index === answer;
        reply.textContent = (right ? 'Correct. ' : 'Try again. ') + reason;
        if (right) {
          for (const control of buttons.children) control.disabled = true;
          buttons.children[index].setAttribute('aria-pressed', 'true');
        }
      }),
    ),
  );
  const title = technique(root, form).title;
  return el('div', { className: 'concept' }, [
    label('h3', question),
    buttons,
    reply,
    button('Play ' + title, () => change('Scales', { root, form })),
  ]);
}

function readingPractice(guide, change, selected, open, transfer) {
  const holder = el('div');
  const band = picker('Practice level', bands, () => choose(levels.find((l) => l.band === band.value)));
  const skill = picker('Reading skill', [], draw);
  const hand = picker('Reading hand', ['Right hand', 'Left hand', 'Both hands'], draw);
  hand.selectedIndex = selected.hand;
  const log = historyLog();
  function choose(level) {
    band.value = level.band;
    skill.replaceChildren(...levels.filter((l) => l.band === level.band).map((l) => label('option', l.skill)));
    skill.value = level.skill;
    draw();
  }
  function draw() {
    const level = levels.find((l) => l.band === band.value && l.skill === skill.value);
    selected.step = level.step;
    transfer.suggest('Sight-reading', selected);
    selected.hand = hand.selectedIndex;
    try {
      localStorage.setItem('reading-level', JSON.stringify(selected));
    } catch {}
    const side = ['right', 'left', 'both'][selected.hand];
    const completed = log.filter(
      (e) =>
        e.id.startsWith('reading1:' + level.step + ':' + side + ':') &&
        e.hand === side &&
        e.mode === 'Performance' &&
        e.finished &&
        e.bpm >= level.bpm &&
        !e.uncertain,
    );
    const passed = new Set(completed.filter((e) => e.accuracy >= 90 && e.rhythm >= 80).map((e) => e.id)).size;
    const latest = completed[0];
    const start = button('Start sight-reading test', () => {
      const piece = readingPiece(readingId(level.step, side));
      open(piece);
    });
    start.className = 'primary';
    const result = label(
      'p',
      latest
        ? 'Last run · ' + latest.accuracy + '% notes · ' + latest.rhythm + '% on beat'
        : 'No fully checked runs at this tempo yet.',
    );
    const goals = el('div', { className: 'reading-goals' }, [
      label('strong', level.label + ' · ' + level.bars + ' bars · ' + level.bpm + ' BPM'),
      label('p', level.goal),
      label(
        'p',
        'Aim for 90% notes and 80% on beat on three different scores at this tempo or faster. Unverified notes exclude a run.',
      ),
      label('strong', Math.min(3, passed) + ' / 3 scores at target'),
      result,
    ]);
    holder.replaceChildren(goals);
    if (guide) {
      holder.append(conceptCheck(level.step, change));
      const log = theoryLog();
      const target = [
        ['Note names', 'Locate middle C and read the white keys.'],
        ['Intervals', 'Count steps and distinguish thirds.'],
        ['Chords', 'Build major and minor triads.'],
        ['Key signatures', 'Read sharps and flats in order.'],
        ['Scales', 'Compare major and minor patterns.'],
        ['Arpeggios', 'Play the tonic triad up and down.'],
        ['Ear training', 'Recognise distances from middle C.'],
      ];
      holder.append(label('h3', 'Skills to practise'));
      for (const [name, detail] of target) {
        const entry = log[name];
        holder.append(
          el('div', { className: 'skill-line' }, [
            el('div', {}, [label('strong', name), label('small', detail)]),
            button(entry ? 'Last ' + entry.last + '/' + entry.total : 'Practise', () => change(name)),
          ]),
        );
      }
    }
    holder.append(
      label(
        'p',
        'Take up to 30 seconds to scan your new score. Choose mic, MIDI or the keyboard in Coach. Press Start run for four beats in. Keep going after any mistakes.',
      ),
      start,
    );
    if (passed >= 3) {
      const next = levels[level.step + 1];
      holder.append(
        next
          ? button('Next · ' + next.label, () => {
              choose(next);
              band.focus({ preventScroll: true });
              band.scrollIntoView({ block: 'center' });
            })
          : label(
              'p',
              'You’ve reached the final target for this hand setting. Try a fresh score or switch hands.',
            ),
      );
    }
  }
  choose(levels[selected.step]);
  return el('section', {}, [
    label(
      'p',
      guide
        ? 'Start with steps and skips in Beginner. Easy adds key signatures, Intermediate adds dotted rhythms and position changes, and Advanced combines fast rhythms with wider leaps.'
        : 'Choose a level, a skill and the hand you want to practise. You can start anywhere.',
    ),
    controls(band, skill, hand),
    holder,
  ]);
}

export function theory(topic, pieces, open, navigate) {
  const input = exerciseInput();
  const transfer = songTransfer(pieces, navigate);
  loadPiano();
  const body = el('div');
  const names = [...Object.keys(lessons), 'Level guide'];
  const select = picker('Theory topic', names, () => change(select.value));
  const selected = { step: 0, hand: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem('reading-level'));
    const step = saved?.step ?? saved?.grade;
    if (Number.isInteger(step) && levels[step] && [0, 1, 2].includes(saved.hand))
      Object.assign(selected, { step, hand: saved.hand });
  } catch {}
  const links = controls(
    ...['Scales', 'Arpeggios', 'Sight-reading', 'Level guide'].map((name) => button(name, () => change(name))),
  );
  links.classList.add('theory-links');
  function change(name, exercise) {
    stopPlayback();
    select.value = name;
    for (const item of links.children) item.setAttribute('aria-pressed', String(item.textContent === name));
    const guide = name === 'Level guide';
    const wasPlaying = body.contains(input.node);
    input.bind(null, null);
    body.replaceChildren(guide ? label('h2', 'Find your level') : explanation(name, input));
    if (guide || name === 'Sight-reading') {
      input.pause();
      body.append(readingPractice(guide, change, selected, open, transfer));
    } else {
      body.append(input.node);
      if (name === 'Scales' || name === 'Arpeggios')
        body.append(techniquePractice(name, pieces, open, exercise, transfer, input));
      else {
        transfer.suggest(name);
        body.append(quiz(name, transfer, input));
      }
      if (!wasPlaying) input.restore();
    }
    body.append(transfer.node);
    if (body.isConnected && body.getBoundingClientRect().top < 0) body.scrollIntoView();
  }
  change(names.includes(topic) ? topic : names[0]);
  const node = panel(controls(label('strong', 'Topic'), select), links, body);
  node.classList.add('theory');
  node.updatePieces = (updated) => {
    pieces.splice(0, pieces.length, ...updated);
    transfer.draw();
  };
  node.getTopic = () => select.value;
  node.pauseInput = input.pause;
  node.dispose = () => {
    input.dispose();
    stopPlayback();
  };
  return node;
}
