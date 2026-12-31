import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
import { createPageScope } from '../packages/mock-data/src/index.js';

const root = resolve(import.meta.dirname, '..');
const db = JSON.parse(readFileSync(join(root, 'fixtures/reference/studio-regression-blog.json'), 'utf8'));
const render = (xml, path = '/') => renderTemplate(xml, createPageScope(db, path));

test('a widget can be tested for by its id (data:widgets.LinkList02)', () => {
  const xml = `<html b:layoutsVersion='3'><body><b:section id='a'><b:widget id='LinkList02' type='LinkList' title='B'><b:includable id='main'>x</b:includable></b:widget></b:section><b:if cond='data:widgets.LinkList02'>HAS</b:if><b:if cond='data:widgets.LinkList99'>NO</b:if></body></html>`;
  const html = render(xml);
  assert.match(html, /HAS/);
  assert.doesNotMatch(html, /NO/);
});

test('every section with an id is emitted as <div class="section" id>', () => {
  const html = render(`<html b:layoutsVersion='3'><body><b:section id='sec_Top' showaddelement='true'><b:widget id='H1' type='HTML'><b:includable id='main'>hi</b:includable></b:widget></b:section></body></html>`);
  assert.match(html, /<div id="sec_Top" class="section">/);
  assert.match(html, /class="widget HTML"/);
});

test('Label widget exposes lower-case display, showFreqNumbers, absolute urls and cloud size', () => {
  const xml = `<html b:layoutsVersion='3'><body><b:section id='s'><b:widget id='Label01' type='Label' title='L'><b:widget-settings><b:widget-setting name='display'>LIST</b:widget-setting><b:widget-setting name='showFreqNumbers'>true</b:widget-setting><b:widget-setting name='sorting'>ALPHA</b:widget-setting></b:widget-settings><b:includable id='main' var='this'><b:class expr:name='data:this.display == &quot;list&quot; ? &quot;ls&quot; : &quot;cl&quot;'/><b:loop values='data:labels' var='label'><i expr:data-count='data:this.showFreqNumbers ? data:label.count : &quot;-&quot;' expr:data-size='data:label.cssSize' expr:data-url='data:label.url'/></b:loop></b:includable></b:widget></b:section></body></html>`;
  const html = render(xml);
  assert.match(html, /class="[^"]*\bls\b/);
  assert.match(html, /data-count="1"/);
  assert.match(html, /data-size="[1-5]"/);
  assert.match(html, /data-url="https?:\/\/[^"]*\/search\/label\/Development"/);
});

test('FeaturedPost honours showFirstImage and PopularPosts showThumbnails', () => {
  const widget = (type, settings) => `<html b:layoutsVersion='3'><body><b:section id='s'><b:widget id='W1' type='${type}' title='T'><b:widget-settings>${settings}</b:widget-settings><b:includable id='main' var='this'>[<data:this.postDisplay.showFeaturedImage/>]</b:includable></b:widget></b:section></body></html>`;
  assert.match(render(widget('FeaturedPost', "<b:widget-setting name='showFirstImage'>true</b:widget-setting>")), /\[true\]/);
  assert.match(render(widget('FeaturedPost', "<b:widget-setting name='showFirstImage'>false</b:widget-setting>")), /\[false\]/);
  assert.match(render(widget('PopularPosts', "<b:widget-setting name='showThumbnails'>true</b:widget-setting>")), /\[true\]/);
});
