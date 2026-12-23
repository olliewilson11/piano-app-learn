import { weeks } from './piano-year.js';
import { lessons } from './year-lessons.js';
import { excerpts } from './year-excerpts.js';
import { noteName } from '../ui/note-names.js';
import { syllabus } from '../ui/syllabus-data.js';

// A line carries separate attack spacing and sounding duration. A rest
// between two attacks never becomes an extra attack or a held key.
const model = (numbers, hand, label) => ({
  hand, label,
  notes: numbers.map(n => {
    const [key, gap = 1] = String(n).split('/').map(Number);
    return { key, gap, hold: gap };
  }),
});

function line(passage, byFile, hand = passage.hand === 'left' ? 'left' : 'right') {
  const { file, start, end } = passage;
  const index = hand === 'right' ? 2 : 3;
  const rows = excerpts[file].filter(r => r[0] >= start && r[0] <= end && r[index]);
  const label = byFile.get(file) || file.split('/').pop().replace('.musicxml', '').replaceAll('-', ' ');
  return {
    hand, label, score: true,
    notes: rows.map(([bar, time], i) => {
      const [key, length] = rows[i][index];
      return { key, bar, gap: rows[i+1] ? (rows[i+1][1] - time) / 48 : length / 48, hold: length / 48 };
    }),
  };
}

// Five complementary approaches per day. Every study ends with an
// independent application. The full two-hand check stays in the player.
const routes = [
  [
    ['model', 'discover', 'Hear the idea'],
    ['study', 'keys', 'Map the movement'],
    ['model', 'pulse', 'Give each note its time'],
    ['tune', 'read', 'Read the opening'],
    ['tune', 'perform', 'Make the first phrase'],
  ], [
    ['bass', 'keys', 'Place the supporting hand'],
    ['tune', 'pulse', 'Set the pulse above it'],
    ['bass', 'recall', 'Prepare the next landing'],
    ['tune', 'join', 'Cross the bar line'],
    ['study', 'perform', 'Keep the hand loose'],
  ], [
    ['model', 'ear', 'Copy a short call'],
    ['study', 'read', 'Read by distance'],
    ['other', 'pulse', 'Find the new rhythm'],
    ['other', 'ear', 'Hear the new tune'],
    ['other', 'read', 'Transfer to a second score'],
  ], [
    ['old', 'recall', 'Return to an earlier piece'],
    ['old', 'join', 'Reconnect two bars'],
    ['harmony', 'create', 'Make a musical answer'],
    ['tune', 'join', 'Rehearse a difficult change'],
    ['bass', 'perform', 'Hold the pulse underneath'],
  ], [
    ['study', 'recall', 'Warm up from memory'],
    ['tune', 'pulse', 'Choose a reliable pulse'],
    ['tune', 'recall', 'Start away from the beginning'],
    ['bass', 'ear', 'Listen below the tune'],
    ['tune', 'perform', 'Prepare your take'],
  ],
];

const methods = {
  discover: ['Follow the first example on the keys. Then compare it with its shorter variations. Say what changes before you touch a key.', 'guide guide tap read guide echo memory tap read timed'],
  keys: ['Lay the hand over the first few keys. Follow the light, then play without it. Let your arm move when the next pitch lies beyond easy reach.', 'guide guide letters guide read memory letters echo read timed'],
  pulse: ['Tap once per new sound. The first tap sets your start. Compare the gaps, then transfer that spacing to pitches. A held sound needs no second tap.', 'tap tap guide tap timed tap listen tap timed timed'],
  read: ['Read the staff from left to right. The strip tests pitches in even beats. Say the direction between each pair, then play before revealing the letters.', 'guide staff letters staff memory staff listen staff staff read'],
  join: ['Begin just before the change. Play through it, then add a note on either side. Keep counting over the join, even if the pitch repeats.', 'guide tap letters timed memory read tap memory timed timed'],
  ear: ['Hear the example, sing the first pitch and trace the shape with a finger. Find the first key. The later turns ask you to keep longer groups in mind.', 'listen echo echo listen echo memory echo listen echo echo'],
  recall: ['Study the pattern briefly. Hide it and play. Try a different entry point before playing from the start. Check which note you used as a landmark.', 'letters memory memory read echo memory listen memory memory timed'],
  perform: ['Practise entries, middles and endings. For a timed take the first key starts your clock. Hear your take afterwards and compare the spacing with the example.', 'guide tap read timed echo memory timed tap timed timed'],
  create: ['Hear a triad broken into separate notes. Choose your own route through its three keys. End on the root and listen back for a clear point of arrival.', 'guide echo create listen create memory create echo create create'],
};

