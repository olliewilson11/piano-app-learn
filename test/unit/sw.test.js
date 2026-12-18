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
  const needed = ['./', 'index.html', 'manifest.webmanifest', 'vendor/opensheetmusicdisplay.min.js',
                  ...walk('css'), ...walk('js'), ...walk('pieces'), ...walk('icons')];

  assert.deepEqual([...listed].sort(), needed.sort());
});

test('the kept files live in a cache named with the version', () => {
  assert.match(worker(), /const VERSION = 'v1';/);
  assert.match(worker(), /const CACHE = `piano-practice-\$\{VERSION\}`;/);
});
