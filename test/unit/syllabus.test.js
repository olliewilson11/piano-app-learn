import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { syllabus, checkpoints, complete, stagesFor } from '../../js/ui/syllabus-data.js';
import { levels } from '../../js/score/arrange.js';

test('each syllabus checkpoint names an original song edition, an answer and a playable task', () => {
  const files = new Set(['starter.musicxml']);
  for (const shelf of ['melodies', 'pop', 'modern', 'repertoire']) {
    const catalogue = JSON.parse(
      readFileSync(new URL('../../pieces/library/' + shelf + '.json', import.meta.url), 'utf8'),
    );
    for (const piece of catalogue.pieces)
      if (!['Scales', 'Arpeggios'].includes(piece.genre)) files.add(piece.file);
  }
  assert.equal(new Set(syllabus.map((l) => l.id)).size, 48);
  assert.equal(new Set(syllabus.map((l) => l.unit)).size, 12);
  assert.deepEqual([...new Set(syllabus.map((l) => l.level))], levels);
  for (const level of levels) assert.equal(syllabus.filter((l) => l.level === level).length, 12);
  assert.equal(new Set(checkpoints.map((l) => l.id)).size, 144);
  for (const lesson of syllabus) {
    const [first, second, final] = stagesFor(lesson);
    assert.ok(lesson.warmup);
    assert.notEqual(first.file, second.file);
    assert.equal(first.file, final.file);
    assert.ok(final.independent);
    const done = { [first.id]: 1, [second.id]: 1 };
    assert.equal(complete(lesson, done), false);
    done[final.id] = 1;
    assert.equal(complete(lesson, done), true);
  }
  for (const stage of checkpoints) {
    assert.ok(files.has(stage.file), stage.file);
    const xml = readFileSync(new URL('../../pieces/' + stage.file, import.meta.url), 'utf8');
    assert.ok(
      stage.start >= 1 && stage.end >= stage.start && stage.end <= xml.match(/<measure\b/g).length,
      stage.id,
    );
  }
  for (const [index, l] of syllabus.entries()) {
    assert.equal(l.number, index + 1);
    assert.equal(l.total, syllabus.length);
    assert.ok(files.has(l.file), l.file);
    assert.ok(l.explanation && l.question && l.tip && l.why);
    assert.equal(new Set(l.options).size, 3);
    assert.ok(l.start > 0 && l.end >= l.start);
    if ((index + 1) % 12 === 0) {
      const xml = readFileSync(new URL('../../pieces/' + l.file, import.meta.url), 'utf8');
      assert.equal(l.hand, 'both');
      assert.equal(l.start, 1);
      assert.equal(l.end, xml.match(/<measure\b/g).length);
    }
  }
});
