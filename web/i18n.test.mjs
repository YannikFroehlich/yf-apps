import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
/** i18n.js without a page: only the dictionary and t(). */
function load(language, saved = null) {
  const window = {};
  vm.runInNewContext(read('i18n.js'), {
    window, navigator: { language }, localStorage: { getItem: () => saved },
    document: { documentElement: {}, querySelectorAll: () => [], querySelector: () => null },
  });
  return window.YFI18n;
}
const app = read('app.js');
const { EN } = load('en-US');
const literal = /'((?:[^'\\]|\\.)*)'/g;
const strings = (code) => [...code.matchAll(literal)].map((m) => m[1].replace(/\\n/g, '\n'));

test('every text in the code has an English one', () => {
  const used = [...app.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\n/g, '\n'));
  assert.ok(used.length > 60);
  const labels = strings(app.match(/const PERMS = \[[\s\S]*?\n {2}\];/)[0].replace(/\/\^[^\n]*?\$?\/, /g, ''));
  const categories = [...app.match(/const CATEGORIES = \{(.*?)\}/)[1].matchAll(literal)].map((m) => m[1]);
  const windows = app.match(/const WINDOWS = \[[\s\S]*?\n {2}\];/)[0]
    .replace(/\b(id|repo|catalogKey|name|icon|color|link): '[^']*'/g, '').replace(/portfolio\('\w+'/g, '')
    .replace(/'screens\/[^']*'/g, '');
  const page = [...read('index.html').matchAll(/ data-t>([^<]+)</g)].map((m) => m[1]);
  const missing = [...used, ...labels, ...categories, ...strings(windows), ...page].filter((s) => !(s in EN));
  assert.deepEqual(missing, []);
});

test('placeholders survive the translation', () => {
  const holes = (s) => [...new Set(s.match(/\{\d\}/g) || [])].sort().join();
  for (const [de, en] of Object.entries(EN)) assert.equal(holes(en), holes(de), de);
});

test('language: saved choice, then the browser, and links to yfserver.de', () => {
  assert.equal(load('de-AT').t('Alle Apps'), 'Alle Apps');
  assert.equal(load('fr').t('Update auf {0}', '1.2'), 'Update to 1.2');
  assert.equal(load('en', 'de').lang, 'de');
  const { site } = load('en');
  assert.equal(site('https://yfserver.de/projects/yfremote/'), 'https://yfserver.de/en/projects/yfremote/');
  assert.equal(site('https://yfserver.de/impressum/'), 'https://yfserver.de/impressum/');
  assert.equal(load('de').site('https://yfserver.de/blog/'), 'https://yfserver.de/blog/');
});
