import test from 'node:test';
import assert from 'node:assert/strict';
import { readCarol, problems } from '../../tools/carols/book.mjs';

// Two tunes in one file, the way the carol book keeps two settings of the same words together.
const FILE = `
\\header { title = "First" }
global = {
  \\key bes \\major
  \\time 3/4
  \\autoBeamOff
}
sopMusic = \\relative c'' {
  \\partial 4 bes4 | bes2 a4 | \\partial 2 g2 \\bar "|."
}
sopWords = \\lyricmode { A -- way in a }
altoMusic = \\relative c' { f4 | f2 f4 | ees2 }
tenorMusic = \\relative c' { d4 | d2 c4 | bes2 }
bassMusic = \\relative c { bes4 | bes2 f4 | ees2 }
\\score { << \\new Staff << \\sopMusic >> >> }

\\header { title = "Second" }
global = {
  \\key e \\minor
  \\time 6/8
}
sopMusic = \\relative c' { e4 e8 g4. | }
altoMusic = \\relative c' { b4 b8 e4. | }
tenorMusic = \\relative c' { g4 g8 b4. | }
bassMusic = \\relative c { e4 e8 e4. | }
`;

test('a carol is read as its key, its metre, its pickup and four voices', () => {
  const carol = readCarol(FILE);

  assert.deepEqual(carol.key, { fifths: -2, mode: 'major' });
  assert.deepEqual(carol.time, [3, 4]);
  assert.equal(carol.partial, 48);
  assert.equal(carol.bar, 144);
  assert.deepEqual(Object.keys(carol.voices), ['S', 'A', 'T', 'B']);
  assert.deepEqual(carol.voices.S.map((e) => e.pitches[0].midi), [70, 70, 69, 67]);
  assert.deepEqual(carol.voices.B.map((e) => e.pitches[0].midi), [46, 46, 41, 39]);
  assert.deepEqual(problems(carol), []);
});

test('the second tune in a file is read with its own key and metre', () => {
  const carol = readCarol(FILE, { index: 1 });

  assert.deepEqual(carol.key, { fifths: 1, mode: 'minor' });
  assert.deepEqual(carol.time, [6, 8]);
  assert.equal(carol.partial, 0);
  assert.deepEqual(carol.voices.T.map((e) => e.pitches[0].midi), [55, 55, 59]);
});

test('voices of different lengths, a note across a barline and a wild leap are reported', () => {
  const uneven = readCarol(FILE.replace('f4 | f2 f4 | ees2 }', 'f4 | f2 f4 | ees4 }'));
  assert.match(problems(uneven).join('\n'), /A is 48 ticks shorter/);

  const across = readCarol(FILE.replace('e4 e8 g4. |', 'e4 e8 g2. |'), { index: 1 });
  assert.match(problems(across).join('\n'), /S: a note crosses the barline/);

  const leap = readCarol(FILE.replace("bes4 | bes2 a4 | \\partial 2 g2", "bes4 | bes2 a,4 | \\partial 2 g2"));
  assert.match(problems(leap).join('\n'), /S: a leap of 13 semitones/);
});

const SMALL = `
global = { \\key f \\major \\time 4/4 }
sopMusic = \\relative c'' { \\partial 4 \\teeny a4 | \\normalsize a2 g4 \\teeny g | \\normalsize \\partial 4*3 f2. }
altoMusic = \\relative c' { \\partial 4 \\teeny f4 | \\normalsize f2 e4 \\teeny e | \\normalsize \\partial 4*3 c2. }
tenorMusic = \\relative c' { \\partial 4 \\teeny c4 | \\normalsize c2 c4 \\teeny c | \\normalsize \\partial 4*3 a2. }
bassMusic = \\relative c { \\partial 4 \\teeny f4 | \\normalsize f2 c4 \\teeny c | \\normalsize \\partial 4*3 f2. }
`;

test('small notes can be left out: inside the tune they become rests, and a pickup that only they filled goes', () => {
  const kept = readCarol(SMALL);
  assert.equal(kept.partial, 48);
  assert.deepEqual(kept.voices.S.map((e) => e.kind), ['note', 'note', 'note', 'note', 'note']);

  const carol = readCarol(SMALL, { cues: false });
  assert.equal(carol.partial, 0);
  assert.deepEqual(carol.voices.S.map((e) => [e.kind, e.at, e.dur]), [['note', 0, 96], ['note', 96, 48], ['rest', 144, 48], ['note', 192, 144]]);
  assert.equal(carol.length, 336);
  assert.deepEqual(problems(carol), []);
});

test('a carol can be read from a later point, to leave out an introduction', () => {
  const intro = FILE.replace("\\partial 4 bes4 | bes2 a4 | \\partial 2 g2", "\\partial 4 bes4 | bes2 a4 | g2 bes4 | bes2 a4 | \\partial 2 g2")
    .replace('f4 | f2 f4 | ees2 }', 'f4 | f2 f4 | ees2 f4 | f2 f4 | ees2 }')
    .replace('d4 | d2 c4 | bes2 }', 'd4 | d2 c4 | bes2 d4 | d2 c4 | bes2 }')
    .replace('bes4 | bes2 f4 | ees2 }', "bes4 | bes2 f4 | ees2 bes'4 | bes2 f4 | ees2 }");

  const carol = readCarol(intro, { from: 288 });       // the pickup and two bars in: the second pickup

  assert.equal(carol.partial, 48);
  assert.equal(carol.length, 288);
  assert.deepEqual(carol.voices.S.map((e) => [e.at, e.pitches[0].midi]), [[0, 70], [48, 70], [144, 69], [192, 67]]);
  assert.deepEqual(problems(carol), []);
});
