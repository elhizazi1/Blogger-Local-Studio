import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const html = await readFile(new URL('../apps/dashboard/index.html', import.meta.url), 'utf8');
test('dashboard exposes four separate tabs', () => {
  for (const name of ['preview','layout','posts','settings','inspector']) {
    assert.match(html, new RegExp('data-tab="' + name + '"'));
    assert.match(html, new RegExp('data-section="' + name + '"'));
  }
});
test('dashboard uses adaptive theme tokens', () => {
  assert.match(html, /prefers-color-scheme:dark/);
  assert.match(html, /background:var\(--field\)/);
});
test('dashboard protects unsaved post and page edits on Back, navigation, content replacement and browser unload', () => {
  assert.match(html,/function allowDiscard\(kind='post'\)\{return !\(kind==='page'\?pageDirty:postDirty\)\|\|confirm/);
  assert.match(html,/if\(!force&&\(localEditorBusy\|\|!allowDiscard\(kind\)\)\)return/);
  assert.match(html,/beforeunload[\s\S]{0,120}postDirty\|\|pageDirty/);
  assert.match(html,/canReplaceContent:\(\)=>!localEditorBusy&&\(\!\(postDirty\|\|pageDirty\|\|settingsDirty\)/);
  assert.match(html,/if\(postEditorOpen&&!preserve\)fillPost\(\)/);
  assert.match(html,/if\(pageEditorOpen&&!pageDirty\)fillPage\(\)/);
});
test('dashboard understands deep links from the preview Studio bar', () => {
  assert.match(html, /function parseHash\(\)/);
  for (const name of ['preview','layout','posts','settings','inspector','templates']) assert.match(html, new RegExp(name));
  assert.match(html, /deepLink/);
});
test('layout editor renders template data as text and never as markup', () => {
  assert.match(html, /function h\(tag,attrs/);
  assert.match(html, /textContent/);
  const layoutScript = html.slice(html.indexOf('Layout editor:'), html.indexOf('Colour the status messages'));
  assert.ok(layoutScript.length > 1000);
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(layoutScript), 'no HTML string injection in the layout editor');
  for (const id of ['layout-board','layout-save','layout-discard','layout-restore','layout-unlock','layout-state']) assert.match(html, new RegExp('id="' + id + '"'));
});
test('theme customization uses the staged Studio color dialog instead of a native color picker', () => {
  assert.match(html, /<dialog id="studio-color-dialog" aria-labelledby="color-dialog-title"/);
  for (const id of ['color-wheel','color-current-swatch','color-new-swatch','color-precise-value','color-hue','color-saturation','color-value','color-alpha','color-cancel','color-apply']) {
    assert.match(html,new RegExp('id="'+id+'"'));
  }
  assert.doesNotMatch(html, /<input[^>]*type=["']color["']/);
  assert.doesNotMatch(html, /input\.type\s*=\s*['"]color['"]/);
  assert.match(html, /colorDialog\.showModal\(\)/);
  assert.match(html, /colorTarget\.input\.value=value/);
  assert.match(html, /api\('theme','PUT',\{revision:customizeRevision,changes,\.\.\.customizeCssChange\(\)\}\)/);
});

test('appearance section fallback preserves legacy authored groups and organizes flat skins',()=>{
 const code=html.slice(html.indexOf('const fallbackGroupLabels='),html.indexOf('function setCustomizeGroupLabel'));
 const normalize=new Function(code+';return normalizeCustomizeGroups;')();
 assert.deepEqual(normalize([{name:'one',group:'Header',type:'color'},{name:'two',group:'Footer',type:'font'},{name:'free',group:'General',type:'color'}]).map(v=>v.groupKey),['legacy:Header','legacy:Footer','general']);
 assert.deepEqual(normalize([{group:'General',groupKey:'general',type:'color'},{type:'font'},{type:'length'},{type:'background'},{type:'string'}]).map(v=>v.groupKey),['type:color','type:font','type:size','type:background','general']);
 assert.deepEqual(normalize([{group:'Same',groupKey:'0:1'},{group:'Same',groupKey:'0:2'}]).map(v=>v.groupKey),['0:1','0:2']);
});
test('phone appearance editor does not mount a live draft and section controls align',()=>{
 assert.doesNotMatch(html,/id="customize-preview-mode"/);
 assert.match(html,/customizeDesktopMedia=matchMedia\('\(min-width:900px\) and \(hover:hover\) and \(pointer:fine\)'\)/);
 assert.match(html,/if\(!customizeDesktopMedia.matches\)\{if\(customizeFrame.hasAttribute\('src'\)\)customizeFrame.removeAttribute\('src'\);return;\}/);
 assert.match(html,/customize-group-tools>\.studio-select\{margin:0/);
});

test('visual drop destination is checked in the trusted dashboard and staged without saving',()=>{
 const block=html.slice(html.indexOf("if(msg.action==='drop'){"),html.indexOf("if(msg.action!=='edit'&&msg.action!=='visibility'&&msg.action!=='move')return;"));
 assert.match(block,/Number\.isInteger\(msg.index\)/);
 assert.match(block,/msg.index>to.widgets.length/);
 assert.match(block,/!canMoveWidget\(from.widget\).*?!canAccept\(to,from.section\)/);
 assert.match(block,/msg.index===from.index\|\|msg.index===from.index\+1/);
 assert.match(block,/moveWidget\(msg.id,to.id,msg.index\)/);
 assert.doesNotMatch(block,/api\(/);
});

test('preview and toast geometry updates are queued outside ResizeObserver delivery',()=>{
 assert.match(html,/new ResizeObserver\(queueToastPosition\)/);
 assert.match(html,/new ResizeObserver\(queuePreviewFit\)/);
 assert.match(html,/previewFitFrame=requestAnimationFrame\(\(\)=>\{previewFitFrame=0;if\(stage.clientWidth\)fitFrame\(\);\}\)/);
 assert.doesNotMatch(html,/new ResizeObserver\(fitFrame\)/);
});

test('large local content lists are bounded and page context is mounted only when used',()=>{
 assert.match(html,/if\(tab==='posts'\)queueMicrotask\(\(\)=>renderPosts\(\)\)/);
 assert.match(html,/if\(!document.querySelector\('\[data-section="posts"\]'\).classList.contains\('active'\)\)return/);
 assert.match(html,/if\(localOpen\(kind\)\|\|localContentKind!==kind/);
 assert.match(html,/LOCAL_CONTENT_LIMIT=20/);
 assert.match(html,/list.slice\(localLibraryIndex\[kind\]\*LOCAL_CONTENT_LIMIT,\(localLibraryIndex\[kind\]\+1\)\*LOCAL_CONTENT_LIMIT\)/);
 assert.doesNotMatch(html,/id="post-select"/);
 assert.match(html,/if\(tab==='inspector'\)queueMicrotask\(\(\)=>\{flushInspectorChoices\(\);paintContextJson\(\);\}\)/);
 assert.match(html,/!contextJsonPending\|\|!jsonPanel.open/);
 assert.match(html,/jsonPanel.addEventListener\('toggle',paintContextJson\)/);
 assert.match(html,/list.replaceChildren\(fragment\)/);
});

test('appearance restoration belongs to Customize, acquires both visual editor locks and binds full XML recovery',async()=>{
 const tools=await readFile(new URL('../apps/modules/studio-extras.js',import.meta.url),'utf8');
 const customize=html.slice(html.indexOf('data-section="customize"'),html.indexOf('id="studio-color-dialog"'));
 assert.match(customize,/id="customize-restore"/);
 assert.match(customize,/id="customize-restore-help"/);
 assert.match(html,/function setAppearanceRestoring\(busy\)/);
 assert.match(html,/initialXmlRecoveryLock:appearanceRestoreLocked/);
 assert.match(html,/api\('theme\/restore','POST',\{revision:customizeRevision,backupRevision:state.backupRevision/);
 assert.doesNotMatch(tools,/api\('theme\/restore'/);
 assert.match(tools,/lockXmlRecovery/);
 assert.match(html,/!layoutDirty&&!isCustomizeDirty\(\)&&!addDialog.open&&!colorDialog.open/);
 assert.match(html,/renderGallery\(\);setLayoutBusy\(busy\);lockCustomize\(busy\)/);
 assert.match(html,/api\('layout\/restore','POST',\{revision:layout.revision\}\)/);
});

test('local authoring controls and appearance color actions share aligned grid rows',()=>{
 assert.match(html,/\.local-library-head>\.studio-select,\.local-editor-settings \.studio-select\{margin:0;min-width:0\}/);
 assert.match(html,/\.local-library-head>\.btn,\.local-library-head select,\.local-editor-head>\.btn\{[^}]*height:42px;min-height:42px/);
 assert.match(html,/#post-label-suggestions:not\(:empty\)\{display:grid;grid-template-columns:repeat\(6,minmax\(0,1fr\)\);gap:6px;margin-block-start:6px\}/);
 assert.match(html,/pairTail=names\.length%3===1&&names\.length>1\?4:names\.length%3===2\?2:0/);
 assert.match(html,/#post-label-suggestions>\.local-label-pair\{grid-column:span 3\}/);
 assert.match(html,/\.theme-color-options\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(72px,max-content\);align-items:stretch/);
 assert.match(html,/\.theme-color-options>\.theme-color-trigger,\.theme-color-options>\.btn\{[^}]*height:42px;min-height:42px/);
 assert.match(html,/actions\.append\(trigger,transparent\);wrapper\.append\(actions\);/);
});
