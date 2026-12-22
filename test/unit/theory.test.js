import test from 'node:test';
import assert from 'node:assert/strict';
import { forms, levels, readingPiece, readingScore, technique } from '../../js/score/theory.js';

test('scales and arpeggios spell each degree and return to their tonic in the keyboard range', () => {
  for (let root = 0; root < 12; root++) {
    for (const form of forms) {
      const { notes } = technique(root, form);
      assert.equal(notes.length, 15);
      assert.equal(new Set(notes.slice(0, 7).map((n) => n.name[0])).size, 7);
      assert.deepEqual(notes[0], notes.at(-1));
      for (const { midi, name } of notes) {
        assert.ok(midi >= 48 && midi <= 72);
        const natural = 'C D EF G A B'.indexOf(name[0]);
        const change = name.split('♯').length - name.split('♭').length;
        assert.equal(midi, natural + change + (Number(name.at(-1)) + 1) * 12);
      }
      const chord = technique(root, form === 'major' ? 'major' : 'minor', true);
      assert.deepEqual(
        chord.notes,
        [0, 2, 4, 7, 4, 2, 0].map((i) => notes[i]),
      );
    }
  }
  assert.equal(technique(0, 'natural minor').notes[2].name, 'E♭3');
  assert.deepEqual(
    technique(9, 'melodic minor')
      .notes.slice(5, 10)
      .map((n) => n.name),
    ['F♯4', 'G♯4', 'A4', 'G4', 'F4'],
  );
});

test('reading scores are reproducible, use complete bars and respond to hand and level choices', () => {
  assert.equal(readingPiece('starter'), null);
  assert.equal(readingPiece('reading1:9:right:2'), null);
  for (const level of levels)
    for (const hand of ['left', 'right', 'both']) {
      const id = 'reading1:' + level.grade + ':' + hand + ':42';
      const xml = readingScore(readingPiece(id));
      assert.equal(readingScore(readingPiece(id)), xml);
      const bars = xml.split('<measure ').slice(1);
      assert.equal(bars.length, level.bars);
      for (const bar of bars) {
        const halves = bar.split(/<backup>.*?<\/backup>/);
        assert.equal(halves.length, 2);
        for (const [index, staff] of halves.entries()) {
          const durations = [...staff.matchAll(/<duration>(\d+)<\/duration>/g)];
          assert.equal(
            durations.reduce((sum, m) => sum + Number(m[1]), 0),
            16,
          );
          assert.equal(staff.includes('<pitch>'), hand === 'both' || hand === ['right', 'left'][index]);
        }
      }
    }
});
