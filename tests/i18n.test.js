import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { listLocales } from '../packages/dev-server/src/index.js';

const root = path.resolve(import.meta.dirname, '..');
const readJSON = async file => JSON.parse(await readFile(path.join(root, file), 'utf8'));

test('a new locales/<code>.json is discovered automatically; broken ones are ignored', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'loc-'));
  await mkdir(path.join(dir, 'locales'));
  const put = (name, json) => writeFile(path.join(dir, 'locales', name), typeof json === 'string' ? json : JSON.stringify(json));
  await put('_source.json', { prefix: ['a'], strings: { a: 'x' } });
  await put('fr.json', { meta: { code: 'fr', name: 'French', nativeName: 'Français', dir: 'ltr' }, strings: { a: 'y' } });
  await put('he.json', { meta: { code: 'he', name: 'Hebrew', nativeName: 'עברית', dir: 'rtl' }, strings: {} });
  await put('bad.json', { meta: { code: 'zz', name: 'Mismatch' }, strings: {} });          // code must equal the file name
  await put('broken.json', '{ not json');
  await put('..evil.json', { meta: { code: '..evil' }, strings: {} });
  const { languages, source } = await listLocales(dir);
  assert.deepEqual(languages.map(l => l.code), ['fr', 'he']);
  assert.equal(languages[1].dir, 'rtl');
  assert.deepEqual(source, { prefix: ['a'], strings: { a: 'x' } });
});

test('shipped locales are complete and consistent with the source strings', async () => {
  const source = await readJSON('locales/_source.json');
  const ids = Object.keys(source.strings);
  assert.ok(source.prefix.every(id => ids.includes(id)), 'every prefix id exists');
  for (const code of ['en', 'ar']) {
    const file = await readJSON(`locales/${code}.json`);
    assert.equal(file.meta.code, code);
    assert.deepEqual(ids.filter(id => !(id in file.strings)), [], `${code}.json lacks ids`);
    assert.deepEqual(Object.keys(file.strings).filter(id => !ids.includes(id)), [], `${code}.json has unknown ids`);
  }
  assert.deepEqual((await readJSON('locales/ar.json')).strings, source.strings, 'ar.json is the original text');
  const files = (await readdir(path.join(root, 'locales'))).filter(name => /^[a-z]{2,3}\.json$/.test(name));
  for (const name of files) {
    const file = await readJSON(`locales/${name}`);
    assert.deepEqual(Object.keys(file.strings).filter(id => !ids.includes(id)), [], `${name} has unknown ids`);
  }
});

test('no hard-coded Arabic UI text escapes the catalogue (dashboard and admin bar)', async () => {
  const source = Object.values((await readJSON('locales/_source.json')).strings);
  const pattern = /[؀-ۿ][^'"`<>\n\\{}+$]*/g;
  const missing = [];
  for (const file of ['apps/dashboard/index.html', 'packages/dev-server/src/admin-bar.js', 'apps/modules/feed-inspector.js', 'apps/modules/resource-inspector.js']) {
    const code = (await readFile(path.join(root, file), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\n)\s*\/\/[^\n]*/g, '\n')
      .split('\n').filter(line => !/TONE_ERR=/.test(line)).join('\n'); // the tone matchers compare against the original text on purpose
    for (const match of code.matchAll(pattern)) {
      const text = match[0].replace(/[\s,;]+$/, '');
      if (!source.includes(text)) missing.push(`${file}: ${text}`);
    }
  }
  assert.deepEqual(missing, [], 'add these strings to locales/_source.json, en.json and ar.json');
});
