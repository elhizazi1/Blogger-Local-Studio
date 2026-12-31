import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { parseXml } from '../packages/xml-parser/src/index.js';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
import { evaluate } from '../packages/expression-engine/src/index.js';
test('parser preserves namespace prefixes', () => assert.equal(parseXml('<b:if cond="true"><data:blog.title/></b:if>').children[0].name, 'b:if'));
test('parser rejects mismatched closing tags', () => assert.throws(() => parseXml('<a></b>'), /mismatch/));
test('data substitution is escaped', () => assert.equal(renderTemplate('<p><data:blog.title/></p>', { blog: { title: '<script>' } }), '<p>&lt;script&gt;</p>'));
test('loops have local scope', () => assert.equal(renderTemplate('<b:loop values="data:posts" var="post"><data:post.title/></b:loop>', { posts: [{ title: 'A' }, { title: 'B' }] }), 'AB'));
test('if/elseif/else', () => assert.equal(renderTemplate('<b:if cond="false">A<b:elseif cond="true"/>B<b:else/>C</b:if>', {}), 'B'));
test('dynamic attributes', () => assert.equal(renderTemplate('<a expr:href="data:post.url">x</a>', { post: { url: '/x?a=1&b=2' } }), '<a href="/x?a=1&amp;b=2">x</a>'));
test('simple expressions', () => assert.equal(evaluate('data:view.isHomepage == true', { view: { isHomepage: true } }), true));
test('unsupported blogger constructs fail visibly', () => assert.throws(() => renderTemplate('<b:unknown/>', {}), /Unsupported/));
test('quoted > inside attributes is parsed', () => assert.equal(parseXml('<a title="x > y"/>').children[0].attributes.title, 'x > y'));
test('XML entities are decoded and safely re-escaped', () => assert.equal(renderTemplate('<p title="A &amp; B">A &lt; B</p>', {}), '<p title="A &amp; B">A &lt; B</p>'));
test('script and style bodies stay raw; CDATA is emitted as-is', () => {
  assert.equal(renderTemplate('<script>if (a &amp;&amp; b) {}</script>', {}), '<script>if (a && b) {}</script>');
  assert.equal(renderTemplate('<div><![CDATA[<b>x</b>]]></div>', {}), '<div><b>x</b></div>');
});
test('missing values equal null like in Blogger', () => {
  assert.equal(evaluate('data:nothing == null', {}), true);
  assert.equal(evaluate('data:nothing != null', {}), false);
  assert.equal(evaluate('data:x != null', {x: 1}), true);
});
test('CDATA does not break XML parser', () => assert.equal(parseXml('<a><![CDATA[<b>]]></a>').children[0].children[0].value, '<b>'));
test('XML source locations are reported', () => assert.throws(() => parseXml('<a>\n</b>'), /2:1/));
test('DTD is rejected safely', () => assert.throws(() => parseXml('<!DOCTYPE x><x/>'), /DTD/));
test('boolean precedence and grouping', () => assert.equal(evaluate('(data:a == 1 or data:b == 2) and not false', { a: 1, b: 0 }), true));
test('unsafe prototype traversal blocked', () => assert.equal(evaluate('data:__proto__.constructor', {}), undefined));
test('b:with has scoped value', () => assert.equal(renderTemplate('<b:with var="x" value="data:blog.title"><data:x/></b:with>', { blog: { title: 'OK' } }), 'OK'));
test('b:eval evaluates expressions', () => assert.equal(renderTemplate('<b:eval expr="data:a + 2"/>', { a: 3 }), '5'));
test('b:switch selects a matching case', () => assert.equal(renderTemplate('<b:switch var="data:x"><b:case value="1">A</b:case><b:case value="2">B</b:case><b:default>C</b:default></b:switch>', { x: 2 }), 'B'));
test('b:include calls a named includable', () => assert.equal(renderTemplate('<b:includable id="item" var="post"><h2><data:post.title/></h2></b:includable><b:include name="item" data="data:post"/>', { post: { title: 'Hello' } }), '<h2>Hello</h2>'));

