import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../apps/dashboard/index.html',import.meta.url),'utf8');
const editor=readFileSync(new URL('../apps/modules/local-content-editor.js',import.meta.url),'utf8');
const extras=readFileSync(new URL('../apps/modules/studio-extras.js',import.meta.url),'utf8');
const symbols=[...html.matchAll(/<symbol id="i-([^"]+)" viewBox="0 0 24 24"[^>]*>/g)].map(m=>m[1]);
test('Studio shares an offline SVG family with unique, valid symbol references',()=>{
  assert.equal(new Set(symbols).size,symbols.length);
  assert.ok(symbols.length>=65);
  for(const [,reference] of html.matchAll(/href="#i-([^"]+)"/g))assert.ok(symbols.includes(reference),reference);
  for(const glyph of ['bold','italic','underline','strike','heading','paragraph','list','quote','direction-ltr','direction-rtl','link','image','undo','redo']){
    assert.ok(symbols.includes(glyph),glyph);
    assert.match(editor,new RegExp("\\['"+glyph+"'"));
  }
  assert.match(editor,/use\.setAttribute\('href','#i-'\+symbol\)/);
  assert.match(extras,/\[svgEl\('use',\{href:'#i-'\+name\}\)\]/);
  assert.doesNotMatch(editor,/make\('span',\{'data-no-i18n':'',text:symbol\}\)/);
  for(const map of ['toolSymbols','editorSymbols','pluginGlyphs','pluginActionIcons']){
    const body=extras.match(new RegExp('const '+map+'=\\{([^}]+)\\}'))?.[1];
    assert.ok(body,map);
    for(const [,id] of body.matchAll(/:'([^']+)'/g))assert.ok(symbols.includes(id),map+': '+id);
  }
});
