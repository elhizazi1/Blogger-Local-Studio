import test from 'node:test';
import assert from 'node:assert/strict';
import { parseXml } from '../packages/xml-parser/src/index.js';
import { evaluate, isTruthy } from '../packages/expression-engine/src/index.js';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
import { createPageScope } from '../packages/mock-data/src/index.js';

test('XML parser preserves exact script/style tag matching and parses macro: tags inside script', () => {
  const doc = parseXml('<SCRIPT>var x = 1 < 2, s = "</script>";</SCRIPT><script><macro:include name="cfg"/></script>');
  assert.equal(doc.children.length, 2);
  assert.equal(doc.children[0].name, 'SCRIPT');
  assert.equal(doc.children[1].children[0].name, 'macro:include');
});

test('Blogger truthiness treats empty arrays and boxed empty strings as falsy', () => {
  assert.equal(isTruthy([]), false);
  assert.equal(isTruthy([1]), true);
  assert.equal(isTruthy(new String('')), false);
  assert.equal(isTruthy(new String('ok')), true);
  assert.equal(evaluate('data:labels ? "yes" : "no"', { labels: [] }), 'no');
  assert.equal(evaluate('data:labels ?: "fallback"', { labels: [] }), 'fallback');
  assert.equal(evaluate('!data:labels', { labels: [] }), true);
  const xml = '<b:if cond="data:posts">HAS<b:else/>EMPTY</b:if>';
  assert.equal(renderTemplate(xml, { posts: [] }), 'EMPTY');
  assert.equal(renderTemplate(xml, { posts: [{ title: 'A' }] }), 'HAS');
});

test('boxed String and toString objects compare properly with ==, !=, in, and contains', () => {
  const scope = createPageScope({
    blog: { title: 'Demo', language: 'ar' },
    posts: [{ id: '1', url: '/posts/a', title: 'Hello', published: '2026-12-01', author: 'ليلى', labels: ['تقنية', 'دروس'] }]
  }, '/posts/a');
  assert.equal(evaluate('data:blog.locale == "ar"', scope), true);
  assert.equal(evaluate('data:post.author == "ليلى"', scope), true);
  assert.equal(evaluate('data:post.labels contains "تقنية"', scope), true);
  assert.equal(evaluate('"دروس" in data:post.labels', scope), true);
  assert.equal(evaluate('"أخبار" not in data:post.labels', scope), true);
  const html = renderTemplate('<b:if cond="data:messages.home == &quot;Home&quot;">MATCH</b:if>', scope);
  assert.equal(html, 'MATCH');
});

