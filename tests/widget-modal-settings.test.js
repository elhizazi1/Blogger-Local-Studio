import test from 'node:test';
import assert from 'node:assert/strict';
import { addWidget,analyzeLayout,applyLayout } from '../packages/dev-server/src/layout.js';
import { cloneWidget,indexedRows,newWidgetDraft,replaceIndexedRows,settingDiff,validateWidgetDraft } from '../apps/modules/layout-widget-editor.js';

const sample='<html><body><b:section id="s"><b:widget id="L" type="LinkList" title="Links"><b:widget-settings><b:widget-setting name="link-3">GMT+5:30</b:widget-setting><b:widget-setting name="text-3">timezone</b:widget-setting><b:widget-setting name="text-8">profile</b:widget-setting><b:widget-setting name="link-8"><![CDATA[<svg></svg>]]></b:widget-setting><b:widget-setting name="custom">untouched</b:widget-setting><b:widget-setting name="sorting">NONE</b:widget-setting></b:widget-settings><b:includable id="main">KEEP</b:includable></b:widget><b:widget id="H" type="HTML"/></b:section></body></html>';
const widgets=xml=>analyzeLayout(xml).sections[0].widgets;
const map=w=>Object.fromEntries(w.settings.map(s=>[s.name,s.value]));
const apply=(xml,patch)=>applyLayout(xml,{sections:[{id:'s',widgets:widgets(xml).map(w=>({id:w.id,...(patch[w.id]||{})}))}]}).xml;

test('LinkList modal works on a clone and preserves unrelated settings and arbitrary configuration values',()=>{
  const original=widgets(sample)[0],draft=cloneWidget(original),base=map(original);
  assert.deepEqual(indexedRows(draft),[{index:3,text:'timezone',link:'GMT+5:30'},{index:8,text:'profile',link:'<svg></svg>'}]);
  const rows=indexedRows(draft);rows.reverse();replaceIndexedRows(draft,rows);
  assert.deepEqual(map(original),base);
  const reordered=indexedRows(draft);reordered.splice(1,1);reordered.push({text:'device',link:'custom:value'});replaceIndexedRows(draft,reordered);
  assert.equal(map(draft).custom,'untouched');assert.equal(map(draft).sorting,'NONE');
  const diff=settingDiff(draft,base),out=apply(sample,{L:{settings:diff.settings,removeSettings:diff.removeSettings}});
  assert.deepEqual(indexedRows(widgets(out)[0]).map(r=>[r.text,r.link]),[['profile','<svg></svg>'],['device','custom:value']]);
  assert.match(out,/<b:includable id="main">KEEP<\/b:includable>/);
  assert.match(out,/<b:widget-setting name="custom">untouched<\/b:widget-setting>/);
});

test('deleting an indexed row removes actual settings; malformed or duplicate rows are never auto-renumbered',()=>{
  const original=widgets(sample)[0],draft=cloneWidget(original),base=map(original);
  replaceIndexedRows(draft,indexedRows(draft).slice(0,1));const d=settingDiff(draft,base);
  assert.deepEqual(d.removeSettings,['text-8','link-8']);
  const out=apply(sample,{L:{settings:d.settings,removeSettings:d.removeSettings}});
  assert.doesNotMatch(out,/name="(?:text|link)-8"/);
  assert.equal(indexedRows(widgets(out)[0]).length,1);
  for(const malformed of [[{name:'link-1',value:'orphan'}],[{name:'text-01',value:'leading zero'}],[{name:'text-0',value:'A'},{name:'text-0',value:'B'}]]){
    const w={type:'LinkList',settings:malformed};assert.equal(indexedRows(w),null);
    assert.throws(()=>replaceIndexedRows(w,[]),/Unsupported list settings/);assert.deepEqual(w.settings,malformed);
  }
  const partial={type:'LinkList',settings:[{name:'text-0',value:'Name only'}]};replaceIndexedRows(partial,indexedRows(partial));assert.deepEqual(partial.settings,[{name:'text-0',value:'Name only'}]);
});

test('server rejects removal outside known indexed widget settings and rejects malformed values',()=>{
  for(const patch of [{L:{removeSettings:['custom']}},{L:{removeSettings:['link-123']}},{L:{settings:{'link-3':'new'},removeSettings:['link-3']}},{L:{removeSettings:['link-3','link-3']}},{H:{removeSettings:['content']}},{H:{settings:{content:'x\0y'}}}])assert.throws(()=>apply(sample,patch),/Invalid widget setting/);
});

test('typed add stores fields and visibility atomically, while existing empty widgets and settings containers accept fields',()=>{
  const out=apply(sample,{H:{settings:{content:'<p>text & more</p>'}}});
  assert.deepEqual(map(widgets(out).at(-1)),{content:'<p>text & more</p>'});
  assert.match(out,/<b:widget id="H" type="HTML"><b:widget-settings>/);
  const empty=sample.replace('<b:widget id="H" type="HTML"/>','<b:widget id="H" type="HTML"><b:widget-settings/></b:widget>');
  assert.deepEqual(map(widgets(apply(empty,{H:{settings:{content:'hello'}}})).at(-1)),{content:'hello'});
  const draft=newWidgetDraft('Image');draft.title='New image';draft.visible=false;draft.settings.find(s=>s.name==='displayUrl').value='/local.png';
  assert.ok(validateWidgetDraft(draft));
  const added=addWidget(sample,{sectionId:'s',type:draft.type,title:draft.title,visible:draft.visible,settings:map(draft)});
  const widget=widgets(added.xml).at(-1);assert.equal(widget.title,'New image');assert.equal(widget.visible,false);assert.deepEqual(map(widget),map(draft));
  assert.throws(()=>addWidget(sample,{sectionId:'s',type:'Image',settings:{caption:5}}),/Invalid widget setting/);
});

test('widget editor directions distinguish URLs, XML, numeric settings and natural-language values',async()=>{
 const {widgetValueDirection}=await import('../apps/modules/layout-widget-editor.js');
 assert.equal(widgetValueDirection('displayUrl','https://example.test/عربي'),'ltr');
 assert.equal(widgetValueDirection('target','https://example.test/عربي?q=نص'),'ltr');
 assert.equal(widgetValueDirection('target','/صفحة-اختبار'),'ltr');
 assert.equal(widgetValueDirection('target','2026-12-31'),'ltr');
 assert.equal(widgetValueDirection('target','GMT+5:30'),'ltr');
 assert.equal(widgetValueDirection('content','<div>مرحبا</div>','HTML'),'ltr');
 assert.equal(widgetValueDirection('caption','صورة English'),'auto');
 assert.equal(widgetValueDirection('target','قيمة مخصصة غير رابط'),'auto');
 assert.equal(widgetValueDirection('target','custom value'),'auto');
});
