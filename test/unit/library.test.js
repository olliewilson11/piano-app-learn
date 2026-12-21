import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CAROLS, LEVELS } from '../../tools/carols/carols.mjs';
import { load, shelf } from '../../tools/carols/build.mjs';
import { problems } from '../../tools/carols/book.mjs';
import { toMusicXml } from '../../tools/carols/score.mjs';

const LIBRARY = path.resolve(import.meta.dirname, '..', '..', 'pieces', 'library');
const read = (name) => JSON.parse(fs.readFileSync(path.join(LIBRARY, `${name}.json`), 'utf8'));
const filesOf = (shelfData) => shelfData.pieces.flatMap((piece) => (piece.versions ?? [piece]).map((version) => version.file));

test('every shelf names files that exist, and every file in the library is on a shelf', () => {
  for (const name of ['christmas', 'classics', 'melodies', 'repertoire','pop','modern']) {
    const data = read(name);
    assert.ok(data.title && data.note, `${name} has a title and a note`);
    const named = filesOf(data).map((file) => file.replace(`library/${name}/`, '')).sort();
    assert.deepEqual(named, fs.readdirSync(path.join(LIBRARY, name)).sort(), name);
    assert.equal(new Set(data.pieces.map((piece) => piece.title)).size, data.pieces.length, `${name} lists no title twice`);
    for (const piece of data.pieces) assert.ok(Boolean(piece.file) !== Boolean(piece.versions), `${piece.title} has one file or a list of versions`);
  }
});

test('the Christmas shelf and its files are what the carol sources give today', () => {
  assert.deepEqual(read('christmas'), shelf());
  for (const entry of CAROLS) {
    const { carol } = load(entry);
    LEVELS.forEach(([level], n) => {
      const file = path.join(LIBRARY, 'christmas', `${entry.id}-${n + 1}-${level}.musicxml`);
      assert.equal(fs.readFileSync(file, 'utf8'), toMusicXml(carol, { title: entry.title, level }), `${path.basename(file)} is up to date`);
    });
  }
});

test('no carol is read with voices of different lengths or with notes across a barline', () => {
  for (const entry of CAROLS) {
    const faults = problems(load(entry).carol).filter((problem) => !/a leap of/.test(problem));
    assert.deepEqual(faults, [], entry.id);
  }
});

test('each carol keeps to a singable range: the tune from below middle C to the F above the staff, the bass above the bottom E', () => {
  for (const entry of CAROLS) {
    const { carol } = load(entry);
    const midis = (voice) => carol.voices[voice].filter((e) => e.kind === 'note').flatMap((e) => e.pitches.map((p) => p.midi));
    assert.ok(Math.min(...midis('S')) >= 59 && Math.max(...midis('S')) <= 77, `${entry.id}: tune`);
    assert.ok(Math.min(...midis('B')) >= 40 && Math.max(...midis('B')) <= 64, `${entry.id}: bass`);
  }
});

test('where a source file holds two tunes, the shelf has the one its list names', () => {
  const opening = (id) => load(CAROLS.find((entry) => entry.id === id)).carol.voices.S
    .filter((event) => event.kind === 'note').slice(0, 5).map((event) => event.pitches[0].midi);
  assert.deepEqual(opening('away-in-a-manger'), [60, 65, 65, 67, 69]);          // Kirkpatrick, sung in Britain: C F F G A, rising
  assert.deepEqual(opening('while-shepherds-watched'), [67, 71, 71, 69, 67]);   // Winchester Old: G B B A G
});

test('Ding Dong Merrily on High has its refrain twice, as the repeat sign in its source asks', () => {
  const { carol } = load(CAROLS.find((entry) => entry.id === 'ding-dong-merrily-on-high'));
  assert.equal((carol.length - carol.partial) / carol.bar, 24);          // eight bars of verse, then eight of refrain twice
  const tune = (from, to) => carol.voices.S
    .filter((event) => event.kind === 'note' && event.at >= from * carol.bar && event.at < to * carol.bar)
    .map((event) => [event.at % (8 * carol.bar), event.dur, event.pitches[0].midi]);
  assert.deepEqual(tune(16, 24), tune(8, 16));
  assert.equal(tune(8, 16).length > 30, true);
});

test('each bundled arrangement has filter metadata and new exercises cover all major keys', () => {
  const files = ['starter.musicxml', ...['christmas','classics','melodies','repertoire','pop','modern'].flatMap(name=>filesOf(read(name)))];
  const facts = read('facts');
  assert.deepEqual(Object.keys(facts).sort(),files.sort());
  for(const fact of Object.values(facts))assert.ok(fact.signature && fact.skill && fact.bars>0);
  for(const genre of ['Scales','Arpeggios']){
    const exercises=read('repertoire').pieces.filter(p=>p.genre===genre);
    assert.equal(new Set(exercises.map(p=>p.key)).size,12);
  }
});
