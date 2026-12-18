import test from 'node:test';
import assert from 'node:assert/strict';
import { noteName, noteNames } from '../../js/ui/note-names.js';

test('a note is named by its letter and octave, with middle C as C4', () => {
  assert.deepEqual([60, 69, 59, 21, 108].map(noteName), ['C4', 'A4', 'B3', 'A0', 'C8']);
});

test('a black key is named as a sharp', () => {
  assert.deepEqual([61, 66, 70].map(noteName), ['C\u266f4', 'F\u266f4', 'A\u266f4']);
});

test('several notes are named low to high in one line', () => {
  assert.equal(noteNames([67, 60, 64]), 'C4 E4 G4');
  assert.equal(noteNames([]), '');
});