test('expression engine supports eq/ne/neq/lte/gte, first, limit/take, skip/offset, appendParams, sourceSet, format, urlEscaped, and array +', () => {
  const scope = { items: [10, 20, 30, 40], objs: [{ id: 1, ok: false }, { id: 2, ok: true }, { id: 3, ok: true }], url: 'https://x.test/p?a=1', date: '2026-12-05T08:00:00Z' };
  assert.equal(evaluate('2 eq 2 and 2 ne 3 and 2 neq 4 and 2 lte 2 and 3 gte 3', scope), true);
  assert.deepEqual(evaluate('data:objs first (o => o.ok)', scope), { id: 2, ok: true });
  assert.deepEqual(evaluate('data:items limit 2', scope), [10, 20]);
  assert.deepEqual(evaluate('data:items take 3', scope), [10, 20, 30]);
  assert.deepEqual(evaluate('data:items skip 2', scope), [30, 40]);
  assert.deepEqual(evaluate('data:items offset 1 limit 2', scope), [20, 30]);
  assert.deepEqual(evaluate('[1, 2] + [3, 4]', scope), [1, 2, 3, 4]);
  assert.equal(evaluate('data:missing + "suffix"', scope), 'suffix');
  assert.equal(evaluate('appendParams(data:url, { a: 2 })', scope), 'https://x.test/p?a=1&a=2');
  assert.equal(evaluate('data:url appendParams { b: "x" }', scope), 'https://x.test/p?a=1&b=x');
  assert.equal(evaluate('data:date format "YYYY-MM-dd"', scope), '2026-12-05');
  assert.equal(evaluate('sourceSet("https://img.test/a.jpg", [320, 640])', scope), 'https://img.test/a.jpg 320w, https://img.test/a.jpg 640w');
  assert.equal(evaluate('"a b&c".urlEscaped', scope), 'a%20b%26c');
  assert.equal(evaluate('("https://youtu.be/dQw4w9WgXcQ").youtubeMaxResDefaultUrl', scope), 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg');
  assert.equal(evaluate('("https://youtu.be/dQw4w9WgXcQ").isYouTube', scope), true);
  assert.equal(evaluate('("https://blogger.googleusercontent.com/img/x.jpg").isResizable', scope), true);
  assert.equal(evaluate('data:items[""]', scope), undefined);
  assert.equal(evaluate('data:items[false]', scope), undefined);
  assert.equal(evaluate('({ a: 1, b: 2 }).size', scope), 2);
});

test('b:loop supports reverse and plain object map iteration', () => {
  assert.equal(renderTemplate('<b:loop values="1 to 3" var="n" reverse="true"><data:n/></b:loop>', {}), '321');
  assert.equal(renderTemplate('<b:loop values="data:map" var="v"><data:v/>,</b:loop>', { map: { a: 'x', b: 'y' } }), 'x,y,');
});

test('b:include without explicit var exposes plain object fields directly as data:<key>', () => {
  const xml = `<b:includable id="badge"><span expr:class="data:badgeClass"><data:label/></span></b:includable>`
    + `<b:include data='{ badgeClass: "pill", label: "New" }' name="badge"/>`;
  assert.equal(renderTemplate(xml, {}), '<span class="pill">New</span>');
});

test('b:eval inside script serializes object literal maps cleanly as JSON', () => {
  const html = renderTemplate(`<script>const cfg = <b:eval expr='{ a: 1, b: "ok", c: "&lt;x&gt;" }'/>;</script>`, {});
  assert.equal(html, '<script>const cfg = {"a":1,"b":"ok","c":"\\u003cx\\u003e"};</script>');
});

test('b:attr overrides an existing expr:* attribute on the parent element', () => {
  const html = renderTemplate(`<a expr:href="data:old"><b:attr name="href" value="data:next"/>Go</a>`, { old: '/old', next: '/new' });
  assert.equal(html, '<a href="/new">Go</a>');
});

test('b:skin supports b:variable and closing Variable tags, and template-skin vars are exposed in data:skin.vars', () => {
  const xml = `<html><head><b:skin><![CDATA[<b:group description="Colors"><b:variable name="brand.color" value="#0a5"/><Variable name="other" value="#123"></Variable></b:group>a{color:$(brand.color);background:$(other)}]]></b:skin><b:template-skin><![CDATA[<Variable name="col.w" default="280px"/>]]></b:template-skin></head><body><data:skin.vars.brand_color/>|<data:skin.vars.col_w/></body></html>`;
  const html = renderTemplate(xml, {});
  assert.match(html, /a\{color:#0a5;background:#123\}/);
  assert.doesNotMatch(html, /<\/Variable>|<b:variable|<b:group/);
  assert.match(html, /<body>#0a5\|280px<\/body>/);
});

test('leading UTF-8 BOM is stripped cleanly from rendered output', () => {
  const html = renderTemplate('\uFEFF<!DOCTYPE html><html><body>OK</body></html>', {});
  assert.equal(html, '<!DOCTYPE html><html><body>OK</body></html>');
});

test('expanded built-in icons, optional platform includes, and Header uses active blog title', () => {
  const xml = `<html b:layoutsVersion="3"><head><b:include name="openGraphMetaData"/></head><body>`
    + `<b:section id="hdr"><b:widget id="Header1" type="Header" title="Custom Title"/></b:section>`
    + `<b:include name="shareIcon"/><b:include name="closeIcon"/><b:include name="sharingButtons"/>`
    + `<b:include data='{ image: "https://img.test/hero.jpg", imageSizes: [320, 640], alt: "Hero" }' name="responsiveImage"/>`
    + `</body></html>`;
  const scope = createPageScope({ blog: { title: 'Blog Title', description: 'Desc' }, posts: [] }, '/');
  const html = renderTemplate(xml, scope);
  assert.match(html, /Blog Title/);
  assert.doesNotMatch(html, /Custom Title/);
  assert.match(html, /<svg[^>]*fill="currentColor"/);
  assert.match(html, /srcset="https:\/\/img\.test\/hero\.jpg 320w, https:\/\/img\.test\/hero\.jpg 640w"/);
});

test('platform default markups render LinkList, TextList, Image, Profile, BlogSearch, and Attribution widgets', () => {
  const xml = `<html b:layoutsVersion="3"><body><b:section id="side">`
    + `<b:widget id="LinkList1" type="LinkList"><b:widget-settings><b:widget-setting name="text-0">Docs</b:widget-setting><b:widget-setting name="link-0">/docs</b:widget-setting></b:widget-settings></b:widget>`
    + `<b:widget id="TextList1" type="TextList"><b:widget-settings><b:widget-setting name="item-0">Item A</b:widget-setting></b:widget-settings></b:widget>`
    + `<b:widget id="Image1" type="Image"><b:widget-settings><b:widget-setting name="displayUrl">/pic.png</b:widget-setting></b:widget-settings></b:widget>`
    + `<b:widget id="Profile1" type="Profile"/>`
    + `<b:widget id="BlogSearch1" type="BlogSearch"/>`
    + `<b:widget id="Attribution1" type="Attribution"/>`
    + `</b:section></body></html>`;
  const html = renderTemplate(xml, createPageScope({ blog: { title: 'Demo', authorName: 'Sara' }, posts: [] }, '/'));
  assert.match(html, /<a href="\/docs">Docs<\/a>/);
  assert.match(html, /<li>Item A<\/li>/);
  assert.match(html, /<img[^>]*src="\/pic\.png"/);
  assert.match(html, /class="profile-name-link"[^>]*>Sara<\/a>/);
  assert.match(html, /role="search"/);
  assert.match(html, /Powered by Blogger/);
});

test('mock-data exposes standard Blogger v2/v3 blog, view, and post aliases', () => {
  const scope = createPageScope({
    blog: { title: 'Demo', description: 'Blog desc' },
    posts: [
      { id: '1', url: '/posts/one', title: 'First', published: '2026-12-02', featuredImage: 'https://img.test/1.jpg' },
      { id: '2', url: '/posts/two', title: 'Second', published: '2026-12-02' }
    ]
  }, '/');
  assert.equal(scope.blog.isPrivate, false);
  assert.equal(scope.blog.metaDescription, 'Blog desc');
  assert.equal(String(scope.view.description), 'Blog desc');
  assert.equal(scope.view.description.escaped, 'Blog desc');
  assert.equal(scope.view.featuredImage, 'https://img.test/1.jpg');
  assert.equal(scope.posts[0].firstImageUrl, 'https://img.test/1.jpg');
  assert.equal(scope.posts[0].thumbnailUrl, 'https://img.test/1.jpg');
  assert.equal(scope.posts[0].isFirstPost, true);
  assert.equal(scope.posts[0].isDateStart, true);
  assert.equal(scope.posts[1].isFirstPost, false);
  assert.equal(scope.posts[1].isDateStart, false);
  assert.equal(scope.blog.locale.language, 'en');
});
