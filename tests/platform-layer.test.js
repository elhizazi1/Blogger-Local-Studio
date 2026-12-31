import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
import { createPageScope } from '../packages/mock-data/src/index.js';
import { evaluate } from '../packages/expression-engine/src/index.js';

const root = resolve(import.meta.dirname, '..');
const db = JSON.parse(readFileSync(join(root, 'fixtures/reference/studio-regression-blog.json'), 'utf8'));
const render = (xml, path = '/', options = {}) => renderTemplate(xml, createPageScope(db, path), options);

test('expression engine: Elvis, lt/gt/le/ge, fragment and resizeImage', () => {
  const scope = { a: { link: '', url: '/x', n: 3 }, max: 5, img: 'i.png' };
  assert.equal(evaluate('data:a.link ?: data:a.url', scope), '/x');
  assert.equal(evaluate('data:a.url ?: "no"', scope), '/x');
  assert.equal(evaluate('data:a.n + 1 lt data:max', scope), true);
  assert.equal(evaluate('data:a.n gt 3', scope), false);
  assert.equal(evaluate('data:a.n ge 3 and data:a.n le 3', scope), true);
  assert.equal(evaluate('data:a.url fragment "more"', scope), '/x#more');
  assert.equal(evaluate('resizeImage(data:img, 945, "945:600")', scope), 'i.png');
  assert.equal(evaluate('data:a.n > 2 ? "y" : "n"', scope), 'y');
});

