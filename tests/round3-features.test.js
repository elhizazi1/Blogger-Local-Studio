import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile, stat, copyFile } from 'node:fs/promises';
import { tmpdir as osTmpdir } from 'node:os';
import { realpathSync } from 'node:fs';
const tmpdir=()=>realpathSync(osTmpdir());
import { join, resolve } from 'node:path';
import http from 'node:http';
import {
  generatePkce, buildAuthUrl, exchangeCode, refreshAccessToken,
  listUserBlogs, publishPost, revertPostToDraft, deleteComment, apiDataToDatabase, importBlogViaApi,
  loadBloggerAuth, saveBloggerConfig, saveBloggerTokens, clearBloggerTokens
} from '../packages/blogger-api/src/index.js';
import {
  createWorkspace, listWorkspaces, setActiveWorkspaceId, syncActiveWorkspace, readWorkspace
} from '../packages/dev-server/src/workspaces.js';
import { listPlugins, readPluginEntry } from '../packages/dev-server/src/plugins.js';
import { auditTemplateQuality } from '../packages/dev-server/src/blogger-validator.js';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
import { createPageScope } from '../packages/mock-data/src/index.js';
import { startServer } from '../packages/dev-server/src/index.js';

const tmp = () => mkdtemp(join(tmpdir(), 'bls-r3-'));

function jsonRes(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function httpGet(port, path, headers = {}) {
  return new Promise((done, fail) => {
    const req = http.request({ host: '127.0.0.1', port, path, method: 'GET', headers }, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', fail);
    req.end();
  });
}

test('blogger-api: PKCE generation and OAuth 2.0 auth URL', () => {
  const pkce = generatePkce();
  assert.ok(pkce.verifier.length >= 43);
  assert.ok(pkce.challenge.length >= 43);
  assert.ok(pkce.state.length >= 16);
  assert.notEqual(pkce.verifier, pkce.challenge);
  const url = new URL(buildAuthUrl({
    clientId: '123.apps.googleusercontent.com',
    redirectUri: 'http://127.0.0.1:4173/__studio/api/blogger/callback',
    state: pkce.state,
    challenge: pkce.challenge
  }));
  assert.equal(url.origin, 'https://accounts.google.com');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('code_challenge'), pkce.challenge);
  assert.equal(url.searchParams.get('state'), pkce.state);
});

test('blogger-api: exchangeCode, refreshAccessToken, listUserBlogs with mocked fetch', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (url.includes('/token')) return jsonRes({ access_token: 'tok_1', refresh_token: 'ref_1', expires_in: 3600 });
    if (url.includes('/users/self/blogs')) return jsonRes({ items: [{ id: '99', name: 'My Dev Blog' }] });
    return jsonRes({ error: { message: 'unexpected' } }, 404);
  };
  const tokens = await exchangeCode({ clientId: 'cid', code: 'abc', redirectUri: 'http://127.0.0.1/cb', verifier: 'ver', fetchImpl });
  assert.equal(tokens.access_token, 'tok_1');
  const refreshed = await refreshAccessToken({ clientId: 'cid', refreshToken: 'ref_1', fetchImpl });
  assert.equal(refreshed.access_token, 'tok_1');
  const blogs = await listUserBlogs({ accessToken: 'tok_1', fetchImpl });
  assert.equal(blogs.items[0].name, 'My Dev Blog');
  assert.ok(calls.some(c => c.init?.headers?.Authorization === 'Bearer tok_1'));
});

