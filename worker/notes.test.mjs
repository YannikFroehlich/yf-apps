import assert from 'node:assert/strict';
import test from 'node:test';
import { isGerman, next, parse, rewriteNotes } from './notes.js';

/** Just enough of an R2 bucket. */
function bucket(files) {
  const store = new Map(Object.entries(files));
  const etag = (v) => String(v.length) + v.slice(-20);
  return {
    store,
    get: async (key) => store.has(key) ? { key, etag: etag(store.get(key)), httpMetadata: {}, json: async () => JSON.parse(store.get(key)) } : null,
    put: async (key, value, o) => {
      if (o?.onlyIf && o.onlyIf.etagMatches !== etag(store.get(key))) return null;
      store.set(key, value);
      return {};
    },
    list: async () => ({ objects: [...store.keys()].filter((k) => k.startsWith('changelogs/')).map((key) => ({ key })), truncated: false }),
  };
}
const repo = (notes, more = {}) => bucket({ 'repo/changelogs.json': JSON.stringify(notes), 'repo/changelogs-en.json': JSON.stringify(notes), ...more });
const ai = (response) => ({ run: async () => ({ response }) });
const good = { de: '- Neuer Pinsel.', en: '- New brush.' };

test('newest version of every app first, handwritten and skipped ones left alone', () => {
  const notes = { a: { 9: 'x', 10: 'x' }, b: { 3: 'x' } };
  assert.deepEqual(next(notes, new Set()), ['a', '10']);
  assert.deepEqual(next(notes, new Set(['a/10'])), ['b', '3']);
  assert.deepEqual(next(notes, new Set(['a/10', 'b/3'])), ['a', '9']);
  assert.equal(next(notes, new Set(['a/10', 'a/9', 'b/3'])), null);
  assert.equal(next({ a: { 1: 'x', 2: 'x', 3: 'x', 4: 'x', 5: 'x', 6: 'x' } }, new Set(['a/6', 'a/5', 'a/4', 'a/3', 'a/2'])), null);
});

test('German release notes are recognised, commits and English notes with German button names are not', () => {
  assert.ok(isGerman('YFStackyUp ist komplett neu gebaut und jetzt in echtem 3D. Deine Rekorde bleiben erhalten.'));
  assert.ok(!isGerman('* fix(ui): fit the phone toolbars to the window width (PAINT-21)'));
  assert.ok(!isGerman('- Android app, "Im Hintergrund erreichbar", modeled on Microsoft Phone Link. Both options work over the background connection to the paired PCs'));
});

test('only bullet lists count as an answer', () => {
  assert.deepEqual(parse({ response: JSON.stringify(good) }), good);
  assert.deepEqual(parse({ response: good }), good);
  for (const bad of [{}, { response: 'Sorry' }, { response: { de: 'Hallo', en: '- x' } }, { response: { de: '- x' } }]) assert.equal(parse(bad), null);
});

test('writes both languages and publishes them', async () => {
  const PUBLIC = repo({ a: { 2: '* feat: brush' } });
  assert.equal(await rewriteNotes({ PUBLIC, AI: ai(good) }), 'a 2: rewritten');
  assert.equal(PUBLIC.store.get('changelogs/a/2.de'), '- Neuer Pinsel.\n');
  assert.equal(JSON.parse(PUBLIC.store.get('repo/changelogs.json')).a[2], '- Neuer Pinsel.');
  assert.equal(JSON.parse(PUBLIC.store.get('repo/changelogs-en.json')).a[2], '- New brush.');
  assert.equal(await rewriteNotes({ PUBLIC, AI: ai(good) }), null);
});

test('German notes stay word for word, a bad answer is not asked for again', async () => {
  const text = 'Das Spiel ist neu und mit Musik für die Welt.';
  const german = repo({ a: { 1: text } });
  await rewriteNotes({ PUBLIC: german, AI: ai('The game is new.') });
  assert.equal(JSON.parse(german.store.get('repo/changelogs.json')).a[1], text);
  assert.equal(JSON.parse(german.store.get('repo/changelogs-en.json')).a[1], 'The game is new.');
  const bad = repo({ a: { 1: '* feat: x' } });
  await rewriteNotes({ PUBLIC: bad, AI: ai('nonsense') });
  assert.equal(JSON.parse(bad.store.get('repo/changelogs.json')).a[1], '* feat: x');
  assert.equal(await rewriteNotes({ PUBLIC: bad, AI: ai(good) }), null);
});

test('a repo published meanwhile is not overwritten', async () => {
  const PUBLIC = repo({ a: { 1: '* feat: x' } });
  const AI = { run: async () => { PUBLIC.store.set('repo/changelogs.json', '{"a":{"1":"x","2":"newer"}}'); return { response: good }; } };
  assert.equal(await rewriteNotes({ PUBLIC, AI }), 'a 1: repo changed meanwhile');
  assert.ok(!PUBLIC.store.has('changelogs/a/1.de'));
});
