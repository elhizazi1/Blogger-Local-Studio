import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir as osTmpdir } from 'node:os';
import { realpathSync } from 'node:fs';
const tmpdir=()=>realpathSync(osTmpdir());
import { join, resolve } from 'node:path';
import { renderTemplate, sanitizeHtml } from '../packages/blogger-runtime/src/index.js';
import { evaluate } from '../packages/expression-engine/src/index.js';
import { createPageScope } from '../packages/mock-data/src/index.js';
import { renderLocalFeed } from '../packages/dev-server/src/feeds.js';
import { validateForBlogger } from '../packages/dev-server/src/blogger-validator.js';
import { inspectTheme, changeTheme } from '../packages/dev-server/src/theme-designer.js';
import { addWidget, deleteWidget, duplicateWidget, analyzeLayout } from '../packages/dev-server/src/layout.js';
import { recordSnapshot, listSnapshots, readSnapshot, diffLines } from '../packages/dev-server/src/history.js';
import { buildTheme } from '../packages/theme-builder/src/index.js';
import { startServer } from '../packages/dev-server/src/index.js';
import { seedProject } from './support.js';

const root = resolve(import.meta.dirname, '..');

test('Label widget respects showFreqNumbers and emits label-size class in cloud mode', () => {
  const xml = (show) => `<html b:layoutsVersion='3'><body><b:widget id='Label1' type='Label'><b:widget-settings><b:widget-setting name='display'>CLOUD</b:widget-setting><b:widget-setting name='showFreqNumbers'>${show}</b:widget-setting></b:widget-settings></b:widget></body></html>`;
  const scope = createPageScope({ blog: { title: 'Demo' }, posts: [{ id: '1', url: '/posts/a', title: 'A', labels: ['Tech'], published: '2026-12-01' }] }, '/');
  assert.doesNotMatch(renderTemplate(xml('false'), scope), /label-count/);
  assert.match(renderTemplate(xml('true'), scope), /label-count/);
  assert.match(renderTemplate(xml('true'), scope), /label-size-\d/);
});

test('Blog comments includable renders threaded replies, postMetadataJSON emits JSON-LD, and openGraphMetaData emits og tags', () => {
  const scope = createPageScope({
    blog: { title: 'Demo', description: 'Desc' },
    posts: [{ id: '1', url: '/posts/a', title: 'Hello', published: '2026-12-01', body: '<p>Body</p>' }],
    comments: [
      { id: '10', postId: '1', author: 'Ali', body: 'Root comment', published: '2026-12-02' },
      { id: '11', postId: '1', inReplyTo: '10', author: 'Sara', body: 'Nested reply', published: '2026-12-03' }
    ]
  }, '/posts/a', { origin: 'http://127.0.0.1:4173' });
  const xml = `<html b:layoutsVersion='3'><head><b:include name='openGraphMetaData'/></head><body><b:widget id='Blog1' type='Blog'><b:includable id='main'><b:loop values='data:posts' var='post'><b:include data='post' name='postMetadataJSON'/><b:include data='post' name='comments'/></b:loop></b:includable></b:widget></body></html>`;
  const html = renderTemplate(xml, scope);
  assert.match(html, /property="og:title" content="Hello"/);
  assert.match(html, /property="og:type" content="article"/);
  assert.match(html, /"@type":"BlogPosting"/);
  assert.match(html, /class="comment-replies"/);
  assert.match(html, /Nested reply/);
});

test('sanitizeHtml preserves YouTube and Vimeo iframes as inert preview cards', () => {
  const yt = sanitizeHtml('<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>');
  assert.match(yt, /bls-embed-placeholder/);
  assert.match(yt, /dQw4w9WgXcQ/);
  assert.doesNotMatch(yt, /<iframe/i);
  const vimeo = sanitizeHtml('<iframe src="https://player.vimeo.com/video/123456"></iframe>');
  assert.match(vimeo, /Vimeo video \(123456\)/);
  assert.doesNotMatch(sanitizeHtml('<iframe src="https://evil.test/x"></iframe>'), /evil\.test/);
});