export const targets = {
  duet: 'Separate the hands', interlock: 'Together in time',
  guide: 'Follow the keys', letters: 'Play the letters', read: 'Name then play', staff: 'Read the staff',
  tap: 'Tap the rhythm', timed: 'Play in time', memory: 'Play from memory', echo: 'Copy by ear',
  listen: 'Listen for a change', create: 'Make an answer',
};

export function workshops({ week, day }, pieces = []) {
  const { number, technique, main, other, recall, bpm, term } = week;
  const [title, example, explanation, repair, question, ...answers] = lessons[number];
  const byFile = new Map(pieces.map(p => [p.file, p.title]));
  const root = [16, 17, 30, 31, 32, 33, 34, 35, 36, 37, 47, 48, 50, 51].includes(number)
    ? (number === 16 ? 62 : 57) : [18, 19, 20].includes(number) ? 67 : [21, 22, 38, 39, 40, 41, 42, 43, 44, 45, 46, 49, 52].includes(number) ? 62 : 60;
  const minor = root === 57 || number === 16;
  const triad = [root, root + (minor ? 3 : 4), root + 7];
  const scale = model(example.split(' '), number === 9 ? 'left' : number === 19 ? 'right' : technique.hand, title);
  const tune = line(main, byFile);
  const bass = main.hand === 'both' ? line(main, byFile, 'left') : tune;
  const duet = excerpts[main.file].filter(r => r[0] >= main.start && r[0] <= main.end);
  const sources = {
    model: scale,
    study: model(technique.notes, technique.hand, 'Study ' + number),
    tune, bass, other: line(other, byFile),
    old: line(weeks[(recall || 1) - 1].main, byFile),
    harmony: model([...triad, triad[1], triad[2], triad[1], root], 'right',
      noteName(root).slice(0, -1) + (minor ? ' minor' : ' major') + ' · chord tones'),
  };
  const blocks = routes[day].map(([source, method, name], i) => {
    const part = sources[source];
    const turns = methods[method][1].split(' ');
    if (main.hand === 'both' && day === 1 && i === 3) {
      turns[2] = turns[6] = 'duet';
      turns[9] = 'interlock';
    }
    if (main.hand === 'both' && day === 4 && i === 3) turns[7] = 'interlock';
    const [instruction] = methods[method];
    const harmony = source === 'harmony' && number >= 16;
    const first = day === 0 && i === 0;
    const heading = source === 'bass' && main.hand !== 'both' ? 'Anchor the ' + main.hand + ' hand' : name;
    return {
      number, day, i, method, source, part, triad, term, repair,
      title: first ? title : heading,
      lesson: first ? explanation : harmony
        ? 'Compare major and minor. Keep the root and fifth still. The middle note sits four semitones above the root in major, three in minor. Listen first, then make an answer that ends on the root.'
        : instruction,
      connection: source === 'harmony'
        ? 'In this separate improvisation use ' + triad.map(noteName).join(', ') + '. Take your own idea back to the piano after the written check.'
        : i === 0 ? week.prompts[day] : part.score
          ? 'Work on the ' + part.hand + '-hand line from ' + part.label + '. Chords are reduced to one voice here. Play the full notation in the song check.'
          : source === 'study' ? 'Study ' + number + ' · ' + technique.hand + ' hand. ' + repair : explanation,
      modes: turns, duet, bpm: Math.max(40, bpm - (day === 4 ? 0 : 8)),
      targetMs: week.minutes * 12000,
      check: first ? { question, answers, why: explanation } : null,
    };
  });
  return { blocks, title, goal: week.prompts[day], related: syllabus.find(l => l.slug === week.concept) };
}

export const beats = n => ({ .25: '¼', .5: '½', .75: '¾', 1.5: '1½', 2.5: '2½' }[n] ?? String(+n.toFixed(2)));
export const names = notes => notes.map(n => noteName(n.key)).join(' ');
const cap = (a, min, max) => Math.min(max, Math.max(min, a));

