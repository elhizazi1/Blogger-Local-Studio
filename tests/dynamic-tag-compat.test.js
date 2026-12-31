import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';

test('b:tag script renders through ordinary script policy', () => {
  const html = renderTemplate('<html><b:tag name="script" type="text/javascript"><![CDATA[window.themeReady = true;]]></b:tag></html>', {});
  assert.match(html, /<script type="text\/javascript">window.themeReady = true;<\/script>/);
});
test('b:tag script cannot bypass tracker filtering', () => {
  const html = renderTemplate('<html><b:tag name="script"><![CDATA[gtag("config", "G-TEST")]]></b:tag></html>', {});
  assert.doesNotMatch(html, /<script/);
});
test('b:tag script cannot bypass remote script filtering', () => {
  const html = renderTemplate('<html><b:tag name="script" src="https://example.com/tracker.js"/></html>', {});
  assert.doesNotMatch(html, /<script/);
});
test('b:tag still rejects unsafe active elements', () => {
  assert.throws(() => renderTemplate('<html><b:tag name="iframe" src="https://example.com"/></html>', {}), /Invalid b:tag name/);
});

test('HTML controls omit false boolean attributes but preserve false ARIA state', () => {
  const xml = '<html><details expr:open="data:off"><summary>More</summary></details><button disabled="disabled" expr:disabled="data:off" expr:aria-expanded="data:off"/><input type="checkbox" expr:checked="data:on"/><select><option expr:selected="data:off">No</option></select></html>';
  const html = renderTemplate(xml, {off:false,on:true});
  assert.match(html, /<details><summary>More<\/summary><\/details>/);
  assert.match(html, /<button aria-expanded="false"><\/button>/);
  assert.match(html, /<input type="checkbox" checked="">/);
  assert.match(html, /<option>No<\/option>/);
});
