// Produce a review inventory and an isolated static preview. No uploads.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const register = [];
function track(path, title, source, basis) {
  const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
  register.push({ path, title, source, basis, hash });
}
const airs = new Map(json('tools/airs.json').map((a) => [a.title, a]));
track('pieces/starter.musicxml', 'Ode to Joy', 'Beethoven · starter score', 'Historical melody · check edition');
for (const shelf of ['melodies', 'repertoire', 'classics', 'christmas', 'pop', 'modern']) {
  for (const p of json('pieces/library/' + shelf + '.json').pieces) {
    let basis = 'Teaching arrangement · verify source and authorship',
      source = 'tools/' + shelf + '.mjs';
    if (shelf === 'repertoire' && p.genre === 'Traditional') {
      const a = airs.get(p.title);
      source = 'music21 10.5.2 · ' + a.collection + ' ' + a.book + ' #' + a.number;
      basis = 'Historical melody · check ABC transcription terms';
    }
    if (shelf === 'classics') {
      source = 'MuseTrainer · pieces/library/README.md';
      basis = 'Public domain mark in score · verify edition';
    }
    if (shelf === 'christmas') {
      source = 'Bloomfield · tools/carols/sources';
      basis = 'Public domain dedication · check each underlying work';
    }
    if (shelf === 'pop' || shelf === 'modern')
      basis = p.holiday
        ? 'Traditional melody · check arrangement'
        : 'New miniature · review authorship and similarity';
    for (const v of p.versions || [p])
      track('pieces/' + v.file, [p.title, v.label, p.by].filter(Boolean).join(' · '), source, basis);
  }
}
for (const path of readdirSync('samples').sort())
  track(
    'samples/' + path,
    path,
    'Alexander Holm · tonejs.github.io/audio/salamander',
    'CC BY 3.0 · review MP3 provenance and credits',
  );
for (const path of readdirSync('art').sort())
  if (path.endsWith('woff2'))
    track('art/' + path, 'Inter', 'Inter Project Authors', 'OFL · vendor/LICENSE-inter.txt');
  else if (['stage.webp', 'keys.webp', 'favourite.webp', 'tempo.webp', 'tune.webp'].includes(path))
    track('art/' + path, path, 'tools/render-home.py', 'Original Blender geometry · review before release');
  else track('art/' + path, path, 'Generated for Piano Practice', 'Check generation terms and marks');
for (const path of readdirSync('icons').sort())
  track('icons/' + path, path, 'docs/icon-source.svg', 'Check branding');
track(
  'vendor/opensheetmusicdisplay.min.js',
  'OSMD 3.0.0',
  'PhonicScore',
  'BSD-3-Clause · verify bundled dependencies and notices',
);
const approvals = json('docs/clearances.json');
const quote = (x) => '"' + String(x).replaceAll('"', '""') + '"';
let pending = 0;
const csv = ['path,title,source,basis,sha256,review,evidence'];
for (const item of register) {
  const proof = approvals[item.path];
  const ready = proof?.sha256 === item.hash && proof.evidence && proof.reviewer && proof.territories && proof.date;
  if (!ready) pending++;
  csv.push(
    [...Object.values(item), ready ? 'reviewed' : 'pending', ready ? proof.evidence : ''].map(quote).join(','),
  );
}
const report = csv.join('\n') + '\n';
if (process.argv.includes('--register')) writeFileSync('docs/rights.csv', report);
if (readFileSync('docs/rights.csv', 'utf8') !== report)
  throw Error('Inventory changed. Run npm run rights and review the changes.');
console.log(register.length + ' tracked files · ' + pending + ' pending review');
if (process.argv.includes('--public') && pending) throw Error('Unresolved rights. Public build blocked.');
if (process.argv.includes('--build')) {
  const dir = resolve(process.argv.includes('--public') ? 'dist/public' : 'dist/preview');
  if (existsSync(dir)) throw Error('Use a fresh output directory. Move the existing ' + dir + ' first.');
  const files = [
    ...readFileSync('sw.js', 'utf8')
      .split('const FILES = [')[1]
      .split('];')[0]
      .matchAll(/'([^']+)'/g),
  ]
    .map((m) => m[1])
    .filter((path) => path !== './');
  for (const path of new Set(['sw.js', ...files, ...register.map((x) => x.path)])) {
    if (resolve(dir, path) !== dir + '/' + path) throw Error('Invalid path');
    mkdirSync(dirname(resolve(dir, path)), { recursive: true });
    copyFileSync(path, resolve(dir, path));
  }
  const edition = process.argv.includes('--public') ? 'public' : 'preview';
  const marker = '<meta name="app-edition" content="lab">';
  const index = readFileSync('index.html', 'utf8');
  if (!index.includes(marker)) throw Error('Missing app edition');
  writeFileSync(dir + '/index.html', index.replace(marker, marker.replace('lab', edition)));
  writeFileSync(
    dir + '/welcome.html',
    readFileSync('welcome.html', 'utf8')
      .replace('<!-- import-plan -->Use', 'With Premium, use')
      .replace(
        '<!-- coach-privacy -->',
        `<p>
          The optional AI coach requires an invite and consent for each import. It sends note counts, chord
          sizes, jump distances, bass counts and bar lengths to the coach service and OpenAI. The score and
          title stay on this device. Local lessons work without the AI service.
        </p>`,
      ),
  );
  writeFileSync(
    dir + '/_headers',
    "/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Permissions-Policy: microphone=(self), midi=(self), camera=()\n  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'\n/sw.js\n  Cache-Control: no-cache\n",
  );
  console.log(dir);
}
