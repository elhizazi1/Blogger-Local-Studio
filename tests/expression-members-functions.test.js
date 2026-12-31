import { pathToFileURL } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { evaluate } from '../packages/expression-engine/src/index.js';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
import { createPageScope } from '../packages/mock-data/src/index.js';

test('member access works on parenthesised expressions', () => {
  assert.equal(evaluate('(data:a + "").jsonEscaped', { a: 'say "hi"\n' }), 'say \\"hi\\"\\n');
  assert.equal(evaluate('(data:a + "").jsonEscaped', { a: '</script>' }), '\\u003c/script\\u003e');
  assert.equal(evaluate('(data:a + "").cssEscaped', { a: 'a b' }), 'a\\20 b');
  assert.equal(evaluate('(data:items map (x => x.n)).last', { items: [{ n: 1 }, { n: 2 }] }), 2);
  assert.equal(evaluate('(data:items filter (x => x.n > 5)).last ?: "none"', { items: [{ n: 1 }] }), 'none');
});
test('member access cannot reach prototype keys', () => {
  assert.equal(evaluate('(data:a).constructor', { a: {} }), undefined);
});
test('not contains is the negation of contains', () => {
  assert.equal(evaluate('data:t not contains "[x]"', { t: 'abc' }), true);
  assert.equal(evaluate('data:t not contains "[x]"', { t: 'a[x]' }), false);
  assert.equal(evaluate('data:l not contains 2', { l: [1, 2] }), false);
});
test('snippet strips markup and truncates', () => {
  assert.equal(evaluate('snippet(data:h)', { h: '<p>Hello <b>there</b> &amp; you</p>' }), 'Hello there & you');
  assert.equal(evaluate('snippet(data:h, { length: 5, ellipsis: false })', { h: 'Hello world' }), 'Hello');
  assert.equal(evaluate('snippet(data:h, { length: 5 })', { h: 'Hello world' }), 'Hello…');
  assert.equal(evaluate('snippet(data:missing)', {}), '');
});
test('params sets and removes query parameters', () => {
  assert.equal(evaluate('params(data:u, { amp: "1" })', { u: 'https://x.test/p?a=2#top' }), 'https://x.test/p?a=2&amp=1#top');
  assert.equal(evaluate('params(data:u, { a: null })', { u: '/p?a=2' }), '/p');
});
test('path and fragment build URLs', () => {
  assert.equal(evaluate('path(data:u, "p/about.html")', { u: 'https://x.test/' }), 'https://x.test/p/about.html');
  assert.equal(evaluate('fragment(data:u, "comment")', { u: '/p/a' }), '/p/a#comment');
});
test('format renders dates independently of the machine time zone', () => {
  assert.equal(evaluate('format(data:d, "MMM d, YYYY")', { d: '2026-11-01' }), 'Nov 1, 2026');
  assert.equal(evaluate('format(data:d, "MMMM d, YYYY")', { d: 'Nov 1, 2026' }), 'November 1, 2026');
  assert.equal(evaluate('format(data:d, "EEEE \'at\' HH:mm")', { d: '2026-11-01T09:05:00Z' }), 'Sunday at 09:05');
  assert.equal(evaluate('format(data:d, "YYYY")', { d: 'not a date' }), 'not a date');
});
test('b:case compares literal values and b:tag supports expr:name and cond', () => {
  const scope = { vars: { flag: '2px' }, h: true };
  assert.equal(renderTemplate("<b:switch var='data:vars.flag'><b:case value='1px'>off</b:case><b:case value='2px'>on</b:case></b:switch>", scope), 'on');
  assert.equal(renderTemplate("<b:tag expr:name='data:h ? &quot;h1&quot; : &quot;h2&quot;' class='t'>x</b:tag>", scope), '<h1 class="t">x</h1>');
  assert.equal(renderTemplate("<b:tag name='div' cond='false' id='w'>x</b:tag>", scope), 'x');
  assert.equal(renderTemplate("<b:tag name='script'>window.demo = 1;</b:tag>", scope), '<script>window.demo = 1;</script>');
  assert.throws(() => renderTemplate("<b:tag name='iframe'>x</b:tag>", scope), /Invalid b:tag name/);
});
const plusUi = process.env.BLS_EXTERNAL_FIXTURES ? new URL('plus-ui.xml',pathToFileURL(process.env.BLS_EXTERNAL_FIXTURES+'/')) : new URL('../fixtures/reference/optional-plus-ui.xml', import.meta.url);
const hasPlusUi = existsSync(plusUi); // third-party template: not distributed with the project
test('plus-ui.xml renders with no diagnostics on every page type', { skip: !hasPlusUi }, () => {
  const xml = readFileSync(plusUi, 'utf8');
  const db = JSON.parse(readFileSync(new URL('../fixtures/reference/blog.json', import.meta.url), 'utf8'));
  for (const path of ['/', '/posts/hello', '/p/about']) {
    const diagnostics = [];
    renderTemplate(xml, createPageScope(db, path), { lenient: true, diagnostics });
    assert.deepEqual(diagnostics, [], `${path}: ${JSON.stringify(diagnostics.slice(0, 3))}`);
  }
});
test('b:attr and b:class inside b:with / b:if wrappers apply to the enclosing element', () => {
  const scope = { blog: { dir: 'rtl' }, on: true };
  const xml = "<html><b:with value='data:blog' var='b'><b:attr expr:value='data:b.dir' name='dir'/><b:if cond='data:on'><b:class name='yes'/><b:else/><b:class name='no'/></b:if></b:with><body>x</body></html>";
  assert.equal(renderTemplate(xml, scope), '<html dir="rtl" class="yes"><body>x</body></html>');
  assert.equal(renderTemplate(xml, { ...scope, on: false }), '<html dir="rtl" class="no"><body>x</body></html>');
});
test('plus-ui.xml follows the blog language direction', { skip: !hasPlusUi }, () => {
  const xml = readFileSync(plusUi, 'utf8');
  const db = JSON.parse(readFileSync(new URL('../fixtures/reference/blog.json', import.meta.url), 'utf8'));
  for (const [language, dir] of [['en', 'ltr'], ['ar', 'rtl']]) {
    const html = renderTemplate(xml, createPageScope({ ...db, blog: { ...db.blog, language, languageDirection: undefined } }, '/'), { lenient: true, diagnostics: [] });
    assert.match(html, new RegExp(`<html[^>]* dir="${dir}"`));
  }
});
test('index access on arrays, strings and objects', () => {
  assert.equal(evaluate('data:e[0]', { e: ['a', 'b'] }), 'a');
  assert.equal(evaluate('(data:e[1] ?: "any").jsonEscaped', { e: ['a'] }), 'any');
  assert.equal(evaluate('data:m["k"]', { m: { k: 5 } }), 5);
  assert.equal(evaluate('data:m["constructor"]', { m: {} }), undefined);
  assert.equal(evaluate('data:x in [1, 2] ? 1 : 0', { x: 2 }), 1);
});
test('b:switch supports self-closed case labels followed by content', () => {
  const xml = "<b:switch var='data:v'><b:case value='1px'/>one<b:case value='2px'/>two<b:default/>other</b:switch>";
  assert.equal(renderTemplate(xml, { v: '2px' }), 'two');
  assert.equal(renderTemplate(xml, { v: '1px' }), 'one');
  assert.equal(renderTemplate(xml, { v: 'zz' }), 'other');
});
test('script attributes are kept and tracker calls are dropped without hiding app bundles', () => {
  const html = renderTemplate(`<div><script id='j' type='application/json'>{"a":1}</script><script>var q=".adsbygoogle{}";function ga(x){return x}</script><script>gtag("config","G-1")</script></div>`, {});
  assert.match(html, /<script id="j" type="application\/json">\{"a":1\}<\/script>/);
  assert.match(html, /function ga\(x\)/);
  assert.doesNotMatch(html, /gtag/);
});
test('widget data is built from LinkList, TextList, Image and PageList settings', () => {
  const xml = `<b:widget id='L' type='LinkList'><b:widget-settings><b:widget-setting name='text-1'>B</b:widget-setting><b:widget-setting name='link-1'>/b</b:widget-setting><b:widget-setting name='text-0'>A</b:widget-setting><b:widget-setting name='link-0'>/a</b:widget-setting></b:widget-settings><b:includable id='main'><b:loop values='data:links' var='l'><data:l.name/>=<data:l.target/>;</b:loop></b:includable></b:widget>`
    + `<b:widget id='T' type='TextList'><b:widget-settings><b:widget-setting name='item-1'>y</b:widget-setting><b:widget-setting name='item-0'>x</b:widget-setting></b:widget-settings><b:includable id='main'><b:loop values='data:items' var='i'><data:i/></b:loop></b:includable></b:widget>`
    + `<b:widget id='I' type='Image'><b:widget-settings><b:widget-setting name='displayUrl'>/i.png</b:widget-setting></b:widget-settings><b:includable id='main'><data:sourceUrl/></b:includable></b:widget>`;
  assert.equal(renderTemplate(xml, {}), 'A=/a;B=/b;xy/i.png');
});
test('Blogger head-hiding idiom is emitted as markup', () => {
  assert.equal(renderTemplate('<html><head>&lt;!--</head>--&gt;</html>', {}), '<html><head><!--</head>--></html>');
});
test('phone user agents are mobile requests; ?m=0 / ?m=1 override', async () => {
  const { requestIsMobile } = await import('../packages/dev-server/src/index.js');
  const req = ua => ({ headers: { 'user-agent': ua } });
  const phone = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
  const desktop = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36';
  assert.equal(requestIsMobile(new URL('http://x/'), req(phone)), true);
  assert.equal(requestIsMobile(new URL('http://x/'), req(desktop)), false);
  assert.equal(requestIsMobile(new URL('http://x/?m=0'), req(phone)), false);
  assert.equal(requestIsMobile(new URL('http://x/?m=1'), req(desktop)), true);
});
test('a widget includable b:class styles the widget container', () => {
  const xml = "<b:section id='s' name='S'><b:widget id='T' type='TextList'><b:includable id='main'><b:class name='mobC'/><ul/></b:includable></b:widget></b:section>";
  assert.match(renderTemplate(xml, {}), /<div id="T" class="widget TextList mobC"><ul><\/ul><\/div>/);
});
test('Blogger textarea-wrapping idiom is emitted as markup', () => {
  assert.equal(renderTemplate("<b:if cond='true'>&lt;textarea id='x' hidden&gt;</b:if>", {}), "<textarea id='x' hidden>");
});
test('notification text keeps its links (sanitised) and the stray </body> idiom is emitted as markup', () => {
  assert.equal(renderTemplate("<b:with value='data:t' var='w'><span><data:w.notification/></span></b:with>", { t: { notification: "hi <a href='#'>x</a><script>1</script>" } }).includes('<script'), false);
  assert.match(renderTemplate("<b:with value='data:t' var='w'><span><data:w.notification/></span></b:with>", { t: { notification: "hi <a href='#'>x</a>" } }), /<a href="#">x<\/a>|<a href='#'>x<\/a>/);
  assert.equal(renderTemplate('<p>\n&lt;/body&gt;\n</p>', {}).includes('&lt;'), false);
});
test('b:section honours its cond attribute', () => {
  const xml = "<b:section id='a' name='A' cond='data:view.isHomepage'><b:widget id='H' type='HTML'><b:includable id='main'>home</b:includable></b:widget></b:section>";
  assert.match(renderTemplate(xml, { view: { isHomepage: true } }), /home/);
  assert.doesNotMatch(renderTemplate(xml, { view: { isHomepage: false } }), /home|id="a"/);
});
test('URL strings expose canonical / https and escapers through plain dotted paths', () => {
  const scope = { post: { url: 'http://x.test/posts/a?m=1', title: 'a "b"' } };
  assert.equal(evaluate('data:post.url.canonical', scope), 'http://x.test/posts/a');
  assert.equal(evaluate('data:post.url.canonical.https', scope), 'https://x.test/posts/a');
  assert.equal(evaluate('data:post.title.jsonEscaped', scope), 'a \\"b\\"');
  assert.equal(evaluate('data:post.url.canonical', { post: { url: '/posts/a' } }), '/posts/a');
});
test('collections expose empty / notEmpty', () => {
  assert.equal(evaluate('data:l.notEmpty', { l: [1] }), true);
  assert.equal(evaluate('data:l.notEmpty', { l: [] }), false);
  assert.equal(evaluate('data:l.empty', { l: [] }), true);
  assert.equal(evaluate('!data:l.empty', { l: [1] }), true);
  assert.equal(evaluate('(data:l filter (x => x > 5)).notEmpty', { l: [1] }), false);
});
test('data:widgets leaves out widgets hidden in the layout', () => {
  const xml = "<b:section id='c' name='C'><b:widget id='I1' type='Image' visible='true'><b:includable id='main'>a</b:includable></b:widget><b:widget id='I2' type='Image' visible='false'><b:includable id='main'>b</b:includable></b:widget></b:section><b:eval expr='(data:widgets filter (w => w.sectionId == &quot;c&quot;)).size'/>";
  assert.match(renderTemplate(xml, {}), /1$/);
});
test('pages are published-site views by default; ?preview=1 marks Blogger preview mode', () => {
  const db = JSON.parse(readFileSync(new URL('../fixtures/reference/blog.json', import.meta.url), 'utf8'));
  assert.equal(createPageScope(db, '/').view.isPreview, false);
  assert.equal(createPageScope(db, '/', { preview: true }).view.isPreview, true);
});
test('path works as an infix operator and as a function', () => {
  assert.equal(evaluate('data:u path "search"', { u: 'https://x.test/' }), 'https://x.test/search');
  assert.equal(evaluate('data:v != path(data:u, "search")', { v: 'https://x.test/search', u: 'https://x.test' }), false);
});
test('an inactive b:attr with an unsafe name is ignored, an active one is still rejected', () => {
  assert.equal(renderTemplate("<a><b:attr cond='false' expr:name='data:attrName' value='x'/>t</a>", {attrName:'onclick'}), '<a>t</a>');
  assert.throws(() => renderTemplate("<a><b:attr cond='true' expr:name='data:attrName' value='x'/>t</a>", {attrName:'onclick'}), /Invalid b:attr/);
});

