// Short teaching arrangements. Uppercase pitches start on C4, lowercase on C5.
// Durations are eighths (default quarter). Each bass letter lasts one measure.
import { writeFileSync, mkdirSync } from 'node:fs';
const root = new URL('../pieces/library/', import.meta.url);
mkdirSync(new URL('melodies/', root), { recursive: true });
const pieces = [];
function song(title, by, genre, cover, beats, bass, line, level = 'Beginner') {
  const bars = line.split('|');
  if (bass.length !== bars.length) throw Error(title);
  function note(pitch, duration, staff, sharp = '') {
    const type = { 1: 'eighth', 2: 'quarter', 3: 'quarter', 4: 'half', 6: 'half', 8: 'whole' }[duration];
    const octave = staff === 2 ? ('AB'.includes(pitch) ? 2 : 3) : pitch === pitch.toLowerCase() ? 5 : 4;
    const body =
      pitch === '-'
        ? '<rest/>'
        : `<pitch><step>${pitch.toUpperCase()}</step>${sharp ? '<alter>1</alter>' : ''}<octave>${octave}</octave></pitch>`;
    return `<note>${body}<duration>${duration}</duration><voice>${staff}</voice><type>${type}</type>${[3, 6].includes(duration) ? '<dot/>' : ''}<staff>${staff}</staff></note>`;
  }
  const measures = bars.map((bar, i) => {
    let length = 0;
    const melody = bar.replace(/([a-gA-G-])(#?)(\d?)/g, (_, pitch, sharp, n) => {
      length += +n || 2;
      return note(pitch, +n || 2, 1, sharp);
    });
    if (length !== beats * 2) throw Error(title + ' ' + bar);
    const attrs = i
      ? ''
      : `<attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>${beats}</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>`;
    return `<measure number="${i + 1}">${attrs}${melody}<backup><duration>${length}</duration></backup>${note(bass[i], length, 2)}</measure>`;
  });
  const file =
    'library/melodies/' +
    title
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-') +
    '.musicxml';
  writeFileSync(
    new URL('../' + file, root),
    `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1"><work><work-title>${title}</work-title></work><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">
${measures.join('\n')}
</part></score-partwise>\n`,
  );
  pieces.push({ title, by, genre, cover, level, file });
}
song(
  'Twinkle, Twinkle, Little Star',
  'Traditional French',
  'Traditional',
  0,
  4,
  'CFCGCGCGCFCG',
  'CCGG|AAG4|FFEE|DDC4|GGFF|EED4|GGFF|EED4|CCGG|AAG4|FFEE|DDC4',
);
song(
  'Sakura Sakura',
  'Traditional Japanese',
  'Traditional',
  1,
  4,
  'AAAFEDAFEDAAEA',
  'AAB4|AAB4|ABcB|AB1A1F4|ECEF|EE1C1B4|ABcB|AB1A1F4|ECEF|EE1C1B4|AAB4|AAB4|EFBA|E8',
  'Easy',
);
song(
  'Frère Jacques',
  'Traditional French',
  'Traditional',
  2,
  4,
  'CCCCGGCC',
  'CDEC|CDEC|EFG4|EFG4|G1A1G1F1EC|G1A1G1F1EC|CGC4|CGC4',
);
song(
  'Drunken Sailor',
  'Traditional sea shanty',
  'Traditional',
  3,
  4,
  'DDCCDDCD',
  'A1A1A1A1A1A1A|ADFA|G1G1G1G1G1G1G|GCEG|A1A1A1A1A1A1A|ABcd|dcAG|FDD4',
  'Easy',
);
song(
  'Mary Had a Little Lamb',
  'Traditional American',
  'Traditional',
  4,
  4,
  'CCGCCCGC',
  'EDCD|EEE4|DDD4|EGG4|EDCD|EEEE|DDED|C8',
);
song(
  'London Bridge',
  'Traditional English',
  'Traditional',
  5,
  4,
  'CCGCCCGC',
  'G3A1GF|EFG4|DEF4|EFG4|G3A1GF|EFG4|D4G4|EC4-',
);
song(
  'Lightly Row',
  'Traditional German',
  'Traditional',
  7,
  4,
  'CGCGCGCC',
  'GEE4|FDD4|CDEF|GGG4|GEE4|FDD4|CEGG|E4E4',
);
song(
  'Hot Cross Buns',
  'Traditional English',
  'Traditional',
  2,
  4,
  'CCGGCCGC',
  'EDC4|EDC4|C1C1C1C1D1D1D1D1|EDC4|EDC4|EDC4|C1C1C1C1D1D1D1D1|EDC4',
);
song(
  'Jingle Bells',
  'James Lord Pierpont',
  'Christmas',
  6,
  4,
  'CCCCFGGGCCCCFGGC',
  'EEE4|EEE4|EGC3D1|E8|FFFF|FEEE1E1|EDDE|D4G4|EEE4|EEE4|EGC3D1|E8|FFFF|FEEE1E1|GGFD|C8',
);
song(
  'Old MacDonald',
  'Traditional American',
  'Traditional',
  7,
  4,
  'CFCCCFGC',
  'CCCG|AAG4|EEDD|C8|CCCG|AAG4|EEDD|C8',
);
song(
  'Yankee Doodle',
  'Traditional American',
  'Traditional',
  3,
  4,
  'CCCGCCGC',
  'CCDE|CEDG|CCDE|C4B4|CCDE|FEDC|GABC|C8',
);
song(
  'Au clair de la lune',
  'Traditional French',
  'Traditional',
  0,
  4,
  'CCGCCCGCGGGGCCGC',
  'CCCD|E4D4|CEDD|C8|CCCD|E4D4|CEDD|C8|DDDD|G4G4|FEDC|D8|CCCD|E4D4|CEDD|C8',
);
song(
  'Brahms’ Lullaby',
  'Johannes Brahms',
  'Classical',
  4,
  3,
  'CCCCCGGGGGC',
  '-4E1E1|G4E1E1|G4E1G1|cBA|A4F1G1|AFD|G4E1E1|G4E1E1|G4G1B1|dcA|C6',
  'Easy',
);
song('Autumn Waltz', 'Original study', 'Study', 5, 3, 'ACFGACGA', 'ACE|GEC|FAc|BGD|ACE|GEC|DBA|A6');
song(
  'Long, Long Ago',
  'Thomas Haynes Bayly',
  'Classical',
  2,
  4,
  'CCFGCCGC',
  'C3D1EF|G3A1G4|A4G4|E4D4|C3D1EF|G3A1G4|AED4|C8',
  'Easy',
);
song(
  'Skip to My Lou',
  'Traditional American',
  'Traditional',
  5,
  4,
  'CCGGCCGC',
  'EGEG|AAA4|DFDF|GGG4|EGEG|AAA4|GEDD|C8',
);
song(
  'Three Blind Mice',
  'Traditional English',
  'Traditional',
  7,
  3,
  'CCCCGCGC',
  'EDC|EDC|GFE|GFE|G1G1cB|A1G1FE|G1G1cB|A1G1FE',
  'Easy',
);
song(
  'When the Saints Go Marching In',
  'Traditional American',
  'Traditional',
  3,
  4,
  'CCCGCCFGCCGC',
  '-CEF|G8|-CEF|G8|-CEF|G4E4|C4E4|D8|-EED|C4CE|G4GF|EC4-',
);
song(
  'Für Elise · Theme',
  'Ludwig van Beethoven',
  'Classical',
  0,
  3,
  'EAAECAAEAAAECAAA',
  '-4e1d#1|e1d#1e1B1d1c1|A3C1E1A1|B3E1G#1B1|c3E1e1d#1|e1d#1e1B1d1c1|A3C1E1A1|B3E1c1B1|A6|e1d#1e1B1d1c1|A3C1E1A1|B3E1G#1B1|c3E1e1d#1|e1d#1e1B1d1c1|A3E1c1B1|A6',
  'Intermediate',
);
song(
  'Largo · New World Symphony',
  'Antonín Dvořák',
  'Classical',
  3,
  4,
  'CCGCCCGC',
  'E3G1G4|E3D1C4|D3E1G3E1|D8|E3G1G4|E3D1C4|D3E1D3C1|C8',
  'Easy',
);
song(
  'Canon in C · Theme',
  'Johann Pachelbel',
  'Classical',
  4,
  4,
  'CGAEFCFGCGAEFCFGC',
  'e8|d8|c8|B8|A8|G8|A8|B8|c4E4|G4D4|C4A4|B4G4|A4F4|G4E4|F4A4|G4B4|c8',
  'Easy',
);
song(
  'Can-Can · Theme',
  'Jacques Offenbach',
  'Classical',
  5,
  4,
  'CCGGCCGC',
  'CCDE|G1E1E1G1E4|DDDE|F1D1D1F1D4|CCDE|G1E1E1G1E4|D1G1F1E1D1G1F1D1|C8',
  'Easy',
);
writeFileSync(
  new URL('melodies.json', root),
  JSON.stringify(
    {
      title: 'Melodies',
      note: 'Short arrangements for two hands. Start with the right hand for melody only.',
      pieces,
    },
    null,
    2,
  ) + '\n',
);