test('skin variables resolve $(color)/$(size)/$(family) against their own attributes', () => {
  const xml = `<b:skin><![CDATA[
<Variable name="body.background.color" type="color" default="#eee" value="#eeeeee"/>
<Variable name="body.background" type="background" color="$(body.background.color)" default="$(color) none" value="$(color) none repeat"/>
<Variable name="base.size" type="font" default="15px Arial" value="15px Arial, sans-serif"/>
<Variable name="tabs.font" type="font" family="$(base.size.family)" size="$(base.size.size)" default="700 $(size) $(family)" value="700 $(size) $(family)"/>
body{background:$(body.background);font:$(tabs.font)}
]]></b:skin>`;
  const html = render(xml);
  assert.match(html, /background:#eeeeee none repeat/);
  assert.match(html, /font:700 15px Arial, sans-serif/);
  assert.doesNotMatch(html, /\$\(/);
});

const blogTheme = (extra = '', htmlAttrs = "b:layoutsVersion='3'") => `<!DOCTYPE html><html ${htmlAttrs}><body>
<b:section id='main'><b:widget id='Blog1' type='Blog' title='Posts'>
  <b:includable id='main'><b:include name='super.main'/></b:includable>${extra}
</b:widget></b:section></body></html>`;

test('platform Blog.main renders the post loop, post-outer hooks and pager through super.main', () => {
  const html = render(blogTheme());
  assert.match(html, /<div class="blog-posts hfeed container">/);
  assert.equal((html.match(/class="post-outer-container"/g) || []).length, 2);
  assert.match(html, /<h3 class="post-title entry-title">\s*<a href="\/posts\/hello">Hello Blogger<\/a>\s*<\/h3>/);
  assert.match(html, /id="blog-pager"/);
});

test('theme includables override the platform layer and platform ones fill the gaps', () => {
  const html = render(blogTheme(`<b:includable id='postTitle' var='post'><h1 class='mine'><data:post.title/></h1></b:includable>`));
  assert.match(html, /<h1 class="mine">Hello Blogger<\/h1>/);
  assert.match(html, /class="post-body entry-content"/);
});

test('single post page uses postBody, labels and comments from the platform layer', () => {
  const html = render(blogTheme(), '/posts/hello');
  assert.match(html, /<strong>full body<\/strong>/);
  assert.match(html, /rel="tag">Development<\/a>/);
  assert.match(html, /<section class="comments"[^>]*data-num-comments="1"/);
});

test('widget titles are h3 for layoutsVersion 3 and h2 otherwise', () => {
  const widget = `<b:widget id='H1' type='HTML' title='Hello'><b:widget-settings><b:widget-setting name='content'>&lt;p&gt;raw&lt;/p&gt;</b:widget-setting></b:widget-settings></b:widget>`;
  const v3 = render(`<html b:layoutsVersion='3'><body>${widget}</body></html>`);
  const v1 = render(`<html><body>${widget}</body></html>`);
  assert.match(v3, /<h3 class="title">Hello<\/h3>/);
  assert.match(v1, /<h2 class="title">Hello<\/h2>/);
  assert.match(v3, /<div class="widget-content"><p>raw<\/p><\/div>/);
});

test('super.* skips a widget-local copy that is verbatim identical to the type default', () => {
  const body = `<b:includable id='main' var='this'><details class='box'><b:with value='true' var='renderAsDetails'><b:include name='super.main'/></b:with></details></b:includable>`;
  const xml = `<html b:layoutsVersion='3'><body><b:defaultmarkups><b:defaultmarkup type='Label'>${body}</b:defaultmarkup></b:defaultmarkups>
<b:widget id='Label1' type='Label' title='Labels'>${body}<b:includable id='content'><div class='widget-content'>x</div></b:includable></b:widget></body></html>`;
  const html = render(xml);
  assert.equal((html.match(/<details/g) || []).length, 1);
  assert.match(html, /<summary>/);
});

test('super.* still reaches a genuinely different type default', () => {
  const xml = `<html><body><b:defaultmarkups><b:defaultmarkup type='X'><b:includable id='main'>[default <b:include name='super.main'/>]</b:includable></b:defaultmarkup></b:defaultmarkups>
<b:widget id='X1' type='X'><b:includable id='main'>[local <b:include name='super.main'/>]</b:includable></b:widget></body></html>`;
  const html = render(xml);
  assert.match(html, /\[local \[default /);
});

test('data:messages.* exist with .escaped and comment messages keep their placeholders', () => {
  const html = render(`<html><body><input expr:placeholder='data:messages.search.escaped'/><b:message name='messages.authorSaid'><b:param name='authorName' value='Ann'/></b:message>|<b:message name='messages.numberOfComments'><b:param name='numComments' value='3'/></b:message></body></html>`);
  assert.match(html, /placeholder="Search"/);
  assert.match(html, /Ann said\.\.\.\|3 comments/);
});

test('extendableItems renders super.list relative to the calling layer', () => {
  const xml = `<html b:layoutsVersion='3'><body><b:widget id='Label1' type='Label' title='L'>
<b:includable id='list'><b:include data='{ items: data:this.labels, itemsMarkup: "super.list" }' name='extendableItems'/></b:includable></b:widget></body></html>`;
  const html = render(xml);
  assert.match(html, /<div class="extendable-items">\s*<ul>/);
  assert.match(html, /class="label-name" href="[^"]*\/search\/label\/Development">Development<\/a>/);
});

const contempo = process.env.BLS_EXTERNAL_FIXTURES ? join(process.env.BLS_EXTERNAL_FIXTURES,'theme.xml') : join(root,'fixtures/reference/optional-contempo.xml');
test('official Contempo theme renders without diagnostics and with Blogger layout hooks', { skip: !existsSync(contempo) }, () => {
  const xml = readFileSync(contempo, 'utf8');
  for (const path of ['/', '/posts/hello', '/search/label/Development', '/2026/11', '/missing']) {
    const diagnostics = [];
    const html = render(xml, path, { lenient: true, diagnostics });
    assert.deepEqual(diagnostics, [], path);
    assert.doesNotMatch(html, /\$\(/, `${path}: unresolved skin variable`);
    assert.match(html, /class="widget Header"/, path);
    assert.match(html, /collapsible-title/, path);
  }
  const home = render(xml, '/', { lenient: true, diagnostics: [] });
  assert.match(home, /class="post-outer-container"/);
  assert.match(home, /class="jump-link flat-button ripple"/);
  assert.doesNotMatch(home, /<details[^>]*>\s*<details/);
});

test('built-in icons are filled glyphs that themes can colour through CSS fill', () => {
  for (const id of ['menuIcon', 'searchIcon', 'backArrowIcon', 'commentIcon', 'defaultAvatarIcon', 'flatBloggerIcon']) {
    const html = renderTemplate(`<b:include name="${id}"/>`, {});
    assert.match(html, /<svg[^>]* fill="currentColor"/, id);
    assert.doesNotMatch(html, /stroke=|fill="none"/, id);
  }
});

test('byline overrides use explicit item order and footer row grouping', () => {
  const xml = `<b:section id='main'><b:widget id='Blog1' type='Blog'>
    <b:includable id='main'>
      <b:loop values='data:posts' var='post'>
        <b:include data='{items: ["timestamp", "author"]}' name='headerBylineOverride'/>
        <b:include data='{items: [["labels"], ["share", "comments"]]}' name='footerBylinesOverride'/>
      </b:loop>
    </b:includable>
  </b:widget></b:section>`;
  const html = render(xml);
  assert.match(html, /post-header-line-1[^]*?post-timestamp[^]*?post-author/);
  assert.match(html, /post-footer-line-1[^]*?post-labels[^]*?post-footer-line-2[^]*?post-comment-link/);
  assert.doesNotMatch(html, /https?:\/\/[^"']*(?:blogger\.com|onesignal\.com)/);
});
