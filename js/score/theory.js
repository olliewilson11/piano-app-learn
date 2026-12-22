import { pianoXml } from './midi.js';

export const tonics = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const minorTonics = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
const patterns = {
  major: [0, 2, 4, 5, 7, 9, 11, 12],
  'natural minor': [0, 2, 3, 5, 7, 8, 10, 12],
  'harmonic minor': [0, 2, 3, 5, 7, 8, 11, 12],
  'melodic minor': [0, 2, 3, 5, 7, 9, 11, 12],
};
export const forms = Object.keys(patterns);

// Spell by degree, so the third of C minor is E flat even though the same key also plays D sharp.
export function technique(root, form, arpeggio = false) {
  const major = form === 'major';
  const name = (major ? tonics : minorTonics)[root];
  const letters = 'CDEFGAB';
  const start = letters.indexOf(name[0]);
  const up = major ? patterns.major : patterns[form === 'minor' ? 'natural minor' : form];
  const down = form === 'melodic minor' ? patterns['natural minor'] : up;
  const degrees = arpeggio ? [0, 2, 4, 7] : [0, 1, 2, 3, 4, 5, 6, 7];
  const note = (pattern, degree) => {
    const midi = 48 + root + pattern[degree];
    const index = (start + degree) % 7;
    const change = ((midi - patterns.major[index] + 6) % 12) - 6;
    const accidental = change < 0 ? '♭'.repeat(-change) : '♯'.repeat(change);
    return { midi, name: letters[index] + accidental + (Math.floor((midi - change) / 12) - 1) };
  };
  return {
    title: name + ' ' + form,
    notes: [
      ...degrees.map((d) => note(up, d)),
      ...degrees
        .slice(0, -1)
        .reverse()
        .map((d) => note(down, d)),
    ],
  };
}

// Keep step order stable. Its index identifies saved reading scores and selects their rhythm patterns.
export const levels = [
  ['Beginner', 'First steps', 40, 2, 0, 1, 'Follow steps in a five-note position. Count four crotchets per bar.'],
  ['Beginner', 'Skips', 52, 2, 0, 2, 'Read steps and skips in C. Hold a minim for two beats.'],
  ['Easy', 'One sharp', 60, 4, 1, 2, 'Read G major with F♯ and count pairs of quavers.'],
  ['Easy', 'Two sharps', 60, 4, 2, 3, 'Read D major with F♯ and C♯. Prepare fourths before moving.'],
  ['Intermediate', 'Dotted rhythms', 72, 4, 2, 4, 'Read fifths and dotted rhythms. Subdivide each beat in two.'],
  [
    'Intermediate',
    'Position changes',
    72,
    6,
    3,
    4,
    'Read A major across changes of hand position. Keep a steady inner pulse.',
  ],
  ['Advanced', 'Semiquavers', 84, 6, 3, 5, 'Count semiquavers in groups of four and prepare sixths.'],
  ['Advanced', 'Syncopation', 96, 8, 4, 5, 'Read E major through syncopation. Keep counting across the beat.'],
  [
    'Advanced',
    'Mixed rhythms',
    108,
    8,
    4,
    7,
    'Mix subdivisions and syncopation. Look ahead for leaps of up to an octave.',
  ],
].map(([band, skill, bpm, bars, sharps, leap, goal], step) => ({
  step,
  band,
  skill,
  label: band + ' · ' + skill,
  bpm,
  bars,
  sharps,
  leap,
  goal,
}));
const roots = [0, 7, 2, 9, 4];
const rhythms = [
  [4, 4, 4, 4],
  [4, 4, 8],
  [2, 2, 4, 4, 4],
  [4, 2, 2, 8],
  [6, 2, 4, 4],
  [4, 6, 2, 4],
  [1, 1, 1, 1, 4, 4, 4],
  [2, 4, 2, 4, 4],
  [6, 2, 2, 2, 1, 1, 1, 1],
];
export function readingId(step, hand) {
  return 'reading1:' + step + ':' + hand + ':' + Math.floor(Math.random() * 4294967296);
}
export function readingPiece(id) {
  const match = /^reading1:([0-8]):(left|right|both):(\d{1,10})$/.exec(id);
  if (!match) return null;
  const level = levels[+match[1]];
  return {
    id,
    level,
    hand: match[2],
    seed: +match[3],
    bpm: level.bpm,
    cover: 1,
    title: 'Sight-reading · ' + level.label,
    by: 'Reading practice',
  };
}
// A short seed in history lets Play again reproduce the exact same score without storing a file.
export function readingScore({ level, hand, seed }) {
  const { bars, step, leap, sharps } = level;
  const next = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  };
  const root = roots[sharps];
  const notes = [];
  const pitch = (degree) => root + patterns.major[degree % 7] + 12 * Math.floor(degree / 7);
  let degree = 0;
  for (let bar = 0; bar < bars; bar++) {
    const finalBar = bar === bars - 1;
    const rhythm =
      finalBar && step > 0 ? rhythms[1] : rhythms[bar === 0 ? step : step === 8 && bar === 1 ? 7 : next(step + 1)];
    let time = bar * 16;
    const bass = hand === 'left';
    for (const [i, length] of rhythm.entries()) {
      if (time > 0) {
        const low = Math.max(0, degree - leap);
        const high = Math.min(step < 2 ? 4 : 7, degree + leap);
        // Finish the phrase on a reachable tonic, approaching it within the level's leap limit.
        const end = step >= 2 && degree >= 4 ? 7 : 0;
        const remaining = rhythm.length - 1 - i;
        if (finalBar && remaining === 1 && degree === end) {
          degree = end === 0 ? 1 : 6;
        } else if (finalBar && Math.abs(degree - end) >= remaining * leap) {
          degree += Math.sign(end - degree) * Math.min(leap, Math.abs(end - degree));
        } else {
          const choice = low + next(high - low);
          degree = choice < degree ? choice : choice + 1;
        }
      }
      notes.push({ n: (bass ? (root > 4 ? 36 : 48) : 60) + pitch(degree), time, length, staff: bass ? 2 : 1 });
      time += length;
    }
    if (hand === 'both') {
      const bass = 48 + root - (root > 4 ? 12 : 0);
      const count = step < 2 ? 1 : step < 5 ? 2 : 4;
      for (let i = 0; i < count; i++) {
        const offset = [0, 7, 4, 7][i];
        notes.push({ n: bass + offset, time: bar * 16 + i * (16 / count), length: 16 / count, staff: 2 });
      }
    }
  }
  return pianoXml(notes).replace('</divisions>', '</divisions><key><fifths>' + sharps + '</fifths></key>');
}
