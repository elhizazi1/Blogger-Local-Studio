import test from 'node:test';
import assert from 'node:assert/strict';
import { compileTemplateSkin } from '../packages/blogger-runtime/src/index.js';
import { analyzeLayout, renderLayoutCanvas } from '../packages/dev-server/src/layout.js';

const THEME_WITH_TEMPLATE_SKIN = `<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE html>
<html xmlns:b='http://www.google.com/2005/gml/b'>
<head>
  <b:skin><![CDATA[
    <Variable name="sidebar.width" description="Sidebar width" type="length" default="300px" value="320px"/>
    body { background: #fff; }
  ]]></b:skin>
  <b:template-skin><![CDATA[
    body#layout #main-wrap { width: 68%; float: $(startSide); }
    body#layout #sidebar-wrap { width: $(sidebar.width); float: $(endSide); }
  ]]></b:template-skin>
  <script>window.__shouldNotRun = true;</script>
</head>
<body class="index">
  <div id="outer-wrap" class="page">
    <main id="main-wrap">
      <b:section id="main" name="Main Posts" maxwidgets="1">
        <b:widget id="Blog1" type="Blog" title="Blog Posts" locked="true"/>
      </b:section>
    </main>
    <aside id="sidebar-wrap">
      <b:section id="sidebar" name="Sidebar" showaddelement="true">
        <b:widget id="HTML1" type="HTML" title="About" visible="false"/>
      </b:section>
    </aside>
  </div>
  <script>alert('xss')</script>
</body>
</html>`;

test('compileTemplateSkin compiles <b:template-skin> using <b:skin> variables and language direction', () => {
  const rtl = compileTemplateSkin(THEME_WITH_TEMPLATE_SKIN, 'rtl');
  assert.equal(rtl.hasTemplateSkin, true);
  assert.match(rtl.css, /body#layout #main-wrap\s*\{\s*width:\s*68%;\s*float:\s*right;/);
  assert.match(rtl.css, /body#layout #sidebar-wrap\s*\{\s*width:\s*320px;\s*float:\s*left;/);
  assert.doesNotMatch(rtl.css, /body\s*\{\s*background:\s*#fff;/);

  const ltr = compileTemplateSkin(THEME_WITH_TEMPLATE_SKIN, 'ltr');
  assert.match(ltr.css, /float:\s*left;/);
  assert.match(ltr.css, /float:\s*right;/);
});

test('analyzeLayout reports hasTemplateSkin and renderLayoutCanvas emits a safe body#layout wireframe', () => {
  const layout = analyzeLayout(THEME_WITH_TEMPLATE_SKIN);
  assert.equal(layout.hasTemplateSkin, true);

  const html = renderLayoutCanvas(THEME_WITH_TEMPLATE_SKIN, { direction: 'rtl', title: 'Test Blog' });
  assert.match(html, /<body id="layout" class="index">/);
  assert.match(html, /<style data-template-skin="1">/);
  assert.match(html, /id="main-wrap"/);
  assert.match(html, /id="sidebar-wrap"/);
  assert.match(html, /id="main"/);
  assert.match(html, /id="Blog1"/);
  assert.match(html, /id="HTML1"/);
  assert.match(html, /b:template-skin active/);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /__shouldNotRun/);
});

test('renderLayoutCanvas falls back cleanly when a template has no <b:template-skin>', () => {
  const simple = `<html><body><b:section id="header" name="Header"><b:widget id="Header1" type="Header" title="My Blog"/></b:section></body></html>`;
  const layout = analyzeLayout(simple);
  assert.equal(layout.hasTemplateSkin, false);
  const html = renderLayoutCanvas(simple, { direction: 'ltr', title: 'Plain' });
  assert.match(html, /No b:template-skin/);
  assert.doesNotMatch(html, /data-template-skin="1"/);
  assert.match(html, /id="Header1"/);
});

test('Studio canvas confines theme contrast correction to generated scaffolding after the original template skin', () => {
  const html = renderLayoutCanvas(THEME_WITH_TEMPLATE_SKIN, { direction: 'rtl', title: 'Test Blog' });
  const skin = html.match(/<style data-template-skin="1">([\s\S]*?)<\/style>/);
  const colors = html.match(/<style data-studio-canvas-colors="1">([\s\S]*?)<\/style>/);
  assert.ok(skin && colors);
  assert.ok(skin.index < colors.index);
  assert.equal(skin[1], compileTemplateSkin(THEME_WITH_TEMPLATE_SKIN, 'rtl').css);
  assert.match(colors[1], /prefers-color-scheme:dark/);
  assert.match(colors[1], /\.bls-sec-title/);
  assert.match(colors[1], /\.bls-widget\.is-hidden/);
  assert.doesNotMatch(colors[1], /(?:^|[;{])\s*(?:width|height|float|display|grid-template-columns|position|transform)\s*:/);
});
