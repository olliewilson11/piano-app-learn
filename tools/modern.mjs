// Original hook and answer pairs. Lowercase notes are in octave five.
// A 16-bar form with an altered return, bridge, and a tonic resolution.
import { pianoXml } from '../js/score/midi.js';
import { mkdirSync, writeFileSync } from 'node:fs';
const root = new URL('../pieces/library/', import.meta.url);
mkdirSync(new URL('modern/', root), { recursive: true });
const tunes = [
  ['Neon Tide', 'Dream pop', 84, 4, 'FAEG', 'AcGeG EdcAG GBeBG AdBAG', 'cAeGA cEdcA BGeBG BdAGD', 0],
  ['Night Bus', 'Synth pop', 108, 5, 'AEFG', 'EAcBE GBGEB AcFcA BAdBG', 'AcBce eBGEB cAGAc ddBAG', 1],
  ['Apricot Sky', 'Indie pop', 96, 0, 'CGAF', 'GEGcE DGBAG EAcBA FAGAF', 'cecdc BAGDG AcEGA cAGAF', 2],
  ['Soft Focus', 'Lo-fi', 72, 1, 'DEAF', 'FAcAF GBdBG AcEGA AGeAc', 'AdcFA BAGBE EAcBA FcEGA', 3],
  ['Signal Fires', 'Dance pop', 120, 6, 'AFGC', 'AcAce cAcAF BdBAG GEGce', 'eAcBA AcGAE GdBAG cGEdc', 1],
  ['Last Train Home', 'Piano ballad', 60, 2, 'FCDG', 'AAGFc GEGEC DAFED GBdBG', 'cAcAG EGEGc FAdAF BGABd', 3],
  ['After Hours', 'Neo soul', 84, 7, 'DGCE', 'FAdcA BGdBA EGcGE GEBGE', 'dcAFA dBAGB gecGE eBGEB', 0],
  ['Open Windows', 'Indie pop', 108, 3, 'CEFA', 'EGcGE BGEGB AcAFG EAcBA', 'GeGdc EGBdB cAGFA AeGcA', 2],
  ['Blue Hour', 'Dream pop', 72, 5, 'AEDF', 'cAGEA BEGEB AFDFA FAcAG', 'edcEA dBAGE dAFED AcAFC', 3],
  ['Side Street', 'Electro funk', 120, 7, 'EGDA', 'EBGEB GBdGB DAFDA AcEAc', 'BGEBG dBGDG AFDAF ecAcA', 1],
  ['Orbit Lines', 'Synth pop', 96, 4, 'GAFE', 'BAGdB cAEAc AFGAc BGEBG', 'dBAGD cAcBA cAGAF eBGEG', 0],
  ['Flashback', 'Dance pop', 144, 0, 'ACGF', 'AcEAc EcGEG GBdBG AFcAF', 'ecAeA GecEG dBGAB cAGAF', 2],
];
const chord = {
  A: [45, 52, 55, 60],
  C: [48, 55, 59, 64],
  D: [38, 45, 48, 53],
  E: [40, 47, 50, 55],
  F: [41, 48, 52, 57],
  G: [43, 50, 53, 59],
};
const pitch = (n) =>
  'CDEFGAB'.includes(n) ? 60 + 'C D EF G A B'.indexOf(n) : 72 + 'C D EF G A B'.indexOf(n.toUpperCase());
const pieces = tunes.map(([title, style, bpm, cover, harmony, hook, answer, groove]) => {
  const notes = [];
  const melody = hook.split(' '),
    bridge = answer.split(' ');
  const rhythms = [
    [0, 3, 6, 10, 12],
    [0, 2, 5, 8, 14],
    [0, 4, 6, 9, 12],
    [0, 6, 8, 11, 14],
  ];
  const patterns = [
    [0, 6, 8, 11, 14],
    [0, 3, 6, 8, 10, 12, 15],
    [0, 4, 7, 10, 12, 14],
    [0, 2, 4, 6, 8, 10, 12, 14],
  ];
  for (let i = 0; i < 16; i++) {
    const last = i === 15;
    const symbol = harmony[last ? 0 : i % 4],
      tones = chord[symbol];
    const motif = (i >= 8 && i < 12 ? bridge : melody)[i % 4];
    const onsets = last ? [0] : rhythms[(groove + (i % 2) + (i >= 4 && i < 8 ? 1 : 0)) % 4];
    const add = (staff, n, at, length) => notes.push({ staff, n, time: 16 * i + at, length });
    onsets.forEach((at, j) => {
      const n = last ? tones[0] + 24 : pitch(motif[j]);
      const length = (onsets[j + 1] ?? 16) - at;
      add(1, n, at, length);
      if (j === 0 || (i >= 8 && j === 3)) {
        const harmony = tones
          .map((t) => t + 12 * Math.floor((n - 3 - t) / 12))
          .filter((t) => n - t <= 8 && t >= 55)
          .sort((a, b) => b - a);
        if (harmony.length) add(1, harmony[0], at, length);
      }
    });
    const bass = last ? [0] : patterns[groove];
    bass.forEach((at, j) => {
      const n = [0, 1, 2, 1, 3, 2, 1, 2][j];
      const length = (bass[j + 1] ?? 16) - at;
      add(2, tones[n], at, length);
      if (!j) add(2, tones[0] + 12, at, length);
    });
  }
  const file = 'library/modern/' + title.toLowerCase().replaceAll(' ', '-') + '.musicxml';
  writeFileSync(new URL('../' + file, root), pianoXml(notes) + '\n');
  return { title, by: style + ' · Piano Practice', bpm, cover, genre: 'Pop', level: 'Advanced', file };
});
writeFileSync(
  new URL('modern.json', root),
  JSON.stringify({ title: 'After dark', note: 'Contemporary piano originals', pieces }, null, 2) + '\n',
);
