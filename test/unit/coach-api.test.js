import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../../functions/api/coach.js';
const env = { PREMIUM_INVITE: 'pilot', OPENAI_API_KEY: 'test' };
function post(body, code = 'pilot') {
  const request = new Request('https://piano.test/api/coach', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { Origin: 'https://piano.test', 'X-Coach-Invite': code },
  });
  return onRequestPost({ request, env });
}
test('AI endpoint requires a valid pilot invite and accepts only bounded bar metrics', async () => {
  const request = new Request('https://piano.test/api/coach', { method: 'POST' });
  assert.equal((await onRequestPost({ request, env: {} })).status, 503);
  assert.equal((await post({ check: true }, 'wrong')).status, 403);
  assert.equal((await post({ check: true })).status, 200);
  assert.equal((await post({ bars: [['private title']] })).status, 400);
  assert.equal((await post({ bars: Array(257).fill([1, 2, 3, 4, 5]) })).status, 400);
});
test('AI plan applies constrained coaching options without sending original files', async (t) => {
  const bars = [
    [4, 2, 7, 2, 16],
    [12, 3, 12, 4, 16],
  ];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const request = JSON.parse(options.body);
    assert.deepEqual(JSON.parse(request.input), bars);
    assert.equal(request.store, false);
    return Response.json({
      output: [
        {
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({
                span: 2,
                sections: [{ cue: 'Move ahead of the leap.', pattern: 'octaves', simplify: 'sparse' }],
              }),
            },
          ],
        },
      ],
    });
  });
  const response = await post({ bars, title: 'Private' });
  assert.deepEqual(await response.json(), {
    span: 2,
    patterns: ['octaves', 'octaves'],
    simple: [6, 6],
    cues: ['Move ahead of the leap.', 'Move ahead of the leap.'],
  });
});
