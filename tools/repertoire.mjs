// Diatonic notes, C4 = 0. Durations in sixteenths. Airs contain the
// melody alone, with a new simple left hand chosen for each measure.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const folder = new URL('../pieces/library/', import.meta.url);
mkdirSync(new URL('repertoire/', folder), { recursive: true });
const pieces = [];
const letters = 'CDEFGAB';
const mod = (n) => ((n % 7) + 7) % 7;
const types = {
  1: '16th',
  2: 'eighth',
  3: 'eighth',
  4: 'quarter',
  6: 'quarter',
  8: 'half',
  12: 'half',
  16: 'whole',
};
function make(title, by, genre, key, fifths, meter, bars, level, cover) {
  const id = title
    .toLowerCase()
    .replace('♭', '-flat')
    .replace('♯', '-sharp')
    .replace(/[^a-z0-9]+/g, '-');
  const file = 'library/repertoire/' + id + '.musicxml';
  if (pieces.some((p) => p.file === file)) throw Error(title);
  const xml = (n, d, staff) => {
    const step = letters[mod(n)];
    const alter = (fifths < 0 ? 'BEADGCF' : 'FCGDAEB').slice(0, Math.abs(fifths)).includes(step)
      ? Math.sign(fifths)
      : 0;
    const pitch =
      n === null
        ? '<rest/>'
        : '<pitch><step>' +
          step +
          '</step><alter>' +
          alter +
          '</alter><octave>' +
          (4 + Math.floor(n / 7)) +
          '</octave></pitch>';
    if (!types[d]) throw Error('Duration ' + d);
    return (
      '<note>' +
      pitch +
      '<duration>' +
      d +
      '</duration><voice>' +
      staff +
      '</voice><type>' +
      types[d] +
      '</type>' +
      ([3, 6, 12].includes(d) ? '<dot/>' : '') +
      '<staff>' +
      staff +
      '</staff></note>'
    );
  };
  const [beats, unit] = meter.split('/');
  const size = (beats * 16) / unit;
  const measures = bars.map(([treble, bass], i) => {
    const length = (part) => part.reduce((sum, [, d]) => sum + d, 0);
    const ticks = length(treble);
    if (ticks !== length(bass) || ticks > size) throw Error(title);
    const attrs = i
      ? ''
      : '<attributes><divisions>4</divisions><key><fifths>' +
        fifths +
        '</fifths></key><time><beats>' +
        beats +
        '</beats><beat-type>' +
        unit +
        '</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>';
    return (
      '<measure number="' +
      (i + 1) +
      '"' +
      (ticks < size ? ' implicit="yes"' : '') +
      '>' +
      attrs +
      treble.map(([n, d]) => xml(n, d, 1)).join('') +
      '<backup><duration>' +
      ticks +
      '</duration></backup>' +
      bass.map(([n, d]) => xml(n, d, 2)).join('') +
      '</measure>'
    );
  });
  writeFileSync(
    new URL('../' + file, folder),
    '<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="3.1"><work><work-title>' +
      title +
      '</work-title></work><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">\n' +
      measures.join('\n') +
      '\n</part></score-partwise>\n',
  );
  pieces.push({ title, by, genre, key, level, cover, file });
}
const airs = JSON.parse(readFileSync(new URL('airs.json', import.meta.url)));
for (const [i, a] of airs.entries()) {
  const tonic = letters.indexOf(a.key[0]);
  const notes = a.bars
    .flat()
    .map(([n]) => n)
    .filter((n) => n !== null);
  const shift = Math.min(...notes) >= 5 ? -7 : 0;
  const bars = a.bars.map((part, j) => {
    const treble = part.map(([n, d]) => [n === null ? null : n + shift, d]);
    const ticks = part.reduce((t, [, d]) => t + d, 0);
    const weight = (root) =>
      part.reduce((sum, [n, d]) => sum + (n !== null && [0, 2, 4].includes(mod(n - root)) ? d : 0), 0);
    const root = [tonic, tonic + 4, tonic + 3, tonic + 5, tonic + 1].sort((a, b) => weight(b) - weight(a))[0];
    const bass = mod(root + 3) - 10;
    const left = [];
    for (let t = ticks; t > 0;) {
      const d = [16, 12, 8, 6, 4, 3, 2, 1].find((d) => d <= t);
      left.push([j === 0 && ticks < 6 ? null : bass, d]);
      t -= d;
    }
    return [treble, left];
  });
  make(
    a.title,
    a.collection === 'oneills1850' ? 'O’Neill’s Music of Ireland' : 'Aird’s Airs',
    'Traditional',
    a.key,
    { C: 0, G: 1, D: 2, F: -1, Am: 0, Dm: -1, Em: 1 }[a.key],
    a.meter,
    bars,
    a.bars.flat().some(([, d]) => d === 1) ? 'Intermediate' : 'Easy',
    i % 8,
  );
}
for (const [i, key] of ['D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯'].entries()) {
  const tonic = letters.indexOf(key[0]);
  for (const arpeggio of [false, true]) {
    const pattern = arpeggio
      ? [0, 2, 4, 7, 9, 11, 14, 11, 9, 7, 4, 2, 0, 2, 4, 0]
      : [0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1, 0, 0];
    const bars = [];
    for (let k = 0; k < 16; k += 4)
      bars.push([0, -7].map((offset) => pattern.slice(k, k + 4).map((n) => [tonic + n + offset, 4])));
    make(
      key + ' major ' + (arpeggio ? 'arpeggio' : 'scale'),
      'Parallel hands',
      arpeggio ? 'Arpeggios' : 'Scales',
      key,
      i - 5,
      '4/4',
      bars,
      arpeggio ? 'Intermediate' : Math.abs(i - 5) <= 1 ? 'Beginner' : 'Easy',
      i % 8,
    );
  }
}
writeFileSync(
  new URL('repertoire.json', folder),
  JSON.stringify({ title: 'Repertoire', note: 'Traditional melodies and technique exercises', pieces }, null, 2) +
    '\n',
);
console.log(pieces.length);
