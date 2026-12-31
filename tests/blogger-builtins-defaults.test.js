import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';

test('Blogger server-provided head include does not abort local preview', () => {
  assert.equal(renderTemplate('<html><head><b:include name="all-head-content"/></head></html>', {}), '<html><head></head></html>');
});
test('Common default markup is resolved for global includes', () => {
  const xml = '<html><b:defaultmarkups><b:defaultmarkup type="Common"><b:includable id="commonPart">OK</b:includable></b:defaultmarkup></b:defaultmarkups><body><b:include name="commonPart"/></body></html>';
  assert.equal(renderTemplate(xml, {}), '<html><body>OK</body></html>');
});
test('widget type default markup resolves without leaking between widget types', () => {
  const xml = '<b:defaultmarkups><b:defaultmarkup type="Blog"><b:includable id="part">BLOG</b:includable></b:defaultmarkup><b:defaultmarkup type="Header"><b:includable id="part">HEADER</b:includable></b:defaultmarkup></b:defaultmarkups><b:widget id="Blog1" type="Blog"><b:includable id="main"><b:include name="part"/></b:includable></b:widget><b:widget id="Header1" type="Header"><b:includable id="main"><b:include name="part"/></b:includable></b:widget>';
  assert.equal(renderTemplate(xml, {}), 'BLOGHEADER');
});
