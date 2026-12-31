import test from 'node:test';
import { seedProject } from './support.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, mkdir, copyFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
import { createPageScope } from '../packages/mock-data/src/index.js';
import { evaluate } from '../packages/expression-engine/src/index.js';
import { startServer } from '../packages/dev-server/src/index.js';

const root = resolve(import.meta.dirname, '..');
const xml = readFileSync(join(root, 'fixtures/reference/studio-regression-theme.xml'), 'utf8');
// Pinned reference data: the working fixtures/data/blog.json is edited by the user (language, title...).
const db = JSON.parse(readFileSync(join(root, 'fixtures/reference/blog.json'), 'utf8'));
const render = path => renderTemplate(xml, createPageScope(db, path));

test('default template renders every page type', () => {
  for (const path of ['/', '/posts/hello', '/search/label/Development', '/2026/11', '/p/about', '/search', '/missing']) {
    const html = render(path);
    assert.match(html, /^<!DOCTYPE html>/, path);
    assert.match(html, /<style>[\s\S]*--accent:#0b7a75/, `${path}: skin variables resolved`);
    assert.doesNotMatch(html, /<Variable|<Group|\$\(|<b:|<data:|expr:/, path);
  }
});
test('home lists snippets, sidebar widgets and layout hooks', () => {
  const html = render('/');
  assert.match(html, /<div id="Blog1" class="widget Blog">/);
  assert.match(html, /Hello Blogger/);
  assert.match(html, /<div id="Label1" class="widget Label">[\s\S]*Development/);
  assert.match(html, /2026-11/);
  assert.match(html, /<html[^>]* dir="ltr"[^>]* lang="en"/);
});
test('post page shows full body, labels and comments, not the snippet loop', () => {
  const html = render('/posts/hello');
  assert.match(html, /<strong>full body<\/strong>/);
  assert.match(html, /rel="tag"[^>]*>Development/);
  assert.match(html, /Comments \(1\)/);
  assert.doesNotMatch(html, /Live Preview<\/a><\/h2>/);
});
test('static page and 404 view', () => {
  assert.match(render('/p/about'), /static page, as created/);
  assert.match(render('/missing'), /could not be found/);
});
test('Arabic blogs switch the page to RTL', () => {
  const html = renderTemplate(xml, createPageScope({ ...db, blog: { ...db.blog, language: 'ar' } }, '/'));
  assert.match(html, /dir="rtl"/);
});

test('mock scope exposes Blogger-style fields', () => {
  const scope = createPageScope(db, '/posts/hello');
  assert.equal(scope.post.labels[0].name, 'Development');
  assert.equal(scope.post.labels[0].url, '/search/label/Development');
  assert.equal(scope.post.author.name, 'Local Author');
  assert.equal(scope.post.numberOfComments, 1);
  assert.equal(scope.blog.pageType, 'item');
  assert.equal(scope.view.isMultipleItems, false);
  assert.equal(createPageScope(db, '/').view.isMultipleItems, true);
  assert.equal(createPageScope(db, '/missing').posts.length, 0);
});
test('collections expose size; widget fields are reachable as data:*', () => {
  assert.equal(evaluate('data:posts.size', { posts: [1, 2, 3] }), 3);
  const out = renderTemplate('<b:widget id="L" type="Label" title="Tags"><b:includable id="main"><data:title/>|<data:blog.title/></b:includable></b:widget>', { blog: { title: 'B' } });
  assert.equal(out, 'Tags|B');
});
test('b:class and b:attr honour cond and literal values', () => {
  const html = renderTemplate('<a class="x"><b:class cond="data:on" name="current"/><b:class cond="data:off" name="never"/><b:attr name="aria-current" cond="data:on" value="page"/>t</a>', { on: true, off: false });
  assert.equal(html, '<a class="x current" aria-current="page">t</a>');
});

async function withProject(run) {
  const dir = await mkdtemp(join(tmpdir(), 'bls-final-'));
  try {
    await seedProject(root, dir);
    const { server, close } = await startServer({ port: 0, root: dir });
    try { await run({ dir, port: server.address().port }); } finally { close(); }
  } finally { await rm(dir, { recursive: true, force: true }); }
}
test('missing pages return HTTP 404 and every page carries the live-reload client', () => withProject(async ({ port }) => {
  const missing = await fetch(`http://127.0.0.1:${port}/nope`);
  assert.equal(missing.status, 404);
  const home = await fetch(`http://127.0.0.1:${port}/`);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /new EventSource\('\/__events\?__bls_read='\+/);
}));
test('dashboard API also works from localhost, not from other hosts', () => withProject(async ({ port }) => {
  // fetch cannot override Host; use the raw http client instead.
  const { default: http } = await import('node:http');
  const status = host => new Promise((done, fail) => http.get({ port, host: '127.0.0.1', path: '/__studio/api/data', headers: { Host: host } }, res => { res.resume(); res.on('end', () => done(res.statusCode)); }).on('error', fail));
  assert.equal(await status(`localhost:${port}`), 200);
  assert.equal(await status('evil.example'), 403);
}));
test('live reload keeps firing after atomic saves (rename)', () => withProject(async ({ dir, port }) => {
  const seen = [];
  const controller = new AbortController();
  const response = await fetch(`http://127.0.0.1:${port}/__events`, { signal: controller.signal });
  const reader = response.body.getReader();
  (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; seen.push(new TextDecoder().decode(value).trim()); } } catch {} })();
  const save = async title => {
    const r = await fetch(`http://127.0.0.1:${port}/__studio/api/blog`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, description: 'd', url: 'http://localhost:4173', language: 'en' }) });
    assert.equal(r.status, 200);
  };
  const waitFor = async count => { for (let i = 0; i < 60 && seen.length < count; i++) await new Promise(r => setTimeout(r, 50)); };
  await waitFor(1);
  await save('First'); await waitFor(2);
  const afterFirst = seen.length;
  await save('Second'); await waitFor(afterFirst + 1);
  controller.abort();
  assert.ok(afterFirst >= 2, 'first save notifies');
  assert.ok(seen.length > afterFirst, 'second save still notifies');
  assert.match(await readFile(join(dir, 'fixtures/data/blog.json'), 'utf8'), /Second/);
}));
test('post body can be saved through the API and appears on the post page', () => withProject(async ({ port }) => {
  const base = `http://127.0.0.1:${port}`;
  const post = { title: 'Body test', summary: 's', url: '/posts/body-test', published: '2026-11-07', labels: [], body: '<p>Rich <em>body</em></p><script>x()</script>' };
  const r = await fetch(base + '/__studio/api/posts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(post) });
  assert.equal(r.status, 201);
  const html = await (await fetch(base + '/posts/body-test')).text();
  assert.match(html, /Rich <em>body<\/em>/);
  assert.doesNotMatch(html, /x\(\)/);
}));
