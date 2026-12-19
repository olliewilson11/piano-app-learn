import test from 'node:test';
import assert from 'node:assert/strict';
import { readCarol } from '../../tools/carols/book.mjs';
import { transpose, toMusicXml } from '../../tools/carols/score.mjs';

const lily = (key, time, s, a, t, b) => `
global = { \\key ${key} \\time ${time} }
sopMusic = \\relative c'' { ${s} }
altoMusic = \\relative c' { ${a} }
tenorMusic = \\relative c' { ${t} }
bassMusic = \\relative c { ${b} }
`;
// Three-four with a pickup: two full bars and a last bar that is short by the pickup.
const CAROL = readCarol(lily('bes \\major', '3/4',
  '\\partial 4 bes4 | bes4. a8 g4 | f2 f4~ | f2',
  'f4 | f2 ees4 | d2 d4~ | d2',
  'd4 | d2 bes4 | bes2 bes4~ | bes2',
  'bes4 | bes2 ees4 | bes2 bes4~ | bes2'));

/** The notes of a MusicXML string, in order: [measure, step+alter+octave or 'rest', duration, voice, staff]. */
function notes(xml) {
  const out = [];
  for (const [, number, body] of xml.matchAll(/<measure number="(\d+)"[^>]*>([\s\S]*?)<\/measure>/g)) {
    for (const [, note] of body.matchAll(/<note>([\s\S]*?)<\/note>/g)) {
      const pitch = /<step>(\w)<\/step>(?:<alter>(-?\d)<\/alter>)?<octave>(\d)<\/octave>/.exec(note);
      const name = pitch ? pitch[1] + (pitch[2] === '-1' ? 'b' : pitch[2] === '1' ? '#' : '') + pitch[3] : 'rest';
      out.push([Number(number), name, Number(/<duration>(\d+)<\/duration>/.exec(note)[1]),
        Number(/<voice>(\d)<\/voice>/.exec(note)[1]), Number(/<staff>(\d)<\/staff>/.exec(note)?.[1] ?? 1)]);
    }
  }
  return out;
}
const count = (xml, piece) => xml.split(piece).length - 1;

test('the tune alone is written on one staff, with the pickup as a bar of its own', () => {
  const xml = toMusicXml(CAROL, { title: 'Test Carol', level: 'tune' });

  assert.deepEqual(notes(xml), [
    [0, 'Bb4', 48, 1, 1],
    [1, 'Bb4', 72, 1, 1], [1, 'A4', 24, 1, 1], [1, 'G4', 48, 1, 1],
    [2, 'F4', 96, 1, 1], [2, 'F4', 48, 1, 1],
    [3, 'F4', 96, 1, 1],
  ]);
  assert.match(xml, /<measure number="0" implicit="yes">/);
  assert.match(xml, /<divisions>48<\/divisions><key><fifths>-2<\/fifths><\/key><time><beats>3<\/beats><beat-type>4<\/beat-type><\/time>/);
  assert.equal(count(xml, '<staves>'), 0);
  assert.equal(count(xml, '<sign>F</sign>'), 0);
  assert.match(xml, /<work-title>Test Carol<\/work-title>/);
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<!DOCTYPE score-partwise /);
});

test('with the bass, the tune is on the upper staff and the bass on the lower', () => {
  const xml = toMusicXml(CAROL, { title: 'Test Carol', level: 'bass' });

  assert.deepEqual(notes(xml).filter(([measure]) => measure === 1), [
    [1, 'Bb4', 72, 1, 1], [1, 'A4', 24, 1, 1], [1, 'G4', 48, 1, 1],
    [1, 'Bb2', 96, 5, 2], [1, 'Eb3', 48, 5, 2],
  ]);
  assert.match(xml, /<staves>2<\/staves><clef number="1"><sign>G<\/sign><line>2<\/line><\/clef><clef number="2"><sign>F<\/sign><line>4<\/line><\/clef>/);
  assert.equal(count(xml, '<backup><duration>144</duration></backup>'), 2);     // once in each full bar
  assert.equal(count(xml, '<stem>'), 0);
});

test('with all four parts, each staff holds two voices with their stems apart', () => {
  const xml = toMusicXml(CAROL, { title: 'Test Carol', level: 'full' });

  assert.deepEqual(notes(xml).filter(([measure]) => measure === 0), [
    [0, 'Bb4', 48, 1, 1], [0, 'F4', 48, 2, 1], [0, 'D4', 48, 5, 2], [0, 'Bb2', 48, 6, 2],
  ]);
  const stems = [...xml.matchAll(/<voice>(\d)<\/voice>[\s\S]*?<stem>(\w+)<\/stem>/g)].map(([, voice, stem]) => voice + stem);
  assert.deepEqual([...new Set(stems)].sort(), ['1up', '2down', '5up', '6down']);
});

test('a tie is written at both of its ends', () => {
  const xml = toMusicXml(CAROL, { title: 'Test Carol', level: 'tune' });
  const tied = [...xml.matchAll(/<note>([\s\S]*?)<\/note>/g)].map(([, note]) => [...note.matchAll(/<tie type="(\w+)"\/>/g)].map((m) => m[1]).join('+'));

  assert.deepEqual(tied, ['', '', '', '', '', 'start', 'stop']);
  assert.equal(count(xml, '<tied type="start"/>'), 1);
  assert.equal(count(xml, '<tied type="stop"/>'), 1);
});