test('blogger-api: apiDataToDatabase and importBlogViaApi preserve posts, pages, and threaded comments', async () => {
  const dir = await tmp();
  try {
    const outFile = join(dir, 'blog.json');
    const fetchImpl = async url => {
      if (url.endsWith('/blogs/42')) return jsonRes({ id: '42', name: 'Test Blog', description: 'Desc', url: 'https://test.blogspot.com', locale: { language: 'ar' } });
      if (url.includes('/blogs/42/posts')) return jsonRes({ items: [{ id: '100', title: 'Hello', url: 'https://test.blogspot.com/2026/12/hello.html', content: '<p>Hi</p>', labels: ['news'], published: '2026-12-01T00:00:00Z', author: { displayName: 'Ali' } }] });
      if (url.includes('/blogs/42/pages')) return jsonRes({ items: [{ id: '200', title: 'About', url: 'https://test.blogspot.com/p/about.html', content: '<p>About</p>' }] });
      if (url.includes('/blogs/42/comments')) return jsonRes({ items: [
        { id: '300', post: { id: '100' }, author: { displayName: 'Sara' }, content: 'Root', published: '2026-12-02T00:00:00Z' },
        { id: '301', post: { id: '100' }, inReplyTo: { id: '300' }, author: { displayName: 'Ali' }, content: 'Reply', published: '2026-12-02T01:00:00Z' }
      ] });
      return jsonRes({}, 404);
    };
    const { database } = await importBlogViaApi({ blogId: '42', accessToken: 'tok', outFile, images: false, fetchImpl });
    assert.equal(database.blog.language, 'ar');
    assert.equal(database.posts[0].url, '/2026/12/hello.html');
    assert.equal(database.pages[0].url, '/p/about.html');
    assert.equal(database.comments[1].inReplyTo, '300');
    const disk = JSON.parse(await readFile(outFile, 'utf8'));
    assert.equal(disk.posts.length, 1);
    const db2 = apiDataToDatabase({ blog: { id: '1', name: 'X' }, posts: [], comments: [{ id: 'c1', post: { id: 'missing' }, content: 'orphan' }] });
    assert.equal(db2.comments.length, 0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('blogger-api: local auth storage writes mode 0600 and clears tokens cleanly', async () => {
  const dir = await tmp();
  try {
    const saved = await saveBloggerConfig(dir, { clientId: 'cid', clientSecret: 'sec', apiKey: 'key' });
    assert.deepEqual(saved, { hasClientId: true, hasClientSecret: true, hasApiKey: true });
    await saveBloggerTokens(dir, { access_token: 'secret_tok', expires_in: 3600 });
    const mode = (await stat(join(dir, 'tokens.json'))).mode & 0o777;
    if(process.platform!=='win32')assert.equal(mode, 0o600);
    const loaded = await loadBloggerAuth(dir);
    assert.equal(loaded.config.clientId, 'cid');
    assert.equal(loaded.tokens.access_token, 'secret_tok');
    await clearBloggerTokens(dir);
    const after = await loadBloggerAuth(dir);
    assert.equal(after.tokens, null);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('workspaces: active flag and auto-sync update active workspace only', async () => {
  const dir = await tmp();
  try {
    await createWorkspace(dir, { id: 'ws-one', name: 'One', xml: '<html/>', database: { blog: { title: 'One' }, posts: [] } });
    await createWorkspace(dir, { id: 'ws-two', name: 'Two', xml: '<html/>', database: { blog: { title: 'Two' }, posts: [] } });
    await setActiveWorkspaceId(dir, 'ws-one');
    await syncActiveWorkspace(dir, { xml: '<html data-synced="1"/>', database: { blog: { title: 'One Updated' }, posts: [] } });
    const list = await listWorkspaces(dir);
    assert.equal(list.find(w => w.id === 'ws-one').active, true);
    assert.equal(list.find(w => w.id === 'ws-two').active, false);
    const one = await readWorkspace(dir, 'ws-one');
    const two = await readWorkspace(dir, 'ws-two');
    assert.equal(one.xml, '<html data-synced="1"/>');
    assert.equal(one.database.blog.title, 'One Updated');
    assert.equal(two.database.blog.title, 'Two');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('plugins: lists blogger-api builtin, loads valid local UI entry, and blocks path traversal', async () => {
  const dir = await tmp();
  try {
    await mkdir(join(dir, 'plugins', 'good-mod'), { recursive: true });
    await writeFile(join(dir, 'plugins', 'good-mod', 'plugin.json'), JSON.stringify({ id: 'good-mod', name: 'Good Mod', ui: 'ui.js' }));
    await writeFile(join(dir, 'plugins', 'good-mod', 'ui.js'), 'export function mount(el){el.textContent="ok";}');
    await mkdir(join(dir, 'plugins', 'evil-mod'), { recursive: true });
    await writeFile(join(dir, 'plugins', 'evil-mod', 'plugin.json'), JSON.stringify({ id: 'evil-mod', name: 'Evil', ui: '../secret.js' }));
    await writeFile(join(dir, 'plugins', 'secret.js'), 'TOP_SECRET');
    const plugins = await listPlugins(dir);
    assert.ok(plugins.some(p => p.id === 'blogger-api'));
    const good = plugins.find(p => p.id === 'good-mod');
    assert.equal(good.entry, '/__studio/api/plugins/good-mod/entry');
    assert.match(await readPluginEntry(dir, 'good-mod'), /export function mount/);
    assert.equal(await readPluginEntry(dir, 'evil-mod'), null);
    assert.equal(await readPluginEntry(dir, '../evil-mod'), null);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('blogger-runtime: allowCdnScripts permits curated CDN scripts while always blocking trackers', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE html>
<html xmlns='http://www.w3.org/1999/xhtml' xmlns:b='http://www.google.com/2005/gml/b' xmlns:data='http://www.google.com/2005/gml/data'>
<head><b:skin><![CDATA[]]></b:skin></head>
<body>
  <script src='https://cdn.jsdelivr.net/npm/alpinejs@3/dist/cdn.min.js'></script>
  <script src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'></script>
  <script src='https://www.googletagmanager.com/gtag/js?id=G-TEST'></script>
  <b:section id='main'><b:widget id='Blog1' type='Blog' version='2'><b:includable id='main'>hi</b:includable></b:widget></b:section>
</body></html>`;
  const scope = createPageScope({ blog: { title: 'T', url: 'http://localhost:4173' }, posts: [] }, '/');
  const blocked = renderTemplate(xml, scope, { allowCdnScripts: false, lenient: true });
  assert.doesNotMatch(blocked, /cdn\.jsdelivr\.net/);
  assert.doesNotMatch(blocked, /googlesyndication\.com/);
  assert.doesNotMatch(blocked, /googletagmanager\.com/);

  const allowed = renderTemplate(xml, scope, { allowCdnScripts: true, lenient: true });
  assert.match(allowed, /cdn\.jsdelivr\.net\/npm\/alpinejs/);
  assert.doesNotMatch(allowed, /googlesyndication\.com/);
  assert.doesNotMatch(allowed, /googletagmanager\.com/);
});

test('dev-server: comment PUT, blogger status redaction, offline guard, plugin entry, and LAN API protection', async () => {
  const root = await tmp();
  const repoRoot = resolve(process.cwd());
  await mkdir(join(root, 'fixtures/defaults'), { recursive: true });
  await mkdir(join(root, 'apps/dashboard'), { recursive: true });
  await mkdir(join(root, 'apps/modules'), { recursive: true });
  await mkdir(join(root, 'apps/shared'), { recursive: true });
  await mkdir(join(root, 'locales'), { recursive: true });
  await mkdir(join(root, 'plugins/demo-ui'), { recursive: true });
  await copyFile(join(repoRoot, 'fixtures/defaults/blog.json'), join(root, 'fixtures/defaults/blog.json'));
  await copyFile(join(repoRoot, 'fixtures/defaults/theme.xml'), join(root, 'fixtures/defaults/theme.xml'));
  await writeFile(join(root, 'apps/dashboard/index.html'), '<h1>Studio</h1>');
  await writeFile(join(root, 'plugins/demo-ui/plugin.json'), JSON.stringify({ id: 'demo-ui', name: 'Demo UI', ui: 'entry.js' }));
  await writeFile(join(root, 'plugins/demo-ui/entry.js'), 'export function mount(){}');
  await saveBloggerConfig(join(root, '.bls-auth'), { clientId: 'cid', clientSecret: 'super-secret', apiKey: 'my-key' });
  await saveBloggerTokens(join(root, '.bls-auth'), { access_token: 'super-token', expires_in: 3600 });

  const started = await startServer({ port: 0, host: '0.0.0.0', root, offline: true, allowLanApi: false, warmAssets: false });
  const port = started.server.address().port;
  try {
    const base = `http://127.0.0.1:${port}`;
    const db = JSON.parse(await readFile(join(root, 'fixtures/data/blog.json'), 'utf8'));
    const postId = String(db.posts[0].id);
    // 1. Add and edit comment
    const createdRes = await fetch(`${base}/__studio/api/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ postId, author: 'Omar', body: 'Original' })
    });
    assert.equal(createdRes.status, 201);
    const created = await createdRes.json();
    const editRes = await fetch(`${base}/__studio/api/comments/${encodeURIComponent(created.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ author: 'Omar K.', body: 'Updated body' })
    });
    assert.equal(editRes.status, 200);
    const edited = await editRes.json();
    assert.equal(edited.author, 'Omar K.');
    assert.equal(edited.body, 'Updated body');

    // 2. Blogger status redacts all secrets
    const st = await (await fetch(`${base}/__studio/api/blogger/status`)).json();
    assert.equal(st.configured, true);
    assert.equal(st.hasClientSecret, true);
    assert.equal(st.hasApiKey, true);
    assert.equal(st.connected, true);
    assert.equal(JSON.stringify(st).includes('super-secret'), false);
    assert.equal(JSON.stringify(st).includes('super-token'), false);
    assert.equal(JSON.stringify(st).includes('my-key'), false);

    // 3. Blogger online route blocked in offline mode
    const blogsRes = await fetch(`${base}/__studio/api/blogger/blogs`);
    assert.equal(blogsRes.status, 403);

    // 4. Local plugin UI entry works
    const entryRes = await fetch(`${base}/__studio/api/plugins/demo-ui/entry`);
    assert.equal(entryRes.status, 200);
    assert.match(await entryRes.text(), /export function mount/);

    // 5. LAN preview, feeds, and context allowed with LAN origin while LAN admin API blocked
    const lanPreview = await httpGet(port, '/?__bls_preview=1', { Host: `192.168.1.50:${port}` });
    assert.equal(lanPreview.status, 200);
    const lanFeed = await httpGet(port, '/feeds/posts/default?alt=json', { Host: `192.168.1.50:${port}` });
    assert.equal(lanFeed.status, 200);
    assert.ok(lanFeed.body.includes(`http://192.168.1.50:${port}/`), 'LAN feed should use LAN origin');
    const lanCtx = await httpGet(port, '/__studio/context?path=/', { Host: `192.168.1.50:${port}` });
    assert.equal(lanCtx.status, 200);
    const lanApi = await httpGet(port, '/__studio/api/data', { Host: `192.168.1.50:${port}` });
    assert.equal(lanApi.status, 403);

    // 6. Template quality audit endpoint works locally
    const qualRes = await fetch(`${base}/__studio/api/template/quality?path=/`);
    assert.equal(qualRes.status, 200);
    const qual = await qualRes.json();
    assert.equal(typeof qual.score, 'number');
    assert.ok(qual.score >= 0 && qual.score <= 100);
    assert.ok(qual.sizes.htmlBytes > 0);
    assert.ok(Array.isArray(qual.checks) && qual.checks.length >= 10);
  } finally {
    started.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('blogger-api: publishPost, revertPostToDraft, and deleteComment hit official v3 endpoints', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, method: init?.method || 'GET' });
    return { ok: true, status: init?.method === 'DELETE' ? 204 : 200, json: async () => ({ id: '10', status: 'LIVE' }) };
  };
  await publishPost({ blogId: '42', postId: '10', accessToken: 'tok', fetchImpl });
  await revertPostToDraft({ blogId: '42', postId: '10', accessToken: 'tok', fetchImpl });
  await deleteComment({ blogId: '42', postId: '10', commentId: '99', accessToken: 'tok', fetchImpl });
  assert.deepEqual(seen.map(s => `${s.method} ${new URL(s.url).pathname}`), [
    'POST /blogger/v3/blogs/42/posts/10/publish',
    'POST /blogger/v3/blogs/42/posts/10/revert',
    'DELETE /blogger/v3/blogs/42/posts/10/comments/99'
  ]);
});

test('auditTemplateQuality scores SEO, OpenGraph, JSON-LD, and inline asset sizes', () => {
  const goodHtml = `<!DOCTYPE html><html lang="ar" dir="rtl"><head>
    <title>عنوان تجريبي</title>
    <meta name="description" content="وصف الصفحة"/>
    <meta name="viewport" content="width=device-width, initial-scale=1"/>
    <link rel="canonical" href="http://localhost:4173/"/>
    <meta property="og:title" content="عنوان"/>
    <meta property="og:description" content="وصف"/>
    <meta property="og:type" content="website"/>
    <meta name="twitter:card" content="summary_large_image"/>
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite"}</script>
    <style>body{margin:0}</style>
  </head><body><h1>مرحباً</h1><img src="a.png" alt="صورة"/><script>console.log(1)</script></body></html>`;
  const good = auditTemplateQuality(goodHtml, '<html/>');
  assert.equal(good.score, 100);
  assert.equal(good.structuredData.jsonLdCount, 1);
  assert.equal(good.structuredData.jsonLdInvalid, 0);
  assert.ok(good.sizes.inlineStyleBytes > 0);
  assert.ok(good.sizes.inlineScriptBytes > 0);

  const bad = auditTemplateQuality('<html><body><img src="x.png"/><script type="application/ld+json">{bad</script></body></html>', '<html/>');
  assert.ok(bad.score < 50);
  assert.equal(bad.seo.imgsMissingAlt, 1);
  assert.equal(bad.structuredData.jsonLdInvalid, 1);
  assert.ok(bad.recommendations.length >= 4);
});

test('Blog allBylineItems, author aliases, sharing platforms, and single-post comments/share render cleanly', () => {
  const xml = `<!DOCTYPE html>
<html xmlns='http://www.w3.org/1999/xhtml' xmlns:b='http://www.google.com/2005/gml/b' xmlns:data='http://www.google.com/2005/gml/data'>
<head><b:skin><![CDATA[]]></b:skin></head>
<body>
  <b:section id='main'>
    <b:widget id='Blog1' type='Blog' version='2'>
      <b:includable id='main'>
        <b:if cond='data:allBylineItems.author'><span class='au'><data:post.author.name/>|<data:post.author.url/>|<data:post.author.authorPhoto.image/></span></b:if>
        <b:if cond='data:allBylineItems.comments'><span class='cm'><data:post.allowComments/>|<data:post.showThreadedComments/></span></b:if>
        <b:if cond='data:allBylineItems.share'><span class='sh'><data:post.sharePostUrl/>|<data:blog.sharing.platforms.size/></span></b:if>
        <b:if cond='data:widgets.Blog.first.allBylineItems.author'><span class='wau'>OK</span></b:if>
      </b:includable>
    </b:widget>
  </b:section>
</body></html>`;
  const scope = createPageScope({
    blog: { title: 'Demo', url: 'http://127.0.0.1:4173' },
    posts: [{ id: '1', url: '/posts/a', title: 'A', published: '2026-12-01', author: { name: 'Ali', profileUrl: '/p/about', avatarUrl: '/avatar.png' } }]
  }, '/posts/a');
  const html = renderTemplate(xml, scope, { lenient: true });
  assert.match(html, /class="au">Ali\|\/p\/about\|\/avatar\.png</);
  assert.match(html, /class="cm">true\|true</);
  assert.match(html, /class="sh">http:\/\/127\.0\.0\.1:4173\/posts\/a\|5</);
  assert.match(html, /class="wau">OK</);

  const disabledXml = xml.replace("<b:includable id='main'>", "<b:widget-settings><b:widget-setting name='showAuthor'>false</b:widget-setting><b:widget-setting name='showShareButtons'>false</b:widget-setting></b:widget-settings><b:includable id='main'>");
  const disabledHtml = renderTemplate(disabledXml, scope, { lenient: true });
  assert.doesNotMatch(disabledHtml, /class="au"/);
  assert.doesNotMatch(disabledHtml, /class="sh"/);
  assert.match(disabledHtml, /class="cm"/);
});

test('blogger-runtime: allowTranslate keeps Google Translate scripts only in online mode', () => {
  const xml = `<!DOCTYPE html>
<html xmlns='http://www.w3.org/1999/xhtml' xmlns:b='http://www.google.com/2005/gml/b'>
<head><b:skin><![CDATA[]]></b:skin></head>
<body>
  <script src='https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit'></script>
  <script src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'></script>
  <b:section id='main'><b:widget id='Blog1' type='Blog' version='2'><b:includable id='main'>hi</b:includable></b:widget></b:section>
</body></html>`;
  const scope = createPageScope({ blog: { title: 'T', url: 'http://localhost:4173' }, posts: [] }, '/');
  const off = renderTemplate(xml, scope, { allowTranslate: false, lenient: true });
  assert.doesNotMatch(off, /translate\.google\.com/);
  const on = renderTemplate(xml, scope, { allowTranslate: true, lenient: true });
  assert.match(on, /translate\.google\.com\/translate_a\/element\.js/);
  assert.doesNotMatch(on, /googlesyndication\.com/);
});

test('BLS_GOOGLE_CLIENT_ID enables one-click OAuth status without local Client Secret and UI folds advanced OAuth', async () => {
  const root = await tmp();
  const repoRoot = resolve(process.cwd());
  await mkdir(join(root, 'fixtures/defaults'), { recursive: true });
  await mkdir(join(root, 'apps/dashboard'), { recursive: true });
  await copyFile(join(repoRoot, 'fixtures/defaults/blog.json'), join(root, 'fixtures/defaults/blog.json'));
  await copyFile(join(repoRoot, 'fixtures/defaults/theme.xml'), join(root, 'fixtures/defaults/theme.xml'));
  await writeFile(join(root, 'apps/dashboard/index.html'), '<h1>Studio</h1>');

  const prev = process.env.BLS_GOOGLE_CLIENT_ID;
  process.env.BLS_GOOGLE_CLIENT_ID = 'public-desktop-id.apps.googleusercontent.com';
  const started = await startServer({ port: 0, root, offline: true, warmAssets: false });
  try {
    const st = await (await fetch(`http://127.0.0.1:${started.server.address().port}/__studio/api/blogger/status`)).json();
    assert.equal(st.configured, true);
    assert.equal(st.usingEnvClientId, true);
    assert.equal(st.hasClientSecret, false);
    assert.equal(JSON.stringify(st).includes('public-desktop-id'), false);
  } finally {
    started.close();
    if (prev === undefined) delete process.env.BLS_GOOGLE_CLIENT_ID;
    else process.env.BLS_GOOGLE_CLIENT_ID = prev;
    await rm(root, { recursive: true, force: true });
  }

  let sentBody = '';
  const fetchImpl = async (_url, init) => { sentBody = init.body; return jsonRes({ access_token: 'pkce_tok', expires_in: 3600 }); };
  await exchangeCode({ clientId: 'public-desktop-id', code: 'c1', redirectUri: 'http://127.0.0.1/cb', verifier: 'v1', fetchImpl });
  assert.ok(!sentBody.includes('client_secret='));
  assert.ok(sentBody.includes('code_verifier=v1'));

  const extras = await readFile(new URL('../apps/modules/studio-extras.js', import.meta.url), 'utf8');
  assert.match(extras, /الطريقة السريعة \(مُوصى بها\): استيراد بالرابط فقط/);
  assert.match(extras, /el\('details'/);
  assert.match(extras, /إعداد متقدم: النشر وإدارة المسودات عبر Google OAuth \(اختياري\)/);
});

test('fresh Studio uses the official public OAuth client without local config or any secret, custom clients remain optional', async () => {
  const root=await tmp(),repoRoot=resolve(process.cwd());
  await mkdir(join(root,'fixtures/defaults'),{recursive:true});
  await mkdir(join(root,'apps/dashboard'),{recursive:true});
  await copyFile(join(repoRoot,'fixtures/defaults/blog.json'),join(root,'fixtures/defaults/blog.json'));
  await copyFile(join(repoRoot,'fixtures/defaults/theme.xml'),join(root,'fixtures/defaults/theme.xml'));
  await writeFile(join(root,'apps/dashboard/index.html'),'<h1>Studio</h1>');
  const prev=process.env.BLS_GOOGLE_CLIENT_ID;delete process.env.BLS_GOOGLE_CLIENT_ID;
  let started;
  try{
    started=await startServer({port:0,root,offline:false,warmAssets:false});
    const base='http://127.0.0.1:'+started.server.address().port+'/__studio/api/blogger/';
    const status=await (await fetch(base+'status')).json();
    assert.equal(status.configured,true);assert.equal(status.usingDefaultClientId,true);
    assert.equal(status.usingEnvClientId,false);assert.equal(status.hasClientSecret,false);
    assert.equal(status.hasApiKey,false);assert.equal(status.connected,false);
    const {DEFAULT_GOOGLE_CLIENT_ID}=await import('../packages/blogger-api/src/index.js');
    assert.equal(DEFAULT_GOOGLE_CLIENT_ID,'874095120008-scuoeemvu9bqnrvnrmsmrapc829gadeo.apps.googleusercontent.com');
    const a=await (await fetch(base+'auth-url')).json();const url=new URL(a.url);
    assert.equal(url.hostname,'accounts.google.com');assert.equal(url.searchParams.get('client_id'),DEFAULT_GOOGLE_CLIENT_ID);
    assert.equal(url.searchParams.get('scope'),'https://www.googleapis.com/auth/blogger');
    assert.equal(url.searchParams.get('redirect_uri'),base+'callback');assert.equal(url.searchParams.get('code_challenge_method'),'S256');
    assert.match(url.searchParams.get('state'),/^[A-Za-z0-9_-]{20,}$/);
    assert.equal(url.searchParams.get('client_secret'),null);
    assert.equal((await loadBloggerAuth(join(root,'.bls-auth'))).tokens,null);
    // A modified client cannot exchange an earlier code; no external token call is made here.
    await fetch(base+'config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId:'custom.apps.googleusercontent.com'})});
    const response=await fetch(base+'callback?code=not-a-real-code&state='+encodeURIComponent(url.searchParams.get('state')));
    assert.equal(response.status,409);
    assert.equal((await (await fetch(base+'status')).json()).usingDefaultClientId,false);
    const custom=new URL((await (await fetch(base+'auth-url')).json()).url);
    assert.equal(custom.searchParams.get('client_id'),'custom.apps.googleusercontent.com');
    assert.notEqual(custom.searchParams.get('state'),url.searchParams.get('state'));
    assert.equal((await fetch(base+'callback?code=invalid&state=invalid')).status,400);
  }finally{
    started?.close();
    if(prev===undefined)delete process.env.BLS_GOOGLE_CLIENT_ID;else process.env.BLS_GOOGLE_CLIENT_ID=prev;
    await rm(root,{recursive:true,force:true});
  }
});

test('Blogger blog card counts only comment IDs, paginates and never invents zero',async()=>{
  const {getBlogCardStats}=await import('../packages/blogger-api/src/index.js');
  const calls=[];
  const fetchImpl=async(raw,init)=>{
    const url=new URL(raw);calls.push(url);
    assert.match(init.headers.Authorization,/Bearer token/);
    assert.equal(url.searchParams.get('fetchBodies'),'false');
    assert.equal(url.searchParams.get('fields'),'items(id),nextPageToken');
    if(url.searchParams.get('pageToken')==='next')return jsonRes({items:[{id:'2'},{id:'3'}]});
    return jsonRes({items:[{id:'1'},{id:'2'}],nextPageToken:'next'});
  };
  const result=await getBlogCardStats({blogId:'100',accessToken:'token',blog:{posts:{totalItems:'4'},pages:{totalItems:0}},fetchImpl});
  assert.deepEqual(result,{posts:4,pages:0,comments:3,commentsExact:true});assert.equal(calls.length,2);
  const partial=await getBlogCardStats({blogId:'100',accessToken:'token',blog:{posts:{totalItems:4},pages:{totalItems:1}},maxPages:1,fetchImpl});
  assert.equal(partial.comments,2);assert.equal(partial.commentsExact,false);
  const unavailable=await getBlogCardStats({blogId:'100',accessToken:'token',blog:{posts:{totalItems:4}},fetchImpl:async raw=>{
    const u=new URL(raw);if(u.pathname.endsWith('/blogs/100'))return jsonRes({posts:{totalItems:4},pages:{totalItems:2}});return jsonRes({error:{message:'No access'}},403);
  }});
  assert.deepEqual(unavailable,{posts:4,pages:2,comments:null,commentsExact:false});
  const zero=await getBlogCardStats({blogId:'100',accessToken:'token',blog:{posts:{totalItems:0},pages:{totalItems:0}},fetchImpl:async()=>jsonRes({})});
  assert.deepEqual(zero,{posts:0,pages:0,comments:0,commentsExact:true});
});

test('Blogger stats route caches counts per authenticated account and passes selected-blog paging token',async()=>{
  const root=await tmp(),repoRoot=resolve(process.cwd());
  await mkdir(join(root,'fixtures/defaults'),{recursive:true});await mkdir(join(root,'apps/dashboard'),{recursive:true});
  await copyFile(join(repoRoot,'fixtures/defaults/blog.json'),join(root,'fixtures/defaults/blog.json'));
  await copyFile(join(repoRoot,'fixtures/defaults/theme.xml'),join(root,'fixtures/defaults/theme.xml'));
  await writeFile(join(root,'apps/dashboard/index.html'),'<h1>Studio</h1>');
  await saveBloggerTokens(join(root,'.bls-auth'),{access_token:'fake-test-token',expires_in:3600});
  const nativeFetch=globalThis.fetch,calls=[];
  let server;
  try{
    globalThis.fetch=async(raw,init)=>{
      const u=new URL(raw);if(u.hostname!=='www.googleapis.com')return nativeFetch(raw,init);
      calls.push(u);
      if(u.pathname.endsWith('/users/self/blogs'))return jsonRes({items:[{id:'123',name:'Blog one',posts:{totalItems:4},pages:{totalItems:3}}]});
      if(u.pathname.endsWith('/blogs/123/comments'))return jsonRes({items:[{id:'99'}]});
      if(u.pathname.endsWith('/blogs/123/posts'))return jsonRes({items:[{id:'101'}],nextPageToken:'second'});
      throw new Error('Unexpected Google endpoint '+u.pathname);
    };
    server=await startServer({root,port:0,offline:false,warmAssets:false});
    const base='http://127.0.0.1:'+server.server.address().port+'/__studio/api/blogger/';
    assert.equal((await nativeFetch(base+'blogs')).status,200);
    const a=await (await nativeFetch(base+'blogs/123/stats')).json(),b=await (await nativeFetch(base+'blogs/123/stats')).json();
    assert.deepEqual(a,{posts:4,pages:3,comments:1,commentsExact:true});assert.deepEqual(a,b);
    assert.equal(calls.filter(x=>x.pathname.endsWith('/comments')).length,1);
    const posts=await (await nativeFetch(base+'blogs/123/posts?pageToken=second')).json();
    assert.equal(posts.items[0].id,'101');assert.ok(calls.some(x=>x.searchParams.get('pageToken')==='second'));
    assert.equal((await nativeFetch(base+'blogs/123/stats',{headers:{Origin:'null'}})).status,403);
  }finally{globalThis.fetch=nativeFetch;server?.close();await rm(root,{recursive:true,force:true});}
});