export function makeTurn(block, round, trouble = {}) {
  const { part, term, day, i, number, method } = block;
  const mode = block.modes[round % block.modes.length];
  const sequence = part.notes;
  if (mode === 'duet' || mode === 'interlock') {
    const count = Math.min(block.duet.length, 5 + term + Number(mode === 'interlock'));
    const start = Math.floor((block.duet.length - count) * (round === 2 ? 0 : round === 6 ? .5 : 1));
    const rows = block.duet.slice(start, start + count);
    const notes = rows.map(([bar, t, right, left], j) => {
      const gap = rows[j+1] ? (rows[j+1][1] - t) / 48 : 1;
      const key = left && right ? 2 : left ? 1 : 3;
      return { key, bar, gap, hold: gap, pitches: [left, right].filter(Boolean).map(n => n[0]) };
    });
    return { notes, mode, bpm:Math.max(40,block.bpm - 12), label:'Bars ' + notes[0].bar + '–' + notes.at(-1).bar };
  }
  const age = Math.min(3, Math.floor(round / 3));
  const width = Math.min(sequence.length, method === 'discover' && round === 0 ? 8 : mode === 'listen' ? 4 + term :
    mode === 'echo' ? 3 + term + Math.min(age, 2) : Math.min(8, 4 + age + term));
  const available = sequence.length - width;
  const seed = number * 17 + day * 13 + i * 7 + round * 5;
  let start = [0, available, Math.floor(available / 2), seed % (available + 1)][round % 4];
  if (method === 'join') {
    const joins = sequence.flatMap((n, j) => j && n.bar !== sequence[j-1].bar ? [j] : []);
    if (joins.length) start = cap(joins[(round + day) % joins.length] - 1 - round % (width - 1), 0, available);
  }
  // After the first few examples, revisit difficult changes in context.
  const weak = Object.keys(trouble).filter(k => sequence.some(n => n.key === Number(k))).sort((a,b) => trouble[b] - trouble[a]).map(Number);
  const focus = weak.length && round >= 3 && round % 3 === 0 ? weak[Math.floor(round / 3) % weak.length] : null;
  if (focus !== null) {
    const matches = sequence.flatMap((n,j) => n.key === focus ? [j] : []);
    const at = matches[(round / 3) % matches.length];
    start = cap(at - 1 - round % 2, 0, available);
  }
  if (method === 'ear' && mode === 'listen') {
    start = Math.round(available * [0,.5,1][[0,3,7].indexOf(round % 10)]);
  }
  let notes = sequence.slice(start, start + width);
  let change = '';
  // Short bass and transfer lines often have just four attacks. Work
  // forwards, backwards and across the transitions, then return to the
  // written order. Label every transformation separately from the score.
  let variation = false;
  if (sequence.length <= 8 && round > 0 && round !== 9 && mode !== 'create' && focus === null) {
    const variants = [
      ['Start on the second sound', [1,2,3,0]],
      ['Reverse the opening', [3,2,1,0]],
      ['Return to the first sound', [0,1,2,1,0]],
      ['Join two overlapping pairs', [0,1,1,2,2,3]],
      ['Alternate with the first key', [0,1,0,2,0,3]],
      ['Echo the final pair', [1,2,3,2,3]],
      ['Trace the ending backwards', [-1,-2,-3,-4,-3,-2,-1]],
      ['Change the landing', [0,2,1,3,0]],
    ];
    const [instruction, indices] = variants[(round + day + i * 3) % variants.length];
    const base = sequence.length > 4 && indices[0] >= 0 ? sequence.slice(start) : sequence;
    notes = indices.map((idx,j) => {
      const n = base.at(idx) ?? sequence.at(idx);
      const gap = (number < 6 ? [1, 1, 2, 1] : number < 15 ? [1, .5, .5, 1] : [1, .5, 1, 1.5])[(round + day + i + j) % 4];
      return { ...n, gap, hold:gap };
    });
    variation = true;
    change = instruction;
  }
  if (method === 'pulse' && term >= 1 && [3,7].includes(round) && notes.slice(0,-1).every(n => n.gap === notes[0].gap)) {
    // When the printed line has only a steady pulse, practise changing
    // subdivision and then return to the unaltered timing for the take.
    const pattern = round === 3 ? [.5,.5,1] : [1.5,.5];
    notes = notes.map((n,j) => ({...n, gap:pattern[j % pattern.length], hold:pattern[j % pattern.length]}));
    variation = true;
    change = round === 3 ? 'Two short, one long' : 'Dotted pairs';
  }
  if (mode === 'create') {
    const keys = block.triad;
    const size = 4 + Math.min(4, term + round % 3);
    notes = Array.from({ length: size }, (_, j) => ({
      key: j === size - 1 ? keys[0] : keys[(seed + j) % 3], gap: 1, hold: 1,
    }));
  }
  if (mode === 'staff' || mode === 'read') {
    notes = notes.map(n => ({ ...n, gap: 1, hold: 1 }));
    change = (change ? change + ' · ' : '') + 'Even beats';
  }
  if (round >= 10 && round % 2 === 0 && mode !== 'create') {
    // Fresh motifs made from this lesson's keys. Leave score order and
    // notation untouched in the core work. Call out the variation here.
    const pool = [...new Set(sequence.map(n => n.key))];
    notes = notes.map((n,j) => ({ ...n, key: j === 1 && focus !== null ? focus :
      pool[(seed + j * (1 + round % 3) + Math.floor(j / 2)) % pool.length] }));
    change = 'New variation';
    variation = true;
  }
  if (mode === 'listen' && method === 'create' && number >= 16) {
    const [root, , fifth] = block.triad;
    const minor = (number + Math.floor(round / 10)) % 2 === 0;
    const chord = small => [root, root + (small ? 3 : 4), fifth];
    const example = pitches => [
      ...pitches.map(key => ({key, gap:.5, hold:.5})),
      {key:root, chord:pitches, gap:2, hold:2},
    ];
    const a = chord(minor), b = chord(!minor);
    return {
      mode, notes:example(a), bpm:block.bpm, label:'Listen for the third',
      comparison:{
        cue:'Each chord sounds one key at a time, then all together. Which order do you hear?',
        second:example(b), answers:['Minor then major', 'Major then minor', 'Same chord twice'],
        correct:minor ? 0 : 1,
        hint:'Sing the middle note. Did it rise or fall?',
        why:noteName(a[1]) + ' moved ' + (minor ? 'up' : 'down') + ' one semitone to ' + noteName(b[1]) +
          '. The lower third changed from ' + (minor ? 'minor to major.' : 'major to minor.'),
      },
    };
  }
  const last = notes.at(-1);
  if (notes.reduce((total,n) => total + n.gap,0) * 60 / block.bpm > 18) {
    notes = notes.map(n => ({ ...n, gap:n.gap / 2, hold:n.hold / 2 }));
    change = 'Half-length beats · rhythm study';
    variation = true;
  }
  const bars = variation ? ' · Variation' : part.score ? ' · ' + (notes[0].bar === last.bar ? 'Bar ' + last.bar : 'Bars ' + notes[0].bar + '–' + last.bar) : '';
  const bpm = Math.max(40, Math.round(block.bpm * [1, .85, .75, 1, .9][(round + day) % 5]));
  return { mode, notes, bpm, hand: part.hand, label: part.label + bars, change, focus, seed };
}

