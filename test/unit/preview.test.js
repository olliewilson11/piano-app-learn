import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../../functions/_middleware.js';

test('the private deployment protects both files and API routes and fails closed without a password', async () => {
  const password = 'private-preview-test-only';
  for (const path of ['/', '/js/app.js', '/pieces/starter.musicxml', '/api/coach']) {
    const access = (secret, input) =>
      onRequest({
        request: new Request('https://example.test' + path, {
          headers: input ? { Authorization: 'Basic ' + btoa(input) } : {},
        }),
        env: { PREVIEW_PASSWORD: secret },
        next: () => new Response('allowed'),
      });
    assert.equal((await access(undefined)).status, 503);
    assert.equal((await access('short')).status, 503);
    const challenge = await access(password);
    assert.equal(challenge.status, 401);
    assert.equal(challenge.headers.get('www-authenticate'), 'Basic realm="Piano Practice preview"');
    assert.equal(challenge.headers.get('cache-control'), 'no-store');
    assert.equal((await access(password, 'piano:wrong')).status, 401);
    const response = await access(password, 'piano:' + password);
    assert.equal(await response.text(), 'allowed');
    assert.match(response.headers.get('cache-control'), /private/);
    assert.match(response.headers.get('permissions-policy'), /microphone=\(self\)/);
    assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  }
});