test('HTML5 doctype is preserved in rendered output', () => {
  assert.equal(renderTemplate('<!DOCTYPE html><html><body>OK</body></html>', {}), '<!DOCTYPE html><html><body>OK</body></html>');
});
test('HTML5 doctype with XML declaration is accepted', () => {
  assert.match(renderTemplate('<?xml version="1.0"?><!doctype HTML><html/>', {}), /<!DOCTYPE html>/);
});
test('external and internal DTD declarations remain blocked', () => {
  for (const xml of ['<!DOCTYPE html SYSTEM "file:///etc/passwd"><html/>', '<!DOCTYPE html [<!ENTITY x "unsafe">]><html/>', '<!ENTITY x "unsafe"><html/>']) {
    assert.throws(() => parseXml(xml), /DTD\/declarations/);
  }
});
test('bundled example template renders end-to-end', () => {
  const xml = readFileSync(new URL('../fixtures/reference/test-reference.xml', import.meta.url), 'utf8');
  const data = JSON.parse(readFileSync(new URL('../fixtures/reference/blog.json', import.meta.url), 'utf8'));
  const html = renderTemplate(xml, data);
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /My Local Blogger/);
  assert.match(html, /Hello Blogger/);
});

// Widget-level include names are isolated; each widget has its own main entry point.
test('widget main includable renders automatically', () => {
  const xml = '<b:section id="content"><b:widget id="Blog1"><b:includable id="main"><h1><data:blog.title/></h1></b:includable></b:widget></b:section>';
  assert.equal(renderTemplate(xml, {blog:{title:'Widget works'}}), '<div id="content" class="section"><h1>Widget works</h1></div>');
});
test('same includable name can exist in separate widgets', () => {
  const xml = '<main><b:widget id="A"><b:includable id="main">A<b:include name="item"/></b:includable><b:includable id="item">1</b:includable></b:widget><b:widget id="B"><b:includable id="main">B<b:include name="item"/></b:includable><b:includable id="item">2</b:includable></b:widget></main>';
  assert.equal(renderTemplate(xml, {}), '<main>A1B2</main>');
});
test('widget include cannot resolve another widget private includable', () => {
  const xml = '<main><b:widget id="A"><b:includable id="main"><b:include name="secret"/></b:includable></b:widget><b:widget id="B"><b:includable id="secret">hidden</b:includable></b:widget></main>';
  assert.throws(() => renderTemplate(xml, {}), /Missing b:includable: secret/);
});
test('duplicate includables within a widget are rejected', () => {
  assert.throws(() => renderTemplate('<b:widget id="A"><b:includable id="main"/><b:includable id="main"/></b:widget>', {}), /Duplicate b:includable in widget/);
});

// Blogger XML declarations must not precede the HTML doctype in browser output.
test('Blogger XML declaration is omitted from HTML preview', () => {
  const html = renderTemplate('<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE html><html><body>OK</body></html>', {});
  assert.equal(html, '<!DOCTYPE html><html><body>OK</body></html>');
});

test('XML declaration followed by whitespace does not precede HTML doctype', () => {
  assert.match(renderTemplate('<?xml version="1.0"?>\n<!DOCTYPE html><html/>', {}), /^<!DOCTYPE html>/);
});

test('post body is emitted as sanitized HTML while other data stays escaped', () => {
  const scope = { post: { body: '<p onclick="x()">ok</p><script>bad()</script><a href="javascript:bad()">l</a>', title: '<b>t</b>' } };
  const html = renderTemplate('<div><data:post.body/></div><h1><data:post.title/></h1>', scope);
  assert.match(html, /<p>ok<\/p>/);
  assert.doesNotMatch(html, /script|onclick|javascript:/);
  assert.match(html, /&lt;b&gt;t&lt;\/b&gt;/);
});

test('dynamic class and Blogger class directives produce one effective class attribute', () => {
  const html=renderTemplate("<body expr:class='data:direction' class='shared'><b:class name='home'/><b:class name='shared'/><p>post</p></body>", {direction:'rtl shared'});
  assert.equal(html,'<body class="rtl shared home"><p>post</p></body>');
});

test('explicit jsEscaped/jsonEscaped data stays valid in raw script text', () => {
  const item = '<svg viewBox="0 0 24 24"></svg>&"';
  const html = renderTemplate('<script>const i = "<data:item.jsEscaped/>";</script><script type="application/json">{"value":"<data:item.jsonEscaped/>"}</script><p><data:item.jsEscaped/></p>', {item});
  const matches = [...html.matchAll(/<script[^>]*>(.*?)<\/script>/g)].map(m => m[1]);
  const value = matches[0].match(/^const i = (.*);$/)[1];
  assert.equal(JSON.parse(value), item);
  assert.equal(JSON.parse(matches[1]).value, item);
  assert.match(html, /<p>[^<]*&quot;/);
  assert.doesNotMatch(matches.join(' '), /&quot;|<svg/);
});