// Two melodies share the same rhythm. A single inner pitch moves by a
// semitone or a tone, or the melodies are identical.
export function comparePair(turn) {
  if (turn.comparison) return turn.comparison;
  const index = 1 + turn.seed % (turn.notes.length - 2);
  const direction = (Math.floor(turn.seed / 4) + turn.seed) % 3;
  const delta = [0, 1, -1][direction] * (1 + turn.seed % 2);
  const second = turn.notes.map((n,j) => j === index ? { ...n, key: n.key + delta } : n);
  return {
    second, answers: ['Same notes', 'One note higher', 'One note lower'], correct: direction,
    why: !delta ? 'The pitches and attack spacing were identical.' :
      'Note ' + (index + 1) + ' moved from ' + noteName(turn.notes[index].key) + ' to ' + noteName(second[index].key) +
      '. The rhythm stayed the same.',
  };
}

export function playback(notes, pad = false) {
  let beat = 0;
  return notes.map(({key, hold, gap}, index) => {
    const t = beat / 4;
    beat += gap;
    const keys = notes[index].pitches ?? notes[index].chord ?? [key];
    return { index, t, notes: keys.map(midi => ({ midi: pad ? 67 : midi, duration: pad ? .052 : Math.min(hold, gap) / 4 })) };
  });
}

