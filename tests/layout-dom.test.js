import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';

test('layout sections preserve Blogger CSS hook IDs classes and semantic tag', () => {
  const xml = '<b:section id="footer" class="footer" name="Footer" tag="footer"><b:widget id="Profile1" type="Profile"><b:includable id="main"><p>About</p></b:includable></b:widget></b:section>';
  const html = renderTemplate(xml, {});
  assert.match(html, /^<footer id="footer" class="section footer">/);
  assert.match(html, /<div id="Profile1" class="widget Profile"><p>About<\/p><\/div>/);
  assert.match(html, /<\/footer>$/);
});
test('layout wrappers never expose editor-only attributes', () => {
  const html = renderTemplate('<b:section id="a" name="A" showaddelement="false"><b:widget id="Blog1" type="Blog" locked="true" title="Secret"><b:includable id="main">OK</b:includable></b:widget></b:section>', {});
  assert.doesNotMatch(html, /showaddelement|locked|Secret/);
  assert.match(html, /class="widget Blog"/);
});
