import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';

test('Blogger skin and template skin render as stylesheets only in layout mode', () => {
  const xml = `<html><head><b:skin><![CDATA[body { color: red; }]]></b:skin><b:template-skin><![CDATA[.card { display:block; }]]></b:template-skin></head></html>`;
  const result = renderTemplate(xml, {view:{isLayoutMode:true}});
  assert.match(result, /<style>body \{ color: red; \}<\/style>/);
  assert.match(result, /<style>\.card \{ display:block; \}<\/style>/);
});
test('b:attr and b:class are applied to parent element', () => {
  const xml = `<html><body><div class="base"><b:attr name="title" value="data:blog.title"/><b:class name="'active'"/>Hello</div></body></html>`;
  const result = renderTemplate(xml, {blog:{title:'Local & Blog'}});
  assert.match(result, /class="base active"/);
  assert.match(result, /title="Local &amp; Blog"/);
  assert.doesNotMatch(result, /<b:attr|<b:class/);
});
test('b:attr rejects data-controlled event handler values', () => {
  assert.throws(() => renderTemplate(`<div><b:attr name="onclick" expr:value="data:handler"/></div>`, {handler:"bad()"}), /Invalid b:attr name/);
});

test('template skin is not leaked into ordinary visitor preview', () => {
  const xml = `<html><head><b:skin><![CDATA[body { color: red; }]]></b:skin><b:template-skin><![CDATA[body#layout .sidebar { float:right; }]]></b:template-skin></head></html>`;
  const html = renderTemplate(xml, {view:{isLayoutMode:false}});
  assert.match(html, /body \{ color: red; \}/);
  assert.doesNotMatch(html, /body#layout/);
});
