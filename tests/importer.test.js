import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { importBlog, feedsToDatabase, normalizeBlogUrl } from '../packages/importer/src/index.js';
import { createPageScope } from '../packages/mock-data/src/index.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const entry = (n, extra = {}) => ({ id: { $t: `tag:blogger.com,1999:blog-1.post-${n}` }, published: { $t: '2026-01-0' + n + 'T10:00:00.000Z' }, updated: { $t: '2026-02-0' + n + 'T10:00:00.000Z' }, title: { $t: 'Post ' + n }, content: { $t: `<p>Hi</p><img src="https://img.example/p${n}.png">` }, category: [{ term: 'News' }, { term: 'Docs' }], link: [{ rel: 'alternate', href: `https://demo.blogspot.com/2026/01/post-${n}.html` }], author: [{ name: { $t: 'Ann' } }], 'media$thumbnail': { url: `https://img.example/p${n}/s72-c/t.png` }, ...extra });
const fakeFetch = async url => {
  const u = new URL(url);
  const json = body => ({ ok: true, status: 200, json: async () => body });
  if (u.pathname === '/feeds/posts/default') {
    const start = Number(u.searchParams.get('start-index'));
    return json({ feed: { title: { $t: 'Demo Blog' }, subtitle: { $t: 'About' }, 'openSearch$totalResults': { $t: '2' }, entry: [entry(1), entry(2)].slice(start - 1) } });
  }
  if (u.pathname === '/feeds/pages/default') return json({ feed: { 'openSearch$totalResults': { $t: '1' }, entry: [{ id: { $t: 'tag:blogger.com,1999:blog-1.page-9' }, title: { $t: 'About' }, content: { $t: '<p>about</p>' }, link: [{ rel: 'alternate', href: 'https://demo.blogspot.com/p/about.html' }] }] } });
  if (u.pathname === '/feeds/comments/default') return json({ feed: { 'openSearch$totalResults': { $t: '2' }, entry: [{ id: { $t: 'tag:blogger.com,1999:blog-1.post-77' }, content: { $t: 'Nice' }, author: [{ name: { $t: 'Bob' } }], 'thr$in-reply-to': [{ ref: 'tag:blogger.com,1999:blog-1.post-1' }] }, { id: { $t: 'x.post-78' }, content: { $t: 'orphan' }, 'thr$in-reply-to': [{ ref: 'tag:blogger.com,1999:blog-1.post-999' }] }] } });
  if (u.hostname === 'img.example') return { ok: true, status: 200, headers: new Headers({ 'content-type': 'image/png' }), arrayBuffer: async () => PNG };
  return { ok: false, status: 404 };
};

test('importer maps public feeds to blog.json and localizes images', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'imp-'));
  const { database, images } = await importBlog({ blog: 'demo.blogspot.com', outFile: path.join(dir, 'blog.json'), assetsDir: path.join(dir, 'assets'), fetchImpl: fakeFetch });
  assert.equal(database.blog.title, 'Demo Blog');
  assert.equal(database.posts.length, 2);
  assert.deepEqual(database.posts[0].labels, ['News', 'Docs']);
  assert.equal(database.posts[0].url, '/2026/01/post-1.html');
  assert.equal(database.pages[0].url, '/p/about.html');
  assert.equal(database.comments.length, 1, 'comments of unknown posts are dropped');
  assert.equal(database.comments[0].postId, '1');
  assert.equal(images.downloaded, images.attempted);
  assert.match(database.posts[0].body, /src="\/__studio\/assets\/[a-f0-9]{20}\.png"/);
  assert.match(database.posts[0].featuredImage, /^\/__studio\/assets\/[a-f0-9]{20}\.png$/);
  assert.ok((await readdir(path.join(dir, 'assets'))).length >= 2);
  assert.equal(JSON.parse(await readFile(path.join(dir, 'blog.json'), 'utf8')).posts.length, 2);
  // the studio turns local image paths into absolute URLs (theme code prefixes https: otherwise)
  const scope = createPageScope({ ...database, blog: { ...database.blog, url: 'http://127.0.0.1:4173' } }, '/', {});
  assert.match(scope.posts[0].featuredImage, /^http:\/\/127\.0\.0\.1:4173\/__studio\/assets\//);
});
test('importer tolerates failed images and rejects non-http blog URLs', async () => {
  const warnings = [];
  const dir = await mkdtemp(path.join(tmpdir(), 'imp-'));
  await importBlog({ blog: 'https://demo.blogspot.com', outFile: path.join(dir, 'b.json'), assetsDir: path.join(dir, 'a'), log: line => warnings.push(line), fetchImpl: async url => (new URL(url).hostname === 'img.example' ? { ok: false, status: 403 } : fakeFetch(url)) });
  assert.ok(warnings.some(line => /image skipped/.test(line)));
  assert.throws(() => normalizeBlogUrl('ftp://x.test'), /http/);
  assert.equal(feedsToDatabase({ origin: 'https://x.test' }).posts.length, 0);
});
