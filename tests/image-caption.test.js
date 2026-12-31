import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';

const image = (caption, markup = '<data:caption/>', type = 'Image', options) =>
  renderTemplate(`<b:widget id="Image1" type="${type}"><b:includable id="main">${markup}</b:includable></b:widget>`, { widgets: { Image1: {caption} } }, options);

test('Image widget captions render formatted text and passive SVG with IDs intact', () => {
  const source = 'https://example.org/rtl.svg';
  const caption = `<span id="figure" class="brand"><svg id="logo" viewbox="0 0 150 150"><image id="rtl" xlink:href="${source}"/></svg></span> نص<br/><p class="views" data-id="Stats"/><a href="https://example.org/?a=1&b=2" target="_blank">More</a>`;
  assert.equal(image(caption), `<span id="figure" class="brand"><svg id="logo" viewBox="0 0 150 150"><image id="rtl" href="${source}"></image></svg></span> نص<br><p class="views" data-id="Stats"></p><a href="https://example.org/?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">More</a>`);
  const local = '/__studio/assets/0123456789abcdef0123.svg';
  assert.ok(image(caption, undefined, undefined, {localCaptionImages:{[source]:local}}).includes(`href="${local}"`));
  assert.ok(!image(caption, undefined, undefined, {localCaptionImages:{[source]:'/__studio/api/content'}}).includes('/__studio/api/content'));
});

test('caption markup does not enable scripts, events, styles, nested HTML in SVG, or unsafe URLs', () => {
  assert.equal(image(`<script>never()</script><span onclick="never()" style="display:none">Safe</span><a href="javascript:never()">Text</a><svg><foreignObject><div>Blocked</div></foreignObject></svg><svg onload="never()"><style>.x{fill:red}</style><image href="data:text/html,blocked"/></svg>`), '<span>Safe</span><a>Text</a><svg><image></image></svg>');
  assert.equal(image('<svg><script>never()</script></svg>Hi'), 'Hi');
});

test('plain text, malformed markup and captions outside the Image body stay escaped', () => {
  assert.equal(image('2 < 3 & 5'), '2 &lt; 3 &amp; 5');
  assert.equal(image('<span>Unclosed'), '&lt;span&gt;Unclosed');
  assert.equal(image('<b>Text</b>', undefined, 'Text'), '&lt;b&gt;Text&lt;/b&gt;');
  assert.equal(image('<b>Text</b>', '<title><data:caption/></title>'), '<title>&lt;b&gt;Text&lt;/b&gt;</title>');
});
