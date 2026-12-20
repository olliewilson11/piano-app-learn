import { noteName } from './note-names.js';

export function chordName(notes) {
  const classes = [...new Set(notes.map((n) => n % 12))];
  const types = {
    '0,4,7': 'major',
    '0,3,7': 'minor',
    '0,3,6': 'diminished',
    '0,4,7,10': '7',
    '0,3,7,10': 'm7',
    '0,4,7,11': 'maj7',
  };
  for (const root of classes) {
    const type =
      types[
        classes
          .map((n) => (n - root + 12) % 12)
          .sort((a, b) => a - b)
          .join(',')
      ];
    if (type) return noteName(root + 60).slice(0, -1) + ' ' + type;
  }
  return '';
}

// Suggestions only for fixed-position Ode to Joy and standard C major scales.
export function fingers(piece, notes, hand) {
  if (piece.id !== 'starter' && piece.id !== 'library:library/repertoire/c-major-scale.musicxml') return '';
  const right = piece.id === 'starter' ? '12345' : '12312345';
  const left = piece.id === 'starter' ? '54321' : '54321321';
  return notes
    .map((n) => {
      const i = [0, 2, 4, 5, 7, 9, 11, 12].indexOf(n - (n >= 60 ? 60 : 48));
      if (piece.id !== 'starter' && n === 60 && (notes.includes(72) || hand === 'left')) return 'L1';
      if (i < 0 || i >= right.length) return '';
      return n >= 60 ? 'R' + right[i] : 'L' + left[i];
    })
    .join(' ');
}