test('widget cond sees the widget\'s own title: [Desktop]/[Mobile] targeting', () => {
  const cond = `((data:title contains "[Mobile]" and data:blog.isMobileRequest) or (data:title contains "[Desktop]" and !data:blog.isMobileRequest) or (data:title not contains "[Mobile]" and data:title not contains "[Desktop]"))`;
  const xml = `<b:section id="s"><b:widget cond='${cond}' id="A" title="Ad [Desktop]" type="HTML"><b:includable id="main">D</b:includable></b:widget><b:widget cond='${cond}' id="B" title="Ad [Mobile]" type="HTML"><b:includable id="main">M</b:includable></b:widget><b:widget cond='${cond}' id="C" title="Plain" type="HTML"><b:includable id="main">P</b:includable></b:widget></b:section>`;
  const render = mobile => renderTemplate(xml, { ...createPageScope({ title: 'T', posts: [] }, '/', { mobile }) }).replace(/<[^>]+>/g, '').trim();
  assert.equal(render(true), 'MP');
  assert.equal(render(false), 'DP');
});
test('?view=x-content-lazy sets blog.view so themes can inline lazy modules', () => {
  const scope = createPageScope({ title: 'T', posts: [] }, '/', { view: 'x-content-lazy' });
  assert.equal(evaluate('data:blog.view in ["x-content-lazy"]', scope), true);
  assert.notEqual(createPageScope({ title: 'T', posts: [] }, '/', { view: '../evil' }).blog.view, '../evil');
});

