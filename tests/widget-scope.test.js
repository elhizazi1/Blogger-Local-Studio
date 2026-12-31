import test from 'node:test';
import assert from 'node:assert/strict';
import {renderTemplate} from '../packages/blogger-runtime/src/index.js';
import {createPageScope} from '../packages/mock-data/src/index.js';

test('Header main var=this receives blog metadata and settings', () => {
  const xml = `<html><b:section class="header" id="header"><b:widget id="Header1" type="Header"><b:widget-settings><b:widget-setting name="imagePlacement">BEHIND</b:widget-setting></b:widget-settings><b:includable id="main" var="this"><h1><data:this.title/></h1><p><data:this.description/></p><b:if cond="data:this.imagePlacement == &quot;BEHIND&quot;"><span>behind</span></b:if></b:includable></b:widget></b:section></html>`;
  const html = renderTemplate(xml, createPageScope({blog:{title:'Example',description:'Description'},posts:[]},'/'));
  assert.match(html, /<h1>Example<\/h1>/);
  assert.match(html, /<p>Description<\/p>/);
  assert.match(html, /<span>behind<\/span>/);
});

test('Header displays current blog title, while an authored gadget label stays in layout metadata', () => {
  const xml = `<html><body><b:section id="head"><b:widget id="Header1" type="Header" title="Template (Header)"><b:includable id="main"><h1><data:title/></h1></b:includable></b:widget></b:section></body></html>`;
  for (const title of ['Preview blog','مدونة الاختبار']) {
    const scope = createPageScope({blog:{title},posts:[]},'/');
    const result=renderTemplate(xml,scope);
    assert.ok(result.includes('<h1>'+title+'</h1>'));
    assert.doesNotMatch(result,/Template \(Header\)/);
  }
});
