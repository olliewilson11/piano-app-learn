import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVoice, WHOLE } from '../../tools/carols/lily.mjs';

const Q = WHOLE / 4;
const pitches = (source, options) => parseVoice(source, options).events.map((e) => (e.kind === 'note' ? e.pitches.map((p) => p.midi) : e.kind));
const lengths = (source) => parseVoice(source).events.map((e) => e.dur);

test('in relative mode a note sits within a fourth of the one before, unless marked up or down', () => {
  assert.deepEqual(pitches("\\relative c' { c4 e g c | b g' f, a }"), [[60], [64], [67], [72], [71], [79], [65], [69]]);
  assert.deepEqual(pitches("\\relative c'' { c4 g }"), [[72], [67]]);
  assert.deepEqual(pitches('\\relative c { c4 f b }'), [[48], [53], [59]]);
});

test('a length carries over to the notes that follow, dots included', () => {
  assert.deepEqual(lengths("\\relative c' { c4. d e8 f2 g g1 a16 b8. }"), [72, 72, 24, 96, 96, 192, 12, 36]);
});

test('flats and sharps are read from their Dutch names, long and short', () => {
  assert.deepEqual(pitches("\\relative c' { bes4 ees as es fis cis aes }"), [[58], [63], [68], [63], [66], [61], [56]]);
  const [flat] = parseVoice("\\relative c' { bes4 }").events;
  assert.deepEqual(flat.pitches[0], { step: 'B', alter: -1, octave: 3, midi: 58 });
});

test('a rest written at a pitch is a rest, and still moves the place the next note is read from', () => {
  assert.deepEqual(pitches("\\relative c' { a'4 d,\\rest d\\rest a' }"), [[69], 'rest', 'rest', [69]]);
});

test('a plain rest and a spacer take time but leave the place alone, and a multiplied length is taken whole', () => {
  const { events } = parseVoice("\\relative c' { s2*3 r4 c R1 }");

  assert.deepEqual(events.map((e) => [e.kind, e.dur]), [['skip', 288], ['rest', 48], ['note', 48], ['rest', 192]]);
  assert.equal(events[2].pitches[0].midi, 60);
});

test('every event knows when it starts, and bar checks are reported where they fall', () => {
  const { events, checks } = parseVoice("\\relative c'' { a2~ a4 g8[ f] | e4( d) c2 | }");

  assert.deepEqual(events.map((e) => e.at), [0, 96, 144, 168, 192, 240, 288]);
  assert.deepEqual(events.map((e) => e.tied), [true, false, false, false, false, false, false]);
  assert.deepEqual(checks, [192, 384]);
});

test('the length of a pickup is reported, and later line-break pickups are let through', () => {
  const voice = parseVoice("\\relative c' { \\partial 4 g'4 | c2 c | \\partial 4*3 b2. | \\partial 4 g4 | }");

  assert.equal(voice.partial, Q);
  assert.deepEqual(voice.events.map((e) => e.dur), [48, 96, 96, 144, 48]);
});

test('tempo marks, markup and layout commands are passed over', () => {
  const source = `\\relative c' {
    \\tempo \\markup\\italic"Tranquillo" 8 = 90
    \\slurDashed c4^\\markup\\italic"dolce" d\\fermata \\bar "||" \\break
    \\once \\override Score.RehearsalMark.self-alignment-X = #LEFT
    \\mark\\markup\\smallCapsOldStyle"chorus"
    e_\\markup{ \\bold "x" } \\teeny f8 \\normalsize g\\noBeam % a comment with notes c d e
    a4-> b-. d?4 cis!
  }`;

  assert.deepEqual(pitches(source), [[60], [62], [64], [65], [67], [69], [71], [74], [73]]);
});

test('a repeat is written out, or passed through once when it only stands for the verses', () => {
  assert.deepEqual(pitches("\\relative c' { \\repeat volta 2 { c4 d } e }"), [[60], [62], [60], [62], [64]]);
  assert.deepEqual(pitches("\\relative c' { \\repeat volta 2 { c4 d } e }", { unfold: false }), [[60], [62], [64]]);
});

test('a passage marked to be played twice in full is always written out', () => {
  assert.deepEqual(pitches("\\relative c' { \\repeat unfold 2 { c4 d } e }", { unfold: false }), [[60], [62], [60], [62], [64]]);
});

test('music set beside spacers, as is done to place a pause sign, is read as the music alone', () => {
  const { events, length } = parseVoice("\\relative c' { c4 << {d4\\fermata( e8\\fermata)} {s8 s32 s16. s8}>> | f4 }");

  assert.deepEqual(events.map((e) => [e.kind, e.at, e.dur]), [['note', 0, 48], ['note', 48, 48], ['note', 96, 24], ['note', 120, 48]]);
  assert.equal(length, 168);
  assert.throws(() => parseVoice("\\relative c' { << { c4 } { e4 } >> }"), /two lines of music at once/);
});

test('a chord gives its notes together, and the next note is read from its first note', () => {
  const { events } = parseVoice("\\relative c' { <c e g>4 d <f a>2 }");

  assert.deepEqual(events.map((e) => e.pitches.map((p) => p.midi)), [[60, 64, 67], [62], [65, 69]]);
  assert.deepEqual(events.map((e) => e.dur), [48, 48, 96]);
});

test('a triplet shortens its notes to two thirds', () => {
  assert.deepEqual(lengths("\\relative c' { \\times 2/3 { c8 d e } f4 \\tuplet 3/2 { g8 a b } }"), [16, 16, 16, 48, 16, 16, 16]);
});

test('text the parser cannot read is reported with its place, not skipped', () => {
  assert.throws(() => parseVoice("\\relative c' { c4 @ d }"), /cannot read .*@/);
  assert.throws(() => parseVoice("{ c4 d }"), /relative/);
});

test('notes written small, for the verses that need an extra syllable, are marked as such', () => {
  const { events } = parseVoice("\\relative c'' { \\partial 4 \\teeny a4 | \\normalsize a4. bes8 c4 \\teeny a | \\normalsize g1 }");

  assert.deepEqual(events.map((e) => Boolean(e.cue)), [true, false, false, false, true, false]);
});
