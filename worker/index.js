// repo.yfserver.de: serves the public F-Droid repo (/repo/...) from bucket PUBLIC and the private one
// (/private/repo/...) from bucket PRIVATE behind HTTP Basic auth (REPO_USER + secret REPO_PASSWORD).
// F-Droid clients store user and password per repo. Deploy: see README.
// Download counts: every full GET of an APK adds one to its row in D1 (STATS, schema.sql), no IPs or cookies.
// /stats.json (public repo) and /private/stats.json (behind the login) return {pkg: {versionCode: n}}.
// Cron (wrangler.toml, every 15 min): starts the "Update repos" workflow, because GitHub's own schedule often skips
// runs for hours. Needs the secret GH_DISPATCH_TOKEN (fine-grained, yf-apps only, Actions: read and write).
// The same cron writes one readable "Was ist neu" text per run (notes.js).
import { rewriteNotes } from './notes.js';

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(rewriteNotes(env).then((r) => r && console.log(`notes: ${r}`), (e) => console.warn(`notes: ${e.message}`)));
    if (!env.GH_DISPATCH_TOKEN) return;
    const r = await fetch('https://api.github.com/repos/YannikFroehlich/yf-apps/actions/workflows/update.yml/dispatches', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'yf-apps-repo-worker' },
      body: JSON.stringify({ ref: 'main' }),
    });
    if (!r.ok) throw new Error(`dispatch failed: ${r.status} ${await r.text()}`);
  },

  async fetch(request, env, ctx) {
    const origin = request.headers.get('origin') || '';
    const webOrigin = origin === 'https://apps.yfserver.de' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ? origin : '';
    if (request.method === 'OPTIONS') {
      if (!webOrigin) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          'access-control-allow-origin': webOrigin,
          'access-control-allow-methods': 'GET, HEAD, OPTIONS',
          'access-control-allow-headers': 'Authorization',
          'access-control-max-age': '86400',
          'vary': 'Origin',
        },
      });
    }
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
        const h = { 'WWW-Authenticate': 'Basic realm="YFAppstore", charset="UTF-8"' };
        if (webOrigin) { h['access-control-allow-origin'] = webOrigin; h['vary'] = 'Origin'; }
        return new Response('Login required', { status: 401, headers: h });
      }
      bucket = env.PRIVATE;
      key = key.slice('private/'.length);
    }
    const repo = bucket === env.PUBLIC ? 'public' : 'private';
    if (key === 'stats.json') return stats(env, repo, webOrigin);
    if (!key.startsWith('repo/') || key.includes('..')) return new Response('Not found', { status: 404 });

    const object = await bucket.get(key, { range: request.headers, onlyIf: request.headers });
    if (!object) return new Response('Not found', { status: 404 });
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('etag', object.httpEtag);
    headers.set('accept-ranges', 'bytes');
    // The public repo is open to all origins; the private repo allows CORS only for the own store at apps.yfserver.de
    if (bucket === env.PUBLIC) headers.set('access-control-allow-origin', '*');
    else if (webOrigin) { headers.set('access-control-allow-origin', webOrigin); headers.set('vary', 'Origin'); }
    if (!('body' in object)) return new Response(null, { status: 304, headers }); // If-None-Match matched
    let status = 200;
    if (request.headers.has('range') && object.range) {
      const offset = object.range.offset ?? object.size - object.range.suffix;
      const length = object.range.length ?? object.size - offset;
      headers.set('content-range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
      status = 206;
    }
    // Count a download once: a plain GET of an APK, or the first part of a resumed one (Range from byte 0)
    const apk = key.match(/^repo\/([A-Za-z0-9._]+)_(\d+)\.apk$/);
    const fromStart = !request.headers.has('range') || /^bytes=0-/.test(request.headers.get('range'));
    if (apk && request.method === 'GET' && fromStart && env.STATS) {
      ctx.waitUntil(env.STATS.prepare(
        'INSERT INTO downloads (repo, pkg, version_code, n) VALUES (?1, ?2, ?3, 1) ON CONFLICT (repo, pkg, version_code) DO UPDATE SET n = n + 1',
      ).bind(repo, apk[1], Number(apk[2])).run().catch(() => {}));
    }
    return new Response(request.method === 'HEAD' ? null : object.body, { status, headers });
  },
};

async function stats(env, repo, webOrigin) {
  const out = {};
  if (env.STATS) {
    const { results } = await env.STATS.prepare('SELECT pkg, version_code, n FROM downloads WHERE repo = ?1').bind(repo).all();
    for (const r of results) (out[r.pkg] ??= {})[r.version_code] = r.n;
  }
  const headers = { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' };
  if (repo === 'public') headers['access-control-allow-origin'] = '*';
  else if (webOrigin) { headers['access-control-allow-origin'] = webOrigin; headers['vary'] = 'Origin'; }
  return new Response(JSON.stringify(out), { headers });
}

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
