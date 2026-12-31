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

test('layout retains safe Blogger b:tag wrappers and skin-variable class hooks without executing template markup',()=>{
  const xml='<html><head><b:skin><![CDATA[<Variable name="sidebar.width" type="length" default="220px" value="300px"/>body#layout .columns { display:flex }]]></b:skin><b:template-skin><![CDATA[body#layout .columns {display:flex}]]></b:template-skin></head><body><b:tag name="div" class="columns"><b:tag name="main" expr:class="&quot;main-&quot;+data:skin.vars.sidebar_width"><b:section id="main" showaddelement="no" maxwidgets="1"><b:widget id="Blog1" type="Blog" title="Posts"/></b:section></b:tag><aside><b:section id="side"><b:widget id="HTML1" type="HTML&quot; onclick=&quot;evil()" title="&lt;script&gt;evil()&lt;/script&gt;"/></b:section></aside></b:tag><script>window.templateExecuted=true</script></body></html>';
  const options={language:'en',bridge:{nonce:'123456789012345678901234567890ab',scriptNonce:'12345678-1234-1234-1234-123456789abc',origin:'http://127.0.0.1:4173'}};
  const html=renderLayoutCanvas(xml,options);
  assert.match(html,/<div data-bls-wrapper class="columns"><main data-bls-wrapper class="main-300px">/);
  assert.match(html,/data-bls-action="add" data-bls-id="main"[^>]*disabled/);
  assert.match(html,/data-bls-action="edit" data-bls-id="Blog1"/);
  assert.match(html,/data-bls-action="visibility" data-bls-id="HTML1"/);
  assert.equal((html.match(/<script\b/g)||[]).length,1);
  assert.doesNotMatch(html,/window\.templateExecuted/);
  assert.doesNotMatch(html,/ onclick="evil/);
  assert.match(html,/&lt;script&gt;evil\(\)&lt;\/script&gt;/);
  assert.equal(analyzeLayout(xml).sections[0].showAddElement,false);
  const direct=renderLayoutCanvas(xml);
  assert.doesNotMatch(direct,/<script\b|data-bls-action="edit"/);
});

test('visual additions respect closed and full Blogger sections inside the server write transaction', async()=>{
  const {addWidget}=await import('../packages/dev-server/src/layout.js');
  const xml='<html><body><b:section id="closed" showaddelement="no"/><b:section id="full" maxwidgets="1"><b:widget id="Text1" type="Text"/></b:section><b:section id="open" maxwidgets="2"/></body></html>';
  assert.throws(()=>addWidget(xml,{sectionId:'closed',respectConstraints:true}),/cannot accept/);
  assert.throws(()=>addWidget(xml,{sectionId:'full',respectConstraints:true}),/cannot accept/);
  assert.match(addWidget(xml,{sectionId:'open',respectConstraints:true}).xml,/id='HTML1'/);
  // Existing dedicated developer-widget tooling can still deliberately override section constraints.
  assert.match(addWidget(xml,{sectionId:'closed'}).xml,/id='HTML1'/);
});

test('fullscreen overview enlarges generated cards without changing authored section geometry',()=>{
  const html=renderLayoutCanvas(THEME_WITH_TEMPLATE_SKIN,{bridge:{nonce:'123456789012345678901234567890ab',scriptNonce:'12345678-1234-1234-1234-123456789abc',origin:'http://127.0.0.1:4173'}});
  const overview=html.match(/<style data-studio-layout-overview="1">([\s\S]*?)<\/style>/)?.[1];
  assert.ok(overview);
  assert.match(overview,/data-bls-large-cards[^\n]+\.bls-widget\{min-height:80px/);
  assert.match(overview,/\.bls-wt strong\{font-size:18px/);
  assert.doesNotMatch(overview,/(?:^|[;{}}])\s*(?:float|grid-template-columns|position|transform)\s*:/,'overview does not redefine authored topology');
  assert.match(html,/toggleAttribute\('data-bls-large-cards',msg.largeCards===true\)/);
});

test('layout-only direction honors explicit authored root geometry without changing Studio UI direction',()=>{
  const xml='<html><head><b:template-skin><![CDATA[body#layout{text-align:left!important} body#layout .columns{display:flex}]]></b:template-skin></head><body><b:section id="s"><b:widget id="Text1" type="Text" title="Sample"/></b:section></body></html>';
  const html=renderLayoutCanvas(xml,{direction:'rtl',uiDirection:'rtl',language:'ar'});
  assert.match(html,/<html lang="ar" dir="ltr"/);
  assert.match(html,/class="bls-sec-inner" dir="rtl"/);
  assert.match(html,/<h4 class="bls-sec-head">/);
  assert.match(html,/class="bls-wm layout-widget-description"/);
  const explicit=renderLayoutCanvas(xml.replace('text-align:left!important','direction:rtl;text-align:left'),{direction:'ltr'});
  assert.match(explicit,/<html lang="en" dir="rtl"/);
});

test('side-by-side card gutters preserve authored column geometry and leave stacked cards alone',()=>{
  const xml='<html><head><b:template-skin><![CDATA[body#layout .two .widget{float:left;width:50%}]]></b:template-skin></head><body><b:section id="s" class="two"><b:widget id="Text1" type="Text"/><b:widget id="Text2" type="Text"/></b:section></body></html>';
  const html=renderLayoutCanvas(xml,{bridge:{nonce:'123456789012345678901234567890ab',scriptNonce:'12345678-1234-1234-1234-123456789abc',origin:'http://127.0.0.1:4173'}});
  assert.match(html,/list.toggleAttribute\('data-bls-side-by-side',adjacent\)/);
  assert.match(html,/body#layout \.two \.widget\{float:left;width:50%\}/);
  assert.match(html,/\[data-bls-side-by-side\]>\.widget\.bls-widget\{border-inline-width:8px!important;border-radius:14px \/ 8px!important\}/);
});

test('visual move grips are exposed only through the validated canvas bridge, with locked tools hidden by default',()=>{
  const xml='<html><body><b:section id="a"><b:widget id="HTML1" type="HTML" locked="false"/><b:widget id="HTML2" type="HTML" locked="true"/></b:section></body></html>';
  const options={bridge:{nonce:'123456789012345678901234567890ab',scriptNonce:'12345678-1234-1234-1234-123456789abc',origin:'http://127.0.0.1:4173'}};
  const html=renderLayoutCanvas(xml,options);
  assert.match(html,/data-bls-action="move" data-bls-id="HTML1"[^>]*>/);
  assert.match(html,/data-bls-action="move" data-bls-id="HTML2"[^>]* hidden/);
  assert.match(html,/w\.movable!==undefined&&typeof w\.movable!=='boolean'/);
  assert.doesNotMatch(renderLayoutCanvas(xml),/data-bls-action="move"/);
});

test('visual move lives with eye and pencil, while mixed labels keep physical UI alignment',()=>{
  const xml='<html><body><b:section id="s"><b:widget id="HTML1" type="HTML" title="English (العربية) 2026"/></b:section></body></html>';
  const options={bridge:{nonce:'123456789012345678901234567890ab',scriptNonce:'12345678-1234-1234-1234-123456789abc',origin:'http://127.0.0.1:4173'}};
  const html=renderLayoutCanvas(xml,options);
  const labelRow=html.match(/<div class="bls-wt">([\s\S]*?)<\/div>/)?.[1];
  assert.match(labelRow,/<strong dir="auto"/);
  assert.doesNotMatch(labelRow,/data-bls-action="move"/);
  assert.match(html,/<div class="bls-widget-tools">[\s\S]*?data-bls-action="visibility"[\s\S]*?data-bls-action="edit"[\s\S]*?data-bls-action="move"/);
  assert.match(html,/\.bls-sec-inner\[dir=rtl\] \.bls-wt strong\{text-align:right!important\}/);
  assert.match(html,/\.bls-sec-inner\[dir=ltr\] \.bls-wt strong\{text-align:left!important\}/);
});

test('a clean new touch activate move without waiting for a previous gesture suppression timeout',()=>{
  const html=renderLayoutCanvas(THEME_WITH_TEMPLATE_SKIN,{bridge:{nonce:'123456789012345678901234567890ab',scriptNonce:'12345678-1234-1234-1234-123456789abc',origin:'http://127.0.0.1:4173'}});
  assert.match(html,/actionAt\(event.target,true\)/);
  assert.match(html,/touch\.button=button;touch\.startX=event.touches\[0\]\.screenX/);
  assert.match(html,/event.type==='touchend'&&event.touches.length===0/);
  assert.match(html,/!current.moved&&!current.normal&&usable\(current.button\)/);
  assert.match(html,/send\(current.button.dataset.blsAction,current.button.dataset.blsId\)/);
  assert.match(html,/lastDirectTap=\{button:current.button,at:performance.now\(\)\}/);
  assert.match(html,/duplicate\|\|\(event.detail!==0&&now<suppressClickUntil\)/);
});

test('visual grip supports a real pointer drag with a validated proposed drop and no template script',()=>{
  const html=renderLayoutCanvas(THEME_WITH_TEMPLATE_SKIN,{bridge:{nonce:'123456789012345678901234567890ab',scriptNonce:'12345678-1234-1234-1234-123456789abc',origin:'http://127.0.0.1:4173'}});
  assert.match(html,/button\.setPointerCapture\(event.pointerId\)/);
  assert.match(html,/document\.elementFromPoint\(x,y\)/);
  assert.match(html,/send\('drop',d.button.dataset.blsId,destination\)/);
  assert.match(html,/section!==d.source/);
  assert.match(html,/bls-move\{touch-action:none;user-select:none/);
  assert.match(html,/pointercancel','lostpointercapture'/);
});
