import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';

test('default markup main does not conflict with widget main', () => {
  const xml = `<html><b:defaultmarkups><b:defaultmarkup type="Blog"><b:includable id="main">DEFAULT</b:includable></b:defaultmarkup></b:defaultmarkups><body><b:section id="content"><b:widget id="Blog1"><b:includable id="main">WIDGET</b:includable></b:widget></b:section></body></html>`;
  assert.equal(renderTemplate(xml, {}), '<html><body><div id="content" class="section">WIDGET</div></body></html>');
});
test('default markup definitions from multiple widget types do not collide', () => {
  const xml = `<b:defaultmarkups><b:defaultmarkup type="Blog"><b:includable id="main">A</b:includable></b:defaultmarkup><b:defaultmarkup type="Header"><b:includable id="main">B</b:includable></b:defaultmarkup></b:defaultmarkups><b:widget id="Header1"><b:includable id="main">OK</b:includable></b:widget>`;
  assert.equal(renderTemplate(xml, {}), 'OK');
});
test('true duplicate global includables still fail', () => {
  assert.throws(() => renderTemplate('<b:includable id="main"/><b:includable id="main"/>', {}), /Duplicate b:includable/);
});
test('widget settings and Blogger comments are not emitted', () => {
  assert.equal(renderTemplate('<div><b:comment>hidden</b:comment><b:widget-settings><b:widget-setting name="x">secret</b:widget-setting></b:widget-settings>shown</div>', {}), '<div>shown</div>');
});
