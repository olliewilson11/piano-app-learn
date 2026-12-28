// Check only our app's signed-out responses. No user credentials or redirects.
const address = process.argv[2];
if (!address || !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.pages\.dev\/?$|^http:\/\/(?:localhost|127\.0\.0\.1):\d+\/?$/i.test(address))
  throw Error('Use the root https://your-project.pages.dev address or a local Wrangler address.');
let failed = false;
for (const path of ['/', '/js/app.js', '/pieces/starter.musicxml', '/api/coach']) {
  const options = path === '/api/coach' ? { method: 'POST', body: '{"check":true}' } : {};
  const response = await fetch(new URL(path, address), {
    ...options, redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(10000),
  });
  await response.body?.cancel();
  const challenge = response.headers.get('www-authenticate');
  const ok = response.status === 401 && challenge === 'Basic realm="Piano Practice preview"' &&
    response.headers.get('cache-control')?.includes('no-store');
  console.log(ok ? 'PASS' : 'FAIL', options.method || 'GET', path, response.status);
  if (!ok) failed = true;
}
if (failed) {
  console.error('Keep the site private. Expected four 401 password challenges. See docs/cloudflare.md.');
  process.exitCode = 1;
}