test('note values carry their dots', () => {
  const xml = toMusicXml(CAROL, { title: 'Test Carol', level: 'tune' });
  const values = [...xml.matchAll(/<type>(\w+)<\/type>((?:<dot\/>)*)/g)].map(([, type, dots]) => type + '.'.repeat(dots.length / 6));

  assert.deepEqual(values, ['quarter', 'quarter.', 'eighth', 'quarter', 'half', 'quarter', 'half']);
});

test('short notes are beamed within the beat, and a lone sixteenth gets a hook', () => {
  const carol = readCarol(lily('c \\major', '2/4', 'c8 d e16 f g8 | a8. b16 c4 | d8 r8 e8 f8', 'c2 | c2 | c2', 'c2 | c2 | c2', 'c2 | c2 | c2'));
  const xml = toMusicXml(carol, { title: 'Beams', level: 'tune' });
  const beams = [...xml.matchAll(/<note>([\s\S]*?)<\/note>/g)]
    .map(([, note]) => [...note.matchAll(/<beam number="(\d)">([\w ]+)<\/beam>/g)].map((m) => m[1] + m[2]).join(','));

  assert.deepEqual(beams, [
    '1begin', '1end',                            // two eighths in the first beat
    '1begin,2begin', '1continue,2end', '1end',   // two sixteenths and an eighth in the second
    '1begin', '1end,2backward hook',             // dotted eighth and sixteenth
    '',                                          // a quarter
    '', '',                                      // an eighth beside a rest stands alone
    '1begin', '1end',
  ]);
});

test('transposing moves every note and the key, and spells the notes for the new key', () => {
  const up = transpose(CAROL, { steps: 1, semitones: 2 });        // B flat major up a tone: C major
  const xml = toMusicXml(up, { title: 'Test Carol', level: 'bass' });

  assert.match(xml, /<fifths>0<\/fifths>/);
  assert.deepEqual(notes(xml).filter(([measure]) => measure === 1).map(([, name]) => name), ['C5', 'B4', 'A4', 'C3', 'F3']);

  const down = transpose(readCarol(lily('a \\major', '4/4', 'a4 gis fis e', 'e1', 'cis1', 'a1')), { steps: -1, semitones: -2 });
  assert.equal(down.key.fifths, 1);                                // A major down a tone: G major
  assert.deepEqual(notes(toMusicXml(down, { title: 'x', level: 'tune' })).map(([, name]) => name), ['G4', 'F#4', 'E4', 'D4']);
});

test('where a voice stands alone a spacer becomes a rest, and where two share a staff it is left as empty time', () => {
  const carol = readCarol(lily('c \\major', '4/4', 'c2 s2 | c1', 'e1 | s1', 'g1 | g1', 'c1 | c1'));

  assert.deepEqual(notes(toMusicXml(carol, { title: 'x', level: 'tune' })).map(([, name, dur]) => [name, dur]), [['C5', 96], ['rest', 96], ['C5', 192]]);
  const full = toMusicXml(carol, { title: 'x', level: 'full' });
  assert.equal(count(full, '<rest/>'), 0);
  assert.equal(count(full, '<forward><duration>96</duration>'), 1);
  assert.equal(count(full, '<forward><duration>192</duration>'), 1);
});

test('a chord in the tune gives its top note to the tune alone, and all its notes to the full version', () => {
  const carol = readCarol(lily('c \\major', '4/4', '<e c>1', 'g1', 'e1', 'c1'));

  assert.deepEqual(notes(toMusicXml(carol, { title: 'x', level: 'tune' })).map(([, name]) => name), ['E5']);
  const full = toMusicXml(carol, { title: 'x', level: 'full' });
  assert.deepEqual(notes(full).filter(([, , , voice]) => voice === 1).map(([, name]) => name), ['E5', 'C5']);
  assert.equal(count(full, '<chord/>'), 1);
});

test('a spacer or a note that runs over a barline is cut at the barline, and the note is tied across it', () => {
  const carol = readCarol(lily('c \\major', '2/4', 'c2 | c2 | c4 c4', 's2*2 | e4 e4', 'g2 | g2 | g2', 'c4 c2 c4 | c2'));
  const full = toMusicXml(carol, { title: 'x', level: 'full' });

  assert.equal(count(full, '<forward><duration>96</duration><voice>2</voice>'), 2);
  const bass = [...full.matchAll(/<note>([\s\S]*?)<\/note>/g)].map(([, note]) => note).filter((note) => note.includes('<voice>6</voice>'))
    .map((note) => [Number(/<duration>(\d+)/.exec(note)[1]), [...note.matchAll(/<tie type="(\w+)"\/>/g)].map((m) => m[1]).join('+')]);
  assert.deepEqual(bass, [[48, ''], [48, 'start'], [48, 'stop'], [48, ''], [96, '']]);
});
