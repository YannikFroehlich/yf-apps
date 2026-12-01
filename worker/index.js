// repo.yfserver.de: serves the public F-Droid repo (/repo/...) from bucket PUBLIC and the private one
// (/private/repo/...) from bucket PRIVATE behind HTTP Basic auth (REPO_USER + secret REPO_PASSWORD).
// F-Droid clients store user and password per repo. Deploy: see README.
export default {
  async fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    let key;
    try {
      key = decodeURIComponent(new URL(request.url).pathname.slice(1));
    } catch {
      return new Response('Bad request', { status: 400 }); // malformed %-escape
    }
    let bucket = env.PUBLIC;
    if (key === 'private' || key.startsWith('private/')) {
      if (!authorized(request, env)) {
        return new Response('Login required', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="YFAppstore", charset="UTF-8"' } });
      }
      bucket = env.PRIVATE;
      key = key.slice('private/'.length);
    }
    if (!key.startsWith('repo/') || key.includes('..')) return new Response('Not found', { status: 404 });

    const object = await bucket.get(key, { range: request.headers, onlyIf: request.headers });
    if (!object) return new Response('Not found', { status: 404 });
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('etag', object.httpEtag);
    headers.set('accept-ranges', 'bytes');
    // The web store (apps.yfserver.de, local previews) reads the public index; the private repo stays same-origin only
    if (bucket === env.PUBLIC) headers.set('access-control-allow-origin', '*');
    if (!('body' in object)) return new Response(null, { status: 304, headers }); // If-None-Match matched
    let status = 200;
    if (request.headers.has('range') && object.range) {
      const offset = object.range.offset ?? object.size - object.range.suffix;
      const length = object.range.length ?? object.size - offset;
      headers.set('content-range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
      status = 206;
    }
    return new Response(request.method === 'HEAD' ? null : object.body, { status, headers });
  },
};

function authorized(request, env) {
  const header = request.headers.get('authorization') || '';
  if (!env.REPO_PASSWORD || !header.startsWith('Basic ')) return false;
  let given;
  try {
    given = new TextEncoder().encode(atob(header.slice(6)));
  } catch {
    return false;
  }
  const expected = new TextEncoder().encode(`${env.REPO_USER}:${env.REPO_PASSWORD}`);
  return given.byteLength === expected.byteLength && crypto.subtle.timingSafeEqual(given, expected);
}
