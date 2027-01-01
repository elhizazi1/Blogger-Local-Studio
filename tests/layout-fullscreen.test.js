import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html=readFileSync(new URL('../apps/dashboard/index.html',import.meta.url),'utf8');
const source=html.match(/let layoutFullscreenScrollY=0[^;]*;\nfunction setLayoutFullscreen\(expanded\)\{[\s\S]*?\n\}(?=\nlayoutFullscreenButton\.addEventListener)/)?.[0];
assert.ok(source,'fullscreen controller is available in the dashboard');
const mock=(active=true)=>{
  const classes=new Set(),nodes=new Map();
  function element(id){
    if(!nodes.has(id))nodes.set(id,{attrs:{},hidden:false,title:'',setAttribute(k,v){this.attrs[k]=v;},toggleAttribute(k,v){if(k==='hidden')this.hidden=v;}});
    return nodes.get(id);
  }
  const scrolls=[],sizes=[],toasts=[];
  const ctx={document:{documentElement:{classList:{contains:k=>classes.has(k),toggle:(k,v)=>v?classes.add(k):classes.delete(k)}}},
    window:{scrollY:245,scrollTo:(x,y)=>scrolls.push([x,y]),StudioToast:{refreshPosition:()=>toasts.push(1)}},
    layoutPanel:{classList:{contains:()=>active}},layoutViewMode:'canvas',layoutCanvasZoom:.85,canvasScroll:{scrollLeft:71},
    layoutFullscreenButton:element('layout-fullscreen'),byId:element,
    requestAnimationFrame:fn=>fn(),fitLayoutCanvas:()=>sizes.push(1)};
  runInNewContext(source+'\nthis.setExpanded=setLayoutFullscreen;',ctx);
  return{ctx,nodes,classes,scrolls,sizes,toasts,element};
};
test('full viewport layout preserves its live workspace, toggle is reversible and restores external scroll',()=>{
  const x=mock();x.ctx.setExpanded(true);
  assert.equal(x.classes.has('layout-expanded'),true);
  assert.equal(x.element('layout-fullscreen').attrs['aria-pressed'],'true');
  assert.equal(x.element('layout-fullscreen-enter-label').hidden,true);
  assert.equal(x.element('layout-fullscreen-exit-label').hidden,false);
  assert.deepEqual(x.scrolls,[]);assert.equal(x.ctx.layoutCanvasZoom,null);assert.equal(x.ctx.canvasScroll.scrollLeft,0);x.ctx.setExpanded(true);assert.equal(x.sizes.length,1);
  x.ctx.window.scrollY=0;x.ctx.setExpanded(false);
  assert.equal(x.classes.has('layout-expanded'),false);
  assert.equal(x.element('layout-fullscreen').attrs['aria-pressed'],'false');
  assert.equal(x.element('layout-fullscreen-enter-label').hidden,false);
  assert.deepEqual(x.scrolls,[[0,245]]);assert.equal(x.ctx.layoutCanvasZoom,.85);assert.equal(x.ctx.canvasScroll.scrollLeft,71);assert.equal(x.sizes.length,2);assert.equal(x.toasts.length,2);
  assert.doesNotMatch(source,/refreshLayoutCanvas|requestFullscreen|\.src\s*=/);
});
test('cannot expand a hidden layout tab; scoped CSS leaves its sticky action controls reachable',()=>{
  const x=mock(false);x.ctx.setExpanded(true);assert.equal(x.classes.size,0);assert.equal(x.sizes.length,0);
  assert.match(html,/html\.layout-expanded \[data-section="layout"\]\.active\{position:fixed;inset:0;/);
  assert.match(html,/html\.layout-expanded \.layout-canvas-scroll\{flex:1 1 0;height:auto;min-height:0;/);
  assert.match(html,/html\.layout-expanded \.layout-actions\{position:relative;bottom:auto;/);
  assert.match(html,/id="layout-fullscreen"[^>]*aria-pressed="false"/);
  assert.match(html,/html\.layout-expanded \.layout-mode-bar\{display:none!important\}/);
  assert.match(html,/#layout-fullscreen\{width:28px;height:28px;min-width:28px;min-height:28px;/);
  assert.match(html,/html\.layout-expanded \.layout-actions>\.btn\{flex:1 1 auto;min-height:34px;/);
});

test('pencil dialog is compact without shrinking the add-widget catalog',()=>{
  assert.match(html,/#layout-add-dialog\[data-mode="edit"\]\{width:min\(380px,calc\(100% - 32px\)\);max-height:min\(78dvh,620px\)\}/);
  assert.match(html,/#layout-add-dialog\[data-mode="edit"\]\[open\] #layout-add-form\{max-height:min\(78dvh,620px\)\}/);
  assert.match(html,/addDialog\.dataset\.mode='edit';addDialog\.showModal\(\)/);
  assert.match(html,/widgetModal\.mode='catalog';widgetModal\.widget=null;addDialog\.dataset\.mode='catalog'/);
  assert.match(html,/delete addDialog\.dataset\.mode/);
});

test('mixed-direction widget rows keep the interface alignment, not the text direction',()=>{
  assert.match(html,/html\[dir="rtl"\] \.widget-link-summary\{text-align:right\}/);
  assert.match(html,/\.widget-link-summary strong,\.widget-link-summary small\{text-align:inherit\}/);
});

test('normal layout chains vertical scrolling to the page and expanded layout stays contained',()=>{
  assert.match(html,/\.layout-canvas-scroll\{[^}]*overscroll-behavior-x:contain;overscroll-behavior-y:auto/);
  assert.match(html,/html\.layout-expanded \.layout-canvas-scroll\{[^}]*overscroll-behavior:contain/);
});
test('the canvas avoids rebuilding the inactive widget list and deduplicates identical state',()=>{
  assert.match(html,/if\(!layout\|\|layoutViewMode==='canvas'\)return/);
  assert.match(html,/if\(signature===lastCanvasState\)return/);
  assert.match(html,/scheduleCanvasFit\(\)/);
});

test('local move dialog and visual additions honor explicit override without altering the template constraints',()=>{
  assert.match(html,/if\(layoutUnlockWrap\)layoutUnlockWrap.hidden=false/);
  assert.match(html,/html\.layout-expanded #layout-unlock-wrap\{display:none!important\}/);
  assert.match(html,/respectConstraints:!unlock.checked/);
  assert.match(html,/id:'layout-move-section'/);
  assert.match(html,/id:'layout-move-position'/);
  assert.match(html,/if\(msg.action==='move'\)\{openCanvasMove\(found.widget.id\);return;\}/);
  assert.match(html,/!canMoveWidget\(from.widget\)\|\|!canAccept\(to,from.section\)/);
  assert.match(html,/id:'layout-edit-move'/);
});

test('widget deletion is a separate confirmed local action and locked widgets remain protected',()=>{
  assert.match(html,/adding\|\|w.locked\?null:makeModalButton\('حذف الأداة'/);
  assert.match(html,/function drawCanvasDelete\(\)/);
  assert.match(html,/id:'layout-delete-confirm',class:'btn danger',type:'submit'/);
  assert.match(html,/api\('layout\/widget\/delete','POST',\{id:session.id,revision:session.revision\}\)/);
  assert.match(html,/if\(!found\|\|found.widget.locked\|\|found.section.id!==session.sectionId\)/);
});

test('both Layout modes use the shared widget editor and Developer Tools only links to it',()=>{
  assert.match(html,/class:'btn layout-list-add',onclick:\(\)=>openCanvasAdd\(section\)/);
  assert.match(html,/id:'layout-edit-duplicate'/);
  assert.match(html,/function drawCanvasDuplicate\(\)/);
  assert.match(html,/id:'layout-duplicate-confirm',class:'btn primary',type:'submit'/);
  assert.match(html,/api\('layout\/widget\/duplicate','POST',\{id:session.id,revision:session.revision,respectConstraints:!unlock.checked\}\)/);
  const extras=readFileSync(new URL('../apps/modules/studio-extras.js',import.meta.url),'utf8');
  assert.match(extras,/id:'open-layout-widget-editor'/);
  assert.doesNotMatch(extras,/layout\/widget\/(?:add|duplicate|delete)|loadLayoutChoices/);
});
