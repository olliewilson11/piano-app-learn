// Run against the exact output Cloudflare will publish. Uses only Node.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { strict as assert } from 'node:assert';
const data = path => readFileSync('dist/preview/' + path, 'utf8');
assert.match(data('index.html'), /name="app-edition" content="preview"/);
assert.match(data('welcome.html'), /With Premium/);
assert.deepEqual(JSON.parse(data('_routes.json')), { version: 1, include: ['/*'], exclude: [] });
const files = readdirSync('dist/preview', { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile()).map(entry => entry.parentPath + '/' + entry.name);
for (const path of files) {
  assert.doesNotMatch(path, /\/(?:functions|node_modules|test|tools|hearing-lab|\.git)\/|\/(?:\.env|\.dev\.vars|_worker\.js)/);
  assert.ok(statSync(path).size <= 25 * 1024 ** 2, 'Pages file too large: ' + path);
}
assert.ok(files.length <= 20000, 'Too many files for Pages Free');
for (const file of ['sw.js', 'js/app.js', 'pieces/starter.musicxml', 'samples/C4.mp3', '_headers']) {
  assert.ok(data(file).length > 0, 'Missing ' + file);
}
console.log('Private preview ready · ' + files.length + ' files · all routes require the Pages Function');