test('mock posts without an image get an absolute local placeholder; "" opts out', () => {
  const db = { title: 'T', posts: [{ id: '1', title: 'A', url: '/a' }, { id: '2', title: 'B', url: '/b', featuredImage: '' }, { id: '3', title: 'C', url: '/c', featuredImage: 'https://x.test/i.png' }] };
  const { posts } = createPageScope(db, '/', { origin: 'http://127.0.0.1:4173' });
  assert.equal(posts[0].featuredImage, 'http://127.0.0.1:4173/__studio/placeholder/1.svg');
  assert.equal(posts[1].featuredImage, '');
  assert.equal(posts[2].featuredImage, 'https://x.test/i.png');
});

test('b:class/b:attr in an includable called from widget main style the widget; instanceId/sectionId exist', () => {
  const xml = `<b:section id="sec_X" class="s"><b:widget id="Image01" type="HTML" title="T"><b:includable id="main"><b:include data="1" name="inner"/></b:includable><b:includable id="inner" var="x"><b:class name="sldA"/><b:attr expr:value="data:widget.instanceId + '/' + data:widget.sectionId" name="data-i"/><p>body</p></b:includable></b:widget></b:section>`;
  const html = renderTemplate(xml, createPageScope({ title: 'T', posts: [] }, '/', {}));
  assert.match(html, /<div[^>]*class="[^"]*\bsldA\b[^"]*"/);
  assert.match(html, /data-i="Image01\/sec_X"/);
  assert.match(html, /<p>body<\/p>/);
});
test('stock Blogger sample images in Image widgets become local ratio placeholders', () => {
  const xml = `<b:section id="s"><b:widget id="Image01" type="Image" title="I"><b:widget-settings><b:widget-setting name="displayUrl">https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvX/s1280/x.png</b:widget-setting><b:widget-setting name="displayWidth">1280</b:widget-setting><b:widget-setting name="displayHeight">512</b:widget-setting></b:widget-settings><b:includable id="main"><img expr:src="data:image"/></b:includable></b:widget></b:section>`;
  const html = renderTemplate(xml, createPageScope({ title: 'T', posts: [] }, '/', { origin: 'http://127.0.0.1:4173' }));
  assert.match(html, /src="http:\/\/127\.0\.0\.1:4173\/__studio\/placeholder\/\d\.svg\?ratio=1280:512"/);
});