test('resizeImage honors ratio on local placeholder SVGs while keeping other URLs unchanged', () => {
  assert.equal(evaluate('resizeImage("/__studio/placeholder/2.svg", 640, "16:9")', {}), '/__studio/placeholder/2.svg?ratio=16:9');
  assert.equal(evaluate('resizeImage("https://img.test/a.jpg", 640, "16:9")', {}), 'https://img.test/a.jpg');
});

test('local feeds serve /feeds/comments/default and /feeds/<postId>/comments/default in JSON, JSONP, Atom, and RSS', () => {
  const db = {
    blog: { title: 'Demo' },
    posts: [{ id: '1', url: '/posts/a', title: 'A', published: '2026-12-01' }],
    comments: [
      { id: 'c1', postId: '1', author: 'Ali', body: 'Nice post!', published: '2026-12-02' },
      { id: 'c2', postId: '2', author: 'Sara', body: 'Other', published: '2026-12-03' }
    ]
  };
  const allJson = renderLocalFeed('/feeds/comments/default', new URLSearchParams('alt=json'), db, 'http://127.0.0.1:4173');
  assert.equal(allJson.status, 200);
  assert.equal(JSON.parse(allJson.body).feed.entry.length, 2);
  const postJson = renderLocalFeed('/feeds/1/comments/default', new URLSearchParams('alt=json-in-script&callback=cb'), db, 'http://127.0.0.1:4173');
  assert.equal(postJson.status, 200);
  assert.match(postJson.body, /^cb\(/);
  assert.equal(renderLocalFeed('/feeds/comments/default', new URLSearchParams('alt=rss'), db, 'http://127.0.0.1:4173').status, 200);
  assert.equal(renderLocalFeed('/feeds/comments/default', new URLSearchParams('alt=atom'), db, 'http://127.0.0.1:4173').status, 200);
});

test('theme designer handles multiple b:skin blocks and closing Variable tags', () => {
  const xml = `<html><head><b:skin><![CDATA[<Variable name="a" type="color" value="#111111"></Variable>]]></b:skin><b:skin><![CDATA[<Variable name="b" type="color" default="#222222"/>]]></b:skin></head></html>`;
  const info = inspectTheme(xml);
  assert.equal(info.variables.length, 2);
  const next = changeTheme(xml, info.revision, { a: '#333333', b: '#444444' });
  assert.match(next.xml, /value="#333333"/);
  assert.match(next.xml, /value="#444444"/);
});

test('validateForBlogger detects valid themes and missing b:skin / duplicate IDs', async () => {
  const mitXml = await readFile(join(root, 'fixtures/reference/mit-v3-reference.xml'), 'utf8');
  const ok = validateForBlogger(mitXml);
  assert.equal(ok.readyForBlogger, true);
  assert.equal(ok.errors.length, 0);
  const bad = validateForBlogger('<html><head></head><body><b:section id="s"/><b:section id="s"/></body></html>');
  assert.equal(bad.readyForBlogger, false);
  assert.ok(bad.errors.some(e => e.code === 'missing-skin'));
  assert.ok(bad.errors.some(e => e.code === 'duplicate-section-id'));
});

test('layout addWidget, duplicateWidget, and deleteWidget round-trip cleanly', () => {
  const xml = `<html><body><b:section id='side'><b:widget id='HTML1' locked='false' title='One' type='HTML'/></b:section></body></html>`;
  const added = addWidget(xml, { sectionId: 'side', type: 'Label', title: 'Tags' });
  assert.equal(added.id, 'Label1');
  const dup = duplicateWidget(added.xml, 'HTML1');
  assert.equal(dup.id, 'HTML2');
  const del = deleteWidget(dup.xml, 'Label1');
  const ids = analyzeLayout(del.xml).sections[0].widgets.map(w => w.id);
  assert.deepEqual(ids, ['HTML1', 'HTML2']);
});

test('history snapshots and diffLines work safely', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bls-hist-'));
  try {
    const s1 = await recordSnapshot(dir, '<a>1</a>\n<b>2</b>', 'edit');
    const s2 = await recordSnapshot(dir, '<a>1</a>\n<b>2</b>', 'edit');
    assert.equal(s2.deduplicated, true);
    const list = await listSnapshots(dir);
    assert.equal(list.length, 1);
    const before = await readSnapshot(dir, s1.id);
    const diff = diffLines(before, '<a>1</a>\n<b>3</b>');
    assert.equal(diff.added, 1);
    assert.equal(diff.removed, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('modular theme builder compiles examples/modular-theme and rejects path traversal', async () => {
  const out = await buildTheme({ entry: join(root, 'examples/modular-theme/theme.src.xml') });
  assert.match(out.xml, /window\.__modularThemeReady = true/);
  assert.match(out.xml, /accent\.color/);
  assert.match(out.xml, /id='Blog1'/);
  assert.equal(validateForBlogger(out.xml).readyForBlogger, true);
  const badDir = await mkdtemp(join(tmpdir(), 'bls-build-'));
  try {
    await writeFile(join(badDir, 'entry.xml'), '<!-- @include ../escape.xml -->');
    await assert.rejects(() => buildTheme({ entry: join(badDir, 'entry.xml'), rootDir: badDir }), /escapes theme root/);
  } finally { await rm(badDir, { recursive: true, force: true }); }
});

test('dev-server exposes validator, export, raw save, history, pages, comments, workspaces, plugins, and theme restore APIs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bls-roadmap-'));
  try {
    await seedProject(root, dir);
    const { server, close } = await startServer({ port: 0, root: dir, offline: true, warmAssets: false });
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (path, method = 'GET', body) => {
      const res = await fetch(base + '/__studio/api/' + path, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined
      });
      return { status: res.status, data: await res.json().catch(() => null), res };
    };
    try {
      assert.equal((await call('template/validate')).status, 200);
      assert.equal((await fetch(base + '/__studio/api/template/export')).headers.get('content-disposition'), 'attachment; filename="blogger-theme.xml"');
      assert.ok((await call('plugins')).data.plugins.length >= 4);

      const pageRes = await call('pages', 'POST', { title: 'Contact', url: '/p/contact.html', body: '<p>Hi</p>' });
      assert.equal(pageRes.status, 201);
      assert.equal((await call('pages/' + encodeURIComponent(pageRes.data.id), 'DELETE')).status, 200);

      const postRes = await call('posts', 'POST', {
        title: 'Blogger Format', url: '/2026/12/blogger-format.html', published: '2026-12-01',
        labels: ['Test'], summary: 's', body: '<p>b</p>', status: 'draft', draft: true, featuredImage: '/__studio/placeholder/1.svg', allowComments: true
      });
      assert.equal(postRes.status, 201);
      const commentRes = await call('comments', 'POST', { postId: postRes.data.id, author: 'Ali', body: 'Hello' });
      assert.equal(commentRes.status, 201);
      assert.equal((await call('comments/' + encodeURIComponent(commentRes.data.id), 'DELETE')).status, 200);

      const wsRes = await call('workspaces', 'POST', { id: 'demo-ws', name: 'Demo WS' });
      assert.equal(wsRes.status, 201);
      assert.equal((await call('workspaces')).data.workspaces.length, 1);
      assert.equal((await call('workspaces', 'POST', { id: 'demo-ws', name: 'Accidental replacement' })).status, 409);
      assert.equal((await call('workspaces')).data.workspaces[0].name, 'Demo WS');
      assert.equal((await call('workspaces/demo-ws', 'DELETE')).status, 200);

      const imp = await call('import', 'POST', { url: 'https://example.blogspot.com' });
      assert.equal(imp.status, 403);
    } finally { close(); }
  } finally { await rm(dir, { recursive: true, force: true }); }
});
