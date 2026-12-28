import { policy } from '../tools/preview-headers.mjs';

// Protect every Pages route, including asset URLs and the coach. The pilot is private by default.
// A public launch needs a separately reviewed deployment and access policy.
const denied = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};
export async function onRequest({ request, env, next }) {
  const password = env.PREVIEW_PASSWORD;
  if (!password || !/^[!-~]{20,128}$/.test(password))
    return new Response('Private preview unavailable', { status: 503, headers: denied });
  const expected = 'Basic ' + btoa('piano:' + password);
  const supplied = request.headers.get('Authorization') || '';
  let difference = supplied.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
  if (difference)
    return new Response('Private preview', {
      status: 401,
      headers: { ...denied, 'WWW-Authenticate': 'Basic realm="Piano Practice preview"' },
    });
  const response = await next();
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(policy)) headers.set(name, value);
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  headers.set('Cache-Control', 'private, no-store');
  return new Response(response.body, { status: response.status, headers });
}