test('message catalogue values expose escapers (JSON strings are not empty) and Blogger-style date objects', () => {
  const scope = createPageScope({ title: 'T', posts: [{ id: '1', title: 'A', url: '/a', published: '2026-11-01', updated: '2026-11-05' }] }, '/', {});
  const html = renderTemplate(`<p><data:messages.theresNothingHere.jsonEscaped/></p><b:loop values='data:posts' var='post'><i><data:post.date.iso8601/>|<data:post.lastUpdated.iso8601/>|<data:post.date/></i></b:loop>`, { ...scope, messages: undefined });
  assert.match(html, /<p>There\\u0027s nothing here!<\/p>/);
  assert.match(html, /<i>2026-11-01T09:00:00\.000Z\|2026-11-05T09:00:00\.000Z\|Nov 1, 2026<\/i>/);
});
test('Blogger infix params inside ternary expressions', () => {
  const expression = 'data:blog.isMobileRequest ? data:blog.blogspotFaviconUrl params {m : 1} : data:blog.blogspotFaviconUrl';
  assert.equal(evaluate(expression, { blog: { isMobileRequest: true, blogspotFaviconUrl: '/favicon.ico' } }), '/favicon.ico?m=1');
  assert.equal(evaluate(expression, { blog: { isMobileRequest: false, blogspotFaviconUrl: '/favicon.ico' } }), '/favicon.ico');
});
test('Blogger infix snippet supports object options', () => {
  assert.equal(evaluate('data:post.snippets.long snippet { length: 5, ellipsis: true, links: false, linebreaks: false }', { post: { snippets: { long: '<b>Hello world</b>' } } }), 'Hello…');
});

test('Blogger where filters items using its existing scoped lambda rules', () => {
  const scope={post:{comments:[{id:'root'},{id:'legacy',inReplyTo:'0'},{id:'reply',inReplyTo:'root'}]}};
  assert.deepEqual(evaluate('data:post.comments where (c => not c.inReplyTo or c.inReplyTo == "0")',scope).map(x=>x.id),['root','legacy']);
  assert.deepEqual(evaluate('data:post.comments where (c => c.id == "missing")',scope),[]);
});
