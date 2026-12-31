import test from 'node:test';
import assert from 'node:assert/strict';
import {renderTemplate} from '../packages/blogger-runtime/src/index.js';
import {createPageScope} from '../packages/mock-data/src/index.js';
import {renderLocalFeed} from '../packages/dev-server/src/feeds.js';

const db={blog:{title:'Here & There "local"'},posts:[{id:'1',url:'/posts/demo',title:'Article < One',body:'<p>Original & family</p>',published:'2026-11-01',labels:['News & Events']}]};
const scope=(path='/', options={})=>createPageScope(db,path,{origin:'http://127.0.0.1:4173',...options});
const hook='<b:include data="blog" name="all-head-content"/>';

test('head hook emits only local encodings, canonical and two actually supported feed types',()=>{
  const html=renderTemplate(`<html><head>${hook}<title>Post title</title></head></html>`,scope('/posts/demo'));
  assert.match(html,/<head><meta charset="utf-8">/);
  assert.match(html,/<link rel="canonical" href="http:\/\/127\.0\.0\.1:4173\/posts\/demo">/);
  assert.match(html,/application\/atom\+xml" title="Here &amp; There &quot;local&quot; - Atom" href="http:\/\/127\.0\.0\.1:4173\/feeds\/posts\/default"/);
  assert.match(html,/application\/rss\+xml".*default\?alt=rss"/);
  assert.doesNotMatch(html,/service\.post|www\.blogger\.com|<script/);
});

test('custom head tags win, while commented or JS-contained metadata does not count',()=>{
  const xml=`<head><meta charset="utf-8"/><link rel="canonical" href="/written"/><link rel="alternate" type="application/atom+xml" href="/custom-atom"/>
     <!-- <link rel="alternate" type="application/rss+xml" href="/other"/> --><script>const marker='<link rel="alternate" type="application/rss+xml">';</script>${hook}</head>`;
  const h=renderTemplate(xml,scope());
  assert.equal((h.match(/rel="canonical"/g)||[]).length,1);
  assert.equal((h.match(/type="application\/atom\+xml"/g)||[]).length,1);
  assert.equal((h.match(/charset=/g)||[]).length,1);
  assert.match(h,/href="http:\/\/127\.0\.0\.1:4173\/feeds\/posts\/default\?alt=rss"/);
});

test('feedLinks data output is inert, fragment and error views do not get discovery metadata',()=>{
  const h=renderTemplate('<head><data:blog.feedLinks/></head>',scope());
  assert.match(h,/application\/rss\+xml/);assert.doesNotMatch(h,/canonical|charset/);
  assert.equal(renderTemplate(`<head>${hook}</head>`,scope('/missing')),'<head></head>');
  assert.equal(renderTemplate(`<head>${hook}</head>`,scope('/',{view:'x-content-lazy'})),'<head></head>');
  assert.equal(renderTemplate(`<body>${hook}</body>`,scope()),'<body></body>');
});

test('advertised RSS serializes locally filtered posts and remains well formed',()=>{
  const feed=renderLocalFeed('/feeds/posts/default',new URLSearchParams('alt=rss&q=article'),db,'http://127.0.0.1:4173');
  assert.equal(feed.status,200);
  assert.equal(feed.type,'application/rss+xml; charset=utf-8');
  assert.match(feed.body,/<rss version="2\.0"/);
  assert.match(feed.body,/<title>Article &lt; One<\/title>/);
  assert.match(feed.body,/<description>&lt;p&gt;Original &amp; family&lt;\/p&gt;<\/description>/);
  assert.match(feed.body,/<pubDate>Sun, 01 Nov 2026 00:00:00 GMT<\/pubDate>/);
  assert.match(feed.body,/<category>News &amp; Events<\/category>/);
  assert.match(feed.body,/q=article&amp;start-index=1/);
});
