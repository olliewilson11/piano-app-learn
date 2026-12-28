// Test utility: serve the repository root and open a page in the installed Chrome.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright-core';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.musicxml': 'application/xml',
  '.xml': 'application/xml', '.mxl': 'application/octet-stream', '.wav': 'audio/wav', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
};

export function serve(prefix = '', fixtures = new Map()) {
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!rel.startsWith(prefix + '/')) { res.writeHead(404); res.end('not found'); return; }
    rel = rel.slice(prefix.length);
    if (fixtures.has(rel)) {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(fixtures.get(rel));
      return;
    }
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end('not found'); return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/**
 * Run fn(page, baseUrl, errors, { stopServer }) against the app served from the repository root.
 * errors collects uncaught page errors. stopServer() takes the site away, as if the connection dropped.
 * fakeMicWav: path of a WAV file that Chrome plays as the microphone.
 * mobile: use iPhone touch and viewport settings with the browser autoplay policy enabled.
 * prefix: serve the app under this path, such as '/piano', the way GitHub Pages serves a project site.
 */
export async function withPage(fn, { fakeMicWav = null, prefix = '', mobile = false, firstVisit = false } = {}) {
  const server = await serve(prefix);
  const baseUrl = `http://127.0.0.1:${server.address().port}${prefix}`;
  const args = ['--no-sandbox',
                '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
  if (!mobile) args.push('--autoplay-policy=no-user-gesture-required');
  if (fakeMicWav) args.push(`--use-file-for-fake-audio-capture=${fakeMicWav}`);
  const browser = await chromium.launch({ ...(fs.existsSync('/usr/bin/chromium') ? { executablePath: '/usr/bin/chromium' } : { channel: 'chrome' }), headless: true, args });
  try {
    const context = await browser.newContext(mobile ? devices['iPhone 13'] : { viewport: { width: 844, height: 390 } });
    // Ordinary browser tests must never download the 86 MB model. Tests
    // of the download itself install their own higher-priority routes.
    await context.route(/^https:\/\/(cdn\.jsdelivr\.net|raw\.githubusercontent\.com)\//, route => route.abort());
    await context.grantPermissions(['microphone'], { origin: new URL(baseUrl).origin });
    if (!firstVisit) await context.addInitScript(() => {
      try { localStorage.setItem('piano-input-ack-v1', 'yes'); } catch {}
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const stopServer = () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
    await fn(page, baseUrl, errors, { stopServer });
  } finally {
    await browser.close();
    if (server.listening) await new Promise((resolve) => server.close(resolve));
  }
}
