// Durations are in sixteenths. Each sequence of pitches is a four-beat phrase.
import { writeFileSync, mkdirSync } from 'node:fs';
import { pianoXml } from '../js/score/midi.js';
const root = new URL('../pieces/library/', import.meta.url);
mkdirSync(new URL('pop/', root), { recursive: true });
const pieces = [];
const chords = {
  C: [48, 55, 60, 55],
  G: [43, 50, 55, 50],
  A: [45, 52, 57, 52],
  F: [41, 48, 53, 48],
  D: [38, 45, 50, 45],
  E: [40, 47, 52, 47],
};
function song(title, cover, bass, phrases, rhythm, holiday = false) {
  const notes = [];
  const lines = phrases.split('|');
  if (lines.length !== bass.length) throw Error(title);
  lines.forEach((line, i) => {
    let t = 0;
    for (const group of line.split(' ')) {
      const [pitch, duration] = group.split('/');
      const length = Number(duration) || 4;
      if (pitch !== '-') notes.push({ n: Number(pitch), staff: 1, time: i * 16 + t, length });
      t += length;
    }
    if (t !== 16) throw Error(title + ' ' + line);
    const chord = chords[bass[i]];
    const pulse = i === lines.length - 1 ? [0] : rhythm;
    pulse.forEach((offset, j) =>
      notes.push({ n: chord[j % 4], staff: 2, time: i * 16 + offset, length: (pulse[j + 1] ?? 16) - offset }),
    );
  });
  const file = 'library/pop/' + title.toLowerCase().replace(/[^a-z]+/g, '-') + '.musicxml';
  writeFileSync(new URL('../' + file, root), pianoXml(notes) + '\n');
  pieces.push({
    title,
    cover,
    file,
    level: rhythm.length > 3 ? 'Intermediate' : 'Easy',
    genre: 'Pop',
    holiday,
    by: holiday ? 'Traditional · Pop arrangement' : 'Piano Practice · Original',
  });
}
song(
  'City Lights',
  4,
  'CGAFFGAC',
  '64/6 67/2 69 67|62 67/6 71/2 69|69/6 72/2 71 69|65/8 64 60|65/6 69/2 72 69|67 62/6 67/2 71|72/6 69/2 67 64|60/16',
  [0, 6, 12],
);
song(
  'Paper Satellites',
  5,
  'AFCEAFGC',
  '-/2 69/2 69 72/6 71/2|69 65 64/8|-/2 67/2 67 72/6 74/2|71 67 64/8|-/2 69/2 72 76/6 74/2|72 69 65/8|67/2 69/2 71 74 71|72/16',
  [0, 4, 6, 12],
);
song(
  'After the Rain',
  1,
  'FCGAFGCC',
  '69/8 67 65|64/6 67/2 72/8|71/8 69 67|64/12 60|65/8 69 72|74/6 71/2 67/8|64 67 64 62|60/16',
  [0, 8],
);
song(
  'Jingle Bells · Backbeat',
  6,
  'CCCCFCGC' + 'CCCCFCGC',
  '64 64 64/8|64 64 64/8|64 67 60 62|64/16|65 65 65 65|65 64 64 64/2 64/2|64 62 62 64|62/8 67/8|64 64 64/8|64 64 64/8|64 67 60 62|64/16|65 65 65 65|65 64 64 64/2 64/2|67 67 65 62|60/16',
  [0, 6, 8, 14],
  true,
);
song(
  'Deck the Halls · Acoustic pop',
  7,
  'CGGCCGGCGCCGCCGC',
  '67/6 65/2 64 62|60 62 64 60|62/2 64/2 65/2 62/2 64/6 62/2|60/8 59 60|67/6 65/2 64 62|60 62 64 60|62/2 64/2 65/2 62/2 64/6 62/2|60/8 59 60|62/6 64/2 65 62|64/6 65/2 67 62|64/2 66/2 67/2 69/2 71 72|71/8 69/8|67/6 65/2 64 62|60 62 64 60|69/2 69/2 69/2 69/2 67/6 65/2|64 62 60/8',
  [0, 6, 12],
  true,
);
writeFileSync(
  new URL('pop.json', root),
  JSON.stringify(
    { title: 'Pop', note: 'Original miniatures and new arrangements of traditional Christmas melodies.', pieces },
    null,
    2,
  ) + '\n',
);
