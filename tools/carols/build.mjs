// Writes the carols of the Christmas shelf from their sources: three files for each carol.
// Usage: node tools/carols/build.mjs            write pieces/library/christmas/*.musicxml and christmas.json, and report
//        node tools/carols/build.mjs --check    report only, and fail if any carol has a problem
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCarol, problems, barlines } from './book.mjs';
import { transpose, toMusicXml } from './score.mjs';
import { CAROLS, LEVELS } from './carols.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOURCES = path.join(HERE, 'sources');
const OUT = path.join(HERE, '..', '..', 'pieces', 'library', 'christmas');
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteName = (midi) => NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
const checkOnly = process.argv.includes('--check');

/** A carol from the list, read from its source and moved into its key. */
export function load(entry) {
  const file = fs.readdirSync(SOURCES).find((name) => name.startsWith(entry.file));
  if (!file) throw new Error(`no source file starts with ${entry.file}`);
  let text = fs.readFileSync(path.join(SOURCES, file), 'utf8');
  for (const [found, instead] of entry.edits ?? []) {
    if (text.split(found).length !== 2) throw new Error(`${entry.id}: "${found}" should stand in the source exactly once`);
    text = text.replace(found, instead);
  }
  const read = readCarol(text, { index: entry.index ?? 0, unfold: entry.unfold ?? false, cues: entry.cues ?? true, from: entry.from ?? 0 });
  return { file, carol: entry.move ? transpose(read, entry.move) : read };
}

/** The Christmas shelf as the app's library lists it. */
export function shelf() {
  return {
    title: 'Christmas',
    note: 'Each carol comes in three steps: the tune alone, the tune with the bass, then all four parts as a hymn is played. '
      + 'Set from A Collection of Christmas Carols, edited by Benjamin Bloomfield, which is in the public domain.',
    pieces: CAROLS.map((entry) => ({
      title: entry.title,
      by: entry.by,
      versions: LEVELS.map(([level, label], n) => ({ label, file: `library/christmas/${entry.id}-${n + 1}-${level}.musicxml` })),
    })),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let bad = 0;
  if (!checkOnly) fs.mkdirSync(OUT, { recursive: true });
  for (const entry of CAROLS) {
    const { file, carol } = load(entry);
    const found = problems(carol);
    const range = (voice) => {
      const midis = carol.voices[voice].filter((e) => e.kind === 'note').flatMap((e) => e.pitches.map((p) => p.midi));
      return `${noteName(Math.min(...midis))}-${noteName(Math.max(...midis))}`;
    };
    console.log(`${entry.id.padEnd(30)} ${String(carol.key.fifths).padStart(2)} ${carol.time.join('/')} ${String(barlines(carol).length + 1).padStart(2)} bars`
      + `  tune ${range('S')}  bass ${range('B')}  from ${file}`);
    for (const problem of found) console.log(`    ! ${problem}`);
    bad += found.filter((problem) => !/a leap of/.test(problem)).length;      // a leap is a warning to look at, not a fault
    if (checkOnly) continue;
    LEVELS.forEach(([level], n) => {
      fs.writeFileSync(path.join(OUT, `${entry.id}-${n + 1}-${level}.musicxml`), toMusicXml(carol, { title: entry.title, level }));
    });
  }
  if (bad > 0) { console.error(`${bad} problem(s)`); process.exit(1); }
  if (!checkOnly) fs.writeFileSync(path.join(OUT, '..', 'christmas.json'), JSON.stringify(shelf(), null, 2) + '\n');
}