// Give a physical direction before introducing interval terminology.
export function moveAdvice(from, to, showName) {
  const direction = from < to ? 'right' : 'left';
  const name = showName ? ' to ' + noteName(to) : '';
  const white = n => !noteName(n).includes('♯');
  if (white(from) && white(to)) {
    let count = 0;
    for (let k = Math.min(from,to) + 1; k <= Math.max(from,to); k++) if (white(k)) count++;
    return 'Move ' + count + ' white ' + (count === 1 ? 'key ' : 'keys ') + direction + name + '.';
  }
  const count = Math.abs(from - to);
  return 'Move ' + count + (count === 1 ? ' key ' : ' keys ') + direction + name + ', counting black and white keys.';
}

export function timingFault(notes, times, bpm) {
  const beat = 60000 / bpm;
  let target = times[0];
  for (let i = 1; i < times.length; i++) {
    const gap = notes[i - 1].gap;
    target += gap * beat;
    const error = times[i] - target;
    if (Math.abs(error) > Math.min(300, Math.max(100, .32 * beat * Math.min(1, gap))))
      return { index: i, early: error < 0, gap, ms: Math.round(Math.abs(error)) };
  }
  return null;
}

// Every check is tied to a decision made in this skill. Rotate the
// choices in the UI, never require learners to memorise button positions.
export function checkpoint(block) {
  if (block.check) return block.check;
  const { method, part, day, i, number } = block;
  const notes = part.notes;
  const index = (number * 5 + day * 3 + i) % (notes.length - 1);
  const [a,b] = notes.slice(index, index + 2);
  const location = part.label + (a.bar ? ' · Bar ' + a.bar : '');
  const pair = noteName(a.key) + ' → ' + noteName(b.key);
  if (method === 'create') {
    const [root, third, fifth] = block.triad.map(noteName);
    if (number >= 16) {
      const isMinor = block.triad[1] - block.triad[0] === 3;
      const moved = block.triad[1] + (isMinor ? 1 : -1);
      return { question:'Keep ' + root + ' and ' + fifth + '. What replaces ' + third + ' to make the chord ' + (isMinor ? 'major?' : 'minor?'),
        answers:[moved,block.triad[1],block.triad[1] + (isMinor ? -1 : 1)].map(noteName),
        why:'Move the third ' + (isMinor ? 'up' : 'down') + ' one semitone. Play ' + [root,noteName(moved),fifth].join(' · ') + ' to hear the change.' };
    }
    return { question: 'Which of the chord tones brings your answer back to its root?',
      answers: [root, third, fifth], why: 'The root gives the chord its name. Here the third is ' + third + ' and the fifth is ' + fifth + '.' };
  }
  if (method === 'pulse' || method === 'perform') {
    const gap = a.gap;
    const duration = g => beats(g) + (g === 1 ? ' beat' : ' beats');
    return { question: 'Listen to the three keys. The first gap is exactly one beat. How long is the second?',
      audio: [{ key: a.key, gap: 1, hold: .5 }, { ...a, hold: .25 }, b],
      answers: [gap, gap * 2, gap / 2].map(duration),
      why: 'The second gap, ' + pair + ', is ' + duration(gap) + '. Tap a steady beat and count the distance between starts, even when the first sound stops early.' };
  }
  if (method === 'ear' || method === 'recall') {
    const different = [...new Set(notes.map(n => n.key).concat([a.key + 1, a.key - 1, a.key + 2]))].filter(n => n !== b.key);
    return { question: 'Listen to this pair from ' + location + '. Which key follows ' + noteName(a.key) + '?',
      audio: [a, b], answers: [b.key, ...different.slice(0, 2)].map(noteName),
      why: pair + ' · ' + (b.key === a.key ? 'The key repeats.' : 'Sing the ' + (b.key > a.key ? 'rise' : 'fall') + ' before playing both notes.') };
  }
  const distance = Math.abs(a.key - b.key);
  if (number < 6) {
    const choices = ['Higher', 'Lower', 'Same key'];
    const answer = choices[b.key > a.key ? 0 : b.key < a.key ? 1 : 2];
    return { question: location + ' · ' + pair + '. Where does the second sound go?',
      answers: [answer, ...choices.filter(s => s !== answer)], why: 'Try that pair again. Higher sounds lie to the right and lower ones to the left.' };
  }
  const amounts = [distance, distance + 1, distance > 0 ? distance - 1 : 2];
  return { question: location + ' · How far is ' + pair + ' in semitones?',
    answers: amounts.map(n => String(n)), why: 'Count each neighbouring key, black or white, after the starting key. ' +
      (distance === 0 ? 'A repeated note travels no distance.' : pair + ' spans ' + distance + (distance === 1 ? ' semitone.' : ' semitones.')) };
}
