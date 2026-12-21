import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
  .flatMap((entry) => (entry.isDirectory() ? walk(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`]));
const worker = () => fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

test('the service worker keeps every file the app is made of, so the app works with no connection', () => {
  const listed = [...worker().match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  // The pieces of the library are many and are kept one by one, each the first time it is opened.
  // The lists of what the library holds are kept from the start, so that its shelves show with no connection.
  const pieces = walk('pieces').filter((file) => !file.startsWith('pieces/library/') || /^pieces\/library\/[^/]+\.json$/.test(file));
  const needed = ['./', 'index.html', 'welcome.html', 'vendor/LICENSE-inter.txt', 'vendor/LICENSE-opensheetmusicdisplay.txt', 'manifest.webmanifest', 'vendor/opensheetmusicdisplay.min.js',
                  ...walk('css'), ...walk('js'), ...pieces, ...walk('icons'), ...walk('art'), ...walk('samples')];

  assert.deepEqual([...listed].sort(), needed.sort());
  assert.ok(listed.includes('pieces/library/christmas.json') && listed.includes('pieces/library/classics.json'));
});

test('a piece of the library is kept when it is fetched, so it opens with no connection the next time', () => {
  assert.match(worker(), /await cache\.put\(request, response\.clone\(\)\);/);
});

test('the kept files live in a cache named with the version', () => {
  assert.match(worker(), /const VERSION = 'v1';/);
  assert.match(worker(), /const CACHE = `piano-practice-\$\{VERSION\}`;/);
});
