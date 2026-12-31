import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';

test('Blogger built-in menu icon is local inert SVG', () => {
  const html = renderTemplate('<div><b:include name="menuIcon" data="{ button: true, iconClass: &quot;hamburger-menu ripple&quot; }"/></div>', {});
  assert.match(html, /<svg/);
  assert.match(html, /hamburger-menu ripple/);
  assert.doesNotMatch(html, /<script|<iframe|src="https?:/i);
});
test('template-local includable takes precedence over built-in icon', () => {
  const html = renderTemplate('<b:includable id="menuIcon">CUSTOM</b:includable><b:include name="menuIcon"/>', {});
  assert.equal(html, 'CUSTOM');
});
test('unknown include still fails with diagnostic', () => {
  assert.throws(() => renderTemplate('<b:include name="nonexistentIcon"/>', {}), /Missing b:includable/);
});

test('modern Notable paging can render the platform forward-arrow icon',()=>{
 const html=renderTemplate('<b:include name="forwardArrowIcon"/>',{});
 assert.match(html,/<svg[^>]*svg-icon-24/);
 assert.match(html,/<path d="M12 4/);
});