test('head-only escaped metadata from a template include stays a meta element', () => {
  const html = renderTemplate(`<html><head>&lt;meta content='<data:image/>' property='og:image'/&gt;
    <script>const sample = "&amp;lt;meta content='no' name='test'/&amp;gt;";</script>
    &lt;meta http-equiv='refresh' content='0'/&gt;
    </head><body>&lt;meta content='example' name='viewport'/&gt;</body></html>`, {image:'https://local.invalid/cover?a=1&b=2'});
  assert.match(html, /<head><meta content="https:\/\/local.invalid\/cover\?a=1&amp;b=2" property="og:image">/);
  assert.match(html, /<script>const sample = "&lt;meta/);
  assert.match(html, /&lt;meta http-equiv='refresh'/);
  assert.match(html, /<body>&lt;meta/);
});

test('LinkList icon data renders inert SVG without exposing HTML or scripts', () => {
  const xml = '<button><data:link.target/></button>';
  const render = target => renderTemplate(xml,{link:{target}});
  assert.equal(render('<svg viewbox="0 0 24 24" onload="no"><path fill="currentColor" d="M0 0 L2 2" href="https://example.invalid"/></svg>'), '<button><svg viewBox="0 0 24 24"><path fill="currentColor" d="M0 0 L2 2"></path></svg></button>');
  assert.match(render('<svg><script>no</script></svg>'), /&lt;script&gt;/);
  assert.equal(render('<b>ordinary text</b>'), '<button>&lt;b&gt;ordinary text&lt;/b&gt;</button>');
  assert.equal(render('https://example.invalid/'), '<button>https://example.invalid/</button>');
});

test('typed b:eval collections in scripts serialize to JSON without closing the script', () => {
  const html=renderTemplate('<script>const x=<b:eval expr="data:x"/>;</script>',{x:['</script>',1]});
  assert.match(html, /const x=\["\\u003c\/script\\u003e",1\];/);
  assert.equal((html.match(/<\/script>/g)||[]).length,1);
});

test('a composed escaped Blogger head boundary is not rendered as visible text', () => {
  const s = '<html><head><title>T</title>&lt;/head&gt;&lt;!--</head>--&gt;<body>article</body></html>';
  assert.equal(renderTemplate(s,{}),'<html><head><title>T</title></head><body>article</body></html>');
});

test('the allowed pinned jQuery dependency is served by the local preview, not the CDN', () => {
  const html = renderTemplate('<html><head><script src="https://code.jquery.com/jquery-3.7.0.min.js"></script></head></html>', {});
  assert.match(html, /<script src="\/__studio\/vendor\/jquery-3\.7\.0\.min\.js"><\/script>/);
  assert.doesNotMatch(html, /code\.jquery\.com/);
});

test('a LinkList name can supply an inert icon but ordinary names remain escaped', () => {
  const xml='<a><data:link.name/></a>';
  assert.equal(renderTemplate(xml,{link:{name:'<svg viewBox="0 0 24 24"><circle r="3"/></svg>'}}),'<a><svg viewBox="0 0 24 24"><circle r="3"></circle></svg></a>');
  assert.equal(renderTemplate(xml,{link:{name:'<b>plain</b>'}}),'<a>&lt;b&gt;plain&lt;/b&gt;</a>');
});

test('SVG link name keeps its inert icon and the escaped label after it', () => {
  const xml='<a><data:link.name/></a>';
  const svg='<svg viewBox="0 0 24 24"><circle r="3"/></svg>';
  const render = name => renderTemplate(xml,{link:{name}});
  assert.equal(render(svg+' A &amp; B'),'<a><svg viewBox="0 0 24 24"><circle r="3"></circle></svg> A &amp; B</a>');
  assert.match(render(svg+'<img src="https://example.invalid">'),/^<a>&lt;svg /);
});

test('SVG widget icons accept passive HTTPS images and scoped light/dark paint',()=>{
 const render = target => renderTemplate('<div><data:link.target/></div>',{link:{target}});
 const html=render('<svg class="sample"><image href="https://cdn.example/icon.svg" width="24" height="24"/><style>.ink{fill:#333;transition:fill 0.3s ease} .dark_mode .ink{fill:#fff}</style><path class="ink" d="M0 0L5 5"/></svg>');
 assert.match(html,/<image href="https:\/\/cdn\.example\/icon\.svg"/);
 assert.match(html,/\.dark_mode svg\[data-bls-link-icon="[a-f\d]+"\] \.ink\{fill:#fff\}/);
 assert.match(html,/<path class="ink"/);
 assert.doesNotMatch(render('<svg><image href="javascript:void(0)" onload="no"/><style>.x{fill:url(https://bad.invalid/a)}</style><circle r="4"/></svg>'),/javascript|onload|bad\.invalid/);
 assert.doesNotMatch(render('<svg><style>body{fill:red}</style><circle r="3"/></svg>'),/body/);
});

test('container-style elseif retains authored children as well as self-closing variants', () => {
  assert.equal(renderTemplate('<b:if cond="false">A<b:elseif cond="true"><strong>B</strong></b:elseif><b:else/>C</b:if>',{}),'<strong>B</strong>');
});

test('escaped document head markers and legacy skin wrappers are rendered as document boundaries', () => {
  const xml='<html><!--[ <head> open ]-->&lt;head&gt;<title>Demo</title>&lt;style&gt;/*<b:skin><![CDATA[.x{color:red}]]></b:skin>&lt;!--<head/>&lt;dummy/&gt;<b:if cond="true">--&gt;&lt;/head&gt;</b:if><body>Article</body></html>';
  const html=renderTemplate(xml,{});
  assert.match(html,/<head><title>Demo<\/title><style>/);
  assert.doesNotMatch(html,/&lt;head&gt;|&lt;style&gt;|--&gt;&lt;\/head&gt;/);
});

test('official full jQuery 3.x references use the bundled preview build, not stale remote scripts', () => {
 const html=renderTemplate('<html><head><script src="https://code.jquery.com/jquery-3.5.1.min.js" integrity="sha384-old" crossorigin="anonymous"/></head></html>',{});
 assert.match(html,/src="\/__studio\/vendor\/jquery-3\.7\.0\.min\.js"/);
 assert.doesNotMatch(html,/integrity|code\.jquery\.com/);
 assert.doesNotMatch(renderTemplate('<script src="https://code.jquery.com/jquery-2.0.0.min.js"/>',{}),/script/);
});

test('hosted Blogger threaded-comments bootstrap is reported rather than emitting invalid JS',()=>{
 const xml='<html><body><script>blogger.widgets.blog.initThreadedComments(<data:post.commentJso/>,<data:post.commentMsgs/>,<data:post.commentConfig/>);</script><p>Local content</p></body></html>';
 const html=renderTemplate(xml,{post:{}});assert.doesNotMatch(html,/initThreadedComments/);assert.match(html,/Local content/);
});

test('standalone escaped navigation glyphs render without enabling general HTML unescaping',()=>{
 assert.equal(renderTemplate('<a>&amp;rsaquo;</a><p>Show &amp;rsaquo; literally</p>',{}),'<a>&rsaquo;</a><p>Show &amp;rsaquo; literally</p>');
});


test('legacy hosted comment bootstrap is omitted without disabling independent theme scripts', () => {
 const xml = '<html><body><script>(function(){var items = <data:post.commentJso/>; var msgs = <data:post.commentMsgs/>; var config = <data:post.commentConfig/>; window.goog.comments.render(holder, provider);})();</script><script>window.demo = 42;</script><p>Local content</p></body></html>';
 const html = renderTemplate(xml, {post:{}});
 assert.doesNotMatch(html, /goog\.comments|var items/);
 assert.match(html, /window.demo = 42/);
 assert.match(html, /Local content/);
 const unrelated = renderTemplate('<script>var items = <data:post.commentJso/>; window.local = 1;</script>', {post:{commentJso:1}});
 assert.match(unrelated, /window.local = 1/);
});

test('paired authored legacy structural DIV accepts dynamic safe class tokens but preserves literal code and unsafe markup', () => {
 const xml='<html><body>&lt;div id=&quot;body-wrapper&quot; class=&quot;<data:blog.pageType/><b:if cond="true"> home</b:if>&quot;&gt;<main>Content</main>&lt;/div&gt;</body></html>';
 assert.match(renderTemplate(xml,{blog:{pageType:'index'}}),/<div id="body-wrapper" class="index home"><main>Content<\/main><\/div>/);
 assert.doesNotMatch(renderTemplate(xml,{blog:{pageType:'" onclick="evil'}}),/<div id="body-wrapper"/);
 const literal='<pre>&lt;div class=&quot;example&quot;&gt;<em>Code example</em>&lt;/div&gt;</pre>';
 assert.match(renderTemplate(literal,{}),/&lt;div class="example"&gt;/);
 const unsafe='<body>&lt;div onclick=&quot;evil()&quot;&gt;<main>Content</main>&lt;/div&gt;</body>';
 assert.doesNotMatch(renderTemplate(unsafe,{}),/<div onclick/);
});
